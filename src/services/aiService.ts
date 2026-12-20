import type { AnalyzeReportInput, IAIProcessingService } from "./interfaces";
import type { AIAnalysisResult, ExtractedTestResult } from "../types/domain";
import { apiFetch } from "./apiClient";
import {
  buildWorkflowAlerts,
  buildWorkflowIntelligence,
  evaluateClinicalFindings,
} from "./clinicalRules";

interface ServerExtractResponse {
  success: boolean;
  outcome?:
    | "groq_success"
    | "ocr_rule_fallback"
    | "ocr_failed"
    | "groq_unavailable"
    | "server_error";
  engine?: string;
  groqModel?: string;
  groqConfigured?: boolean;
  ocrMethod?: string;
  ocrExcerpt?: string;
  error?: string;
  code?: string;
  data?: {
    extractedTests: Array<{
      testName: string;
      measuredValue: string;
      unit: string;
      referenceRange: string;
      status: string;
      flagExplanation: string;
    }>;
    relevantReportText: string;
    aiSummary: string;
    extractionLimitations: string[];
    reportCategory?: string;
    clinicalContext?: string;
    riskObservations?: string[];
    modelUsed?: string;
  };
}

function normalizeStatus(raw: string): ExtractedTestResult["status"] {
  const lower = (raw || "").toLowerCase();
  if (lower.includes("critical")) return "Critical";
  if (lower.includes("abnormal")) return "Abnormal";
  if (lower.includes("unable") || lower.includes("manual")) return "Unable to Extract";
  return "Normal";
}

export class HybridAIProcessingService implements IAIProcessingService {
  async analyzeReport(
    input: AnalyzeReportInput
  ): Promise<Omit<AIAnalysisResult, "id" | "reportId">> {
    const analyzedAt = new Date().toISOString();

    try {
      const response = await apiFetch("/api/ai/analyze-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: input.fileName,
          mimeType: input.mimeType,
          base64Data: input.dataUrl,
          departmentName: input.departmentName,
          labRiskLevel: input.labRiskLevel,
          laboratorySummary: input.laboratorySummary,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as ServerExtractResponse;

      if (!response.ok || !payload.success || !payload.data || typeof payload.data !== "object") {
        const isGroqOutage =
          payload.outcome === "groq_unavailable" ||
          payload.code === "GROQ_INVALID_JSON" ||
          payload.code === "GROQ_RESPONSE_TRUNCATED" ||
          response.status === 502;
        const errMsg =
          typeof payload.error === "string" && payload.error.trim()
            ? payload.error
            : isGroqOutage
            ? "Groq API could not return a valid structured analysis. Manual Review Required."
            : "Manual Review Required: OCR could not extract readable text from the uploaded document.";

        console.error("[MediTrace AI/OCR Error]", {
          fileName: input.fileName,
          mimeType: input.mimeType,
          status: response.status,
          outcome: payload.outcome,
          code: payload.code,
          ocrMethod: payload.ocrMethod,
          error: errMsg,
        });

        return this.buildManualReviewFallback(input, errMsg, analyzedAt, {
          mode: isGroqOutage ? "groq-unavailable" : "manual-review-required",
          ocrMethod: payload.ocrMethod,
          ocrExcerpt: payload.ocrExcerpt,
        });
      }

      const isFallback =
        payload.outcome === "ocr_rule_fallback" ||
        payload.engine === "ocr-rule-fallback";

      const rawArray = Array.isArray(payload.data.extractedTests)
        ? payload.data.extractedTests
        : [];
      const rawTests: ExtractedTestResult[] = rawArray
        .filter((t) => t && typeof t === "object")
        .map((t) => ({
          testName: String(t.testName ?? "").trim() || "Unidentified Test",
          measuredValue:
            String(t.measuredValue ?? "").trim() ||
            "Unable to extract – Manual review required",
          unit: String(t.unit ?? "").trim() || "Not specified",
          referenceRange: String(t.referenceRange ?? "").trim() || "Not specified on report",
          status: normalizeStatus(String(t.status ?? "Normal")),
          flagExplanation: String(t.flagExplanation ?? "").trim(),
        }));

      const { normalizedTests, clinicalAlerts } = evaluateClinicalFindings(rawTests);
      const hasUncertain =
        normalizedTests.length === 0 ||
        normalizedTests.some((t) => t.status === "Unable to Extract");

      const workflowIntelligence = buildWorkflowIntelligence({
        riskLevel: input.labRiskLevel,
        uploadedAt: input.uploadedAt,
        isAcknowledged: input.isAcknowledged,
        extractionSucceeded: true,
        hasUncertainFields: hasUncertain,
        departmentName: input.departmentName,
      });

      const limitations = [...(payload.data.extractionLimitations ?? [])];
      if (normalizedTests.length === 0 && !isFallback) {
        limitations.push(
          "Manual Review Required: No structured laboratory analyte rows were extracted. Inspect the original uploaded report."
        );
      }

      const finalTests: ExtractedTestResult[] =
        normalizedTests.length > 0
          ? normalizedTests
          : [
              {
                testName: "Structured Laboratory Table",
                measuredValue: "Manual Review Required",
                unit: "Not specified",
                referenceRange: "Not specified on report",
                status: "Unable to Extract",
                flagExplanation: isFallback
                  ? "OCR extracted raw text, but no test rows matched deterministic patterns. Review original document."
                  : "No structured test values were identified in the uploaded document.",
              },
            ];

      return {
        engineMode: isFallback ? "ocr-rule-fallback" : "groq-ai",
        groqModel: isFallback
          ? undefined
          : payload.groqModel ?? payload.data.modelUsed,
        ocrMethod: payload.ocrMethod,
        ocrExcerpt: payload.ocrExcerpt,
        extractionSucceeded: true,
        extractedTests: finalTests,
        relevantReportText:
          payload.data.relevantReportText ||
          payload.ocrExcerpt ||
          "No verbatim report header text extracted.",
        aiSummary:
          payload.data.aiSummary ||
          "Analysis completed. Review the extracted findings alongside the original document.",
        reportCategory:
          typeof payload.data.reportCategory === "string" &&
          payload.data.reportCategory.trim()
            ? payload.data.reportCategory.trim()
            : undefined,
        clinicalContext:
          typeof payload.data.clinicalContext === "string" &&
          payload.data.clinicalContext.trim()
            ? payload.data.clinicalContext.trim()
            : undefined,
        riskObservations: Array.isArray(payload.data.riskObservations)
          ? payload.data.riskObservations.map((r) => String(r).trim()).filter(Boolean)
          : undefined,
        extractionLimitations: limitations,
        explainableAlerts: [
          ...clinicalAlerts,
          ...buildWorkflowAlerts(workflowIntelligence),
        ],
        workflowIntelligence,
        analyzedAt,
      };
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? `Groq/OCR endpoint unavailable (${err.message}). Manual Review Required.`
          : "Network error reaching report analysis service. Manual Review Required.";
      console.error("[MediTrace AI/OCR Network Error]", err);
      return this.buildManualReviewFallback(input, msg, analyzedAt, {
        mode: "groq-unavailable",
      });
    }
  }

  private buildManualReviewFallback(
    input: AnalyzeReportInput,
    errorReason: string,
    analyzedAt: string,
    options: {
      mode: "manual-review-required" | "groq-unavailable";
      ocrMethod?: string;
      ocrExcerpt?: string;
    }
  ): Omit<AIAnalysisResult, "id" | "reportId"> {
    const workflowIntelligence = buildWorkflowIntelligence({
      riskLevel: input.labRiskLevel,
      uploadedAt: input.uploadedAt,
      isAcknowledged: input.isAcknowledged,
      extractionSucceeded: false,
      hasUncertainFields: true,
      departmentName: input.departmentName,
    });

    const isGroqOutage = options.mode === "groq-unavailable";

    return {
      engineMode: options.mode,
      ocrMethod: options.ocrMethod,
      ocrExcerpt: options.ocrExcerpt,
      extractionSucceeded: false,
      extractionError: errorReason,
      extractedTests: [
        {
          testName: isGroqOutage ? "Groq AI Analysis" : "Document OCR Extraction",
          measuredValue: "Manual Review Required",
          unit: "Not specified",
          referenceRange: "Not specified on report",
          status: "Unable to Extract",
          flagExplanation: errorReason,
        },
      ],
      relevantReportText:
        options.ocrExcerpt ||
        "Automated text extraction could not verify structured fields; inspect original uploaded file.",
      aiSummary: isGroqOutage
        ? `${errorReason} No clinical findings or test values were invented.`
        : `${errorReason} No values were guessed or invented; please review the original document on the left.`,
      extractionLimitations: [errorReason],
      explainableAlerts: [
        {
          id: "alert-manual-fallback",
          alertCategory: "Clinical Finding",
          severity: "Moderate",
          whatIdentified: isGroqOutage
            ? "Groq AI API unavailable — Manual Review Required"
            : "Manual Review Required — OCR extraction failed",
          triggerSource: isGroqOutage ? "Groq AI endpoint" : "Document OCR pipeline",
          whyFlagged: errorReason,
          manualReviewNeeded: true,
        },
        ...buildWorkflowAlerts(workflowIntelligence),
      ],
      workflowIntelligence,
      analyzedAt,
    };
  }
}

import type {
  ExplainableAlert,
  ExtractedTestResult,
  RiskLevel,
  WorkflowDelayRisk,
  WorkflowIntelligence,
} from "../types/domain";

export interface CriticalRuleDefinition {
  testPatterns: RegExp[];
  excludePatterns?: RegExp[];
  unitMatchers: RegExp[];
  lowCritical?: number;
  highCritical?: number;
  lowAbnormal?: number;
  highAbnormal?: number;
  unitHint: string;
  rationale: string;
}

/**
 * Configured clinical reference & critical-value rules used to augment extracted values
 * with transparent, explainable alerts. Rules are applied ONLY when both the specimen/test
 * name AND the printed unit match the rule's unit, preventing false flags on international
 * units (e.g., g/L, mmol/L, µmol/L) or urine/ratio analytes. Never invents values.
 */
export const CONFIGURED_CRITICAL_RULES: CriticalRuleDefinition[] = [
  {
    testPatterns: [/troponin/i],
    unitMatchers: [/^ng\/m[lL]$/i, /^mcg\/[lL]$/i, /^[uµ]g\/[lL]$/i],
    highAbnormal: 0.04,
    highCritical: 0.4,
    unitHint: "ng/mL",
    rationale: "Elevated cardiac troponin above 0.40 ng/mL crosses configured critical myocardial injury threshold.",
  },
  {
    testPatterns: [/potassium/i, /\bK\+\b/i],
    excludePatterns: [/urine|urinary|spot|24\s*h|ratio|creatinine/i],
    unitMatchers: [/^mmol\/[lL]$/i, /^mEq\/[lL]$/i],
    lowCritical: 2.8,
    lowAbnormal: 3.5,
    highAbnormal: 5.1,
    highCritical: 6.0,
    unitHint: "mmol/L",
    rationale: "Serum potassium outside 2.8–6.0 mmol/L crosses configured electrolyte arrhythmia threshold.",
  },
  {
    testPatterns: [/glucose/i, /fasting blood sugar/i, /\bFBS\b/i, /\bRBS\b/i],
    excludePatterns: [/urine|urinary|dipstick|csf|fluid|ratio|a1c|estimated|eag/i],
    unitMatchers: [/^mg\/d[lL]$/i],
    lowCritical: 45,
    lowAbnormal: 70,
    highAbnormal: 125,
    highCritical: 400,
    unitHint: "mg/dL",
    rationale: "Extreme dysglycemia (<45 or >400 mg/dL) crosses configured critical metabolic alert threshold.",
  },
  {
    testPatterns: [/glucose/i, /fasting blood sugar/i, /\bFBS\b/i, /\bRBS\b/i],
    excludePatterns: [/urine|urinary|dipstick|csf|fluid|ratio|a1c|estimated|eag/i],
    unitMatchers: [/^mmol\/[lL]$/i],
    lowCritical: 2.5,
    lowAbnormal: 3.9,
    highAbnormal: 6.9,
    highCritical: 22.2,
    unitHint: "mmol/L",
    rationale: "Extreme dysglycemia (<2.5 or >22.2 mmol/L) crosses configured critical metabolic alert threshold.",
  },
  {
    testPatterns: [/\bhemoglobin\b/i, /\bhaemoglobin\b/i, /\bHb\b/i],
    excludePatterns: [/a1c|glycated|glycosylated|mch|mchc|urine|fecal|stool|corpuscular|free/i],
    unitMatchers: [/^g\/d[lL]$/i, /^gm\/d[lL]$/i, /^g%$/i],
    lowCritical: 7.0,
    lowAbnormal: 12.0,
    highAbnormal: 17.5,
    highCritical: 20.0,
    unitHint: "g/dL",
    rationale: "Hemoglobin outside 7.0–20.0 g/dL crosses configured severe anemia/polycythemia threshold requiring clinician review.",
  },
  {
    testPatterns: [/\bhemoglobin\b/i, /\bhaemoglobin\b/i, /\bHb\b/i],
    excludePatterns: [/a1c|glycated|glycosylated|mch|mchc|urine|fecal|stool|corpuscular|free/i],
    unitMatchers: [/^g\/[lL]$/i],
    lowCritical: 70,
    lowAbnormal: 120,
    highAbnormal: 175,
    highCritical: 200,
    unitHint: "g/L",
    rationale: "Hemoglobin outside 70–200 g/L crosses configured severe anemia/polycythemia threshold requiring clinician review.",
  },
  {
    testPatterns: [/platelet/i, /\bPLT\b/i],
    excludePatterns: [/mpv|pdw|pct|ratio|volume|crit|distribution/i],
    unitMatchers: [/^x?10\^3\/[uµ]?[lL]$/i, /^K\/[uµ]?[lL]$/i, /^thou\/[uµ]?[lL]$/i, /^10\*3\/[uµ]?[lL]$/i],
    lowCritical: 50,
    lowAbnormal: 150,
    highAbnormal: 450,
    highCritical: 1000,
    unitHint: "x10^3/uL",
    rationale: "Platelet count below 50 or above 1000 x10^3/uL crosses configured bleeding/thrombocytosis risk threshold.",
  },
  {
    testPatterns: [/creatinine/i],
    excludePatterns: [/urine|urinary|clearance|ratio|acr|pcr|spot|24\s*h|egfr/i],
    unitMatchers: [/^mg\/d[lL]$/i],
    highAbnormal: 1.3,
    highCritical: 4.0,
    unitHint: "mg/dL",
    rationale: "Serum creatinine above 4.0 mg/dL crosses configured acute renal dysfunction alert threshold.",
  },
  {
    testPatterns: [/creatinine/i],
    excludePatterns: [/urine|urinary|clearance|ratio|acr|pcr|spot|24\s*h|egfr/i],
    unitMatchers: [/^[uµ]mol\/[lL]$/i],
    highAbnormal: 115,
    highCritical: 354,
    unitHint: "µmol/L",
    rationale: "Serum creatinine above 354 µmol/L crosses configured acute renal dysfunction alert threshold.",
  },
  {
    testPatterns: [/hba1c/i, /glycated hemoglobin/i, /hemoglobin a1c/i],
    excludePatterns: [/mmol\/mol|estimated|eag/i],
    unitMatchers: [/^%$/],
    highAbnormal: 6.4,
    highCritical: 10.0,
    unitHint: "%",
    rationale: "HbA1c >= 10.0% crosses configured severe glycemic control threshold.",
  },
  {
    testPatterns: [/\bsodium\b/i, /\bNa\+\b/i],
    excludePatterns: [/urine|urinary|spot|24\s*h|ratio|fractional/i],
    unitMatchers: [/^mmol\/[lL]$/i, /^mEq\/[lL]$/i],
    lowCritical: 120,
    lowAbnormal: 135,
    highAbnormal: 145,
    highCritical: 160,
    unitHint: "mmol/L",
    rationale: "Serum sodium outside 120–160 mmol/L crosses configured severe dysnatremia threshold.",
  },
];

function parseNumericValue(raw: string): number | null {
  if (!raw || raw.toLowerCase().includes("unable to extract") || raw.toLowerCase().includes("manual review")) {
    return null;
  }
  const match = raw.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

function normalizeUnitToken(unit: string): string {
  return (unit || "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/μ/g, "µ")
    .replace(/×/g, "x")
    .replace(/³/, "^3");
}

function evaluatePrintedReference(
  numericVal: number,
  refStr: string
): { status: "Normal" | "Abnormal"; reason: string } | null {
  if (!refStr || /not specified/i.test(refStr)) return null;
  const cleanRef = refStr.replace(/,/g, "");

  const rangeMatch = cleanRef.match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|\bto\b)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && high >= low) {
      if (numericVal < low) {
        return {
          status: "Abnormal",
          reason: `Measured value is below the printed reference range (${refStr}).`,
        };
      }
      if (numericVal > high) {
        return {
          status: "Abnormal",
          reason: `Measured value exceeds the printed reference range (${refStr}).`,
        };
      }
      return {
        status: "Normal",
        reason: "",
      };
    }
  }

  const upperMatch = cleanRef.match(/^(?:<=?|less than|up\s*to)\s*(\d+(?:\.\d+)?)/i);
  if (upperMatch) {
    const limit = Number(upperMatch[1]);
    if (Number.isFinite(limit)) {
      return numericVal > limit
        ? { status: "Abnormal", reason: `Measured value exceeds printed threshold (${refStr}).` }
        : { status: "Normal", reason: "" };
    }
  }

  const lowerMatch = cleanRef.match(/^(?:>=?|greater than|above)\s*(\d+(?:\.\d+)?)/i);
  if (lowerMatch) {
    const limit = Number(lowerMatch[1]);
    if (Number.isFinite(limit)) {
      return numericVal < limit
        ? { status: "Abnormal", reason: `Measured value is below printed threshold (${refStr}).` }
        : { status: "Normal", reason: "" };
    }
  }

  return null;
}

/**
 * Evaluates extracted test results against printed reference ranges first, then
 * unit- and specimen-verified critical-value rules. Preserves
 * "Unable to extract – Manual review required" whenever confidence is lacking.
 */
export function evaluateClinicalFindings(
  tests: ExtractedTestResult[]
): { normalizedTests: ExtractedTestResult[]; clinicalAlerts: ExplainableAlert[] } {
  const clinicalAlerts: ExplainableAlert[] = [];

  const normalizedTests = tests.map((test, index) => {
    const valStr = (test.measuredValue || "").trim();
    if (
      !valStr ||
      valStr.toLowerCase().includes("unable to extract") ||
      test.status === "Unable to Extract"
    ) {
      clinicalAlerts.push({
        id: `alert-extract-${index}`,
        alertCategory: "Clinical Finding",
        severity: "Moderate",
        whatIdentified: `${test.testName || "Unidentified analyte"} requires manual review`,
        triggerSource: `Extracted field: "${test.testName || "Unknown test"}"`,
        whyFlagged:
          test.flagExplanation ||
          "OCR/NLP extraction could not read a reliable value from the source document.",
        manualReviewNeeded: true,
      });
      return {
        ...test,
        measuredValue: valStr || "Unable to extract – Manual review required",
        status: "Unable to Extract" as const,
        flagExplanation:
          test.flagExplanation ||
          "Value could not be verified from the uploaded document; inspect original file.",
      };
    }

    const numericVal = parseNumericValue(valStr);
    const unitToken = normalizeUnitToken(test.unit);
    const hasPrintedUnit = Boolean(unitToken && !/^notspecified$/i.test(unitToken));

    let status = test.status;
    let flagExplanation = test.flagExplanation;

    // 1. Respect printed reference range whenever numeric parsing is unambiguous
    const printedCheck =
      numericVal !== null && !/^[<>]=?/.test(valStr.trim())
        ? evaluatePrintedReference(numericVal, test.referenceRange)
        : null;
    if (printedCheck && status === "Normal" && printedCheck.status === "Abnormal") {
      status = "Abnormal";
      if (!flagExplanation) {
        flagExplanation = printedCheck.reason;
      }
    }

    // 2. Apply configured critical-value rules ONLY when test name, specimen context, AND unit match
    const matchedRule =
      numericVal !== null && hasPrintedUnit
        ? CONFIGURED_CRITICAL_RULES.find((rule) => {
            const nameMatch = rule.testPatterns.some((p) => p.test(test.testName));
            if (!nameMatch) return false;
            if (rule.excludePatterns?.some((p) => p.test(test.testName))) return false;
            return rule.unitMatchers.some((u) => u.test(unitToken));
          })
        : undefined;

    if (matchedRule && numericVal !== null) {
      if (
        (matchedRule.lowCritical !== undefined && numericVal <= matchedRule.lowCritical) ||
        (matchedRule.highCritical !== undefined && numericVal >= matchedRule.highCritical)
      ) {
        status = "Critical";
        flagExplanation = `${matchedRule.rationale} Observed value: ${test.measuredValue} ${test.unit}.`;
      } else if (
        status !== "Critical" &&
        !printedCheck &&
        ((matchedRule.lowAbnormal !== undefined && numericVal < matchedRule.lowAbnormal) ||
          (matchedRule.highAbnormal !== undefined && numericVal > matchedRule.highAbnormal))
      ) {
        if (status === "Normal") {
          status = "Abnormal";
        }
        if (!flagExplanation) {
          flagExplanation = `Outside typical ${matchedRule.unitHint} reference interval; verify against printed range (${test.referenceRange}).`;
        }
      }
    }

    if (status === "Critical" || status === "Abnormal") {
      clinicalAlerts.push({
        id: `alert-clinical-${index}`,
        alertCategory: "Clinical Finding",
        severity: status === "Critical" ? "High" : "Moderate",
        whatIdentified: `${status === "Critical" ? "Configured critical-value threshold" : "Out-of-range value"} for ${test.testName}`,
        triggerSource: `${test.testName}: ${test.measuredValue} ${test.unit} (Ref: ${test.referenceRange})`,
        whyFlagged:
          flagExplanation ||
          "Value falls outside the available reference interval and requires clinician verification against patient history.",
        manualReviewNeeded: status === "Critical",
      });
    }

    return {
      ...test,
      status,
      flagExplanation,
    };
  });

  return { normalizedTests, clinicalAlerts };
}

/**
 * Prototype Workflow Intelligence model.
 * Explicitly separates Clinical Urgency (RiskLevel) from Workflow Delay Risk.
 * Clearly labeled as a prototype demonstration heuristic, not a clinically validated ML model.
 */
export function buildWorkflowIntelligence(params: {
  riskLevel: RiskLevel;
  uploadedAt: string;
  isAcknowledged: boolean;
  extractionSucceeded: boolean;
  hasUncertainFields: boolean;
  departmentName: string;
  nowMs?: number;
}): WorkflowIntelligence {
  const now = params.nowMs ?? Date.now();
  const uploadedMs = new Date(params.uploadedAt).getTime();
  const elapsedHours = Math.max(0, (now - uploadedMs) / (1000 * 60 * 60));

  const missingWorkflowEvents: string[] = [];
  const communicationGaps: string[] = [];

  if (!params.isAcknowledged) {
    missingWorkflowEvents.push("Doctor Acknowledgement pending");
  }
  if (!params.extractionSucceeded || params.hasUncertainFields) {
    missingWorkflowEvents.push("Manual verification of unextracted test field(s) needed");
  }

  let workflowDelayRisk: WorkflowDelayRisk = "Low";
  let unusualDelayDetected = false;
  let predictedDelayReason = "Workflow progression within standard prototype review window.";

  if (!params.isAcknowledged) {
    if (params.riskLevel === "High Risk" && elapsedHours >= 2) {
      workflowDelayRisk = "High";
      unusualDelayDetected = true;
      predictedDelayReason = `High Risk ${params.departmentName} report has remained unacknowledged for ${elapsedHours.toFixed(1)} hours.`;
      communicationGaps.push(
        "Unacknowledged High Risk report exceeds prototype 2-hour escalation review window."
      );
    } else if (
      (params.riskLevel === "High Risk" && elapsedHours >= 0.5) ||
      (params.riskLevel === "Medium Risk" && elapsedHours >= 6) ||
      elapsedHours >= 18
    ) {
      workflowDelayRisk = "Elevated";
      unusualDelayDetected = elapsedHours >= 12;
      predictedDelayReason = `Pending acknowledgement in ${params.departmentName} (${elapsedHours.toFixed(1)}h elapsed since lab upload).`;
      if (elapsedHours >= 12) {
        communicationGaps.push(
          "Extended pending interval detected between laboratory submission and clinician review."
        );
      }
    } else if (params.riskLevel === "High Risk") {
      workflowDelayRisk = "Elevated";
      predictedDelayReason =
        "Newly uploaded High Risk report prioritized to prevent delayed physician review.";
    }
  } else {
    predictedDelayReason = "Physician acknowledgement recorded; no active workflow delay risk.";
  }

  const priorityScoreLabel =
    workflowDelayRisk === "High"
      ? "Immediate Workflow Follow-Up"
      : workflowDelayRisk === "Elevated"
      ? "Elevated Attention"
      : "Standard Queue";

  return {
    modelLabel: "Prototype Demonstration Heuristic (Future Scikit-Learn Delay Model)",
    clinicalUrgency: params.riskLevel,
    workflowDelayRisk,
    priorityScoreLabel,
    predictedDelayReason,
    unusualDelayDetected,
    missingWorkflowEvents,
    communicationGaps,
    disclaimer:
      "Prototype workflow model using sample operational rules. Not clinically validated and does not replace physician judgment.",
  };
}

export function buildWorkflowAlerts(intelligence: WorkflowIntelligence): ExplainableAlert[] {
  const alerts: ExplainableAlert[] = [];

  if (intelligence.workflowDelayRisk !== "Low") {
    alerts.push({
      id: "alert-workflow-delay",
      alertCategory: "Workflow Delay",
      severity: intelligence.workflowDelayRisk === "High" ? "High" : "Moderate",
      whatIdentified: `${intelligence.workflowDelayRisk} workflow delay risk (${intelligence.priorityScoreLabel})`,
      triggerSource: `Elapsed pending state · Clinical urgency: ${intelligence.clinicalUrgency}`,
      whyFlagged: intelligence.predictedDelayReason,
      manualReviewNeeded: intelligence.unusualDelayDetected,
    });
  }

  intelligence.communicationGaps.forEach((gap, i) => {
    alerts.push({
      id: `alert-gap-${i}`,
      alertCategory: "Workflow Delay",
      severity: "Moderate",
      whatIdentified: "Potential laboratory-to-clinician communication gap",
      triggerSource: "Acknowledgement event monitor",
      whyFlagged: gap,
      manualReviewNeeded: true,
    });
  });

  return alerts;
}

import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Info,
  ShieldAlert,
} from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { DocumentViewer } from "../../components/common/DocumentViewer";
import {
  ExtractedTestStatusLabel,
  RiskLevelIndicator,
} from "../../components/common/StatusIndicators";
import { useAuth } from "../../context/AuthContext";
import { dbService, storageService } from "../../services";
import type { ReportCompositeView } from "../../types/domain";

export function DoctorReportDetailPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const { user, modePath } = useAuth();
  const navigate = useNavigate();

  const [record, setRecord] = useState<ReportCompositeView | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acknowledging, setAcknowledging] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!reportId) {
      setLoading(false);
      return;
    }
    try {
      const view = await dbService.getReportViewById(reportId);
      setRecord(view);
      if (view) {
        const url = await storageService.getFilePreviewUrl(view.report.storageRef);
        setPreviewUrl(url);
      }
    } finally {
      setLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleAcknowledge = async () => {
    if (!record || !user || record.acknowledgement || acknowledging) return;
    setAckError(null);
    setAcknowledging(true);
    try {
      await dbService.acknowledgeReport(record.report.id, user);
      await loadReport();
    } catch (err: unknown) {
      setAckError(
        err instanceof Error ? err.message : "Unable to record acknowledgement."
      );
    } finally {
      setAcknowledging(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout pageTitle="Report Review">
        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-8 text-xs text-[#5c6b63] dark:text-[#8b949e]">
          Loading medical report details...
        </div>
      </DashboardLayout>
    );
  }

  if (!record) {
    return (
      <DashboardLayout pageTitle="Report Not Found">
        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-8 max-w-lg">
          <h2 className="text-base font-semibold text-[#14211a] dark:text-[#e4e8ec] mb-2">
            Medical Report Not Found
          </h2>
          <p className="text-xs text-[#47554d] dark:text-[#adb5bd] mb-4">
            The requested report could not be located in the system.
          </p>
          <button
            type="button"
            onClick={() => navigate(modePath("/doctor/reports"))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Assigned Reports
          </button>
        </div>
      </DashboardLayout>
    );
  }

  if (user && record.assignment.doctorId !== user.id) {
    return (
      <DashboardLayout pageTitle="Access Restricted">
        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-8 max-w-lg">
          <div className="flex items-center gap-2 text-[#b91c1c] dark:text-[#d97777] mb-2">
            <ShieldAlert className="w-5 h-5" />
            <h2 className="text-base font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              Access Restricted
            </h2>
          </div>
          <p className="text-xs text-[#47554d] dark:text-[#adb5bd] leading-relaxed mb-4">
            Doctors may only view and acknowledge patient reports assigned directly to
            their account.
          </p>
          <button
            type="button"
            onClick={() => navigate(modePath("/doctor/reports"))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to My Assigned Reports
          </button>
        </div>
      </DashboardLayout>
    );
  }

  const {
    patientRecord,
    report,
    department,
    assignedDoctor,
    aiAnalysis,
    acknowledgement,
  } = record;

  return (
    <DashboardLayout
      pageTitle={`Report Review · ${patientRecord.patientName}`}
      pageSubtitle={`File ${patientRecord.uniqueFileNumber} · ${department.name}`}
    >
      <div className="space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate(modePath("/doctor/reports"))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#185c39] dark:text-[#c9d0d6] bg-white dark:bg-[#20252a] hover:bg-[#f4faf6] dark:hover:bg-[#262c32] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Assigned Reports
          </button>

          {/* Single Doctor Acknowledgement Action */}
          <div className="flex items-center gap-3">
            {acknowledgement ? (
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#bfe2cd] dark:border-[#2f4a3c] rounded-md text-xs font-semibold text-[#15803d] dark:text-[#72b58e]">
                <span className="w-4 h-4 rounded-sm bg-[#15803d] dark:bg-[#276749] text-white flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3 stroke-[2.5]" />
                </span>
                <span>Acknowledged</span>
                <span className="font-mono font-normal text-[#334139] dark:text-[#adb5bd] tabular-nums">
                  · {new Date(acknowledgement.acknowledgedAt).toLocaleString()}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleAcknowledge}
                disabled={acknowledging}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{acknowledging ? "Recording..." : "Acknowledge Report"}</span>
              </button>
            )}
          </div>
        </div>

        {ackError && (
          <div
            role="alert"
            className="p-3 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md"
          >
            {ackError}
          </div>
        )}

        {/* Patient Information Header */}
        <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs pb-4 border-b border-[#edf4ef] dark:border-[#313840]">
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">Patient Name</p>
              <p className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {patientRecord.patientName}
              </p>
            </div>
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">
                Unique File Number
              </p>
              <p className="font-mono font-semibold text-[#14211a] dark:text-[#e4e8ec] tabular-nums">
                {patientRecord.uniqueFileNumber}
              </p>
            </div>
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">
                Assigned Department
              </p>
              <p className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {department.name}
              </p>
            </div>
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">
                Laboratory Risk Level
              </p>
              <RiskLevelIndicator level={report.riskLevel} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs pt-4">
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">
                Laboratory / Reporting Staff
              </p>
              <p className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {report.uploadedByName}
              </p>
              <p className="text-[#5c6b63] dark:text-[#8b949e]">
                {report.laboratoryName}
              </p>
            </div>
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">
                Assigned Doctor
              </p>
              <p className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {assignedDoctor?.fullName ?? user?.fullName}
              </p>
              <p className="text-[#5c6b63] dark:text-[#8b949e] font-mono tabular-nums">
                Uploaded {new Date(report.uploadedAt).toLocaleString()}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">
                Laboratory-Entered Summary
              </p>
              <p className="text-[#14211a] dark:text-[#c9d0d6] leading-relaxed">
                {report.laboratorySummary}
              </p>
            </div>
          </div>
        </section>

        {/* Two-Panel Report Layout: LEFT = Original Document, RIGHT = AI Analysis */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {/* LEFT PANEL: Original Uploaded Medical Report */}
          <section className="xl:col-span-6 flex flex-col">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                Original Uploaded Medical Report
              </h2>
              <span className="text-[11px] text-[#5c6b63] dark:text-[#8b949e]">
                Source Document · Always Accessible
              </span>
            </div>
            <div className="flex-1 min-h-[580px]">
              <DocumentViewer
                fileName={report.fileName}
                fileType={report.fileType}
                previewUrl={previewUrl}
                fileSizeBytes={report.fileSizeBytes}
              />
            </div>
          </section>

          {/* RIGHT PANEL: AI-Generated Report Analysis */}
          <section className="xl:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                AI-Generated Report Analysis
              </h2>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                  aiAnalysis?.engineMode === "groq-ai" ||
                  aiAnalysis?.engineMode === "groq-llama-3.3-70b"
                    ? "text-[#15803d] dark:text-[#72b58e] bg-[#edf7f1] dark:bg-[#1e2b24] border-[#bfe2cd] dark:border-[#2f4a3c]"
                    : aiAnalysis?.engineMode === "ocr-rule-fallback"
                    ? "text-[#946c00] dark:text-[#eab308] bg-[#fefce8] dark:bg-[#2b2718] border-[#fde047] dark:border-[#5e4f1e]"
                    : aiAnalysis?.engineMode === "groq-unavailable" ||
                      aiAnalysis?.engineMode === "manual-review-required"
                    ? "text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border-[#fecaca] dark:border-[#4a2e30]"
                    : "text-[#5c6b63] dark:text-[#8b949e] bg-[#f4faf6] dark:bg-[#262c32] border-[#dce8e0] dark:border-[#313840]"
                }`}
              >
                {aiAnalysis?.engineMode === "groq-ai" ||
                aiAnalysis?.engineMode === "groq-llama-3.3-70b"
                  ? `Live Groq AI (${aiAnalysis.groqModel ?? "llama-3.3-70b-versatile"})`
                  : aiAnalysis?.engineMode === "ocr-rule-fallback"
                  ? "OCR + Rule-Based Fallback (Groq Not Configured)"
                  : aiAnalysis?.engineMode === "groq-unavailable"
                  ? "Groq API Unavailable · Manual Review Required"
                  : aiAnalysis?.engineMode === "manual-review-required"
                  ? "OCR Failed · Manual Review Required"
                  : "Pre-loaded Demonstration Record"}
              </span>
            </div>

            {/* Error Notice when OCR fails or Groq API is unavailable */}
            {aiAnalysis?.extractionError && (
              <div
                role="alert"
                className="p-3.5 bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-lg flex items-start gap-2.5 text-xs text-[#b91c1c] dark:text-[#df8e8e]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {aiAnalysis.engineMode === "groq-unavailable"
                      ? "Groq API Unavailable — Manual Review Required"
                      : "OCR Extraction Failed — Manual Review Required"}
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    {aiAnalysis.extractionError}
                  </p>
                </div>
              </div>
            )}

            {/* Clear Fallback Distinction Notice when GROQ_API_KEY is not configured */}
            {aiAnalysis?.engineMode === "ocr-rule-fallback" && (
              <div className="p-3.5 bg-[#fefce8] dark:bg-[#2b2718] border border-[#fde047] dark:border-[#5e4f1e] rounded-lg flex items-start gap-2.5 text-xs text-[#856404] dark:text-[#e5c158]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#eab308]" />
                <p className="leading-relaxed">
                  <span className="font-semibold">
                    Basic OCR + Rule-Based Fallback Mode:
                  </span>{" "}
                  This report was processed with local server OCR and deterministic table
                  rules because <span className="font-mono">GROQ_API_KEY</span> is not
                  configured on the backend. It is distinct from live Groq AI analysis.
                </p>
              </div>
            )}

            {/* Clinical Workflow Disclaimer */}
            <div className="p-3.5 bg-[#f4faf6] dark:bg-[#1e2b24] border border-[#cfe0d6] dark:border-[#2f4a3c] rounded-lg flex items-start gap-2.5 text-xs text-[#334139] dark:text-[#adb5bd]">
              <Info className="w-4 h-4 text-[#1e7347] dark:text-[#89bfa0] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <span className="font-semibold text-[#15492f] dark:text-[#89bfa0]">
                  Clinical Decision Support Notice:
                </span>{" "}
                AI extraction assists review speed and highlights out-of-range markers.
                It is not an autonomous diagnostic system; verify against the original
                document on the left.
              </p>
            </div>

            {/* 1. AI-Generated Summary */}
            <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#15492f] dark:text-[#89bfa0]">
                  {aiAnalysis?.engineMode === "ocr-rule-fallback"
                    ? "Rule-Based Fallback Summary"
                    : "AI-Generated Summary"}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {aiAnalysis?.reportCategory && (
                    <span className="text-[11px] font-medium text-[#15492f] dark:text-[#89bfa0] bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#cfe0d6] dark:border-[#2f4a3c] px-2 py-0.5 rounded">
                      {aiAnalysis.reportCategory}
                    </span>
                  )}
                  {aiAnalysis?.ocrMethod && (
                    <span className="text-[11px] font-mono text-[#5c6b63] dark:text-[#8b949e]">
                      OCR: {aiAnalysis.ocrMethod}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#14211a] dark:text-[#c9d0d6] leading-relaxed">
                {aiAnalysis?.aiSummary ?? "No AI summary available."}
              </p>
              {aiAnalysis?.clinicalContext && (
                <div className="pt-2 border-t border-[#edf4ef] dark:border-[#313840] text-[11px] text-[#334139] dark:text-[#c9d0d6] leading-relaxed">
                  <span className="font-semibold text-[#15492f] dark:text-[#89bfa0]">
                    Clinical Context (Non-Diagnostic):
                  </span>{" "}
                  {aiAnalysis.clinicalContext}
                </div>
              )}
              {aiAnalysis?.riskObservations && aiAnalysis.riskObservations.length > 0 && (
                <div className="pt-2 border-t border-[#edf4ef] dark:border-[#313840] text-[11px] text-[#334139] dark:text-[#c9d0d6]">
                  <p className="font-semibold text-[#946c00] dark:text-[#eab308] mb-1">
                    Risk-Related Observations
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 leading-relaxed">
                    {aiAnalysis.riskObservations.map((obs, idx) => (
                      <li key={idx}>{obs}</li>
                    ))}
                  </ul>
                </div>
              )}
              {aiAnalysis?.relevantReportText && (
                <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] pt-2 border-t border-[#edf4ef] dark:border-[#313840]">
                  <span className="font-semibold text-[#47554d] dark:text-[#c9d0d6]">
                    Extracted OCR Context:
                  </span>{" "}
                  {aiAnalysis.relevantReportText}
                </p>
              )}
            </div>

            {/* 2. Extracted Test Results Table */}
            <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                  Extracted Test Results
                </h3>
                <span className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] tabular-nums">
                  {aiAnalysis?.extractedTests.length ?? 0} analyte(s)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#e8f0eb] dark:border-[#313840] bg-[#fafdfb] dark:bg-[#1c2126] text-[#47554d] dark:text-[#c9d0d6] font-semibold">
                      <th className="py-2.5 px-3">Test Name</th>
                      <th className="py-2.5 px-3">Measured Value</th>
                      <th className="py-2.5 px-3">Unit</th>
                      <th className="py-2.5 px-3">Reference Range</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf4ef] dark:divide-[#2a3037]">
                    {(aiAnalysis?.extractedTests ?? []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-5 px-3 text-center text-[#5c6b63] dark:text-[#8b949e]"
                        >
                          Manual Review Required — no structured test rows could be
                          extracted from the uploaded document.
                        </td>
                      </tr>
                    ) : (
                      aiAnalysis!.extractedTests.map((test, idx) => (
                        <tr
                          key={`${test.testName}-${idx}`}
                          className="hover:bg-[#fafdfb] dark:hover:bg-[#262c32]"
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-[#14211a] dark:text-[#e4e8ec]">
                              {test.testName}
                            </div>
                            {test.flagExplanation && test.status !== "Normal" && (
                              <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] mt-0.5 leading-snug">
                                {test.flagExplanation}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                            {test.measuredValue}
                          </td>
                          <td className="py-2.5 px-3 text-[#47554d] dark:text-[#adb5bd]">
                            {test.unit}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#5c6b63] dark:text-[#8b949e]">
                            {test.referenceRange}
                          </td>
                          <td className="py-2.5 px-3">
                            <ExtractedTestStatusLabel status={test.status} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. Explainable Alerts & Flag Explanations */}
            <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840]">
                <h3 className="text-xs font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                  Explainable Findings & Configured Critical-Value Alerts
                </h3>
              </div>
              <div className="divide-y divide-[#edf4ef] dark:divide-[#2a3037]">
                {!aiAnalysis || aiAnalysis.explainableAlerts.length === 0 ? (
                  <div className="p-4 text-xs text-[#15803d] dark:text-[#72b58e] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      No abnormal values, critical thresholds, or workflow alerts were
                      triggered.
                    </span>
                  </div>
                ) : (
                  aiAnalysis.explainableAlerts.map((alert) => (
                    <div key={alert.id} className="p-4 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`font-semibold inline-flex items-center gap-1.5 ${
                            alert.severity === "High"
                              ? "text-[#b91c1c] dark:text-[#d97777]"
                              : "text-[#946c00] dark:text-[#eab308]"
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {alert.whatIdentified}
                        </span>
                        <span className="text-[11px] font-medium text-[#5c6b63] dark:text-[#8b949e]">
                          {alert.alertCategory} ·{" "}
                          {alert.manualReviewNeeded
                            ? "Manual Review Needed"
                            : "Standard Review"}
                        </span>
                      </div>
                      <p className="text-[#47554d] dark:text-[#adb5bd]">
                        <span className="font-medium text-[#14211a] dark:text-[#e4e8ec]">
                          Trigger:
                        </span>{" "}
                        {alert.triggerSource}
                      </p>
                      <p className="text-[#47554d] dark:text-[#adb5bd]">
                        <span className="font-medium text-[#14211a] dark:text-[#e4e8ec]">
                          Rationale:
                        </span>{" "}
                        {alert.whyFlagged}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 4. Extraction Limitations / Uncertainties */}
            {aiAnalysis && aiAnalysis.extractionLimitations.length > 0 && (
              <div className="p-4 bg-[#fefce8] dark:bg-[#2b2718] border border-[#fde047] dark:border-[#5e4f1e] rounded-lg text-xs text-[#856404] dark:text-[#e5c158]">
                <div className="flex items-center gap-1.5 font-semibold mb-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Extraction Limitations & Manual Review Notes</span>
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  {aiAnalysis.extractionLimitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 5. Workflow Intelligence */}
            {aiAnalysis && (
              <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-4 text-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#edf4ef] dark:border-[#313840]">
                  <h3 className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                    Workflow Intelligence
                  </h3>
                  <span className="text-[11px] text-[#5c6b63] dark:text-[#8b949e]">
                    {aiAnalysis.workflowIntelligence.modelLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 bg-[#fafdfb] dark:bg-[#1c2126] border border-[#e8f0eb] dark:border-[#313840] rounded-md">
                    <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] mb-1">
                      Clinical Urgency (Lab Risk)
                    </p>
                    <RiskLevelIndicator
                      level={aiAnalysis.workflowIntelligence.clinicalUrgency}
                    />
                  </div>
                  <div className="p-3 bg-[#fafdfb] dark:bg-[#1c2126] border border-[#e8f0eb] dark:border-[#313840] rounded-md">
                    <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] mb-1">
                      Workflow Delay Risk
                    </p>
                    <p className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                      {aiAnalysis.workflowIntelligence.workflowDelayRisk} ·{" "}
                      <span className="font-normal text-[#47554d] dark:text-[#adb5bd]">
                        {aiAnalysis.workflowIntelligence.priorityScoreLabel}
                      </span>
                    </p>
                  </div>
                </div>

                <p className="text-[#47554d] dark:text-[#adb5bd] leading-relaxed">
                  {aiAnalysis.workflowIntelligence.predictedDelayReason}
                </p>
                <p className="text-[11px] text-[#64746b] dark:text-[#8b949e]">
                  {aiAnalysis.workflowIntelligence.disclaimer}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}

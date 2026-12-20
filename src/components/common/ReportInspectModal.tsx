import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X, AlertCircle, Pencil, Trash2, ExternalLink } from "lucide-react";
import { storageService } from "../../services";
import type { ReportCompositeView } from "../../types/domain";
import { DocumentViewer } from "./DocumentViewer";
import {
  AcknowledgementStatusCell,
  ExtractedTestStatusLabel,
  RiskLevelIndicator,
} from "./StatusIndicators";

interface ReportInspectModalProps {
  record: ReportCompositeView | null;
  onClose: () => void;
  canEdit?: boolean;
  onEdit?: (record: ReportCompositeView) => void;
  canDelete?: boolean;
  onDelete?: (record: ReportCompositeView) => void;
  detailPath?: string;
}

export function ReportInspectModal({
  record,
  onClose,
  canEdit = false,
  onEdit,
  canDelete = false,
  onDelete,
  detailPath,
}: ReportInspectModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!record) {
      setPreviewUrl(null);
      return;
    }
    void storageService
      .getFilePreviewUrl(record.report.storageRef)
      .then(setPreviewUrl);
  }, [record]);

  if (!record) return null;

  const { patientRecord, report, department, assignedDoctor, aiAnalysis, acknowledgement } =
    record;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Medical Report Inspection"
    >
      <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-bold text-[#14211a] dark:text-[#e4e8ec]">
                {patientRecord.patientName}
              </h2>
              <span className="text-xs font-mono text-[#47554d] dark:text-[#adb5bd] tabular-nums">
                File: {patientRecord.uniqueFileNumber}
              </span>
              <RiskLevelIndicator level={report.riskLevel} />
            </div>
            <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] mt-0.5">
              {department.name} · Assigned to {assignedDoctor?.fullName ?? "Unassigned"} ·
              Uploaded {new Date(report.uploadedAt).toLocaleString()}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {detailPath && (
              <Link
                to={detailPath}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#185c39] dark:text-[#c9d0d6] bg-white dark:bg-[#181c20] hover:bg-[#edf7f1] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Report Details</span>
              </Link>
            )}
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(record)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#dcf2e4] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}
            {canDelete && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(record)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] hover:bg-[#fee2e2] dark:hover:bg-[#382627] border border-[#fecaca] dark:border-[#4a2e30] rounded-md transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Report</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] hover:bg-white dark:hover:bg-[#20252a] rounded-md border border-transparent hover:border-[#dce8e0] dark:hover:border-[#39414a]"
              aria-label="Close report inspection"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#fafdfb] dark:bg-[#1c2126] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-4 text-xs">
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-1">
                Laboratory Summary
              </p>
              <p className="text-[#14211a] dark:text-[#dfe4e8] leading-relaxed">
                {report.laboratorySummary}
              </p>
            </div>
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-1">Reporting Staff</p>
              <p className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {report.uploadedByName}
              </p>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mt-0.5">
                {report.laboratoryName}
              </p>
            </div>
            <div>
              <p className="text-[#5c6b63] dark:text-[#8b949e] mb-1">
                Doctor Acknowledgement
              </p>
              <AcknowledgementStatusCell acknowledgement={acknowledgement} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-6 min-h-[460px]">
              <DocumentViewer
                fileName={report.fileName}
                fileType={report.fileType}
                previewUrl={previewUrl}
                fileSizeBytes={report.fileSizeBytes}
              />
            </div>

            <div className="lg:col-span-6 space-y-4">
              {aiAnalysis?.extractionError && (
                <div
                  role="alert"
                  className="p-3 bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-lg text-xs text-[#b91c1c] dark:text-[#df8e8e] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{aiAnalysis.extractionError}</span>
                </div>
              )}

              <div className="bg-white dark:bg-[#1c2126] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h3 className="text-xs font-semibold text-[#15492f] dark:text-[#89bfa0]">
                    {aiAnalysis?.engineMode === "ocr-rule-fallback"
                      ? "Rule-Based Fallback Summary"
                      : "AI-Generated Summary"}
                  </h3>
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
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
                      ? `Live Groq AI (${aiAnalysis.groqModel ?? "Groq"})`
                      : aiAnalysis?.engineMode === "ocr-rule-fallback"
                      ? "OCR + Rule Fallback"
                      : aiAnalysis?.engineMode === "groq-unavailable"
                      ? "Groq Unavailable"
                      : aiAnalysis?.engineMode === "manual-review-required"
                      ? "Manual Review Required"
                      : "Demo Record"}
                  </span>
                </div>
                <p className="text-xs text-[#334139] dark:text-[#c9d0d6] leading-relaxed">
                  {aiAnalysis?.aiSummary ?? "No AI analysis recorded."}
                </p>
                {aiAnalysis?.reportCategory && (
                  <p className="text-[11px] text-[#15492f] dark:text-[#89bfa0] mt-2">
                    <span className="font-semibold">Detected Panel:</span> {aiAnalysis.reportCategory}
                  </p>
                )}
                {aiAnalysis?.clinicalContext && (
                  <p className="text-[11px] text-[#47554d] dark:text-[#c9d0d6] mt-1.5 leading-relaxed">
                    <span className="font-semibold text-[#15492f] dark:text-[#89bfa0]">
                      Clinical Context:
                    </span>{" "}
                    {aiAnalysis.clinicalContext}
                  </p>
                )}
                {aiAnalysis?.riskObservations && aiAnalysis.riskObservations.length > 0 && (
                  <div className="mt-2 text-[11px] text-[#47554d] dark:text-[#c9d0d6]">
                    <p className="font-semibold text-[#946c00] dark:text-[#eab308] mb-0.5">
                      Risk-Related Observations
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {aiAnalysis.riskObservations.map((obs, idx) => (
                        <li key={idx}>{obs}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#1c2126] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840]">
                  <h3 className="text-xs font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                    Extracted Laboratory Test Results
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#e8f0eb] dark:border-[#313840] text-[#5c6b63] dark:text-[#8b949e]">
                        <th className="py-2 px-3">Test</th>
                        <th className="py-2 px-3">Value</th>
                        <th className="py-2 px-3">Reference</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f5f2] dark:divide-[#2a3037]">
                      {(aiAnalysis?.extractedTests ?? []).map((t, i) => (
                        <tr key={`${t.testName}-${i}`}>
                          <td className="py-2 px-3">
                            <div className="font-medium text-[#14211a] dark:text-[#e4e8ec]">
                              {t.testName}
                            </div>
                            {t.flagExplanation && t.status !== "Normal" && (
                              <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] mt-0.5 leading-snug">
                                {t.flagExplanation}
                              </p>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-[#14211a] dark:text-[#dfe4e8]">
                            {t.measuredValue} {t.unit !== "Not specified" ? t.unit : ""}
                          </td>
                          <td className="py-2 px-3 font-mono text-[#5c6b63] dark:text-[#8b949e]">
                            {t.referenceRange}
                          </td>
                          <td className="py-2 px-3">
                            <ExtractedTestStatusLabel status={t.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {aiAnalysis && aiAnalysis.extractionLimitations.length > 0 && (
                <div className="p-3.5 bg-[#fefce8] dark:bg-[#2b2718] border border-[#fde047] dark:border-[#5e4f1e] rounded-lg text-xs text-[#856404] dark:text-[#e5c158]">
                  <div className="flex items-center gap-1.5 font-semibold mb-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Extraction Limitations</span>
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {aiAnalysis.extractionLimitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

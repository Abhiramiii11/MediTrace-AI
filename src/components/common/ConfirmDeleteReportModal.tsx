import React, { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import type { ReportCompositeView } from "../../types/domain";

interface ConfirmDeleteReportModalProps {
  record: ReportCompositeView | null;
  onCancel: () => void;
  onConfirm: (record: ReportCompositeView) => Promise<void>;
}

export function ConfirmDeleteReportModal({
  record,
  onCancel,
  onConfirm,
}: ConfirmDeleteReportModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!record) return null;

  const handleConfirm = async () => {
    setError(null);
    setDeleting(true);
    try {
      await onConfirm(record);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete report. Please verify your permissions."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-report-dialog-title"
    >
      <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 bg-[#fef2f2] dark:bg-[#2b1e1f] border-b border-[#fecaca] dark:border-[#4a2e30] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[#b91c1c] dark:text-[#df8e8e]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h3
              id="delete-report-dialog-title"
              className="text-sm font-semibold"
            >
              Confirm Report Deletion
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="p-1 text-[#5c6b63] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] disabled:opacity-50"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm font-medium text-[#14211a] dark:text-[#e4e8ec] leading-relaxed">
            Are you sure you want to permanently delete this report?
          </p>

          <div className="p-3 bg-[#f8fbf9] dark:bg-[#181c20] border border-[#dce8e0] dark:border-[#313840] rounded-md text-xs space-y-1">
            <p className="text-[#14211a] dark:text-[#e4e8ec]">
              <span className="text-[#5c6b63] dark:text-[#8b949e]">Patient: </span>
              <span className="font-semibold">{record.patientRecord.patientName}</span>
            </p>
            <p className="text-[#14211a] dark:text-[#dfe4e8] font-mono">
              <span className="font-sans text-[#5c6b63] dark:text-[#8b949e]">
                File No:{" "}
              </span>
              {record.patientRecord.uniqueFileNumber}
            </p>
            <p className="text-[#47554d] dark:text-[#adb5bd] truncate">
              <span className="text-[#5c6b63] dark:text-[#8b949e]">Document: </span>
              {record.report.fileName}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={deleting}
              className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#c9d0d6] bg-white dark:bg-[#181c20] hover:bg-[#f4faf6] dark:hover:bg-[#262c32] border border-[#cbd9d0] dark:border-[#39414a] rounded-md transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] disabled:opacity-60 rounded-md transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? "Deleting..." : "Delete Report"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

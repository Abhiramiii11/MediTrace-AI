import React, { useState } from "react";
import { FileText, ZoomIn, ZoomOut, RotateCcw, Download } from "lucide-react";

interface DocumentViewerProps {
  fileName: string;
  fileType: "application/pdf" | "image/png" | "image/jpeg";
  previewUrl: string | null;
  fileSizeBytes?: number;
}

function formatFileSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentViewer({
  fileName,
  fileType,
  previewUrl,
  fileSizeBytes,
}: DocumentViewerProps) {
  const [zoom, setZoom] = useState(100);

  const isPdf = fileType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840]">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-[#1e7347] dark:text-[#72b58e] shrink-0" />
          <span className="text-xs font-semibold text-[#14211a] dark:text-[#e4e8ec] truncate">
            {fileName}
          </span>
          {fileSizeBytes ? (
            <span className="text-[11px] font-mono text-[#64746b] dark:text-[#8b949e] tabular-nums shrink-0">
              · {formatFileSize(fileSizeBytes)}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isPdf && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(60, z - 20))}
                className="p-1.5 text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] hover:bg-white dark:hover:bg-[#20252a] rounded border border-transparent hover:border-[#dce8e0] dark:hover:border-[#39414a] transition-colors"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono text-[#47554d] dark:text-[#adb5bd] tabular-nums px-1.5">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(200, z + 20))}
                className="p-1.5 text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] hover:bg-white dark:hover:bg-[#20252a] rounded border border-transparent hover:border-[#dce8e0] dark:hover:border-[#39414a] transition-colors"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                className="p-1.5 text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] hover:bg-white dark:hover:bg-[#20252a] rounded border border-transparent hover:border-[#dce8e0] dark:hover:border-[#39414a] transition-colors"
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {previewUrl && (
            <a
              href={previewUrl}
              download={fileName}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#185c39] dark:text-[#c9d0d6] bg-white dark:bg-[#20252a] border border-[#cfe0d6] dark:border-[#39414a] hover:bg-[#edf7f1] dark:hover:bg-[#2f363e] rounded transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 bg-[#f8fbf9] dark:bg-[#191d22] overflow-auto p-4 min-h-[460px] flex items-start justify-center">
        {!previewUrl ? (
          <div className="self-center text-center max-w-sm p-6 bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg">
            <FileText className="w-8 h-8 text-[#8ecba8] dark:text-[#72b58e] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec] mb-1">
              Document Preview Unavailable
            </p>
            <p className="text-xs text-[#47554d] dark:text-[#adb5bd]">
              The stored binary file could not be loaded from browser prototype storage.
            </p>
          </div>
        ) : isPdf ? (
          <object
            data={previewUrl}
            type="application/pdf"
            className="w-full h-[640px] bg-white border border-[#dce8e0] dark:border-[#313840] rounded"
          >
            <iframe
              src={previewUrl}
              title={fileName}
              className="w-full h-[640px] bg-white border border-[#dce8e0] dark:border-[#313840] rounded"
            />
          </object>
        ) : (
          <div className="w-full overflow-auto flex justify-center">
            <img
              src={previewUrl}
              alt={`Original medical report: ${fileName}`}
              referrerPolicy="no-referrer"
              style={{ width: `${zoom}%`, maxWidth: "none" }}
              className="border border-[#dce8e0] dark:border-[#313840] bg-white rounded object-contain"
            />
          </div>
        )}
      </div>
    </div>
  );
}

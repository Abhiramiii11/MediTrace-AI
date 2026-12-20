import type { IStorageService, StoredFileResult } from "./interfaces";
import { apiFetch, getApiPrefix } from "./apiClient";

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
]);

const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB server ceiling

function normalizeMime(rawMime: string): "application/pdf" | "image/png" | "image/jpeg" {
  const lower = (rawMime || "").toLowerCase();
  if (lower === "application/pdf") return "application/pdf";
  if (lower === "image/png") return "image/png";
  return "image/jpeg";
}

function readFileAsDataUrl(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(70, Math.round((ev.loaded / ev.total) * 70)));
      }
    };
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Unable to read selected file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file data."));
    reader.readAsDataURL(file);
  });
}

/**
 * Server-backed private file storage service.
 * Files live inside server-confined storage (/uploads/prod for Real Staff Mode)
 * or isolated in-memory sandbox storage (/api/demo for Public Demo Mode).
 */
export class BackendFileStorageService implements IStorageService {
  private lastKnownUsage = { usedBytes: 0, estimatedLimitBytes: 500 * 1024 * 1024 };

  validateFile(file: File): { valid: boolean; error?: string } {
    if (!ALLOWED_TYPES.has(file.type)) {
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (ext !== "pdf" && ext !== "png" && ext !== "jpg" && ext !== "jpeg") {
        return {
          valid: false,
          error: "Unsupported file format. Please upload a PDF, PNG, or JPG/JPEG report.",
        };
      }
    }
    if (file.size === 0) {
      return { valid: false, error: "Selected file appears to be empty." };
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: "File exceeds the maximum upload limit (8 MB). Please upload a smaller scan.",
      };
    }
    return { valid: true };
  }

  async uploadReportFile(
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<StoredFileResult> {
    const validation = this.validateFile(file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    onProgress?.(10);
    const dataUrl = await readFileAsDataUrl(file, onProgress);
    const ext = file.name.split(".").pop()?.toLowerCase();
    const inferredMime =
      file.type ||
      (ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : "image/jpeg");
    const mimeType = normalizeMime(inferredMime);

    onProgress?.(80);
    const res = await apiFetch(`${getApiPrefix()}/files`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dataUrl,
        fileName: file.name,
        mimeType,
      }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      file?: {
        storageRef: string;
        fileName: string;
        fileType: "application/pdf" | "image/png" | "image/jpeg";
        fileSizeBytes: number;
      };
      error?: string;
    };

    if (!res.ok || !payload.file) {
      throw new Error(payload.error || "Failed to upload file to server.");
    }

    onProgress?.(100);
    return {
      storageRef: payload.file.storageRef,
      fileName: payload.file.fileName,
      fileType: payload.file.fileType,
      fileSizeBytes: payload.file.fileSizeBytes,
      previewUrl: dataUrl,
    };
  }

  async getFilePreviewUrl(storageRef: string): Promise<string | null> {
    if (!storageRef) return null;
    try {
      const res = await apiFetch(
        `${getApiPrefix()}/files/${encodeURIComponent(storageRef)}`
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { dataUrl?: string };
      return typeof data.dataUrl === "string" ? data.dataUrl : null;
    } catch {
      return null;
    }
  }

  async deleteReportFile(storageRef: string): Promise<void> {
    if (!storageRef) return;
    await apiFetch(`${getApiPrefix()}/files/${encodeURIComponent(storageRef)}`, {
      method: "DELETE",
    }).catch(() => undefined);
  }

  getStorageUsageSummary(): { usedBytes: number; estimatedLimitBytes: number } {
    return this.lastKnownUsage;
  }
}

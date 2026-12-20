import { execFile } from "child_process";
import fs from "fs";
import Groq from "groq-sdk";
import { Jimp, JimpMime } from "jimp";
import { createRequire } from "module";
import os from "os";
import path from "path";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";
import { pathToFileURL } from "url";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

const PDFJS_ROOT = path.dirname(require.resolve("pdfjs-dist/package.json"));
const PDFJS_CMAP_URL = pathToFileURL(path.join(PDFJS_ROOT, "cmaps") + path.sep).href;
const PDFJS_STANDARD_FONTS_URL = pathToFileURL(
  path.join(PDFJS_ROOT, "standard_fonts") + path.sep
).href;

// Configure pdf.js worker path for Node ESM runtime
pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
  require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")
).href;

const PREFERRED_GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "openai/gpt-oss-120b",
  "qwen/qwen3-32b",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
  "gemma2-9b-it",
];

let cachedGroqModels: { models: string[]; fetchedAt: number } | null = null;

export type OcrMethod =
  | "pdf-text-extraction"
  | "pdf-tesseract-ocr"
  | "tesseract-image-ocr"
  | "failed";

export interface OcrExtractionResult {
  text: string;
  ocrMethod: OcrMethod;
  pageCount: number;
  error?: string;
}

export interface StructuredTestOutput {
  testName: string;
  measuredValue: string;
  unit: string;
  referenceRange: string;
  status: "Normal" | "Abnormal" | "Critical" | "Unable to Extract";
  flagExplanation: string;
}

export interface ReportAnalysisPayload {
  extractedTests: StructuredTestOutput[];
  relevantReportText: string;
  aiSummary: string;
  extractionLimitations: string[];
  reportCategory?: string;
  clinicalContext?: string;
  riskObservations?: string[];
  modelUsed?: string;
}

export function isGroqConfigured(): boolean {
  const key = (process.env.GROQ_API_KEY ?? "").trim();
  return Boolean(key && key !== "MY_GROQ_API_KEY" && key !== "your_groq_api_key_here");
}

function getGroqClient(): Groq | null {
  if (!isGroqConfigured()) return null;
  return new Groq({
    apiKey: process.env.GROQ_API_KEY!.trim(),
    timeout: 35000,
    maxRetries: 1,
  });
}

function isSuitableTextModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return !(
    lower.includes("whisper") ||
    lower.includes("tts") ||
    lower.includes("orpheus") ||
    lower.includes("guard") ||
    lower.includes("safeguard") ||
    lower.includes("embed")
  );
}

export async function getCandidateGroqModels(forceRefresh = false): Promise<string[]> {
  if (
    !forceRefresh &&
    cachedGroqModels &&
    Date.now() - cachedGroqModels.fetchedAt < 5 * 60 * 1000
  ) {
    return cachedGroqModels.models;
  }

  const groq = getGroqClient();
  if (!groq) {
    return [...PREFERRED_GROQ_MODELS];
  }

  try {
    const list = await groq.models.list();
    const availableIds = (list.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === "string" && isSuitableTextModel(id));

    if (availableIds.length > 0) {
      const ordered: string[] = [];
      for (const preferred of PREFERRED_GROQ_MODELS) {
        if (availableIds.includes(preferred)) {
          ordered.push(preferred);
        }
      }
      for (const id of availableIds) {
        if (!ordered.includes(id)) {
          ordered.push(id);
        }
      }
      cachedGroqModels = { models: ordered, fetchedAt: Date.now() };
      return ordered;
    }
  } catch (err: unknown) {
    console.error(
      "[MediTrace Groq] Failed to query available Groq models:",
      err instanceof Error ? err.message : err
    );
  }

  return [...PREFERRED_GROQ_MODELS];
}

function countAlphanumeric(text: string): number {
  return (text.match(/[a-zA-Z0-9]/g) ?? []).length;
}

function hasValidPdfSignature(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 1024).indexOf("%PDF-") !== -1;
}

/**
 * Normalizes PNG/JPEG images onto a solid white background (preventing transparent PNGs from turning black),
 * converts to grayscale with mild contrast enhancement, and upscales low-resolution scans for sharper Tesseract OCR.
 */
async function preprocessImageForOcr(buffer: Buffer): Promise<Buffer> {
  const img = await Jimp.fromBuffer(buffer);

  // Downscale very large smartphone/scanner images to avoid Tesseract memory/timeout issues
  const MAX_WIDTH = 2400;
  const MAX_HEIGHT = 3200;
  if (img.width > MAX_WIDTH || img.height > MAX_HEIGHT) {
    const scaleRatio = Math.min(MAX_WIDTH / img.width, MAX_HEIGHT / img.height);
    img.scale(scaleRatio);
  }

  // Composite onto solid white canvas to eliminate alpha-channel black-background issues
  const whiteCanvas = new Jimp({
    width: img.width,
    height: img.height,
    color: 0xffffffff,
  });
  whiteCanvas.composite(img, 0, 0);
  whiteCanvas.greyscale().contrast(0.2);

  if (whiteCanvas.width > 0 && whiteCanvas.width < 1200) {
    const factor = Math.min(3, Math.ceil(1600 / whiteCanvas.width));
    if (factor > 1) {
      whiteCanvas.scale(factor);
    }
  }

  return whiteCanvas.getBuffer(JimpMime.png);
}

async function runTesseractOnBuffers(buffers: Buffer[]): Promise<string> {
  let workerError: string | null = null;
  const worker = await createWorker("eng", 1, {
    cachePath: os.tmpdir(),
    logger: () => {},
    errorHandler: (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      workerError = msg;
      console.error("[MediTrace OCR] Tesseract worker error:", msg);
    },
  });

  try {
    const pageTexts: string[] = [];
    for (let i = 0; i < buffers.length; i++) {
      const prepared = await preprocessImageForOcr(buffers[i]);
      const {
        data: { text },
      } = await worker.recognize(prepared);
      const cleaned = (text ?? "").trim();
      if (cleaned) {
        pageTexts.push(
          buffers.length > 1 ? `--- Page ${i + 1} ---\n${cleaned}` : cleaned
        );
      }
    }
    if (pageTexts.length === 0 && workerError) {
      throw new Error(workerError);
    }
    return pageTexts.join("\n\n").trim();
  } finally {
    await worker.terminate();
  }
}

interface TextItemWithCoords {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function extractPdfEmbeddedText(
  buffer: Buffer
): Promise<{
  text: string;
  pageCount: number;
  pageTexts: Map<number, string>;
  sparsePages: number[];
}> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: PDFJS_CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: PDFJS_STANDARD_FONTS_URL,
    useSystemFonts: true,
    verbosity: 0,
  });

  try {
    const doc = await loadingTask.promise;
    const totalPages = doc.numPages;
    const maxPages = Math.min(totalPages, 20);
    const pageTexts = new Map<number, string>();
    const sparsePages: number[] = [];

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();

      const items: TextItemWithCoords[] = [];
      for (const rawItem of content.items) {
        if ("str" in rawItem && typeof rawItem.str === "string" && rawItem.str.trim()) {
          const transform = Array.isArray(rawItem.transform) ? rawItem.transform : [];
          const x = typeof transform[4] === "number" ? transform[4] : 0;
          const y = typeof transform[5] === "number" ? transform[5] : 0;
          const scaleX = typeof transform[0] === "number" ? Math.abs(transform[0]) : 9;
          const scaleY = typeof transform[3] === "number" ? Math.abs(transform[3]) : scaleX;
          const height =
            "height" in rawItem && typeof rawItem.height === "number" && rawItem.height > 0
              ? rawItem.height
              : Math.max(6, scaleY || 9);
          const estimatedWidth = rawItem.str.length * Math.max(3.5, scaleX * 0.52);
          const width =
            "width" in rawItem && typeof rawItem.width === "number" && rawItem.width > 0
              ? rawItem.width
              : estimatedWidth;
          items.push({ str: rawItem.str, x, y, width, height });
        }
      }

      // Group text items into horizontal lines using adaptive vertical tolerance
      items.sort((a, b) => {
        const tol = Math.min(5, Math.max(2.5, Math.min(a.height, b.height) * 0.45));
        if (Math.abs(b.y - a.y) > tol) return b.y - a.y;
        return a.x - b.x;
      });

      const lines: Array<{ y: number; height: number; parts: TextItemWithCoords[] }> = [];
      for (const item of items) {
        const existingLine = lines.find((line) => {
          const tol = Math.min(5, Math.max(2.5, Math.min(line.height, item.height) * 0.45));
          return Math.abs(line.y - item.y) <= tol;
        });
        if (existingLine) {
          existingLine.parts.push(item);
        } else {
          lines.push({ y: item.y, height: item.height, parts: [item] });
        }
      }

      lines.sort((a, b) => b.y - a.y);

      const pageLines = lines.map((line) => {
        line.parts.sort((a, b) => a.x - b.x);
        let lineText = "";
        let prevXEnd = -Infinity;
        for (const part of line.parts) {
          const gap = part.x - prevXEnd;
          if (lineText) {
            if (gap > Math.max(12, part.height * 1.15)) {
              lineText += "  |  ";
            } else if (gap > Math.max(1.8, part.height * 0.16) && !lineText.endsWith(" ")) {
              lineText += " ";
            } else if (!lineText.endsWith(" ") && !part.str.startsWith(" ")) {
              // Avoid gluing distinct cells that barely touch
              if (gap >= -0.5 && /\S$/.test(lineText) && /^[A-Za-z0-9(<>]/.test(part.str)) {
                lineText += " ";
              }
            }
          }
          lineText += part.str.trim();
          prevXEnd = part.x + part.width;
        }
        return lineText.trim();
      });

      const pageJoined = pageLines.filter(Boolean).join("\n");
      if (countAlphanumeric(pageJoined) < 20) {
        sparsePages.push(pageNum);
      }
      if (pageJoined) {
        pageTexts.set(pageNum, pageJoined);
      }
    }

    const pages: string[] = [];
    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const content = pageTexts.get(pageNum);
      if (content) {
        pages.push(totalPages > 1 ? `--- Page ${pageNum} ---\n${content}` : content);
      }
    }

    return {
      text: pages.join("\n\n").trim(),
      pageCount: totalPages,
      pageTexts,
      sparsePages,
    };
  } finally {
    await loadingTask.destroy();
  }
}

async function rasterizePdfAndRunOcr(
  buffer: Buffer,
  pageRange?: { firstPage: number; lastPage: number }
): Promise<{ text: string; pageCount: number; pageTexts: Map<number, string> }> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "meditrace-pdf-"));
  const pdfPath = path.join(tempDir, "report.pdf");

  try {
    fs.writeFileSync(pdfPath, buffer);
    const outPattern = path.join(tempDir, "page-%d.png");

    // Provide a Fontmap for environments where Ghostscript URW Type1 fonts are stripped
    const dejavuDir = "/usr/share/fonts/truetype/dejavu";
    const sans = path.join(dejavuDir, "DejaVuSans.ttf");
    const sansBold = path.join(dejavuDir, "DejaVuSans-Bold.ttf");
    const serif = path.join(dejavuDir, "DejaVuSerif.ttf");
    const serifBold = path.join(dejavuDir, "DejaVuSerif-Bold.ttf");
    const mono = path.join(dejavuDir, "DejaVuSansMono.ttf");
    const monoBold = path.join(dejavuDir, "DejaVuSansMono-Bold.ttf");

    const fontMapLines: string[] = [];
    if (fs.existsSync(sans)) {
      const boldFont = fs.existsSync(sansBold) ? sansBold : sans;
      fontMapLines.push(
        `/Helvetica (${sans}) ;`,
        `/Helvetica-Bold (${boldFont}) ;`,
        `/Helvetica-Oblique (${sans}) ;`,
        `/Helvetica-BoldOblique (${boldFont}) ;`,
        `/NimbusSans-Regular (${sans}) ;`,
        `/NimbusSans-Bold (${boldFont}) ;`,
        `/NimbusSans-Italic (${sans}) ;`,
        `/NimbusSans-BoldItalic (${boldFont}) ;`,
        `/ArialMT (${sans}) ;`,
        `/Arial-BoldMT (${boldFont}) ;`,
        `/Arial (${sans}) ;`
      );
    }
    if (fs.existsSync(serif)) {
      const boldSerif = fs.existsSync(serifBold) ? serifBold : serif;
      fontMapLines.push(
        `/Times-Roman (${serif}) ;`,
        `/Times-Bold (${boldSerif}) ;`,
        `/Times-Italic (${serif}) ;`,
        `/Times-BoldItalic (${boldSerif}) ;`,
        `/NimbusRoman-Regular (${serif}) ;`,
        `/NimbusRoman-Bold (${boldSerif}) ;`,
        `/TimesNewRomanPSMT (${serif}) ;`
      );
    }
    if (fs.existsSync(mono)) {
      const boldMono = fs.existsSync(monoBold) ? monoBold : mono;
      fontMapLines.push(
        `/Courier (${mono}) ;`,
        `/Courier-Bold (${boldMono}) ;`,
        `/NimbusMonoPS-Regular (${mono}) ;`,
        `/NimbusMonoPS-Bold (${boldMono}) ;`
      );
    }

    const firstPage = Math.max(1, pageRange?.firstPage ?? 1);
    const lastPage = Math.min(10, Math.max(firstPage, pageRange?.lastPage ?? 10));

    const gsArgs = [
      "-dSAFER",
      "-dBATCH",
      "-dNOPAUSE",
      "-sDEVICE=png16m",
      "-r250",
      "-dTextAlphaBits=4",
      "-dGraphicsAlphaBits=4",
      `-sFONTPATH=${dejavuDir}:/usr/share/fonts`,
      `-dFirstPage=${firstPage}`,
      `-dLastPage=${lastPage}`,
    ];

    if (fontMapLines.length > 0) {
      fs.writeFileSync(path.join(tempDir, "Fontmap"), fontMapLines.join("\n"));
      gsArgs.push(`-I${tempDir}`);
    }

    gsArgs.push(`-sOutputFile=${outPattern}`, pdfPath);

    await execFileAsync("gs", gsArgs, { timeout: 60000 });

    const files = fs
      .readdirSync(tempDir)
      .filter((f) => /^page-\d+\.png$/i.test(f))
      .sort((a, b) => {
        const numA = Number(a.match(/\d+/)?.[0] ?? 0);
        const numB = Number(b.match(/\d+/)?.[0] ?? 0);
        return numA - numB;
      });

    if (files.length === 0) {
      return { text: "", pageCount: 0, pageTexts: new Map() };
    }

    const pageTexts = new Map<number, string>();
    const worker = await createWorker("eng", 1, {
      cachePath: os.tmpdir(),
      logger: () => {},
      errorHandler: (err: unknown) => {
        console.error(
          "[MediTrace OCR] Tesseract worker error:",
          err instanceof Error ? err.message : String(err)
        );
      },
    });

    try {
      for (let i = 0; i < files.length; i++) {
        const resolved = path.resolve(tempDir, files[i]);
        if (!resolved.startsWith(tempDir + path.sep)) {
          throw new Error("Invalid rasterized PDF page path.");
        }
        const rawBuf = fs.readFileSync(resolved);
        const prepared = await preprocessImageForOcr(rawBuf);
        const {
          data: { text },
        } = await worker.recognize(prepared);
        const cleaned = (text ?? "").trim();
        if (cleaned) {
          pageTexts.set(firstPage + i, cleaned);
        }
      }
    } finally {
      await worker.terminate();
    }

    const joinedPages = Array.from(pageTexts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([num, content]) =>
        files.length > 1 || firstPage > 1 ? `--- Page ${num} ---\n${content}` : content
      );

    return {
      text: joinedPages.join("\n\n").trim(),
      pageCount: files.length,
      pageTexts,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export async function extractTextFromReport(
  buffer: Buffer,
  mimeType: string
): Promise<OcrExtractionResult> {
  try {
    if (mimeType === "image/png" || mimeType === "image/jpeg") {
      try {
        const ocrText = await runTesseractOnBuffers([buffer]);
        if (countAlphanumeric(ocrText) < 8) {
          const msg =
            "Manual Review Required: Image OCR produced insufficient readable text.";
          console.error("[MediTrace OCR]", msg, { mimeType, extractedLength: ocrText.length });
          return {
            text: "",
            ocrMethod: "failed",
            pageCount: 1,
            error: msg,
          };
        }
        return {
          text: ocrText,
          ocrMethod: "tesseract-image-ocr",
          pageCount: 1,
        };
      } catch (imgErr: unknown) {
        const detail =
          imgErr instanceof Error ? imgErr.message : "Image decode or OCR failure.";
        console.error("[MediTrace OCR] Image OCR failed:", detail);
        return {
          text: "",
          ocrMethod: "failed",
          pageCount: 0,
          error: `Manual Review Required: Image OCR failed (${detail}).`,
        };
      }
    }

    if (mimeType === "application/pdf") {
      if (!hasValidPdfSignature(buffer)) {
        const msg =
          "Manual Review Required: Uploaded file does not contain a valid PDF header.";
        console.error("[MediTrace OCR]", msg);
        return {
          text: "",
          ocrMethod: "failed",
          pageCount: 0,
          error: msg,
        };
      }

      let embeddedText = "";
      let embeddedPages = 0;
      let embeddedPageTexts = new Map<number, string>();
      let sparsePages: number[] = [];
      let embeddedError: string | null = null;

      try {
        const embedded = await extractPdfEmbeddedText(buffer);
        embeddedText = embedded.text;
        embeddedPages = embedded.pageCount;
        embeddedPageTexts = embedded.pageTexts;
        sparsePages = embedded.sparsePages;
      } catch (pdfErr: unknown) {
        embeddedError =
          pdfErr instanceof Error ? pdfErr.message : "PDF embedded text read error.";
        console.error(
          "[MediTrace OCR] pdfjs-dist text extraction failed; falling back to PDF page rasterization + Tesseract OCR:",
          embeddedError
        );
      }

      // Pure digital PDF where every extracted page has meaningful text
      if (countAlphanumeric(embeddedText) >= 25 && sparsePages.length === 0) {
        return {
          text: embeddedText,
          ocrMethod: "pdf-text-extraction",
          pageCount: embeddedPages,
        };
      }

      // Mixed PDF (some text pages + some scanned pages) or fully scanned PDF
      if (countAlphanumeric(embeddedText) >= 25 && sparsePages.length > 0 && sparsePages.some((p) => p <= 10)) {
        try {
          const pagesToOcr = sparsePages.filter((p) => p <= 10);
          const merged = new Map<number, string>(embeddedPageTexts);
          const first = Math.min(...pagesToOcr);
          const last = Math.max(...pagesToOcr);
          const scanned = await rasterizePdfAndRunOcr(buffer, {
            firstPage: first,
            lastPage: last,
          });
          let addedOcr = false;
          for (const pageNum of pagesToOcr) {
            const ocrPageText = scanned.pageTexts.get(pageNum);
            const existing = merged.get(pageNum) ?? "";
            if (ocrPageText && countAlphanumeric(ocrPageText) > countAlphanumeric(existing)) {
              merged.set(pageNum, ocrPageText);
              addedOcr = true;
            }
          }
          if (addedOcr) {
            const combined = Array.from(merged.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([num, content]) =>
                embeddedPages > 1 ? `--- Page ${num} ---\n${content}` : content
              )
              .join("\n\n")
              .trim();
            return {
              text: combined,
              ocrMethod: "pdf-tesseract-ocr",
              pageCount: embeddedPages,
            };
          }
        } catch (mixedErr: unknown) {
          console.error(
            "[MediTrace OCR] Mixed PDF sparse-page OCR failed; returning embedded text:",
            mixedErr instanceof Error ? mixedErr.message : mixedErr
          );
        }
        return {
          text: embeddedText,
          ocrMethod: "pdf-text-extraction",
          pageCount: embeddedPages,
        };
      }

      // Scanned or image-based PDF fallback: rasterize pages via Ghostscript + Tesseract OCR
      try {
        const scanned = await rasterizePdfAndRunOcr(buffer);
        if (
          countAlphanumeric(scanned.text) >= 8 &&
          countAlphanumeric(scanned.text) >= countAlphanumeric(embeddedText)
        ) {
          return {
            text: scanned.text,
            ocrMethod: "pdf-tesseract-ocr",
            pageCount: Math.max(embeddedPages, scanned.pageCount),
          };
        }
      } catch (gsErr: unknown) {
        const gsMsg =
          gsErr instanceof Error ? gsErr.message : "Ghostscript PDF rasterization error.";
        console.error("[MediTrace OCR] PDF rasterization + OCR failed:", gsMsg);
        if (countAlphanumeric(embeddedText) >= 8) {
          return {
            text: embeddedText,
            ocrMethod: "pdf-text-extraction",
            pageCount: embeddedPages,
          };
        }
        return {
          text: "",
          ocrMethod: "failed",
          pageCount: embeddedPages,
          error: `Manual Review Required: PDF OCR failed (${embeddedError ? `${embeddedError}; ` : ""}${gsMsg}).`,
        };
      }

      if (countAlphanumeric(embeddedText) >= 8) {
        return {
          text: embeddedText,
          ocrMethod: "pdf-text-extraction",
          pageCount: embeddedPages,
        };
      }

      const emptyMsg =
        "Manual Review Required: OCR could not extract readable text from this PDF document.";
      console.error("[MediTrace OCR]", emptyMsg, { embeddedError });
      return {
        text: "",
        ocrMethod: "failed",
        pageCount: embeddedPages,
        error: emptyMsg,
      };
    }

    return {
      text: "",
      ocrMethod: "failed",
      pageCount: 0,
      error: "Manual Review Required: Unsupported document format for OCR.",
    };
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : "OCR processing error.";
    console.error("[MediTrace OCR] Unexpected extraction error:", detail);
    return {
      text: "",
      ocrMethod: "failed",
      pageCount: 0,
      error: `Manual Review Required: OCR failed (${detail}).`,
    };
  }
}

function normalizeStatus(raw: string): StructuredTestOutput["status"] {
  const lower = (raw || "").toLowerCase();
  if (lower.includes("critical")) return "Critical";
  if (lower.includes("abnormal") || lower.includes("high") || lower.includes("low")) {
    return "Abnormal";
  }
  if (lower.includes("unable") || lower.includes("manual")) return "Unable to Extract";
  return "Normal";
}

function evaluateAgainstPrintedRange(
  valueStr: string,
  refStr: string
): { status: "Normal" | "Abnormal"; explanation: string } {
  const cleanNum = Number(valueStr.replace(/,/g, ""));
  if (!Number.isFinite(cleanNum) || !refStr || refStr === "Not specified on report") {
    return {
      status: "Normal",
      explanation: "Extracted from OCR text; verify against printed reference interval.",
    };
  }

  const rangeMatch = refStr.match(/(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      if (cleanNum < low) {
        return {
          status: "Abnormal",
          explanation: `Measured value (${valueStr}) is below printed reference range (${refStr}).`,
        };
      }
      if (cleanNum > high) {
        return {
          status: "Abnormal",
          explanation: `Measured value (${valueStr}) exceeds printed reference range (${refStr}).`,
        };
      }
      return {
        status: "Normal",
        explanation: `Measured value (${valueStr}) falls within printed reference range (${refStr}).`,
      };
    }
  }

  const upperMatch = refStr.match(/^(?:<=?|less than)\s*(\d+(?:\.\d+)?)/i);
  if (upperMatch) {
    const limit = Number(upperMatch[1]);
    if (Number.isFinite(limit)) {
      if (cleanNum > limit) {
        return {
          status: "Abnormal",
          explanation: `Measured value (${valueStr}) exceeds printed threshold (${refStr}).`,
        };
      }
      return {
        status: "Normal",
        explanation: `Measured value (${valueStr}) is within printed threshold (${refStr}).`,
      };
    }
  }

  const lowerMatch = refStr.match(/^(?:>=?|greater than)\s*(\d+(?:\.\d+)?)/i);
  if (lowerMatch) {
    const limit = Number(lowerMatch[1]);
    if (Number.isFinite(limit)) {
      if (cleanNum < limit) {
        return {
          status: "Abnormal",
          explanation: `Measured value (${valueStr}) is below printed threshold (${refStr}).`,
        };
      }
      return {
        status: "Normal",
        explanation: `Measured value (${valueStr}) meets printed threshold (${refStr}).`,
      };
    }
  }

  return {
    status: "Normal",
    explanation: "Extracted from OCR text; verify against printed reference range.",
  };
}

/**
 * Deterministic rule-based parser used ONLY as a basic fallback when GROQ_API_KEY is not configured.
 * Strictly extracts lines present in the OCR text and never fabricates missing measurements.
 */
export function analyzeOcrWithRules(params: {
  ocrText: string;
  departmentName?: string;
  labRiskLevel?: string;
  laboratorySummary?: string;
}): ReportAnalysisPayload {
  const lines = params.ocrText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("--- Page "));

  const extractedTests: StructuredTestOutput[] = [];
  const skipHeaderPattern =
    /^(patient(?:\s+name|\s+id)?|full\s+name|dob|date\s+of\s+birth|date\s*:|age\s*[\/:]|sex\s*:|gender\s*:|doctor|physician|referred\s+by|department|hospital|laboratory|clinic|report\s+(?:id|date|no|type|summary)|specimen|sample\s+(?:id|type|collected)|collected\s*:|received\s*:|reported\s*:|file\s*(?:no|number|#)|test\s+name|investigation|analyte|parameter|reference\s*(?:range|interval)?|biological\s+ref|units?\s*$|status\s*$|page\s+\d+|method\s*:)/i;

  const knownUnitPattern =
    "(?:mg\\/dL|g\\/dL|g\\/L|mg\\/L|ug\\/dL|µg\\/dL|mcg\\/dL|ng\\/dL|ng\\/mL|pg\\/mL|pg|fL|umol\\/L|µmol\\/L|nmol\\/L|pmol\\/L|mmol\\/L|mEq\\/L|U\\/L|U\\/mL|IU\\/L|IU\\/mL|mIU\\/L|mIU\\/mL|uIU\\/mL|µIU\\/mL|mU\\/L|mL\\/min\\/1\\.73m2|L\\/min|K\\/uL|K\\/µL|M\\/uL|M\\/µL|mill\\/cumm|lakhs\\/cumm|cells\\/cumm|\\/cumm|thou\\/uL|thou\\/µL|x10\\^?\\d?\\/?[uµ]?L|10\\^\\d\\/?[uµ]?L|%|seconds?|sec|mmHg|mm\\/hr|bpm|ratio|cells\\/[uµ]?L|\\/[Hh][Pp][Ff]|\\/[Ll][Pp][Ff])";

  const qualValues =
    "Positive|Negative|Reactive|Non-Reactive|Non\\s+Reactive|Detected|Not\\s+Detected|Trace|Nil|Absent|Present|Clear|Slightly\\s+Cloudy|Cloudy|Turbid|Pale\\s+Yellow|Straw|Yellow|Amber|Normal|Abnormal|[1-4]\\+";

  const lineRegex = new RegExp(
    `^([A-Za-z][A-Za-z0-9\\s\\(\\)\\/\\-+,\\.]{1,52}?)(?:\\s*[:|\\t]\\s*|\\s{2,})(${qualValues}|[<>]=?\\s*\\d+(?:\\.\\d+)?|\\d+(?:,\\d{3})*(?:\\.\\d+)?)(?:(?:\\s*\\|\\s*|\\s+)(${knownUnitPattern}))?(?:(?:\\s*\\|\\s*|\\s+|\\s*\\(\\s*)(?:Ref(?:erence)?\\s*:?\\s*)?((?:[<>]=?\\s*\\d+(?:\\.\\d+)?|\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s*[-–to]+\\s*\\d+(?:,\\d{3})*(?:\\.\\d+)?)(?:\\s*${knownUnitPattern})?|Negative|Normal|Nil|Absent|Clear|Pale\\s+Yellow|Non-Reactive)\\)?)?`,
    "i"
  );

  for (const line of lines) {
    if (skipHeaderPattern.test(line)) continue;
    const normalizedLine = line.replace(/\s*\|\s*/g, "  |  ");
    const match = normalizedLine.match(lineRegex);
    if (!match) continue;

    const testName = match[1].replace(/[:|\-]+$/, "").trim();
    const measuredValue = match[2].trim();
    const unit = match[3]?.trim() || "Not specified";
    const referenceRange = match[4]?.trim() || "Not specified on report";

    if (testName.length < 2 || /^\d+$/.test(testName)) continue;

    const lowerVal = measuredValue.toLowerCase();
    const lowerRef = referenceRange.toLowerCase();
    let status: StructuredTestOutput["status"] = "Normal";
    let flagExplanation = "";

    if (/^(positive|reactive|detected|present|[1-4]\+|trace|turbid|cloudy|abnormal)$/.test(lowerVal)) {
      status = "Abnormal";
      flagExplanation = `Qualitative finding reported as "${measuredValue}" in OCR text.`;
    } else if (/^(negative|non-reactive|non reactive|not detected|nil|absent|clear|normal)$/.test(lowerVal)) {
      status = "Normal";
      flagExplanation =
        lowerRef.includes("positive") || lowerRef.includes("present")
          ? `Qualitative finding "${measuredValue}" differs from reference "${referenceRange}".`
          : "";
    } else if (/^[<>]=?\s*\d/.test(measuredValue) || /^\d/.test(measuredValue)) {
      const numericOnly = measuredValue.replace(/^[<>]=?\s*/, "");
      const evalResult = evaluateAgainstPrintedRange(numericOnly, referenceRange);
      status = evalResult.status;
      flagExplanation = evalResult.explanation;
    } else {
      flagExplanation = "Extracted qualitative descriptor; verify against original report.";
    }

    extractedTests.push({
      testName,
      measuredValue,
      unit,
      referenceRange,
      status,
      flagExplanation,
    });
  }

  const abnormalCount = extractedTests.filter(
    (t) => t.status === "Abnormal" || t.status === "Critical"
  ).length;

  const limitations: string[] = [
    "Basic Fallback Mode: Analyzed locally using OCR and deterministic parsing because GROQ_API_KEY is not configured on the server.",
  ];

  if (extractedTests.length === 0) {
    limitations.push(
      "Manual Review Required: OCR extracted raw document text, but no structured analyte rows matched rule-based table patterns. Review the original uploaded document on the left."
    );
  }

  const aiSummary =
    extractedTests.length > 0
      ? `Basic OCR + rule-based fallback extracted ${extractedTests.length} test row(s) (${abnormalCount} flagged outside available reference ranges). Live Groq AI summarisation is inactive until GROQ_API_KEY is configured; review extracted rows against the original report. This output supports medical review and is not a confirmed diagnosis.`
      : `Basic OCR extracted raw text from the uploaded ${params.departmentName ?? "laboratory"} report, but could not confidently structure individual test rows. Manual Review Required against the original document.`;

  return {
    extractedTests,
    relevantReportText: lines.slice(0, 12).join(" | ").slice(0, 700),
    aiSummary,
    extractionLimitations: limitations,
    reportCategory: params.departmentName
      ? `${params.departmentName} Laboratory Report`
      : "Laboratory Report",
    clinicalContext:
      extractedTests.length > 0
        ? "Fallback extraction compares values strictly against printed reference ranges when present. Clinical correlation by a qualified physician is required."
        : "Structured interpretation unavailable in fallback mode. Inspect the original uploaded document.",
    riskObservations:
      abnormalCount > 0
        ? [
            `${abnormalCount} extracted parameter(s) appear outside available reference ranges and warrant physician verification.`,
          ]
        : [],
  };
}

export class GroqJsonParseError extends Error {
  readonly code = "GROQ_INVALID_JSON";
  readonly isRetryable = true;
  constructor(message: string) {
    super(message);
    this.name = "GroqJsonParseError";
  }
}

export class GroqTruncationError extends Error {
  readonly code = "GROQ_RESPONSE_TRUNCATED";
  readonly isRetryable = true;
  constructor(message: string) {
    super(message);
    this.name = "GroqTruncationError";
  }
}

/**
 * Safely strips BOM, reasoning tags (<think>...</think>), and markdown code fences,
 * then extracts the first balanced JSON object while respecting string escapes.
 */
function findBalancedJsonObject(input: string): string | null {
  let startIdx = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      if (depth === 0) startIdx = i;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && startIdx !== -1) {
          return input.slice(startIdx, i + 1);
        }
      }
    }
  }
  return null;
}

/**
 * Repairs common non-fatal LLM JSON formatting flaws without fabricating content:
 * - Escapes raw unescaped control chars (\n, \r, \t, 0x00-0x1F) inside string literals
 * - Removes trailing commas before } or ] outside strings
 */
export function repairJsonString(raw: string): string {
  // Pass 1: escape raw control characters inside JSON strings
  let escapedPass = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const code = ch.charCodeAt(0);
    if (inString) {
      if (escaped) {
        // Guard against invalid backslash escapes (keep valid JSON escapes intact)
        if ('"\\/bfnrtu'.includes(ch)) {
          escapedPass += ch;
        } else {
          // Turn lone "\x" into "\\x" safely
          escapedPass = escapedPass.slice(0, -1) + "\\\\" + ch;
        }
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
        escapedPass += ch;
      } else if (ch === '"') {
        inString = false;
        escapedPass += ch;
      } else if (ch === "\n") {
        escapedPass += "\\n";
      } else if (ch === "\r") {
        escapedPass += "\\r";
      } else if (ch === "\t") {
        escapedPass += "\\t";
      } else if (code < 0x20) {
        escapedPass += `\\u${code.toString(16).padStart(4, "0")}`;
      } else {
        escapedPass += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      escapedPass += ch;
    }
  }

  // Pass 2: strip trailing commas before } or ] outside strings
  let out = "";
  inString = false;
  escaped = false;
  for (let i = 0; i < escapedPass.length; i++) {
    const ch = escapedPass[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      out += ch;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === ",") {
      let j = i + 1;
      while (j < escapedPass.length && /\s/.test(escapedPass[j])) j++;
      if (j < escapedPass.length && (escapedPass[j] === "}" || escapedPass[j] === "]")) {
        continue;
      }
      out += ch;
    } else {
      out += ch;
    }
  }

  return out;
}

export function extractAndValidateJson(raw: string): Partial<ReportAnalysisPayload> {
  if (!raw || !raw.trim()) {
    throw new GroqJsonParseError("Groq API returned an empty response.");
  }

  let cleaned = raw
    .replace(/^\uFEFF/, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .trim();

  // Extract content inside markdown fenced code block if present anywhere
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  const candidateStrings: string[] = [cleaned];
  const balanced = findBalancedJsonObject(cleaned);
  if (balanced && balanced !== cleaned) {
    candidateStrings.push(balanced);
  }
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = cleaned.slice(firstBrace, lastBrace + 1);
    if (!candidateStrings.includes(sliced)) candidateStrings.push(sliced);
  }

  let parsed: unknown = null;
  let lastParseErr: unknown = null;

  for (const candidate of candidateStrings) {
    try {
      parsed = JSON.parse(candidate);
      break;
    } catch (err) {
      lastParseErr = err;
    }

    // Safe formatting repair pass (control chars, trailing commas, stray escapes)
    try {
      const repaired = repairJsonString(candidate);
      parsed = JSON.parse(repaired);
      break;
    } catch (err) {
      lastParseErr = err;
    }
  }

  if (parsed === null) {
    const snippet = cleaned.slice(0, 180).replace(/\s+/g, " ");
    const reason =
      lastParseErr instanceof Error ? lastParseErr.message : "Invalid JSON syntax";
    throw new GroqJsonParseError(
      `Groq API returned invalid JSON (${reason}). Snippet: "${snippet}"`
    );
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new GroqJsonParseError(
      "Groq API JSON response did not match the expected object structure."
    );
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.extractedTests !== undefined && !Array.isArray(obj.extractedTests)) {
    throw new GroqJsonParseError(
      "Groq API JSON response had an invalid extractedTests field (expected array)."
    );
  }

  return obj as Partial<ReportAnalysisPayload>;
}

function normalizeParsedPayload(
  parsed: Partial<ReportAnalysisPayload>,
  fallbackOcrText: string,
  modelUsed: string
): ReportAnalysisPayload {
  const rawTests: unknown[] = Array.isArray(parsed.extractedTests)
    ? (parsed.extractedTests as unknown[])
    : [];
  const extractedTests: StructuredTestOutput[] = rawTests
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t) => ({
      testName: String(t.testName ?? "Unidentified Test").trim() || "Unidentified Test",
      measuredValue:
        String(t.measuredValue ?? "").trim() ||
        "Unable to extract – Manual review required",
      unit: String(t.unit ?? "").trim() || "Not specified",
      referenceRange:
        String(t.referenceRange ?? "").trim() || "Not specified on report",
      status: normalizeStatus(String(t.status ?? "Normal")),
      flagExplanation: String(t.flagExplanation ?? "").trim(),
    }));

  const riskObservations = Array.isArray(parsed.riskObservations)
    ? parsed.riskObservations
        .map((item) => String(item ?? "").trim())
        .filter(Boolean)
    : [];

  return {
    extractedTests,
    relevantReportText:
      typeof parsed.relevantReportText === "string" &&
      parsed.relevantReportText.trim()
        ? parsed.relevantReportText.trim()
        : fallbackOcrText.slice(0, 500),
    aiSummary:
      typeof parsed.aiSummary === "string" && parsed.aiSummary.trim()
        ? parsed.aiSummary.trim()
        : "Groq AI analysis completed. Please verify extracted findings against the original document. This supports medical review and is not a confirmed diagnosis.",
    extractionLimitations: Array.isArray(parsed.extractionLimitations)
      ? parsed.extractionLimitations
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
      : [],
    reportCategory:
      typeof parsed.reportCategory === "string" && parsed.reportCategory.trim()
        ? parsed.reportCategory.trim()
        : undefined,
    clinicalContext:
      typeof parsed.clinicalContext === "string" && parsed.clinicalContext.trim()
        ? parsed.clinicalContext.trim()
        : undefined,
    riskObservations,
    modelUsed,
  };
}

function splitOcrIntoChunks(ocrText: string, maxLinesPerChunk = 26, maxChars = 3200): string[] {
  const lines = ocrText.split(/\r?\n/);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const line of lines) {
    const nextLen = currentLen + line.length + 1;
    if (
      current.length > 0 &&
      (current.length >= maxLinesPerChunk || nextLen > maxChars)
    ) {
      chunks.push(current.join("\n").trim());
      current = [];
      currentLen = 0;
    }
    current.push(line);
    currentLen += line.length + 1;
  }

  if (current.length > 0) {
    chunks.push(current.join("\n").trim());
  }

  return chunks.filter((c) => countAlphanumeric(c) >= 5).slice(0, 6);
}

function buildGroqSystemPrompt(): string {
  return [
    "You are a clinical laboratory NLP analysis assistant for MediTrace AI, a hospital workflow support system.",
    "You are NOT an autonomous diagnostic system. Never present output as a confirmed medical diagnosis.",
    "CAPABILITIES: Dynamically analyze ANY laboratory report (CBC, Blood Glucose/HbA1c, LFT, KFT/RFT, Lipid Profile, Thyroid Profile, Urine Analysis, Electrolytes, Vitamins, Hormones, Cardiac Markers, Coagulation, Serology, Microbiology, or any other investigation). Do NOT restrict extraction to predefined test names.",
    "STRICT ANTI-FABRICATION RULES:",
    "1. Extract EVERY recognizable laboratory test row present in the provided OCR text—do NOT skip rows or stop early.",
    "2. Use ONLY values, units, and reference ranges explicitly printed in the OCR text. NEVER invent, estimate, convert, or guess missing values, units, or reference ranges.",
    "3. Include qualitative results (e.g., Urine color/appearance/protein/glucose/ketones/blood/nitrite/leukocytes, Trace, Nil, Absent, Present, Clear, Reactive, Non-Reactive, Positive, Negative).",
    "4. If a test name appears without a clear legible value, set measuredValue to 'Unable to extract – Manual review required' and status to 'Unable to Extract'.",
    "5. If a unit is missing, set unit to 'Not specified'. If a reference range is absent, set referenceRange to 'Not specified on report'.",
    "6. Compare measured values strictly against the reference range PRINTED on the report (respecting its printed units). Keep flagExplanation concise (1 short sentence for Abnormal/Critical/Unable to Extract; empty string \"\" for Normal).",
    "7. If OCR text contains no recognizable lab tests, return extractedTests: [] and note 'Manual Review Required' in aiSummary and extractionLimitations.",
    "8. Output STRICTLY valid JSON only (no markdown fences, no commentary, no reasoning tags) matching this schema:",
    "{",
    '  "reportCategory": "string (detected panel type, e.g. Complete Blood Count (CBC), Liver Function Test (LFT), Multi-Panel Laboratory Report)",',
    '  "extractedTests": [',
    "    {",
    '      "testName": "string",',
    '      "measuredValue": "string",',
    '      "unit": "string",',
    '      "referenceRange": "string",',
    '      "status": "Normal | Abnormal | Critical | Unable to Extract",',
    '      "flagExplanation": "string"',
    "    }",
    "  ],",
    '  "relevantReportText": "string (concise verbatim header/notes from OCR)",',
    '  "aiSummary": "string (2-4 sentence summary noting this supports clinician review and is not a diagnosis)",',
    '  "clinicalContext": "string (brief objective context on detected panel findings, strictly non-diagnostic)",',
    '  "riskObservations": ["string (concise risk-related observations grounded strictly in out-of-range values)"],',
    '  "extractionLimitations": ["string"]',
    "}",
  ].join("\n");
}

async function runSingleGroqCompletion(params: {
  groq: Groq;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}): Promise<Partial<ReportAnalysisPayload>> {
  const { groq, model, systemPrompt, userPrompt, maxTokens } = params;
  const isReasoningModel =
    model.includes("gpt-oss") || model.includes("qwen3") || model.includes("deepseek-r1");

  const baseBody: {
    model: string;
    temperature: number;
    max_completion_tokens: number;
    response_format?: { type: "json_object" };
    reasoning_effort?: "low" | "medium" | "high" | "none" | "default";
    messages: Array<{ role: "system" | "user"; content: string }>;
  } = {
    model,
    temperature: 0.1,
    max_completion_tokens: maxTokens,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  if (model.includes("gpt-oss")) {
    baseBody.reasoning_effort = "low";
  }

  let completion;
  try {
    completion = await groq.chat.completions.create(baseBody);
  } catch (modeErr: unknown) {
    const modeMsg = modeErr instanceof Error ? modeErr.message : String(modeErr);
    if (
      modeMsg.includes("reasoning_effort") ||
      modeMsg.includes("response_format") ||
      modeMsg.includes("json_validate_failed")
    ) {
      // Retry without optional parameters that this model rejected
      const fallbackBody = {
        model,
        temperature: 0.1,
        max_completion_tokens: maxTokens,
        messages: [
          {
            role: "system" as const,
            content: `${systemPrompt}\nCRITICAL: Return ONLY a single valid JSON object. Start with { and end with }.`,
          },
          { role: "user" as const, content: userPrompt },
        ],
      };
      if (isReasoningModel && !modeMsg.includes("reasoning_effort") && model.includes("gpt-oss")) {
        (fallbackBody as Record<string, unknown>).reasoning_effort = "low";
      }
      completion = await groq.chat.completions.create(fallbackBody);
    } else {
      throw modeErr;
    }
  }

  const choice = completion.choices?.[0];
  const finishReason = choice?.finish_reason ?? "";
  const rawContent = (choice?.message?.content ?? "").trim();

  if (finishReason === "length") {
    throw new GroqTruncationError(
      `Groq model ${model} response was truncated (finish_reason: length) before completing JSON.`
    );
  }

  if (!rawContent) {
    throw new GroqJsonParseError(`Groq model ${model} returned an empty response.`);
  }

  try {
    return extractAndValidateJson(rawContent);
  } catch (parseErr) {
    // One targeted strict-JSON formatting retry when output had syntax issues
    if (parseErr instanceof GroqJsonParseError) {
      console.error(
        `[MediTrace Groq] JSON parse failed on "${model}" (${parseErr.message}); attempting one JSON-only repair pass.`
      );
      const repairCompletion = await groq.chat.completions.create({
        model,
        temperature: 0,
        max_completion_tokens: maxTokens,
        messages: [
          {
            role: "system",
            content:
              "Convert the following draft into strictly valid RFC 8259 JSON matching the MediTrace schema. Do not invent, drop, or alter any clinical value or reference range. Output ONLY the raw JSON object starting with { and ending with }.",
          },
          {
            role: "user",
            content: rawContent.slice(0, 12000),
          },
        ],
      });
      const repairedChoice = repairCompletion.choices?.[0];
      if (repairedChoice?.finish_reason === "length") {
        throw new GroqTruncationError(
          `Groq repair pass on ${model} was truncated before completing JSON.`
        );
      }
      const repairedRaw = (repairedChoice?.message?.content ?? "").trim();
      return extractAndValidateJson(repairedRaw);
    }
    throw parseErr;
  }
}

export async function analyzeWithGroq(params: {
  ocrText: string;
  fileName: string;
  departmentName?: string;
  labRiskLevel?: string;
  laboratorySummary?: string;
}): Promise<ReportAnalysisPayload> {
  const groq = getGroqClient();
  if (!groq) {
    throw new Error("GROQ_API_KEY is not configured on the server.");
  }

  const MAX_OCR_CHARS = 28000;
  const fullText = params.ocrText.trim();
  const wasTruncated = fullText.length > MAX_OCR_CHARS;
  const trimmedOcr = fullText.slice(0, MAX_OCR_CHARS);
  if (!trimmedOcr) {
    throw new Error("Extracted OCR text is empty; aborting Groq API request.");
  }

  const systemPrompt = buildGroqSystemPrompt();
  const contextHeader = [
    `File name: ${params.fileName}`,
    params.departmentName ? `Destination Department: ${params.departmentName}` : "",
    params.labRiskLevel ? `Laboratory-selected Risk Level: ${params.labRiskLevel}` : "",
    params.laboratorySummary ? `Laboratory-entered Summary: ${params.laboratorySummary}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const nonEmptyLines = trimmedOcr.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const shouldChunk = nonEmptyLines.length > 30 || trimmedOcr.length > 3600;
  const candidateModels = await getCandidateGroqModels();
  let lastError: unknown = null;

  for (const model of candidateModels.slice(0, 6)) {
    try {
      const maxTokens = model.includes("gpt-oss") ? 8192 : 4096;

      let finalPayload: ReportAnalysisPayload;

      if (!shouldChunk) {
        const userPrompt = [
          contextHeader,
          "",
          "=== BEGIN OCR EXTRACTED REPORT TEXT ===",
          trimmedOcr,
          "=== END OCR EXTRACTED REPORT TEXT ===",
        ].join("\n");

        const parsed = await runSingleGroqCompletion({
          groq,
          model,
          systemPrompt,
          userPrompt,
          maxTokens,
        });
        finalPayload = normalizeParsedPayload(parsed, trimmedOcr, model);
      } else {
        // Split large / multi-page reports into manageable sections so models do not skip rows or truncate JSON
        const chunks = splitOcrIntoChunks(trimmedOcr, 24, 3000);
        const headerExcerpt = nonEmptyLines.slice(0, 4).join("\n");
        const chunkPayloads: ReportAnalysisPayload[] = [];

        for (let i = 0; i < chunks.length; i++) {
          const userPrompt = [
            contextHeader,
            `Section ${i + 1} of ${chunks.length} of a multi-section/multi-page laboratory report. Extract ALL test rows shown in THIS section.`,
            i > 0 ? `Report Header Context:\n${headerExcerpt}` : "",
            "",
            "=== BEGIN OCR SECTION TEXT ===",
            chunks[i],
            "=== END OCR SECTION TEXT ===",
          ]
            .filter(Boolean)
            .join("\n");

          const parsed = await runSingleGroqCompletion({
            groq,
            model,
            systemPrompt,
            userPrompt,
            maxTokens,
          });
          chunkPayloads.push(normalizeParsedPayload(parsed, chunks[i], model));
        }

        // Deduplicate extracted test rows while preserving order and richest non-missing values
        const seen = new Map<string, StructuredTestOutput>();
        for (const payload of chunkPayloads) {
          for (const test of payload.extractedTests) {
            const key = `${test.testName.toLowerCase().replace(/\s+/g, " ")}|${test.measuredValue.toLowerCase()}`;
            if (!seen.has(key)) {
              seen.set(key, test);
            } else {
              const existing = seen.get(key)!;
              if (
                existing.referenceRange === "Not specified on report" &&
                test.referenceRange !== "Not specified on report"
              ) {
                seen.set(key, test);
              }
            }
          }
        }

        const mergedTests = Array.from(seen.values());
        const abnormalCount = mergedTests.filter(
          (t) => t.status === "Abnormal" || t.status === "Critical"
        ).length;
        const unableCount = mergedTests.filter(
          (t) => t.status === "Unable to Extract"
        ).length;

        const categories = Array.from(
          new Set(chunkPayloads.map((p) => p.reportCategory).filter(Boolean))
        );
        const mergedLimitations = Array.from(
          new Set(chunkPayloads.flatMap((p) => p.extractionLimitations))
        );
        const mergedRisks = Array.from(
          new Set(chunkPayloads.flatMap((p) => p.riskObservations ?? []))
        );
        const mergedContext = chunkPayloads
          .map((p) => p.clinicalContext)
          .filter(Boolean)
          .join(" ")
          .slice(0, 900);

        finalPayload = {
          extractedTests: mergedTests,
          relevantReportText:
            chunkPayloads[0]?.relevantReportText || trimmedOcr.slice(0, 500),
          aiSummary: `Extracted ${mergedTests.length} laboratory parameter(s) across ${chunks.length} section(s) (${abnormalCount} abnormal/critical${unableCount > 0 ? `, ${unableCount} requiring manual review` : ""}). ${chunkPayloads
            .map((p) => p.aiSummary)
            .filter(Boolean)[0] ?? ""} Verify all values against the original report; this analysis supports medical review and is not a confirmed diagnosis.`.trim(),
          extractionLimitations: mergedLimitations,
          reportCategory:
            categories.length > 1
              ? `Multi-Panel Laboratory Report (${categories.slice(0, 4).join(", ")})`
              : categories[0] ?? "Multi-Panel Laboratory Report",
          clinicalContext:
            mergedContext ||
            "Multi-section laboratory findings extracted strictly from OCR text. Clinical correlation by the reviewing physician is required.",
          riskObservations: mergedRisks.slice(0, 10),
          modelUsed: model,
        };
      }

      if (wasTruncated) {
        finalPayload.extractionLimitations = [
          ...finalPayload.extractionLimitations,
          `OCR text exceeded ${MAX_OCR_CHARS} characters; later pages may not have been analyzed. Manual Review Required for remaining pages.`,
        ];
      }

      return finalPayload;
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[MediTrace Groq] Model "${model}" failed:`, msg);

      const retryable =
        err instanceof GroqJsonParseError ||
        err instanceof GroqTruncationError ||
        msg.includes("model_not_found") ||
        msg.includes("404") ||
        msg.includes("403") ||
        msg.includes("decommissioned") ||
        msg.includes("not supported") ||
        msg.includes("does not exist") ||
        msg.includes("do not have access") ||
        msg.includes("json_validate_failed") ||
        msg.includes("response_format") ||
        msg.includes("invalid JSON");

      if (!retryable) {
        throw err;
      }
      if (!msg.includes("invalid JSON") && !(err instanceof GroqTruncationError)) {
        cachedGroqModels = null;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All candidate Groq models failed.");
}

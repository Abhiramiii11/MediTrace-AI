import type {
  Department,
  RiskLevel,
  RoleDefinition,
} from "../src/types/domain";
export {
  buildWorkflowAlerts,
  buildWorkflowIntelligence,
  evaluateClinicalFindings,
} from "../src/services/clinicalRules";
export { buildSampleLabReportDataUrl } from "../src/services/sampleReportDocs";

export const VALID_ID_REGEX = /^[A-Za-z0-9_-]{1,80}$/;

export const SHARED_ROLES: RoleDefinition[] = [
  {
    id: "admin",
    label: "Admin",
    description:
      "Manages hospital staff accounts, role assignments, and system oversight.",
  },
  {
    id: "laboratory",
    label: "Laboratory Staff",
    description:
      "Uploads patient laboratory reports, assigns doctors, and monitors acknowledgement.",
  },
  {
    id: "doctor",
    label: "Doctor",
    description:
      "Reviews assigned medical reports alongside AI extraction and records acknowledgement.",
  },
];

export const SHARED_DEPARTMENTS: Department[] = [
  {
    id: "dept_admin",
    name: "Hospital Systems Administration",
    code: "HSA",
    description: "System governance and credential administration",
  },
  {
    id: "dept_pathology",
    name: "Clinical Pathology & Biochemistry",
    code: "CPB",
    description: "Central chemistry, metabolic, and routine biomarker laboratory",
  },
  {
    id: "dept_cardiology",
    name: "Cardiology",
    code: "CARD",
    description: "Cardiac biomarkers, troponin, and acute coronary workflows",
  },
  {
    id: "dept_hematology",
    name: "Hematology",
    code: "HEMA",
    description: "Complete blood counts, coagulation, and marrow panels",
  },
  {
    id: "dept_endocrinology",
    name: "Endocrinology",
    code: "ENDO",
    description: "Glycemic, thyroid, and endocrine diagnostics",
  },
  {
    id: "dept_internal",
    name: "Internal Medicine",
    code: "IMED",
    description: "General inpatient and outpatient clinical medicine",
  },
];

export const SHARED_RISK_LEVELS: Array<{
  id: RiskLevel;
  label: string;
  description: string;
}> = [
  {
    id: "Good",
    label: "Good",
    description: "Findings within expected parameters",
  },
  {
    id: "Medium Risk",
    label: "Medium Risk",
    description: "Abnormal findings requiring timely clinician review",
  },
  {
    id: "High Risk",
    label: "High Risk",
    description:
      "Urgent or critical values requiring immediate physician attention",
  },
];

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
]);

export function normalizeUploadMimeType(
  rawMime: string
): "application/pdf" | "image/png" | "image/jpeg" | null {
  const lower = (rawMime || "").trim().toLowerCase();
  if (lower === "application/pdf") return "application/pdf";
  if (lower === "image/png") return "image/png";
  if (lower === "image/jpeg" || lower === "image/jpg") return "image/jpeg";
  return null;
}

export function isValidRiskLevel(value: unknown): value is RiskLevel {
  return value === "Good" || value === "Medium Risk" || value === "High Risk";
}

export function makeServerId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function parseDataUrlToBuffer(dataUrl: string): {
  mimeType: string;
  buffer: Buffer;
} | null {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
    return null;
  }
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return null;
  const meta = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  if (meta.includes(";base64")) {
    const mimeType = meta.replace(/;base64$/i, "").trim().toLowerCase();
    return { mimeType, buffer: Buffer.from(payload, "base64") };
  }
  const mimeType = meta.split(";")[0].trim().toLowerCase();
  return { mimeType, buffer: Buffer.from(decodeURIComponent(payload), "utf8") };
}

export function getDepartmentName(departmentId: string): string {
  return (
    SHARED_DEPARTMENTS.find((d) => d.id === departmentId)?.name ?? "General"
  );
}

import fs from "fs";
import path from "path";
import type {
  AIAnalysisResult,
  AuditEvent,
  Department,
  DoctorAcknowledgement,
  DoctorAssignment,
  MedicalReport,
  PatientRecord,
  ReportCompositeView,
  RiskLevel,
  RoleDefinition,
  SafeUser,
} from "../src/types/domain";
import { serverAuthStore, type ServerUserRecord } from "./authStore";
import {
  SHARED_DEPARTMENTS,
  SHARED_ROLES,
  VALID_ID_REGEX,
  buildSampleLabReportDataUrl,
  buildWorkflowAlerts,
  buildWorkflowIntelligence,
  evaluateClinicalFindings,
  getDepartmentName,
  isValidRiskLevel,
  makeServerId,
  normalizeUploadMimeType,
  parseDataUrlToBuffer,
} from "./sharedData";

const PROD_DB_PATH = path.resolve(process.cwd(), ".meditrace-prod-db.json");
const PROD_UPLOADS_DIR = path.resolve(process.cwd(), "uploads", "prod");
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

interface StoredFileMeta {
  storageRef: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  diskFileName: string;
  uploadedAt: string;
}

interface PersistedProdDb {
  patientRecords: PatientRecord[];
  medicalReports: MedicalReport[];
  doctorAssignments: DoctorAssignment[];
  aiAnalyses: AIAnalysisResult[];
  acknowledgements: DoctorAcknowledgement[];
  auditEvents: AuditEvent[];
  files: Record<string, StoredFileMeta>;
}

export interface CreateReportBundlePayload {
  patientName: string;
  uniqueFileNumber: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  storageRef: string;
  laboratoryName: string;
  laboratorySummary: string;
  departmentId: string;
  assignedDoctorId: string;
  riskLevel: RiskLevel;
  aiAnalysis: Omit<AIAnalysisResult, "id" | "reportId">;
}

export interface UpdateReportPayload {
  patientName?: string;
  uniqueFileNumber?: string;
  laboratoryName?: string;
  laboratorySummary?: string;
  departmentId?: string;
  assignedDoctorId?: string;
  riskLevel?: RiskLevel;
}

function ensureUploadsDir(): void {
  if (!fs.existsSync(PROD_UPLOADS_DIR)) {
    fs.mkdirSync(PROD_UPLOADS_DIR, { recursive: true });
  }
}

function resolveConfinedPath(diskFileName: string): string | null {
  if (!diskFileName || diskFileName.includes("/") || diskFileName.includes("\\") || diskFileName.includes("..")) {
    return null;
  }
  const resolved = path.resolve(PROD_UPLOADS_DIR, diskFileName);
  if (!resolved.startsWith(PROD_UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function extForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower === "application/pdf") return ".pdf";
  if (lower === "image/png") return ".png";
  if (lower === "image/jpeg" || lower === "image/jpg") return ".jpg";
  if (lower === "image/svg+xml") return ".svg";
  return ".bin";
}

function toSafeUser(user: ServerUserRecord): SafeUser {
  const now = new Date().toISOString();
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    role: user.role,
    departmentId: user.departmentId,
    departmentName: getDepartmentName(user.departmentId),
    status: user.status,
    createdAt: now,
    updatedAt: now,
  };
}

class ProductionStore {
  private db: PersistedProdDb = {
    patientRecords: [],
    medicalReports: [],
    doctorAssignments: [],
    aiAnalyses: [],
    acknowledgements: [],
    auditEvents: [],
    files: {},
  };

  constructor() {
    ensureUploadsDir();
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(PROD_DB_PATH)) {
        const raw = fs.readFileSync(PROD_DB_PATH, "utf8");
        const parsed = JSON.parse(raw) as Partial<PersistedProdDb>;
        if (Array.isArray(parsed.medicalReports) && Array.isArray(parsed.patientRecords)) {
          this.db = {
            patientRecords: parsed.patientRecords,
            medicalReports: parsed.medicalReports,
            doctorAssignments: Array.isArray(parsed.doctorAssignments) ? parsed.doctorAssignments : [],
            aiAnalyses: Array.isArray(parsed.aiAnalyses) ? parsed.aiAnalyses : [],
            acknowledgements: Array.isArray(parsed.acknowledgements) ? parsed.acknowledgements : [],
            auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [],
            files: parsed.files && typeof parsed.files === "object" ? parsed.files : {},
          };
          return;
        }
      }
    } catch (err) {
      console.warn("[MediTrace ProdStore] Failed to load DB, seeding defaults:", err);
    }

    this.seedDefaults();
  }

  private save(): void {
    try {
      fs.writeFileSync(PROD_DB_PATH, JSON.stringify(this.db, null, 2), "utf8");
    } catch (err) {
      console.error("[MediTrace ProdStore] Failed to persist DB:", err);
    }
  }

  private writeFileToDisk(storageRef: string, fileName: string, mimeType: string, buffer: Buffer): StoredFileMeta {
    ensureUploadsDir();
    const diskFileName = `${storageRef}${extForMime(mimeType)}`;
    const fullPath = resolveConfinedPath(diskFileName);
    if (!fullPath) {
      throw new Error("Invalid file storage path.");
    }
    fs.writeFileSync(fullPath, buffer);
    const meta: StoredFileMeta = {
      storageRef,
      fileName,
      mimeType,
      fileSizeBytes: buffer.byteLength,
      diskFileName,
      uploadedAt: new Date().toISOString(),
    };
    this.db.files[storageRef] = meta;
    return meta;
  }

  private removeFileFromDisk(storageRef: string): void {
    const meta = this.db.files[storageRef];
    if (meta) {
      const fullPath = resolveConfinedPath(meta.diskFileName);
      if (fullPath && fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch (err) {
          console.warn("[MediTrace ProdStore] Failed to unlink file:", err);
        }
      }
      delete this.db.files[storageRef];
    } else if (VALID_ID_REGEX.test(storageRef)) {
      for (const ext of [".pdf", ".png", ".jpg", ".svg", ".bin"]) {
        const candidate = resolveConfinedPath(`${storageRef}${ext}`);
        if (candidate && fs.existsSync(candidate)) {
          try {
            fs.unlinkSync(candidate);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  private clearAllProdFiles(): void {
    ensureUploadsDir();
    try {
      for (const entry of fs.readdirSync(PROD_UPLOADS_DIR)) {
        const fullPath = resolveConfinedPath(entry);
        if (fullPath && fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }
      }
    } catch {
      // ignore
    }
  }

  seedDefaults(): void {
    this.clearAllProdFiles();
    const now = Date.now();
    const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000).toISOString();

    const files: Record<string, StoredFileMeta> = {};
    this.db = {
      patientRecords: [],
      medicalReports: [],
      doctorAssignments: [],
      aiAnalyses: [],
      acknowledgements: [],
      auditEvents: [],
      files,
    };

    const saveSeedDoc = (storageRef: string, fileName: string, dataUrl: string) => {
      const parsed = parseDataUrlToBuffer(dataUrl);
      if (!parsed) return 0;
      const meta = this.writeFileToDisk(storageRef, fileName, parsed.mimeType, parsed.buffer);
      return meta.fileSizeBytes;
    };

    const size1 = saveSeedDoc(
      "file_seed_1",
      "Henderson_Cardiac_Biomarkers_4108.svg",
      buildSampleLabReportDataUrl({
        reportTitle: "Acute Cardiac Biomarker & Electrolyte Panel",
        patientName: "Robert Henderson",
        fileNumber: "MT-2026-4108",
        department: "Cardiology",
        collectedDate: hoursAgo(3.5).slice(0, 16).replace("T", " "),
        labTech: "Priya Nair",
        assignedDoctor: "Dr. Arjun Mehta",
        specimenType: "Venous Serum",
        rows: [
          { test: "Cardiac Troponin I (hs-cTnI)", result: "0.84", unit: "ng/mL", reference: "0.00 - 0.04", flag: "CRITICAL" },
          { test: "BNP (B-Type Natriuretic Peptide)", result: "465", unit: "pg/mL", reference: "< 100", flag: "ABNORMAL" },
          { test: "Serum Potassium (K+)", result: "4.3", unit: "mmol/L", reference: "3.5 - 5.1", flag: "NORMAL" },
          { test: "Serum Creatinine", result: "1.18", unit: "mg/dL", reference: "0.70 - 1.30", flag: "NORMAL" },
        ],
        labNote: "Marked troponin elevation confirmed on repeat run",
      })
    );

    const size2 = saveSeedDoc(
      "file_seed_2",
      "Deshmukh_CBC_Diff_4112.svg",
      buildSampleLabReportDataUrl({
        reportTitle: "Complete Blood Count & Differential Panel",
        patientName: "Ananya Deshmukh",
        fileNumber: "MT-2026-4112",
        department: "Hematology",
        collectedDate: hoursAgo(8).slice(0, 16).replace("T", " "),
        labTech: "Marcus Bennett",
        assignedDoctor: "Dr. Claire Lin",
        specimenType: "EDTA Whole Blood",
        rows: [
          { test: "Hemoglobin (Hb)", result: "9.4", unit: "g/dL", reference: "12.0 - 15.5", flag: "ABNORMAL" },
          { test: "White Blood Cell Count (WBC)", result: "7.8", unit: "x10^3/uL", reference: "4.0 - 11.0", flag: "NORMAL" },
          { test: "Platelet Count", result: "212", unit: "x10^3/uL", reference: "150 - 450", flag: "NORMAL" },
          { test: "Mean Corpuscular Volume (MCV)", result: "74.2", unit: "fL", reference: "80.0 - 100.0", flag: "ABNORMAL" },
        ],
        labNote: "Microcytic hypochromic picture noted on peripheral smear",
      })
    );

    const size3 = saveSeedDoc(
      "file_seed_3",
      "Kowalski_Glycemic_Lipid_4119.svg",
      buildSampleLabReportDataUrl({
        reportTitle: "Glycemic Control & Lipid Profile",
        patientName: "David Kowalski",
        fileNumber: "MT-2026-4119",
        department: "Endocrinology",
        collectedDate: hoursAgo(14).slice(0, 16).replace("T", " "),
        labTech: "Priya Nair",
        assignedDoctor: "Dr. Samuel Okafor",
        specimenType: "Fasting Plasma / Serum",
        rows: [
          { test: "Hemoglobin A1c (HbA1c)", result: "8.2", unit: "%", reference: "4.0 - 5.6", flag: "ABNORMAL" },
          { test: "Fasting Plasma Glucose", result: "168", unit: "mg/dL", reference: "70 - 99", flag: "ABNORMAL" },
          { test: "LDL Cholesterol", result: "138", unit: "mg/dL", reference: "< 100", flag: "ABNORMAL" },
          { test: "Serum TSH", result: "2.15", unit: "mIU/L", reference: "0.40 - 4.20", flag: "NORMAL" },
        ],
        labNote: "Fasting specimen integrity verified",
      })
    );

    const size4 = saveSeedDoc(
      "file_seed_4",
      "Zhou_Metabolic_Panel_4125.svg",
      buildSampleLabReportDataUrl({
        reportTitle: "Comprehensive Metabolic & Renal Function Panel",
        patientName: "Mei-Ling Zhou",
        fileNumber: "MT-2026-4125",
        department: "Internal Medicine",
        collectedDate: hoursAgo(19).slice(0, 16).replace("T", " "),
        labTech: "Priya Nair",
        assignedDoctor: "Dr. Hannah Patel",
        specimenType: "Lithium Heparin Plasma",
        rows: [
          { test: "Serum Sodium (Na+)", result: "140", unit: "mmol/L", reference: "136 - 145", flag: "NORMAL" },
          { test: "Serum Potassium (K+)", result: "4.1", unit: "mmol/L", reference: "3.5 - 5.1", flag: "NORMAL" },
          { test: "Serum Creatinine", result: "0.88", unit: "mg/dL", reference: "0.60 - 1.15", flag: "NORMAL" },
          { test: "Alanine Aminotransferase (ALT)", result: "24", unit: "U/L", reference: "7 - 35", flag: "NORMAL" },
        ],
        labNote: "All analytes within standard reference intervals",
      })
    );

    const size5 = saveSeedDoc(
      "file_seed_5",
      "Mendoza_Electrolyte_Coag_4131.svg",
      buildSampleLabReportDataUrl({
        reportTitle: "Emergency Electrolyte & Coagulation Panel",
        patientName: "Carlos Mendoza",
        fileNumber: "MT-2026-4131",
        department: "Cardiology",
        collectedDate: hoursAgo(1.2).slice(0, 16).replace("T", " "),
        labTech: "Marcus Bennett",
        assignedDoctor: "Dr. Arjun Mehta",
        specimenType: "Serum / Citrate Plasma",
        rows: [
          { test: "Serum Potassium (K+)", result: "6.3", unit: "mmol/L", reference: "3.5 - 5.1", flag: "CRITICAL" },
          { test: "Serum Creatinine", result: "2.45", unit: "mg/dL", reference: "0.70 - 1.30", flag: "ABNORMAL" },
          { test: "INR (Prothrombin Ratio)", result: "[Smudged Print]", unit: "ratio", reference: "0.8 - 1.2", flag: "REVIEW" },
          { test: "Cardiac Troponin I (hs-cTnI)", result: "0.02", unit: "ng/mL", reference: "0.00 - 0.04", flag: "NORMAL" },
        ],
        labNote: "Hyperkalemia checked for hemolysis; specimen non-hemolyzed",
      })
    );

    this.db.patientRecords = [
      { id: "pat_1", serialNumber: 1, patientName: "Robert Henderson", uniqueFileNumber: "MT-2026-4108", createdAt: hoursAgo(3.5), updatedAt: hoursAgo(3.5) },
      { id: "pat_2", serialNumber: 2, patientName: "Ananya Deshmukh", uniqueFileNumber: "MT-2026-4112", createdAt: hoursAgo(8), updatedAt: hoursAgo(8) },
      { id: "pat_3", serialNumber: 3, patientName: "David Kowalski", uniqueFileNumber: "MT-2026-4119", createdAt: hoursAgo(14), updatedAt: hoursAgo(14) },
      { id: "pat_4", serialNumber: 4, patientName: "Mei-Ling Zhou", uniqueFileNumber: "MT-2026-4125", createdAt: hoursAgo(19), updatedAt: hoursAgo(19) },
      { id: "pat_5", serialNumber: 5, patientName: "Carlos Mendoza", uniqueFileNumber: "MT-2026-4131", createdAt: hoursAgo(1.2), updatedAt: hoursAgo(1.2) },
    ];

    this.db.medicalReports = [
      {
        id: "rep_1",
        patientRecordId: "pat_1",
        fileName: "Henderson_Cardiac_Biomarkers_4108.svg",
        fileType: "image/png",
        fileSizeBytes: size1 || 18420,
        storageRef: "file_seed_1",
        uploadedByUserId: "usr_lab_1",
        uploadedByName: "Priya Nair",
        laboratoryName: "Central Clinical Diagnostics Laboratory",
        laboratorySummary:
          "Elevated high-sensitivity Troponin I (0.84 ng/mL) and BNP (465 pg/mL) verified on duplicate run. Urgent cardiology review requested.",
        riskLevel: "High Risk",
        uploadedAt: hoursAgo(3.5),
      },
      {
        id: "rep_2",
        patientRecordId: "pat_2",
        fileName: "Deshmukh_CBC_Diff_4112.svg",
        fileType: "image/png",
        fileSizeBytes: size2 || 17910,
        storageRef: "file_seed_2",
        uploadedByUserId: "usr_lab_2",
        uploadedByName: "Marcus Bennett",
        laboratoryName: "Central Clinical Diagnostics Laboratory",
        laboratorySummary:
          "Moderate microcytic anemia noted with Hemoglobin 9.4 g/dL and MCV 74.2 fL. Platelets and WBC within normal intervals.",
        riskLevel: "Medium Risk",
        uploadedAt: hoursAgo(8),
      },
      {
        id: "rep_3",
        patientRecordId: "pat_3",
        fileName: "Kowalski_Glycemic_Lipid_4119.svg",
        fileType: "image/png",
        fileSizeBytes: size3 || 17320,
        storageRef: "file_seed_3",
        uploadedByUserId: "usr_lab_1",
        uploadedByName: "Priya Nair",
        laboratoryName: "Central Clinical Diagnostics Laboratory",
        laboratorySummary:
          "HbA1c 8.2% and fasting glucose 168 mg/dL indicate suboptimal glycemic control; LDL moderately elevated at 138 mg/dL.",
        riskLevel: "Medium Risk",
        uploadedAt: hoursAgo(14),
      },
      {
        id: "rep_4",
        patientRecordId: "pat_4",
        fileName: "Zhou_Metabolic_Panel_4125.svg",
        fileType: "image/png",
        fileSizeBytes: size4 || 16850,
        storageRef: "file_seed_4",
        uploadedByUserId: "usr_lab_1",
        uploadedByName: "Priya Nair",
        laboratoryName: "Central Clinical Diagnostics Laboratory",
        laboratorySummary:
          "Routine metabolic and renal function panel results are all within reference limits.",
        riskLevel: "Good",
        uploadedAt: hoursAgo(19),
      },
      {
        id: "rep_5",
        patientRecordId: "pat_5",
        fileName: "Mendoza_Electrolyte_Coag_4131.svg",
        fileType: "image/png",
        fileSizeBytes: size5 || 18110,
        storageRef: "file_seed_5",
        uploadedByUserId: "usr_lab_2",
        uploadedByName: "Marcus Bennett",
        laboratoryName: "Central Clinical Diagnostics Laboratory",
        laboratorySummary:
          "Serum potassium elevated at 6.3 mmol/L (non-hemolyzed specimen) alongside elevated creatinine 2.45 mg/dL. INR line partially smudged on scan.",
        riskLevel: "High Risk",
        uploadedAt: hoursAgo(1.2),
      },
    ];

    this.db.doctorAssignments = [
      { id: "asg_1", reportId: "rep_1", patientRecordId: "pat_1", doctorId: "usr_doc_1", departmentId: "dept_cardiology", assignedByUserId: "usr_lab_1", assignedAt: hoursAgo(3.5) },
      { id: "asg_2", reportId: "rep_2", patientRecordId: "pat_2", doctorId: "usr_doc_2", departmentId: "dept_hematology", assignedByUserId: "usr_lab_2", assignedAt: hoursAgo(8) },
      { id: "asg_3", reportId: "rep_3", patientRecordId: "pat_3", doctorId: "usr_doc_3", departmentId: "dept_endocrinology", assignedByUserId: "usr_lab_1", assignedAt: hoursAgo(14) },
      { id: "asg_4", reportId: "rep_4", patientRecordId: "pat_4", doctorId: "usr_doc_4", departmentId: "dept_internal", assignedByUserId: "usr_lab_1", assignedAt: hoursAgo(19) },
      { id: "asg_5", reportId: "rep_5", patientRecordId: "pat_5", doctorId: "usr_doc_1", departmentId: "dept_cardiology", assignedByUserId: "usr_lab_2", assignedAt: hoursAgo(1.2) },
    ];

    this.db.acknowledgements = [
      { id: "ack_3", reportId: "rep_3", doctorId: "usr_doc_3", doctorName: "Dr. Samuel Okafor", acknowledgedAt: hoursAgo(10.5) },
      { id: "ack_4", reportId: "rep_4", doctorId: "usr_doc_4", doctorName: "Dr. Hannah Patel", acknowledgedAt: hoursAgo(16.2) },
    ];

    const rawAnalyses: Array<{
      id: string;
      reportId: string;
      tests: AIAnalysisResult["extractedTests"];
      relevantText: string;
      summary: string;
      limitations: string[];
      departmentName: string;
      riskLevel: RiskLevel;
      uploadedAt: string;
      acknowledged: boolean;
    }> = [
      {
        id: "ai_1",
        reportId: "rep_1",
        departmentName: "Cardiology",
        riskLevel: "High Risk",
        uploadedAt: hoursAgo(3.5),
        acknowledged: false,
        tests: [
          { testName: "Cardiac Troponin I (hs-cTnI)", measuredValue: "0.84", unit: "ng/mL", referenceRange: "0.00 - 0.04", status: "Critical", flagExplanation: "Exceeds reference upper limit and configured critical troponin threshold (0.40 ng/mL)." },
          { testName: "BNP (B-Type Natriuretic Peptide)", measuredValue: "465", unit: "pg/mL", referenceRange: "< 100", status: "Abnormal", flagExplanation: "Above < 100 pg/mL reference interval; requires correlation with cardiac history." },
          { testName: "Serum Potassium (K+)", measuredValue: "4.3", unit: "mmol/L", referenceRange: "3.5 - 5.1", status: "Normal", flagExplanation: "Within reference interval." },
          { testName: "Serum Creatinine", measuredValue: "1.18", unit: "mg/dL", referenceRange: "0.70 - 1.30", status: "Normal", flagExplanation: "Within reference interval." },
        ],
        relevantText: "Acute Cardiac Biomarker & Electrolyte Panel · Specimen: Venous Serum · Repeat run verified by Priya Nair.",
        summary: "Extracted findings show markedly elevated Cardiac Troponin I (0.84 ng/mL) crossing the configured critical threshold and elevated BNP (465 pg/mL), while serum potassium and creatinine remain within reference intervals. Clinician review and bedside correlation are required.",
        limitations: [],
      },
      {
        id: "ai_2",
        reportId: "rep_2",
        departmentName: "Hematology",
        riskLevel: "Medium Risk",
        uploadedAt: hoursAgo(8),
        acknowledged: false,
        tests: [
          { testName: "Hemoglobin (Hb)", measuredValue: "9.4", unit: "g/dL", referenceRange: "12.0 - 15.5", status: "Abnormal", flagExplanation: "Below 12.0 g/dL lower reference limit; above configured critical floor (7.0 g/dL)." },
          { testName: "White Blood Cell Count (WBC)", measuredValue: "7.8", unit: "x10^3/uL", referenceRange: "4.0 - 11.0", status: "Normal", flagExplanation: "Within reference interval." },
          { testName: "Platelet Count", measuredValue: "212", unit: "x10^3/uL", referenceRange: "150 - 450", status: "Normal", flagExplanation: "Within reference interval." },
          { testName: "Mean Corpuscular Volume (MCV)", measuredValue: "74.2", unit: "fL", referenceRange: "80.0 - 100.0", status: "Abnormal", flagExplanation: "Below 80.0 fL reference interval, consistent with microcytic red-cell indices noted by laboratory." },
        ],
        relevantText: "Complete Blood Count & Differential Panel · Microcytic hypochromic picture noted on peripheral smear.",
        summary: "Hemoglobin (9.4 g/dL) and MCV (74.2 fL) fall below their printed reference intervals, whereas WBC and platelet counts are within normal limits. Findings are flagged for routine hematologic clinical correlation.",
        limitations: [],
      },
      {
        id: "ai_3",
        reportId: "rep_3",
        departmentName: "Endocrinology",
        riskLevel: "Medium Risk",
        uploadedAt: hoursAgo(14),
        acknowledged: true,
        tests: [
          { testName: "Hemoglobin A1c (HbA1c)", measuredValue: "8.2", unit: "%", referenceRange: "4.0 - 5.6", status: "Abnormal", flagExplanation: "Above 5.6% reference limit." },
          { testName: "Fasting Plasma Glucose", measuredValue: "168", unit: "mg/dL", referenceRange: "70 - 99", status: "Abnormal", flagExplanation: "Above 99 mg/dL fasting reference range." },
          { testName: "LDL Cholesterol", measuredValue: "138", unit: "mg/dL", referenceRange: "< 100", status: "Abnormal", flagExplanation: "Above < 100 mg/dL reference threshold." },
          { testName: "Serum TSH", measuredValue: "2.15", unit: "mIU/L", referenceRange: "0.40 - 4.20", status: "Normal", flagExplanation: "Within reference interval." },
        ],
        relevantText: "Glycemic Control & Lipid Profile · Fasting specimen integrity verified.",
        summary: "HbA1c (8.2%), fasting glucose (168 mg/dL), and LDL cholesterol (138 mg/dL) exceed reference thresholds; TSH is normal at 2.15 mIU/L. Report has been acknowledged by the assigned endocrinologist.",
        limitations: [],
      },
      {
        id: "ai_4",
        reportId: "rep_4",
        departmentName: "Internal Medicine",
        riskLevel: "Good",
        uploadedAt: hoursAgo(19),
        acknowledged: true,
        tests: [
          { testName: "Serum Sodium (Na+)", measuredValue: "140", unit: "mmol/L", referenceRange: "136 - 145", status: "Normal", flagExplanation: "Within reference interval." },
          { testName: "Serum Potassium (K+)", measuredValue: "4.1", unit: "mmol/L", referenceRange: "3.5 - 5.1", status: "Normal", flagExplanation: "Within reference interval." },
          { testName: "Serum Creatinine", measuredValue: "0.88", unit: "mg/dL", referenceRange: "0.60 - 1.15", status: "Normal", flagExplanation: "Within reference interval." },
          { testName: "Alanine Aminotransferase (ALT)", measuredValue: "24", unit: "U/L", referenceRange: "7 - 35", status: "Normal", flagExplanation: "Within reference interval." },
        ],
        relevantText: "Comprehensive Metabolic & Renal Function Panel · All analytes within standard reference intervals.",
        summary: "All extracted electrolytes, creatinine, and ALT values fall within printed reference intervals with no abnormal or critical flags detected.",
        limitations: [],
      },
      {
        id: "ai_5",
        reportId: "rep_5",
        departmentName: "Cardiology",
        riskLevel: "High Risk",
        uploadedAt: hoursAgo(1.2),
        acknowledged: false,
        tests: [
          { testName: "Serum Potassium (K+)", measuredValue: "6.3", unit: "mmol/L", referenceRange: "3.5 - 5.1", status: "Critical", flagExplanation: "Exceeds configured critical hyperkalemia threshold (6.0 mmol/L)." },
          { testName: "Serum Creatinine", measuredValue: "2.45", unit: "mg/dL", referenceRange: "0.70 - 1.30", status: "Abnormal", flagExplanation: "Elevated above 1.30 mg/dL reference interval." },
          { testName: "INR (Prothrombin Ratio)", measuredValue: "Unable to extract – Manual review required", unit: "ratio", referenceRange: "0.8 - 1.2", status: "Unable to Extract", flagExplanation: "Source document region obscured ('[Smudged Print]'); direct visual verification required." },
          { testName: "Cardiac Troponin I (hs-cTnI)", measuredValue: "0.02", unit: "ng/mL", referenceRange: "0.00 - 0.04", status: "Normal", flagExplanation: "Within reference interval." },
        ],
        relevantText: "Emergency Electrolyte & Coagulation Panel · Hyperkalemia checked for hemolysis; specimen non-hemolyzed.",
        summary: "Serum potassium (6.3 mmol/L) crosses the configured critical hyperkalemia threshold alongside elevated creatinine (2.45 mg/dL). INR value could not be read reliably from the document and requires manual inspection of the original report.",
        limitations: ["INR (Prothrombin Ratio) field marked '[Smudged Print]' on source document — manual visual review required."],
      },
    ];

    this.db.aiAnalyses = rawAnalyses.map((item) => {
      const { normalizedTests, clinicalAlerts } = evaluateClinicalFindings(item.tests);
      const hasUncertain = normalizedTests.some((t) => t.status === "Unable to Extract");
      const workflowIntelligence = buildWorkflowIntelligence({
        riskLevel: item.riskLevel,
        uploadedAt: item.uploadedAt,
        isAcknowledged: item.acknowledged,
        extractionSucceeded: true,
        hasUncertainFields: hasUncertain,
        departmentName: item.departmentName,
      });
      const wfAlerts = buildWorkflowAlerts(workflowIntelligence);
      return {
        id: item.id,
        reportId: item.reportId,
        engineMode: "prototype-seeded",
        extractionSucceeded: true,
        extractedTests: normalizedTests,
        relevantReportText: item.relevantText,
        aiSummary: item.summary,
        extractionLimitations: item.limitations,
        explainableAlerts: [...clinicalAlerts, ...wfAlerts],
        workflowIntelligence,
        analyzedAt: item.uploadedAt,
      };
    });

    this.db.auditEvents = [
      {
        id: "aud_1",
        actorUserId: "usr_admin_1",
        actorName: "Elena Vance",
        actorRole: "admin",
        actionType: "INITIAL_ADMIN_CREATED",
        targetType: "system",
        targetId: "meditrace_production",
        description: "Initialized MediTrace AI hospital workspace with departments and staff accounts.",
        timestamp: hoursAgo(240),
      },
      {
        id: "aud_2",
        actorUserId: "usr_lab_1",
        actorName: "Priya Nair",
        actorRole: "laboratory",
        actionType: "REPORT_UPLOADED",
        targetType: "report",
        targetId: "rep_1",
        description: "Uploaded High Risk report MT-2026-4108 assigned to Dr. Arjun Mehta (Cardiology).",
        timestamp: hoursAgo(3.5),
      },
      {
        id: "aud_3",
        actorUserId: "usr_doc_3",
        actorName: "Dr. Samuel Okafor",
        actorRole: "doctor",
        actionType: "REPORT_ACKNOWLEDGED",
        targetType: "report",
        targetId: "rep_3",
        description: "Acknowledged report MT-2026-4119 (David Kowalski).",
        timestamp: hoursAgo(10.5),
      },
    ];

    this.save();
  }

  getRoles(): RoleDefinition[] {
    return SHARED_ROLES;
  }

  getDepartments(): Department[] {
    return SHARED_DEPARTMENTS;
  }

  getUsers(): SafeUser[] {
    return serverAuthStore.listUsers().map(toSafeUser);
  }

  getUserById(userId: string): SafeUser | null {
    const found = serverAuthStore.getUserById(userId);
    return found ? toSafeUser(found) : null;
  }

  getDoctors(): SafeUser[] {
    return this.getUsers().filter((u) => u.role === "doctor");
  }

  getLabStaff(): SafeUser[] {
    return this.getUsers().filter((u) => u.role === "laboratory");
  }

  private buildComposite(report: MedicalReport): ReportCompositeView | null {
    if (serverAuthStore.isReportDeleted(report.id)) return null;
    const patientRecord = this.db.patientRecords.find((p) => p.id === report.patientRecordId);
    const assignment = this.db.doctorAssignments.find((a) => a.reportId === report.id);
    if (!patientRecord || !assignment) return null;

    const department =
      SHARED_DEPARTMENTS.find((d) => d.id === assignment.departmentId) ??
      SHARED_DEPARTMENTS[0];
    const assignedDoctorRecord = serverAuthStore.getUserById(assignment.doctorId);
    const aiAnalysis = this.db.aiAnalyses.find((a) => a.reportId === report.id) ?? null;
    const acknowledgement =
      this.db.acknowledgements.find((ack) => ack.reportId === report.id) ?? null;

    return {
      patientRecord,
      report,
      assignment,
      department,
      assignedDoctor: assignedDoctorRecord ? toSafeUser(assignedDoctorRecord) : null,
      aiAnalysis,
      acknowledgement,
    };
  }

  getAllReportViews(actor: ServerUserRecord): ReportCompositeView[] {
    const all = this.db.medicalReports
      .map((r) => this.buildComposite(r))
      .filter((item): item is ReportCompositeView => item !== null)
      .sort((a, b) => new Date(b.report.uploadedAt).getTime() - new Date(a.report.uploadedAt).getTime());

    if (actor.role === "doctor") {
      return all.filter((v) => v.assignment.doctorId === actor.id);
    }
    return all;
  }

  getReportViewById(
    reportId: string,
    actor: ServerUserRecord
  ): { status: 200; view: ReportCompositeView } | { status: 403 | 404; error: string } {
    if (serverAuthStore.isReportDeleted(reportId)) {
      return { status: 404, error: "This report has been permanently deleted." };
    }
    const report = this.db.medicalReports.find((r) => r.id === reportId);
    if (!report) {
      return { status: 404, error: "Report not found." };
    }
    const view = this.buildComposite(report);
    if (!view) {
      return { status: 404, error: "Report not found." };
    }
    if (actor.role === "doctor" && view.assignment.doctorId !== actor.id) {
      return { status: 403, error: "You are not authorized to access this patient report." };
    }
    return { status: 200, view };
  }

  saveUploadedFile(
    dataUrl: string,
    fileName: string,
    claimedMimeType: string
  ): { storageRef: string; fileName: string; fileType: "application/pdf" | "image/png" | "image/jpeg"; fileSizeBytes: number } {
    const normalizedMime = normalizeUploadMimeType(claimedMimeType);
    if (!normalizedMime) {
      throw new Error("Unsupported file type. Only PDF, PNG, and JPEG files are allowed.");
    }
    const parsed = parseDataUrlToBuffer(dataUrl);
    if (!parsed || parsed.buffer.byteLength === 0) {
      throw new Error("Uploaded file payload is empty or invalid.");
    }
    if (parsed.buffer.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error("File exceeds maximum permitted upload size (8 MB).");
    }
    const safeMime = normalizeUploadMimeType(parsed.mimeType) ?? normalizedMime;
    const safeFileName = path.basename(fileName || "report").replace(/[^\w.\- ()]/g, "_").slice(0, 120);
    const storageRef = makeServerId("file_prod");
    const meta = this.writeFileToDisk(storageRef, safeFileName, safeMime, parsed.buffer);
    this.save();
    return {
      storageRef: meta.storageRef,
      fileName: meta.fileName,
      fileType: safeMime,
      fileSizeBytes: meta.fileSizeBytes,
    };
  }

  getFileData(
    storageRef: string,
    actor: ServerUserRecord
  ):
    | { status: 200; dataUrl: string; mimeType: string; fileName: string; buffer: Buffer }
    | { status: 403 | 404; error: string } {
    if (!VALID_ID_REGEX.test(storageRef)) {
      return { status: 404, error: "Invalid file reference." };
    }

    const report = this.db.medicalReports.find((r) => r.storageRef === storageRef);
    if (report && serverAuthStore.isReportDeleted(report.id)) {
      return { status: 404, error: "This report file has been permanently deleted." };
    }
    if (actor.role === "doctor") {
      if (!report) {
        return { status: 403, error: "Access denied to unlinked file resource." };
      }
      const assignment = this.db.doctorAssignments.find((a) => a.reportId === report.id);
      if (!assignment || assignment.doctorId !== actor.id) {
        return { status: 403, error: "You are not authorized to view this report file." };
      }
    }

    const meta = this.db.files[storageRef];
    if (!meta) {
      return { status: 404, error: "File not found." };
    }
    const fullPath = resolveConfinedPath(meta.diskFileName);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return { status: 404, error: "Stored file could not be located on disk." };
    }

    const buffer = fs.readFileSync(fullPath);
    const dataUrl = `data:${meta.mimeType};base64,${buffer.toString("base64")}`;
    return {
      status: 200,
      dataUrl,
      mimeType: meta.mimeType,
      fileName: meta.fileName,
      buffer,
    };
  }

  deleteFileRef(storageRef: string): void {
    this.removeFileFromDisk(storageRef);
    this.save();
  }

  createReportBundle(input: CreateReportBundlePayload, actor: ServerUserRecord): ReportCompositeView {
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      throw new Error("Only Admin and Laboratory Staff can upload reports.");
    }
    const patientName = (input.patientName || "").trim();
    const uniqueFileNumber = (input.uniqueFileNumber || "").trim();
    if (!patientName || !uniqueFileNumber) {
      throw new Error("Patient name and unique file number are required.");
    }
    if (!isValidRiskLevel(input.riskLevel)) {
      throw new Error("Invalid risk level.");
    }
    const doctor = serverAuthStore.getUserById(input.assignedDoctorId);
    if (!doctor || doctor.role !== "doctor") {
      throw new Error("Assigned doctor account was not found.");
    }
    const fileType = normalizeUploadMimeType(input.fileType);
    if (!fileType) {
      throw new Error("Unsupported report file type.");
    }
    if (!this.db.files[input.storageRef]) {
      throw new Error("Uploaded file reference was not found on server.");
    }

    const now = new Date().toISOString();
    const maxSerial = this.db.patientRecords.reduce((m, p) => Math.max(m, p.serialNumber), 0);
    const patientId = makeServerId("pat");
    const reportId = makeServerId("rep");
    const assignmentId = makeServerId("asg");
    const aiId = makeServerId("ai");

    const patient: PatientRecord = {
      id: patientId,
      serialNumber: maxSerial + 1,
      patientName,
      uniqueFileNumber,
      createdAt: now,
      updatedAt: now,
    };

    const report: MedicalReport = {
      id: reportId,
      patientRecordId: patientId,
      fileName: path.basename(input.fileName || "report").slice(0, 120),
      fileType,
      fileSizeBytes: Number(input.fileSizeBytes) || this.db.files[input.storageRef].fileSizeBytes,
      storageRef: input.storageRef,
      uploadedByUserId: actor.id,
      uploadedByName: actor.fullName,
      laboratoryName: (input.laboratoryName || "Central Clinical Diagnostics Laboratory").trim(),
      laboratorySummary: (input.laboratorySummary || "").trim(),
      riskLevel: input.riskLevel,
      uploadedAt: now,
    };

    const assignment: DoctorAssignment = {
      id: assignmentId,
      reportId,
      patientRecordId: patientId,
      doctorId: doctor.id,
      departmentId: input.departmentId || doctor.departmentId,
      assignedByUserId: actor.id,
      assignedAt: now,
    };

    const aiAnalysis: AIAnalysisResult = {
      ...input.aiAnalysis,
      id: aiId,
      reportId,
    };

    this.db.patientRecords.unshift(patient);
    this.db.medicalReports.unshift(report);
    this.db.doctorAssignments.unshift(assignment);
    this.db.aiAnalyses.unshift(aiAnalysis);

    this.logAuditEvent({
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_UPLOADED",
      targetType: "report",
      targetId: reportId,
      description: `Uploaded ${input.riskLevel} report ${uniqueFileNumber} (${patientName}) assigned to ${doctor.fullName}.`,
    });

    this.save();
    const view = this.buildComposite(report);
    if (!view) throw new Error("Failed to assemble created report.");
    return view;
  }

  updateReport(
    reportId: string,
    input: UpdateReportPayload,
    actor: ServerUserRecord
  ): { status: 200; view: ReportCompositeView } | { status: 400 | 403 | 404; error: string } {
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      return { status: 403, error: "Only Admin and Laboratory Staff can edit reports." };
    }
    if (serverAuthStore.isReportDeleted(reportId)) {
      return { status: 404, error: "This report has been permanently deleted." };
    }
    const reportIdx = this.db.medicalReports.findIndex((r) => r.id === reportId);
    if (reportIdx === -1) {
      return { status: 404, error: "Report not found." };
    }

    const report = this.db.medicalReports[reportIdx];
    const patientIdx = this.db.patientRecords.findIndex((p) => p.id === report.patientRecordId);
    const assignIdx = this.db.doctorAssignments.findIndex((a) => a.reportId === reportId);
    if (patientIdx === -1 || assignIdx === -1) {
      return { status: 404, error: "Associated report records not found." };
    }

    const now = new Date().toISOString();
    if (typeof input.patientName === "string" && input.patientName.trim()) {
      this.db.patientRecords[patientIdx] = {
        ...this.db.patientRecords[patientIdx],
        patientName: input.patientName.trim(),
        updatedAt: now,
      };
    }
    if (typeof input.uniqueFileNumber === "string" && input.uniqueFileNumber.trim()) {
      this.db.patientRecords[patientIdx] = {
        ...this.db.patientRecords[patientIdx],
        uniqueFileNumber: input.uniqueFileNumber.trim(),
        updatedAt: now,
      };
    }
    if (input.riskLevel !== undefined) {
      if (!isValidRiskLevel(input.riskLevel)) {
        return { status: 400, error: "Invalid risk level value." };
      }
      this.db.medicalReports[reportIdx] = {
        ...this.db.medicalReports[reportIdx],
        riskLevel: input.riskLevel,
      };
    }
    if (typeof input.laboratorySummary === "string") {
      this.db.medicalReports[reportIdx] = {
        ...this.db.medicalReports[reportIdx],
        laboratorySummary: input.laboratorySummary.trim(),
      };
    }
    if (typeof input.laboratoryName === "string" && input.laboratoryName.trim()) {
      this.db.medicalReports[reportIdx] = {
        ...this.db.medicalReports[reportIdx],
        laboratoryName: input.laboratoryName.trim(),
      };
    }
    if (typeof input.departmentId === "string" && input.departmentId.trim()) {
      const validDept = SHARED_DEPARTMENTS.some((d) => d.id === input.departmentId);
      if (!validDept) {
        return { status: 400, error: "Selected department does not exist." };
      }
      this.db.doctorAssignments[assignIdx] = {
        ...this.db.doctorAssignments[assignIdx],
        departmentId: input.departmentId,
      };
    }
    if (typeof input.assignedDoctorId === "string" && input.assignedDoctorId.trim()) {
      const doc = serverAuthStore.getUserById(input.assignedDoctorId);
      if (!doc || doc.role !== "doctor") {
        return { status: 400, error: "Assigned doctor account was not found." };
      }
      this.db.doctorAssignments[assignIdx] = {
        ...this.db.doctorAssignments[assignIdx],
        doctorId: doc.id,
      };
    }

    const updatedReport = this.db.medicalReports[reportIdx];
    const updatedAssign = this.db.doctorAssignments[assignIdx];
    const aiIdx = this.db.aiAnalyses.findIndex((a) => a.reportId === reportId);
    if (aiIdx !== -1) {
      const isAck = this.db.acknowledgements.some((a) => a.reportId === reportId);
      const hasUncertain = this.db.aiAnalyses[aiIdx].extractedTests.some(
        (t) => t.status === "Unable to Extract"
      );
      const workflowIntelligence = buildWorkflowIntelligence({
        riskLevel: updatedReport.riskLevel,
        uploadedAt: updatedReport.uploadedAt,
        isAcknowledged: isAck,
        extractionSucceeded: this.db.aiAnalyses[aiIdx].extractionSucceeded,
        hasUncertainFields: hasUncertain,
        departmentName: getDepartmentName(updatedAssign.departmentId),
      });
      const clinicalOnly = this.db.aiAnalyses[aiIdx].explainableAlerts.filter(
        (a) => a.alertCategory === "Clinical Finding"
      );
      this.db.aiAnalyses[aiIdx] = {
        ...this.db.aiAnalyses[aiIdx],
        workflowIntelligence,
        explainableAlerts: [...clinicalOnly, ...buildWorkflowAlerts(workflowIntelligence)],
      };
    }

    this.logAuditEvent({
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_UPDATED",
      targetType: "report",
      targetId: reportId,
      description: `Updated report metadata for ${this.db.patientRecords[patientIdx].uniqueFileNumber} (${this.db.patientRecords[patientIdx].patientName}).`,
    });

    this.save();
    const view = this.buildComposite(updatedReport);
    if (!view) return { status: 404, error: "Failed to load updated report." };
    return { status: 200, view };
  }

  acknowledgeReport(
    reportId: string,
    actor: ServerUserRecord
  ): { status: 200; acknowledgement: DoctorAcknowledgement } | { status: 403 | 404; error: string } {
    if (actor.role !== "doctor") {
      return { status: 403, error: "Only the assigned Doctor can acknowledge a report." };
    }
    if (serverAuthStore.isReportDeleted(reportId)) {
      return { status: 404, error: "This report has been permanently deleted." };
    }
    const assignment = this.db.doctorAssignments.find((a) => a.reportId === reportId);
    if (!assignment) {
      return { status: 404, error: "Report not found." };
    }
    if (assignment.doctorId !== actor.id) {
      return { status: 403, error: "You are only permitted to acknowledge reports assigned to you." };
    }

    const existing = this.db.acknowledgements.find((a) => a.reportId === reportId);
    if (existing) {
      return { status: 200, acknowledgement: existing };
    }

    const ack: DoctorAcknowledgement = {
      id: makeServerId("ack"),
      reportId,
      doctorId: actor.id,
      doctorName: actor.fullName,
      acknowledgedAt: new Date().toISOString(),
    };
    this.db.acknowledgements.push(ack);

    const report = this.db.medicalReports.find((r) => r.id === reportId);
    const patient = report
      ? this.db.patientRecords.find((p) => p.id === report.patientRecordId)
      : undefined;

    this.logAuditEvent({
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_ACKNOWLEDGED",
      targetType: "report",
      targetId: reportId,
      description: `Acknowledged report ${patient?.uniqueFileNumber ?? reportId} (${patient?.patientName ?? "Patient"}).`,
    });

    this.save();
    return { status: 200, acknowledgement: ack };
  }

  deleteReport(
    reportId: string,
    actor: ServerUserRecord
  ): { status: 200; deleted: true } | { status: 403 | 404; error: string } {
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      return {
        status: 403,
        error: "Unauthorized: Only Admin and Laboratory Staff accounts are permitted to delete medical reports.",
      };
    }

    const report = this.db.medicalReports.find((r) => r.id === reportId);
    if (!report) {
      if (serverAuthStore.isReportDeleted(reportId)) {
        return { status: 404, error: "Report has already been deleted." };
      }
      serverAuthStore.markReportDeleted(reportId);
      return { status: 200, deleted: true };
    }

    const patient = this.db.patientRecords.find((p) => p.id === report.patientRecordId);

    // Delete associated file on disk
    this.removeFileFromDisk(report.storageRef);

    this.db.medicalReports = this.db.medicalReports.filter((r) => r.id !== reportId);
    this.db.patientRecords = this.db.patientRecords.filter((p) => p.id !== report.patientRecordId);
    this.db.doctorAssignments = this.db.doctorAssignments.filter((a) => a.reportId !== reportId);
    this.db.aiAnalyses = this.db.aiAnalyses.filter((a) => a.reportId !== reportId);
    this.db.acknowledgements = this.db.acknowledgements.filter((a) => a.reportId !== reportId);
    serverAuthStore.markReportDeleted(reportId);

    this.logAuditEvent({
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_DELETED",
      targetType: "report",
      targetId: reportId,
      description: `Permanently deleted report ${patient?.uniqueFileNumber ?? reportId} (${patient?.patientName ?? "Unknown"}).`,
    });

    this.save();
    return { status: 200, deleted: true };
  }

  getAuditEvents(): AuditEvent[] {
    return [...this.db.auditEvents].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  logAuditEvent(event: Omit<AuditEvent, "id" | "timestamp">): void {
    this.db.auditEvents.unshift({
      ...event,
      id: makeServerId("aud"),
      timestamp: new Date().toISOString(),
    });
    if (this.db.auditEvents.length > 500) {
      this.db.auditEvents = this.db.auditEvents.slice(0, 500);
    }
    this.save();
  }

  getStorageUsageSummary(): { usedBytes: number; estimatedLimitBytes: number } {
    const usedBytes = Object.values(this.db.files).reduce(
      (sum, f) => sum + (f.fileSizeBytes || 0),
      0
    );
    return {
      usedBytes,
      estimatedLimitBytes: 500 * 1024 * 1024,
    };
  }

  resetDefaults(actor: ServerUserRecord): void {
    serverAuthStore.resetDemoState();
    this.seedDefaults();
    this.logAuditEvent({
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "DEMO_DATA_RESET",
      targetType: "system",
      targetId: "meditrace_production",
      description: "Administrator restored default hospital sample records.",
    });
  }
}

export const productionStore = new ProductionStore();

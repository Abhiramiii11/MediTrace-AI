import crypto from "crypto";
import path from "path";
import type {
  AIAnalysisResult,
  AccountStatus,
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
  UserRole,
} from "../src/types/domain";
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
import type { CreateReportBundlePayload, UpdateReportPayload } from "./productionStore";

const MAX_SANDBOXES = 100;
const SANDBOX_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_DEMO_REPORTS_PER_SANDBOX = 20;
const MAX_DEMO_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB
const DEMO_AI_RATE_LIMIT_MAX = 10;
const DEMO_AI_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

interface DemoFileEntry {
  storageRef: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  dataUrl: string;
}

interface DemoSandboxState {
  sandboxId: string;
  createdAt: number;
  lastAccessedAt: number;
  aiRequestTimestamps: number[];
  users: SafeUser[];
  patientRecords: PatientRecord[];
  medicalReports: MedicalReport[];
  doctorAssignments: DoctorAssignment[];
  aiAnalyses: AIAnalysisResult[];
  acknowledgements: DoctorAcknowledgement[];
  auditEvents: AuditEvent[];
  deletedReportIds: Set<string>;
  files: Map<string, DemoFileEntry>;
}

function buildInitialDemoState(sandboxId: string): DemoSandboxState {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000).toISOString();

  const users: SafeUser[] = [
    {
      id: "demo_usr_admin",
      fullName: "Jordan Rivera (Demo)",
      username: "demo.admin",
      role: "admin",
      departmentId: "dept_admin",
      departmentName: getDepartmentName("dept_admin"),
      status: "active",
      createdAt: hoursAgo(120),
      updatedAt: hoursAgo(120),
    },
    {
      id: "demo_usr_lab_1",
      fullName: "Samir Patel (Demo)",
      username: "demo.lab",
      role: "laboratory",
      departmentId: "dept_pathology",
      departmentName: getDepartmentName("dept_pathology"),
      status: "active",
      createdAt: hoursAgo(110),
      updatedAt: hoursAgo(110),
    },
    {
      id: "demo_usr_lab_2",
      fullName: "Tessa Morgan (Demo)",
      username: "demo.lab.2",
      role: "laboratory",
      departmentId: "dept_hematology",
      departmentName: getDepartmentName("dept_hematology"),
      status: "active",
      createdAt: hoursAgo(100),
      updatedAt: hoursAgo(100),
    },
    {
      id: "demo_usr_doc_1",
      fullName: "Dr. Maya Foster (Demo)",
      username: "demo.doc.maya",
      role: "doctor",
      departmentId: "dept_cardiology",
      departmentName: getDepartmentName("dept_cardiology"),
      status: "active",
      createdAt: hoursAgo(105),
      updatedAt: hoursAgo(105),
    },
    {
      id: "demo_usr_doc_2",
      fullName: "Dr. Liam Grant (Demo)",
      username: "demo.doc.liam",
      role: "doctor",
      departmentId: "dept_hematology",
      departmentName: getDepartmentName("dept_hematology"),
      status: "active",
      createdAt: hoursAgo(95),
      updatedAt: hoursAgo(95),
    },
    {
      id: "demo_usr_doc_3",
      fullName: "Dr. Nora Al-Mansoor (Demo)",
      username: "demo.doc.nora",
      role: "doctor",
      departmentId: "dept_endocrinology",
      departmentName: getDepartmentName("dept_endocrinology"),
      status: "active",
      createdAt: hoursAgo(90),
      updatedAt: hoursAgo(90),
    },
  ];

  const files = new Map<string, DemoFileEntry>();
  const registerDemoFile = (storageRef: string, fileName: string, dataUrl: string): number => {
    const parsed = parseDataUrlToBuffer(dataUrl);
    const size = parsed ? parsed.buffer.byteLength : 15000;
    files.set(storageRef, {
      storageRef,
      fileName,
      mimeType: "image/svg+xml",
      fileSizeBytes: size,
      dataUrl,
    });
    return size;
  };

  const s1 = registerDemoFile(
    "demo_file_1",
    "DEMO_Brooks_Cardiac_901.svg",
    buildSampleLabReportDataUrl({
      reportTitle: "[DEMO] Cardiac Biomarker Panel",
      patientName: "Avery Brooks",
      fileNumber: "DEMO-2026-901",
      department: "Cardiology",
      collectedDate: hoursAgo(2.8).slice(0, 16).replace("T", " "),
      labTech: "Samir Patel (Demo)",
      assignedDoctor: "Dr. Maya Foster (Demo)",
      specimenType: "Venous Serum",
      rows: [
        { test: "Cardiac Troponin I (hs-cTnI)", result: "0.62", unit: "ng/mL", reference: "0.00 - 0.04", flag: "CRITICAL" },
        { test: "BNP (B-Type Natriuretic Peptide)", result: "390", unit: "pg/mL", reference: "< 100", flag: "ABNORMAL" },
        { test: "Serum Potassium (K+)", result: "4.2", unit: "mmol/L", reference: "3.5 - 5.1", flag: "NORMAL" },
        { test: "Serum Creatinine", result: "1.05", unit: "mg/dL", reference: "0.70 - 1.30", flag: "NORMAL" },
      ],
      labNote: "Fictional DEMO sample report for interactive workflow evaluation",
    })
  );

  const s2 = registerDemoFile(
    "demo_file_2",
    "DEMO_Chen_CBC_902.svg",
    buildSampleLabReportDataUrl({
      reportTitle: "[DEMO] Complete Blood Count Panel",
      patientName: "Maya Chen",
      fileNumber: "DEMO-2026-902",
      department: "Hematology",
      collectedDate: hoursAgo(6.5).slice(0, 16).replace("T", " "),
      labTech: "Tessa Morgan (Demo)",
      assignedDoctor: "Dr. Liam Grant (Demo)",
      specimenType: "EDTA Whole Blood",
      rows: [
        { test: "Hemoglobin (Hb)", result: "10.1", unit: "g/dL", reference: "12.0 - 15.5", flag: "ABNORMAL" },
        { test: "White Blood Cell Count (WBC)", result: "6.4", unit: "x10^3/uL", reference: "4.0 - 11.0", flag: "NORMAL" },
        { test: "Platelet Count", result: "248", unit: "x10^3/uL", reference: "150 - 450", flag: "NORMAL" },
        { test: "Mean Corpuscular Volume (MCV)", result: "76.8", unit: "fL", reference: "80.0 - 100.0", flag: "ABNORMAL" },
      ],
      labNote: "Fictional DEMO hematology sample",
    })
  );

  const s3 = registerDemoFile(
    "demo_file_3",
    "DEMO_Parker_Metabolic_903.svg",
    buildSampleLabReportDataUrl({
      reportTitle: "[DEMO] Routine Metabolic & Lipid Panel",
      patientName: "Owen Parker",
      fileNumber: "DEMO-2026-903",
      department: "Endocrinology",
      collectedDate: hoursAgo(12).slice(0, 16).replace("T", " "),
      labTech: "Samir Patel (Demo)",
      assignedDoctor: "Dr. Nora Al-Mansoor (Demo)",
      specimenType: "Fasting Plasma",
      rows: [
        { test: "Hemoglobin A1c (HbA1c)", result: "7.4", unit: "%", reference: "4.0 - 5.6", flag: "ABNORMAL" },
        { test: "Fasting Plasma Glucose", result: "142", unit: "mg/dL", reference: "70 - 99", flag: "ABNORMAL" },
        { test: "LDL Cholesterol", result: "94", unit: "mg/dL", reference: "< 100", flag: "NORMAL" },
        { test: "Serum TSH", result: "1.88", unit: "mIU/L", reference: "0.40 - 4.20", flag: "NORMAL" },
      ],
      labNote: "Fictional DEMO endocrinology sample",
    })
  );

  const s4 = registerDemoFile(
    "demo_file_4",
    "DEMO_Reyes_Wellness_904.svg",
    buildSampleLabReportDataUrl({
      reportTitle: "[DEMO] Annual Preventive Chemistry Panel",
      patientName: "Sofia Reyes",
      fileNumber: "DEMO-2026-904",
      department: "Internal Medicine",
      collectedDate: hoursAgo(16).slice(0, 16).replace("T", " "),
      labTech: "Samir Patel (Demo)",
      assignedDoctor: "Dr. Maya Foster (Demo)",
      specimenType: "Serum",
      rows: [
        { test: "Serum Sodium (Na+)", result: "139", unit: "mmol/L", reference: "136 - 145", flag: "NORMAL" },
        { test: "Serum Potassium (K+)", result: "4.0", unit: "mmol/L", reference: "3.5 - 5.1", flag: "NORMAL" },
        { test: "Serum Creatinine", result: "0.82", unit: "mg/dL", reference: "0.60 - 1.15", flag: "NORMAL" },
        { test: "ALT", result: "19", unit: "U/L", reference: "7 - 35", flag: "NORMAL" },
      ],
      labNote: "All fictional demo analytes within reference range",
    })
  );

  const s5 = registerDemoFile(
    "demo_file_5",
    "DEMO_Bennett_Electrolyte_905.svg",
    buildSampleLabReportDataUrl({
      reportTitle: "[DEMO] Urgent Electrolyte Check",
      patientName: "Noah Bennett",
      fileNumber: "DEMO-2026-905",
      department: "Cardiology",
      collectedDate: hoursAgo(1.0).slice(0, 16).replace("T", " "),
      labTech: "Tessa Morgan (Demo)",
      assignedDoctor: "Dr. Maya Foster (Demo)",
      specimenType: "Venous Plasma",
      rows: [
        { test: "Serum Potassium (K+)", result: "6.1", unit: "mmol/L", reference: "3.5 - 5.1", flag: "CRITICAL" },
        { test: "Serum Creatinine", result: "2.10", unit: "mg/dL", reference: "0.70 - 1.30", flag: "ABNORMAL" },
        { test: "Cardiac Troponin I (hs-cTnI)", result: "0.03", unit: "ng/mL", reference: "0.00 - 0.04", flag: "NORMAL" },
        { test: "Serum Sodium (Na+)", result: "137", unit: "mmol/L", reference: "136 - 145", flag: "NORMAL" },
      ],
      labNote: "Fictional DEMO urgent electrolyte sample",
    })
  );

  const patientRecords: PatientRecord[] = [
    { id: "demo_pat_1", serialNumber: 1, patientName: "Avery Brooks", uniqueFileNumber: "DEMO-2026-901", createdAt: hoursAgo(2.8), updatedAt: hoursAgo(2.8) },
    { id: "demo_pat_2", serialNumber: 2, patientName: "Maya Chen", uniqueFileNumber: "DEMO-2026-902", createdAt: hoursAgo(6.5), updatedAt: hoursAgo(6.5) },
    { id: "demo_pat_3", serialNumber: 3, patientName: "Owen Parker", uniqueFileNumber: "DEMO-2026-903", createdAt: hoursAgo(12), updatedAt: hoursAgo(12) },
    { id: "demo_pat_4", serialNumber: 4, patientName: "Sofia Reyes", uniqueFileNumber: "DEMO-2026-904", createdAt: hoursAgo(16), updatedAt: hoursAgo(16) },
    { id: "demo_pat_5", serialNumber: 5, patientName: "Noah Bennett", uniqueFileNumber: "DEMO-2026-905", createdAt: hoursAgo(1.0), updatedAt: hoursAgo(1.0) },
  ];

  const medicalReports: MedicalReport[] = [
    {
      id: "demo_rep_1",
      patientRecordId: "demo_pat_1",
      fileName: "DEMO_Brooks_Cardiac_901.svg",
      fileType: "image/png",
      fileSizeBytes: s1,
      storageRef: "demo_file_1",
      uploadedByUserId: "demo_usr_lab_1",
      uploadedByName: "Samir Patel (Demo)",
      laboratoryName: "Demo Sandbox Diagnostics Lab",
      laboratorySummary: "Fictional demo case showing elevated Troponin I (0.62 ng/mL) and BNP (390 pg/mL) queued for cardiology review.",
      riskLevel: "High Risk",
      uploadedAt: hoursAgo(2.8),
    },
    {
      id: "demo_rep_2",
      patientRecordId: "demo_pat_2",
      fileName: "DEMO_Chen_CBC_902.svg",
      fileType: "image/png",
      fileSizeBytes: s2,
      storageRef: "demo_file_2",
      uploadedByUserId: "demo_usr_lab_2",
      uploadedByName: "Tessa Morgan (Demo)",
      laboratoryName: "Demo Sandbox Diagnostics Lab",
      laboratorySummary: "Fictional demo case illustrating mild microcytic anemia (Hb 10.1 g/dL, MCV 76.8 fL).",
      riskLevel: "Medium Risk",
      uploadedAt: hoursAgo(6.5),
    },
    {
      id: "demo_rep_3",
      patientRecordId: "demo_pat_3",
      fileName: "DEMO_Parker_Metabolic_903.svg",
      fileType: "image/png",
      fileSizeBytes: s3,
      storageRef: "demo_file_3",
      uploadedByUserId: "demo_usr_lab_1",
      uploadedByName: "Samir Patel (Demo)",
      laboratoryName: "Demo Sandbox Diagnostics Lab",
      laboratorySummary: "Fictional demo case showing mildly elevated HbA1c (7.4%) and fasting glucose (142 mg/dL).",
      riskLevel: "Medium Risk",
      uploadedAt: hoursAgo(12),
    },
    {
      id: "demo_rep_4",
      patientRecordId: "demo_pat_4",
      fileName: "DEMO_Reyes_Wellness_904.svg",
      fileType: "image/png",
      fileSizeBytes: s4,
      storageRef: "demo_file_4",
      uploadedByUserId: "demo_usr_lab_1",
      uploadedByName: "Samir Patel (Demo)",
      laboratoryName: "Demo Sandbox Diagnostics Lab",
      laboratorySummary: "Fictional demo preventive panel with all analytes within standard reference intervals.",
      riskLevel: "Good",
      uploadedAt: hoursAgo(16),
    },
    {
      id: "demo_rep_5",
      patientRecordId: "demo_pat_5",
      fileName: "DEMO_Bennett_Electrolyte_905.svg",
      fileType: "image/png",
      fileSizeBytes: s5,
      storageRef: "demo_file_5",
      uploadedByUserId: "demo_usr_lab_2",
      uploadedByName: "Tessa Morgan (Demo)",
      laboratoryName: "Demo Sandbox Diagnostics Lab",
      laboratorySummary: "Fictional demo urgent potassium result (6.1 mmol/L) paired with elevated creatinine (2.10 mg/dL).",
      riskLevel: "High Risk",
      uploadedAt: hoursAgo(1.0),
    },
  ];

  const doctorAssignments: DoctorAssignment[] = [
    { id: "demo_asg_1", reportId: "demo_rep_1", patientRecordId: "demo_pat_1", doctorId: "demo_usr_doc_1", departmentId: "dept_cardiology", assignedByUserId: "demo_usr_lab_1", assignedAt: hoursAgo(2.8) },
    { id: "demo_asg_2", reportId: "demo_rep_2", patientRecordId: "demo_pat_2", doctorId: "demo_usr_doc_2", departmentId: "dept_hematology", assignedByUserId: "demo_usr_lab_2", assignedAt: hoursAgo(6.5) },
    { id: "demo_asg_3", reportId: "demo_rep_3", patientRecordId: "demo_pat_3", doctorId: "demo_usr_doc_3", departmentId: "dept_endocrinology", assignedByUserId: "demo_usr_lab_1", assignedAt: hoursAgo(12) },
    { id: "demo_asg_4", reportId: "demo_rep_4", patientRecordId: "demo_pat_4", doctorId: "demo_usr_doc_1", departmentId: "dept_internal", assignedByUserId: "demo_usr_lab_1", assignedAt: hoursAgo(16) },
    { id: "demo_asg_5", reportId: "demo_rep_5", patientRecordId: "demo_pat_5", doctorId: "demo_usr_doc_1", departmentId: "dept_cardiology", assignedByUserId: "demo_usr_lab_2", assignedAt: hoursAgo(1.0) },
  ];

  const acknowledgements: DoctorAcknowledgement[] = [
    { id: "demo_ack_3", reportId: "demo_rep_3", doctorId: "demo_usr_doc_3", doctorName: "Dr. Nora Al-Mansoor (Demo)", acknowledgedAt: hoursAgo(9) },
    { id: "demo_ack_4", reportId: "demo_rep_4", doctorId: "demo_usr_doc_1", doctorName: "Dr. Maya Foster (Demo)", acknowledgedAt: hoursAgo(14) },
  ];

  const rawAnalyses: Array<{
    id: string;
    reportId: string;
    tests: AIAnalysisResult["extractedTests"];
    relevantText: string;
    summary: string;
    departmentName: string;
    riskLevel: RiskLevel;
    uploadedAt: string;
    acknowledged: boolean;
  }> = [
    {
      id: "demo_ai_1",
      reportId: "demo_rep_1",
      departmentName: "Cardiology",
      riskLevel: "High Risk",
      uploadedAt: hoursAgo(2.8),
      acknowledged: false,
      tests: [
        { testName: "Cardiac Troponin I (hs-cTnI)", measuredValue: "0.62", unit: "ng/mL", referenceRange: "0.00 - 0.04", status: "Critical", flagExplanation: "Above critical cardiac biomarker threshold in fictional demo data." },
        { testName: "BNP (B-Type Natriuretic Peptide)", measuredValue: "390", unit: "pg/mL", referenceRange: "< 100", status: "Abnormal", flagExplanation: "Above < 100 pg/mL reference threshold." },
        { testName: "Serum Potassium (K+)", measuredValue: "4.2", unit: "mmol/L", referenceRange: "3.5 - 5.1", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Serum Creatinine", measuredValue: "1.05", unit: "mg/dL", referenceRange: "0.70 - 1.30", status: "Normal", flagExplanation: "Within reference interval." },
      ],
      relevantText: "[DEMO] Fictional Cardiac Biomarker Panel · Avery Brooks (DEMO-2026-901).",
      summary: "DEMO SAMPLE: Extracted values show elevated Cardiac Troponin I (0.62 ng/mL) and BNP (390 pg/mL) for demonstrating high-priority cardiology escalation workflows.",
    },
    {
      id: "demo_ai_2",
      reportId: "demo_rep_2",
      departmentName: "Hematology",
      riskLevel: "Medium Risk",
      uploadedAt: hoursAgo(6.5),
      acknowledged: false,
      tests: [
        { testName: "Hemoglobin (Hb)", measuredValue: "10.1", unit: "g/dL", referenceRange: "12.0 - 15.5", status: "Abnormal", flagExplanation: "Below 12.0 g/dL lower reference limit." },
        { testName: "White Blood Cell Count (WBC)", measuredValue: "6.4", unit: "x10^3/uL", referenceRange: "4.0 - 11.0", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Platelet Count", measuredValue: "248", unit: "x10^3/uL", referenceRange: "150 - 450", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Mean Corpuscular Volume (MCV)", measuredValue: "76.8", unit: "fL", referenceRange: "80.0 - 100.0", status: "Abnormal", flagExplanation: "Below 80.0 fL lower reference limit." },
      ],
      relevantText: "[DEMO] Fictional CBC Panel · Maya Chen (DEMO-2026-902).",
      summary: "DEMO SAMPLE: Mildly reduced Hemoglobin (10.1 g/dL) and MCV (76.8 fL) flagged as Medium Risk in the isolated sandbox.",
    },
    {
      id: "demo_ai_3",
      reportId: "demo_rep_3",
      departmentName: "Endocrinology",
      riskLevel: "Medium Risk",
      uploadedAt: hoursAgo(12),
      acknowledged: true,
      tests: [
        { testName: "Hemoglobin A1c (HbA1c)", measuredValue: "7.4", unit: "%", referenceRange: "4.0 - 5.6", status: "Abnormal", flagExplanation: "Above 5.6% upper limit." },
        { testName: "Fasting Plasma Glucose", measuredValue: "142", unit: "mg/dL", referenceRange: "70 - 99", status: "Abnormal", flagExplanation: "Above fasting range." },
        { testName: "LDL Cholesterol", measuredValue: "94", unit: "mg/dL", referenceRange: "< 100", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Serum TSH", measuredValue: "1.88", unit: "mIU/L", referenceRange: "0.40 - 4.20", status: "Normal", flagExplanation: "Within reference interval." },
      ],
      relevantText: "[DEMO] Fictional Metabolic & Lipid Panel · Owen Parker (DEMO-2026-903).",
      summary: "DEMO SAMPLE: Elevated HbA1c (7.4%) and fasting glucose (142 mg/dL); already acknowledged by fictional endocrinologist.",
    },
    {
      id: "demo_ai_4",
      reportId: "demo_rep_4",
      departmentName: "Internal Medicine",
      riskLevel: "Good",
      uploadedAt: hoursAgo(16),
      acknowledged: true,
      tests: [
        { testName: "Serum Sodium (Na+)", measuredValue: "139", unit: "mmol/L", referenceRange: "136 - 145", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Serum Potassium (K+)", measuredValue: "4.0", unit: "mmol/L", referenceRange: "3.5 - 5.1", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Serum Creatinine", measuredValue: "0.82", unit: "mg/dL", referenceRange: "0.60 - 1.15", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "ALT", measuredValue: "19", unit: "U/L", referenceRange: "7 - 35", status: "Normal", flagExplanation: "Within reference interval." },
      ],
      relevantText: "[DEMO] Fictional Preventive Chemistry Panel · Sofia Reyes (DEMO-2026-904).",
      summary: "DEMO SAMPLE: All analytes fall within standard reference intervals.",
    },
    {
      id: "demo_ai_5",
      reportId: "demo_rep_5",
      departmentName: "Cardiology",
      riskLevel: "High Risk",
      uploadedAt: hoursAgo(1.0),
      acknowledged: false,
      tests: [
        { testName: "Serum Potassium (K+)", measuredValue: "6.1", unit: "mmol/L", referenceRange: "3.5 - 5.1", status: "Critical", flagExplanation: "Exceeds critical hyperkalemia threshold (6.0 mmol/L)." },
        { testName: "Serum Creatinine", measuredValue: "2.10", unit: "mg/dL", referenceRange: "0.70 - 1.30", status: "Abnormal", flagExplanation: "Above 1.30 mg/dL reference interval." },
        { testName: "Cardiac Troponin I (hs-cTnI)", measuredValue: "0.03", unit: "ng/mL", referenceRange: "0.00 - 0.04", status: "Normal", flagExplanation: "Within reference interval." },
        { testName: "Serum Sodium (Na+)", measuredValue: "137", unit: "mmol/L", referenceRange: "136 - 145", status: "Normal", flagExplanation: "Within reference interval." },
      ],
      relevantText: "[DEMO] Fictional Urgent Electrolyte Check · Noah Bennett (DEMO-2026-905).",
      summary: "DEMO SAMPLE: Elevated potassium (6.1 mmol/L) and creatinine (2.10 mg/dL) awaiting physician acknowledgement.",
    },
  ];

  const aiAnalyses: AIAnalysisResult[] = rawAnalyses.map((item) => {
    const { normalizedTests, clinicalAlerts } = evaluateClinicalFindings(item.tests);
    const workflowIntelligence = buildWorkflowIntelligence({
      riskLevel: item.riskLevel,
      uploadedAt: item.uploadedAt,
      isAcknowledged: item.acknowledged,
      extractionSucceeded: true,
      hasUncertainFields: false,
      departmentName: item.departmentName,
    });
    return {
      id: item.id,
      reportId: item.reportId,
      engineMode: "prototype-seeded",
      extractionSucceeded: true,
      extractedTests: normalizedTests,
      relevantReportText: item.relevantText,
      aiSummary: item.summary,
      extractionLimitations: [],
      explainableAlerts: [...clinicalAlerts, ...buildWorkflowAlerts(workflowIntelligence)],
      workflowIntelligence,
      analyzedAt: item.uploadedAt,
    };
  });

  const auditEvents: AuditEvent[] = [
    {
      id: "demo_aud_1",
      actorUserId: "demo_usr_admin",
      actorName: "Jordan Rivera (Demo)",
      actorRole: "admin",
      actionType: "DEMO_DATA_RESET",
      targetType: "system",
      targetId: "demo_sandbox",
      description: "Started fresh isolated DEMO sandbox session with fictional patient records.",
      timestamp: new Date(now).toISOString(),
    },
  ];

  return {
    sandboxId,
    createdAt: now,
    lastAccessedAt: now,
    aiRequestTimestamps: [],
    users,
    patientRecords,
    medicalReports,
    doctorAssignments,
    aiAnalyses,
    acknowledgements,
    auditEvents,
    deletedReportIds: new Set<string>(),
    files,
  };
}

class DemoSandboxStore {
  private sandboxes = new Map<string, DemoSandboxState>();

  private sweepExpired(): void {
    const now = Date.now();
    for (const [id, state] of this.sandboxes.entries()) {
      if (now - state.lastAccessedAt > SANDBOX_TTL_MS) {
        this.sandboxes.delete(id);
      }
    }
    if (this.sandboxes.size >= MAX_SANDBOXES) {
      let oldestId: string | null = null;
      let oldestTime = Infinity;
      for (const [id, state] of this.sandboxes.entries()) {
        if (state.lastAccessedAt < oldestTime) {
          oldestTime = state.lastAccessedAt;
          oldestId = id;
        }
      }
      if (oldestId) {
        this.sandboxes.delete(oldestId);
      }
    }
  }

  getRoleDefaultUserId(role: UserRole): string {
    if (role === "admin") return "demo_usr_admin";
    if (role === "laboratory") return "demo_usr_lab_1";
    return "demo_usr_doc_1";
  }

  createSandbox(role: UserRole): { sandbox: DemoSandboxState; user: SafeUser } {
    this.sweepExpired();
    const sandboxId = `sb_${crypto.randomBytes(12).toString("hex")}`;
    const sandbox = buildInitialDemoState(sandboxId);
    this.sandboxes.set(sandboxId, sandbox);
    const userId = this.getRoleDefaultUserId(role);
    const user = sandbox.users.find((u) => u.id === userId) ?? sandbox.users[0];
    return { sandbox, user };
  }

  getSandbox(sandboxId: string): DemoSandboxState | null {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) return null;
    if (Date.now() - sandbox.lastAccessedAt > SANDBOX_TTL_MS) {
      this.sandboxes.delete(sandboxId);
      return null;
    }
    sandbox.lastAccessedAt = Date.now();
    return sandbox;
  }

  getSandboxUser(sandboxId: string, userId: string): SafeUser | null {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return null;
    return sandbox.users.find((u) => u.id === userId) ?? null;
  }

  resetSandbox(sandboxId: string, currentRole: UserRole): { user: SafeUser } | null {
    const existing = this.sandboxes.get(sandboxId);
    if (!existing) return null;
    const fresh = buildInitialDemoState(sandboxId);
    this.sandboxes.set(sandboxId, fresh);
    const userId = this.getRoleDefaultUserId(currentRole);
    const user = fresh.users.find((u) => u.id === userId) ?? fresh.users[0];
    return { user };
  }

  destroySandbox(sandboxId: string): void {
    this.sandboxes.delete(sandboxId);
  }

  checkAiRateLimit(sandboxId: string): boolean {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return false;
    const cutoff = Date.now() - DEMO_AI_RATE_LIMIT_WINDOW_MS;
    sandbox.aiRequestTimestamps = sandbox.aiRequestTimestamps.filter((ts) => ts >= cutoff);
    if (sandbox.aiRequestTimestamps.length >= DEMO_AI_RATE_LIMIT_MAX) {
      return false;
    }
    sandbox.aiRequestTimestamps.push(Date.now());
    return true;
  }

  getRoles(): RoleDefinition[] {
    return SHARED_ROLES;
  }

  getDepartments(): Department[] {
    return SHARED_DEPARTMENTS;
  }

  private buildComposite(sandbox: DemoSandboxState, report: MedicalReport): ReportCompositeView | null {
    if (sandbox.deletedReportIds.has(report.id)) return null;
    const patientRecord = sandbox.patientRecords.find((p) => p.id === report.patientRecordId);
    const assignment = sandbox.doctorAssignments.find((a) => a.reportId === report.id);
    if (!patientRecord || !assignment) return null;
    const department =
      SHARED_DEPARTMENTS.find((d) => d.id === assignment.departmentId) ??
      SHARED_DEPARTMENTS[0];
    const assignedDoctor = sandbox.users.find((u) => u.id === assignment.doctorId) ?? null;
    const aiAnalysis = sandbox.aiAnalyses.find((a) => a.reportId === report.id) ?? null;
    const acknowledgement =
      sandbox.acknowledgements.find((ack) => ack.reportId === report.id) ?? null;

    return {
      patientRecord,
      report,
      assignment,
      department,
      assignedDoctor,
      aiAnalysis,
      acknowledgement,
    };
  }

  getAllReportViews(sandboxId: string, actor: SafeUser): ReportCompositeView[] {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return [];
    const all = sandbox.medicalReports
      .map((r) => this.buildComposite(sandbox, r))
      .filter((item): item is ReportCompositeView => item !== null)
      .sort((a, b) => new Date(b.report.uploadedAt).getTime() - new Date(a.report.uploadedAt).getTime());

    if (actor.role === "doctor") {
      return all.filter((v) => v.assignment.doctorId === actor.id);
    }
    return all;
  }

  getReportViewById(
    sandboxId: string,
    reportId: string,
    actor: SafeUser
  ): { status: 200; view: ReportCompositeView } | { status: 403 | 404; error: string } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return { status: 404, error: "Demo session expired." };
    if (sandbox.deletedReportIds.has(reportId)) {
      return { status: 404, error: "This demo report has been permanently deleted." };
    }
    const report = sandbox.medicalReports.find((r) => r.id === reportId);
    if (!report) return { status: 404, error: "Demo report not found." };
    const view = this.buildComposite(sandbox, report);
    if (!view) return { status: 404, error: "Demo report not found." };
    if (actor.role === "doctor" && view.assignment.doctorId !== actor.id) {
      return { status: 403, error: "You are not authorized to access this report." };
    }
    return { status: 200, view };
  }

  saveUploadedFile(
    sandboxId: string,
    dataUrl: string,
    fileName: string,
    claimedMimeType: string
  ): { storageRef: string; fileName: string; fileType: "application/pdf" | "image/png" | "image/jpeg"; fileSizeBytes: number } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) throw new Error("Demo session expired.");
    if (sandbox.medicalReports.length >= MAX_DEMO_REPORTS_PER_SANDBOX) {
      throw new Error(`Demo sandbox limit reached (max ${MAX_DEMO_REPORTS_PER_SANDBOX} reports). Reset the demo to continue.`);
    }
    const normalizedMime = normalizeUploadMimeType(claimedMimeType);
    if (!normalizedMime) {
      throw new Error("Unsupported file type. Only PDF, PNG, and JPEG files are allowed.");
    }
    const parsed = parseDataUrlToBuffer(dataUrl);
    if (!parsed || parsed.buffer.byteLength === 0) {
      throw new Error("Uploaded file payload is empty or invalid.");
    }
    if (parsed.buffer.byteLength > MAX_DEMO_UPLOAD_BYTES) {
      throw new Error("Demo uploads are limited to 4 MB per file.");
    }
    const safeMime = normalizeUploadMimeType(parsed.mimeType) ?? normalizedMime;
    const safeFileName = path.basename(fileName || "demo_report").replace(/[^\w.\- ()]/g, "_").slice(0, 120);
    const storageRef = makeServerId("demo_file");
    const safeDataUrl = `data:${safeMime};base64,${parsed.buffer.toString("base64")}`;

    sandbox.files.set(storageRef, {
      storageRef,
      fileName: safeFileName,
      mimeType: safeMime,
      fileSizeBytes: parsed.buffer.byteLength,
      dataUrl: safeDataUrl,
    });

    return {
      storageRef,
      fileName: safeFileName,
      fileType: safeMime,
      fileSizeBytes: parsed.buffer.byteLength,
    };
  }

  getFileData(
    sandboxId: string,
    storageRef: string,
    actor: SafeUser
  ):
    | { status: 200; dataUrl: string; mimeType: string; fileName: string; buffer: Buffer }
    | { status: 403 | 404; error: string } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return { status: 404, error: "Demo session expired." };
    if (!VALID_ID_REGEX.test(storageRef)) return { status: 404, error: "Invalid file reference." };

    const report = sandbox.medicalReports.find((r) => r.storageRef === storageRef);
    if (report && sandbox.deletedReportIds.has(report.id)) {
      return { status: 404, error: "This demo report file has been deleted." };
    }
    if (actor.role === "doctor") {
      if (!report) return { status: 403, error: "Access denied." };
      const assignment = sandbox.doctorAssignments.find((a) => a.reportId === report.id);
      if (!assignment || assignment.doctorId !== actor.id) {
        return { status: 403, error: "You are not authorized to view this demo report file." };
      }
    }

    const entry = sandbox.files.get(storageRef);
    if (!entry) return { status: 404, error: "Demo file not found." };
    const parsed = parseDataUrlToBuffer(entry.dataUrl);
    if (!parsed) return { status: 404, error: "Demo file corrupted." };
    return {
      status: 200,
      dataUrl: entry.dataUrl,
      mimeType: entry.mimeType,
      fileName: entry.fileName,
      buffer: parsed.buffer,
    };
  }

  deleteFileRef(sandboxId: string, storageRef: string): void {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return;
    sandbox.files.delete(storageRef);
  }

  createReportBundle(
    sandboxId: string,
    input: CreateReportBundlePayload,
    actor: SafeUser
  ): ReportCompositeView {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) throw new Error("Demo session expired.");
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      throw new Error("Only Admin and Laboratory Staff can upload reports.");
    }
    if (sandbox.medicalReports.length >= MAX_DEMO_REPORTS_PER_SANDBOX) {
      throw new Error(`Demo sandbox limit reached (max ${MAX_DEMO_REPORTS_PER_SANDBOX} reports).`);
    }
    const patientName = (input.patientName || "").trim();
    const uniqueFileNumber = (input.uniqueFileNumber || "").trim();
    if (!patientName || !uniqueFileNumber) {
      throw new Error("Patient name and unique file number are required.");
    }
    if (!isValidRiskLevel(input.riskLevel)) {
      throw new Error("Invalid risk level.");
    }
    const doctor = sandbox.users.find((u) => u.id === input.assignedDoctorId && u.role === "doctor");
    if (!doctor) {
      throw new Error("Assigned demo doctor was not found.");
    }
    const fileType = normalizeUploadMimeType(input.fileType);
    if (!fileType) {
      throw new Error("Unsupported report file type.");
    }
    if (!sandbox.files.has(input.storageRef)) {
      throw new Error("Uploaded demo file reference was not found.");
    }

    const now = new Date().toISOString();
    const maxSerial = sandbox.patientRecords.reduce((m, p) => Math.max(m, p.serialNumber), 0);
    const patientId = makeServerId("demo_pat");
    const reportId = makeServerId("demo_rep");
    const assignmentId = makeServerId("demo_asg");
    const aiId = makeServerId("demo_ai");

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
      fileName: path.basename(input.fileName || "demo_report").slice(0, 120),
      fileType,
      fileSizeBytes: Number(input.fileSizeBytes) || sandbox.files.get(input.storageRef)!.fileSizeBytes,
      storageRef: input.storageRef,
      uploadedByUserId: actor.id,
      uploadedByName: actor.fullName,
      laboratoryName: (input.laboratoryName || "Demo Sandbox Diagnostics Lab").trim(),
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

    sandbox.patientRecords.unshift(patient);
    sandbox.medicalReports.unshift(report);
    sandbox.doctorAssignments.unshift(assignment);
    sandbox.aiAnalyses.unshift(aiAnalysis);

    this.logAuditEvent(sandboxId, {
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_UPLOADED",
      targetType: "report",
      targetId: reportId,
      description: `[DEMO] Uploaded ${input.riskLevel} report ${uniqueFileNumber} (${patientName}) assigned to ${doctor.fullName}.`,
    });

    const view = this.buildComposite(sandbox, report);
    if (!view) throw new Error("Failed to assemble demo report.");
    return view;
  }

  updateReport(
    sandboxId: string,
    reportId: string,
    input: UpdateReportPayload,
    actor: SafeUser
  ): { status: 200; view: ReportCompositeView } | { status: 400 | 403 | 404; error: string } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return { status: 404, error: "Demo session expired." };
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      return { status: 403, error: "Only Admin and Laboratory Staff can edit reports." };
    }
    if (sandbox.deletedReportIds.has(reportId)) {
      return { status: 404, error: "This demo report has been deleted." };
    }
    const reportIdx = sandbox.medicalReports.findIndex((r) => r.id === reportId);
    if (reportIdx === -1) return { status: 404, error: "Demo report not found." };

    const report = sandbox.medicalReports[reportIdx];
    const patientIdx = sandbox.patientRecords.findIndex((p) => p.id === report.patientRecordId);
    const assignIdx = sandbox.doctorAssignments.findIndex((a) => a.reportId === reportId);
    if (patientIdx === -1 || assignIdx === -1) {
      return { status: 404, error: "Associated demo records not found." };
    }

    const now = new Date().toISOString();
    if (typeof input.patientName === "string" && input.patientName.trim()) {
      sandbox.patientRecords[patientIdx] = {
        ...sandbox.patientRecords[patientIdx],
        patientName: input.patientName.trim(),
        updatedAt: now,
      };
    }
    if (typeof input.uniqueFileNumber === "string" && input.uniqueFileNumber.trim()) {
      sandbox.patientRecords[patientIdx] = {
        ...sandbox.patientRecords[patientIdx],
        uniqueFileNumber: input.uniqueFileNumber.trim(),
        updatedAt: now,
      };
    }
    if (input.riskLevel !== undefined) {
      if (!isValidRiskLevel(input.riskLevel)) {
        return { status: 400, error: "Invalid risk level." };
      }
      sandbox.medicalReports[reportIdx] = {
        ...sandbox.medicalReports[reportIdx],
        riskLevel: input.riskLevel,
      };
    }
    if (typeof input.laboratorySummary === "string") {
      sandbox.medicalReports[reportIdx] = {
        ...sandbox.medicalReports[reportIdx],
        laboratorySummary: input.laboratorySummary.trim(),
      };
    }
    if (typeof input.laboratoryName === "string" && input.laboratoryName.trim()) {
      sandbox.medicalReports[reportIdx] = {
        ...sandbox.medicalReports[reportIdx],
        laboratoryName: input.laboratoryName.trim(),
      };
    }
    if (typeof input.departmentId === "string" && input.departmentId.trim()) {
      if (!SHARED_DEPARTMENTS.some((d) => d.id === input.departmentId)) {
        return { status: 400, error: "Invalid department." };
      }
      sandbox.doctorAssignments[assignIdx] = {
        ...sandbox.doctorAssignments[assignIdx],
        departmentId: input.departmentId,
      };
    }
    if (typeof input.assignedDoctorId === "string" && input.assignedDoctorId.trim()) {
      const doc = sandbox.users.find((u) => u.id === input.assignedDoctorId && u.role === "doctor");
      if (!doc) return { status: 400, error: "Assigned demo doctor was not found." };
      sandbox.doctorAssignments[assignIdx] = {
        ...sandbox.doctorAssignments[assignIdx],
        doctorId: doc.id,
      };
    }

    const updatedReport = sandbox.medicalReports[reportIdx];
    const updatedAssign = sandbox.doctorAssignments[assignIdx];
    const aiIdx = sandbox.aiAnalyses.findIndex((a) => a.reportId === reportId);
    if (aiIdx !== -1) {
      const isAck = sandbox.acknowledgements.some((a) => a.reportId === reportId);
      const workflowIntelligence = buildWorkflowIntelligence({
        riskLevel: updatedReport.riskLevel,
        uploadedAt: updatedReport.uploadedAt,
        isAcknowledged: isAck,
        extractionSucceeded: sandbox.aiAnalyses[aiIdx].extractionSucceeded,
        hasUncertainFields: sandbox.aiAnalyses[aiIdx].extractedTests.some(
          (t) => t.status === "Unable to Extract"
        ),
        departmentName: getDepartmentName(updatedAssign.departmentId),
      });
      const clinicalOnly = sandbox.aiAnalyses[aiIdx].explainableAlerts.filter(
        (a) => a.alertCategory === "Clinical Finding"
      );
      sandbox.aiAnalyses[aiIdx] = {
        ...sandbox.aiAnalyses[aiIdx],
        workflowIntelligence,
        explainableAlerts: [...clinicalOnly, ...buildWorkflowAlerts(workflowIntelligence)],
      };
    }

    this.logAuditEvent(sandboxId, {
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_UPDATED",
      targetType: "report",
      targetId: reportId,
      description: `[DEMO] Updated report ${sandbox.patientRecords[patientIdx].uniqueFileNumber} (${sandbox.patientRecords[patientIdx].patientName}).`,
    });

    const view = this.buildComposite(sandbox, updatedReport);
    if (!view) return { status: 404, error: "Failed to build updated demo report." };
    return { status: 200, view };
  }

  acknowledgeReport(
    sandboxId: string,
    reportId: string,
    actor: SafeUser
  ): { status: 200; acknowledgement: DoctorAcknowledgement } | { status: 403 | 404; error: string } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return { status: 404, error: "Demo session expired." };
    if (actor.role !== "doctor") {
      return { status: 403, error: "Only the assigned Doctor can acknowledge a report." };
    }
    if (sandbox.deletedReportIds.has(reportId)) {
      return { status: 404, error: "This demo report has been deleted." };
    }
    const assignment = sandbox.doctorAssignments.find((a) => a.reportId === reportId);
    if (!assignment) return { status: 404, error: "Demo report not found." };
    if (assignment.doctorId !== actor.id) {
      return { status: 403, error: "You can only acknowledge demo reports assigned to you." };
    }

    const existing = sandbox.acknowledgements.find((a) => a.reportId === reportId);
    if (existing) return { status: 200, acknowledgement: existing };

    const ack: DoctorAcknowledgement = {
      id: makeServerId("demo_ack"),
      reportId,
      doctorId: actor.id,
      doctorName: actor.fullName,
      acknowledgedAt: new Date().toISOString(),
    };
    sandbox.acknowledgements.push(ack);

    const report = sandbox.medicalReports.find((r) => r.id === reportId);
    const patient = report
      ? sandbox.patientRecords.find((p) => p.id === report.patientRecordId)
      : undefined;

    this.logAuditEvent(sandboxId, {
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_ACKNOWLEDGED",
      targetType: "report",
      targetId: reportId,
      description: `[DEMO] Acknowledged report ${patient?.uniqueFileNumber ?? reportId} (${patient?.patientName ?? "Patient"}).`,
    });

    return { status: 200, acknowledgement: ack };
  }

  deleteReport(
    sandboxId: string,
    reportId: string,
    actor: SafeUser
  ): { status: 200; deleted: true } | { status: 403 | 404; error: string } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return { status: 404, error: "Demo session expired." };
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      return {
        status: 403,
        error: "Unauthorized: Only Admin and Laboratory Staff accounts are permitted to delete medical reports.",
      };
    }

    const report = sandbox.medicalReports.find((r) => r.id === reportId);
    if (!report) {
      return { status: 404, error: "Demo report not found." };
    }

    const patient = sandbox.patientRecords.find((p) => p.id === report.patientRecordId);
    sandbox.files.delete(report.storageRef);
    sandbox.medicalReports = sandbox.medicalReports.filter((r) => r.id !== reportId);
    sandbox.patientRecords = sandbox.patientRecords.filter((p) => p.id !== report.patientRecordId);
    sandbox.doctorAssignments = sandbox.doctorAssignments.filter((a) => a.reportId !== reportId);
    sandbox.aiAnalyses = sandbox.aiAnalyses.filter((a) => a.reportId !== reportId);
    sandbox.acknowledgements = sandbox.acknowledgements.filter((a) => a.reportId !== reportId);
    sandbox.deletedReportIds.add(reportId);

    this.logAuditEvent(sandboxId, {
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "REPORT_DELETED",
      targetType: "report",
      targetId: reportId,
      description: `[DEMO] Permanently deleted demo report ${patient?.uniqueFileNumber ?? reportId} (${patient?.patientName ?? "Patient"}).`,
    });

    return { status: 200, deleted: true };
  }

  createUser(
    sandboxId: string,
    input: { fullName: string; username: string; role: UserRole; departmentId: string },
    actor: SafeUser
  ): SafeUser {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) throw new Error("Demo session expired.");
    if (actor.role !== "admin") throw new Error("Only Admin can manage demo users.");
    const normalized = input.username.trim().toLowerCase();
    if (!normalized || !input.fullName.trim()) {
      throw new Error("Full name and username are required.");
    }
    if (sandbox.users.some((u) => u.username.toLowerCase() === normalized)) {
      throw new Error(`Username "${normalized}" already exists in demo sandbox.`);
    }
    const now = new Date().toISOString();
    const created: SafeUser = {
      id: makeServerId("demo_usr"),
      fullName: input.fullName.trim(),
      username: normalized,
      role: input.role,
      departmentId: input.departmentId,
      departmentName: getDepartmentName(input.departmentId),
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    sandbox.users.unshift(created);
    this.logAuditEvent(sandboxId, {
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "USER_CREATED",
      targetType: "user",
      targetId: created.id,
      description: `[DEMO] Created fictional user ${created.fullName} (${created.role}).`,
    });
    return created;
  }

  updateUser(
    sandboxId: string,
    userId: string,
    input: { fullName: string; username: string; role: UserRole; departmentId: string },
    actor: SafeUser
  ): SafeUser {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) throw new Error("Demo session expired.");
    if (actor.role !== "admin") throw new Error("Only Admin can manage demo users.");
    const idx = sandbox.users.findIndex((u) => u.id === userId);
    if (idx === -1) throw new Error("Demo user not found.");
    const normalized = input.username.trim().toLowerCase();
    if (sandbox.users.some((u) => u.id !== userId && u.username.toLowerCase() === normalized)) {
      throw new Error(`Username "${normalized}" is already taken.`);
    }
    const updated: SafeUser = {
      ...sandbox.users[idx],
      fullName: input.fullName.trim(),
      username: normalized,
      role: input.role,
      departmentId: input.departmentId,
      departmentName: getDepartmentName(input.departmentId),
      updatedAt: new Date().toISOString(),
    };
    sandbox.users[idx] = updated;
    return updated;
  }

  setUserStatus(
    sandboxId: string,
    userId: string,
    status: AccountStatus,
    actor: SafeUser
  ): SafeUser {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) throw new Error("Demo session expired.");
    if (actor.role !== "admin") throw new Error("Only Admin can change account status.");
    if (userId === actor.id && status === "inactive") {
      throw new Error("You cannot deactivate your current demo Admin role.");
    }
    const idx = sandbox.users.findIndex((u) => u.id === userId);
    if (idx === -1) throw new Error("Demo user not found.");
    sandbox.users[idx] = {
      ...sandbox.users[idx],
      status,
      updatedAt: new Date().toISOString(),
    };
    return sandbox.users[idx];
  }

  getUsers(sandboxId: string): SafeUser[] {
    const sandbox = this.getSandbox(sandboxId);
    return sandbox ? [...sandbox.users] : [];
  }

  getAuditEvents(sandboxId: string): AuditEvent[] {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return [];
    return [...sandbox.auditEvents].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  logAuditEvent(sandboxId: string, event: Omit<AuditEvent, "id" | "timestamp">): void {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return;
    sandbox.auditEvents.unshift({
      ...event,
      id: makeServerId("demo_aud"),
      timestamp: new Date().toISOString(),
    });
    if (sandbox.auditEvents.length > 200) {
      sandbox.auditEvents = sandbox.auditEvents.slice(0, 200);
    }
  }

  getStorageUsageSummary(sandboxId: string): { usedBytes: number; estimatedLimitBytes: number } {
    const sandbox = this.getSandbox(sandboxId);
    if (!sandbox) return { usedBytes: 0, estimatedLimitBytes: 20 * 1024 * 1024 };
    let usedBytes = 0;
    for (const f of sandbox.files.values()) {
      usedBytes += f.fileSizeBytes;
    }
    return { usedBytes, estimatedLimitBytes: 20 * 1024 * 1024 };
  }
}

export const demoStore = new DemoSandboxStore();

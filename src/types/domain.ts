export type UserRole = "admin" | "laboratory" | "doctor";

export type RiskLevel = "Good" | "Medium Risk" | "High Risk";

export type AccountStatus = "active" | "inactive";

export type AppMode = "real" | "demo";

export interface RoleDefinition {
  id: UserRole;
  label: string;
  description: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string;
}

export interface User {
  id: string;
  fullName: string;
  username: string;
  /** Prototype-only credential field; replaced by server-side auth hash/JWT in production. */
  password: string;
  role: UserRole;
  departmentId: string;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SafeUser {
  id: string;
  fullName: string;
  username: string;
  role: UserRole;
  departmentId: string;
  departmentName: string;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PatientRecord {
  id: string;
  serialNumber: number;
  patientName: string;
  uniqueFileNumber: string;
  createdAt: string;
  updatedAt: string;
}

export interface MedicalReport {
  id: string;
  patientRecordId: string;
  fileName: string;
  fileType: "application/pdf" | "image/png" | "image/jpeg";
  fileSizeBytes: number;
  storageRef: string;
  uploadedByUserId: string;
  uploadedByName: string;
  laboratoryName: string;
  laboratorySummary: string;
  riskLevel: RiskLevel;
  uploadedAt: string;
}

export interface DoctorAssignment {
  id: string;
  reportId: string;
  patientRecordId: string;
  doctorId: string;
  departmentId: string;
  assignedByUserId: string;
  assignedAt: string;
}

export type ExtractedTestStatus =
  | "Normal"
  | "Abnormal"
  | "Critical"
  | "Unable to Extract";

export interface ExtractedTestResult {
  testName: string;
  measuredValue: string;
  unit: string;
  referenceRange: string;
  status: ExtractedTestStatus;
  flagExplanation: string;
}

export interface ExplainableAlert {
  id: string;
  alertCategory: "Clinical Finding" | "Workflow Delay";
  severity: "Low" | "Moderate" | "High";
  whatIdentified: string;
  triggerSource: string;
  whyFlagged: string;
  manualReviewNeeded: boolean;
}

export type WorkflowDelayRisk = "Low" | "Elevated" | "High";

export interface WorkflowIntelligence {
  modelLabel: string;
  clinicalUrgency: RiskLevel;
  workflowDelayRisk: WorkflowDelayRisk;
  priorityScoreLabel: "Standard Queue" | "Elevated Attention" | "Immediate Workflow Follow-Up";
  predictedDelayReason: string;
  unusualDelayDetected: boolean;
  missingWorkflowEvents: string[];
  communicationGaps: string[];
  disclaimer: string;
}

export interface AIAnalysisResult {
  id: string;
  reportId: string;
  engineMode:
    | "groq-ai"
    | "groq-llama-3.3-70b"
    | "ocr-rule-fallback"
    | "groq-unavailable"
    | "manual-review-required"
    | "prototype-seeded";
  groqModel?: string;
  ocrMethod?: string;
  ocrExcerpt?: string;
  extractionSucceeded: boolean;
  extractionError?: string;
  extractedTests: ExtractedTestResult[];
  relevantReportText: string;
  aiSummary: string;
  reportCategory?: string;
  clinicalContext?: string;
  riskObservations?: string[];
  extractionLimitations: string[];
  explainableAlerts: ExplainableAlert[];
  workflowIntelligence: WorkflowIntelligence;
  analyzedAt: string;
}

export interface DoctorAcknowledgement {
  id: string;
  reportId: string;
  doctorId: string;
  doctorName: string;
  acknowledgedAt: string;
}

export interface AuditEvent {
  id: string;
  actorUserId: string;
  actorName: string;
  actorRole: UserRole | "system";
  actionType:
    | "LOGIN"
    | "LOGOUT"
    | "USER_CREATED"
    | "USER_UPDATED"
    | "PASSWORD_RESET"
    | "ACCOUNT_STATUS_CHANGED"
    | "REPORT_UPLOADED"
    | "REPORT_UPDATED"
    | "REPORT_ACKNOWLEDGED"
    | "REPORT_DELETED"
    | "DEMO_DATA_RESET"
    | "INITIAL_ADMIN_CREATED";
  targetType: "user" | "report" | "system";
  targetId: string;
  description: string;
  timestamp: string;
}

export interface AuthSession {
  userId: string;
  role: UserRole;
  loggedInAt: string;
}

export interface ReportCompositeView {
  patientRecord: PatientRecord;
  report: MedicalReport;
  assignment: DoctorAssignment;
  department: Department;
  assignedDoctor: SafeUser | null;
  aiAnalysis: AIAnalysisResult | null;
  acknowledgement: DoctorAcknowledgement | null;
}

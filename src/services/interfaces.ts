import type {
  AIAnalysisResult,
  AccountStatus,
  AuditEvent,
  AuthSession,
  Department,
  DoctorAcknowledgement,
  DoctorAssignment,
  MedicalReport,
  PatientRecord,
  ReportCompositeView,
  RiskLevel,
  RoleDefinition,
  SafeUser,
  User,
  UserRole,
  AppMode,
} from "../types/domain";

export interface CreateUserInput {
  fullName: string;
  username: string;
  password: string;
  role: UserRole;
  departmentId: string;
}

export interface UpdateUserInput {
  fullName: string;
  username: string;
  role: UserRole;
  departmentId: string;
}

export interface CreateReportBundleInput {
  patientName: string;
  uniqueFileNumber: string;
  fileName: string;
  fileType: "application/pdf" | "image/png" | "image/jpeg";
  fileSizeBytes: number;
  storageRef: string;
  uploadedByUserId: string;
  uploadedByName: string;
  laboratoryName: string;
  laboratorySummary: string;
  departmentId: string;
  assignedDoctorId: string;
  riskLevel: RiskLevel;
  aiAnalysis: Omit<AIAnalysisResult, "id" | "reportId">;
}

export interface UpdateReportInput {
  patientName?: string;
  uniqueFileNumber?: string;
  laboratoryName?: string;
  laboratorySummary?: string;
  departmentId?: string;
  assignedDoctorId?: string;
  riskLevel?: RiskLevel;
}

/**
 * Migration-ready database service interface.
 * Initial prototype implements this over browser localStorage;
 * production deployment can swap in PostgreSQL / Supabase / FastAPI REST clients.
 */
export interface IDatabaseService {
  initialize(): Promise<void>;
  getRoles(): Promise<RoleDefinition[]>;
  getDepartments(): Promise<Department[]>;

  getUsers(): Promise<SafeUser[]>;
  getRawUsers(): Promise<User[]>;
  getUserById(userId: string): Promise<SafeUser | null>;
  getDoctors(): Promise<SafeUser[]>;
  getLabStaff(): Promise<SafeUser[]>;
  createUser(input: CreateUserInput, actor: SafeUser | null): Promise<SafeUser>;
  updateUser(userId: string, input: UpdateUserInput, actor: SafeUser): Promise<SafeUser>;
  resetUserPassword(userId: string, newPassword: string, actor: SafeUser): Promise<void>;
  setUserStatus(userId: string, status: AccountStatus, actor: SafeUser): Promise<SafeUser>;

  getAllReportViews(): Promise<ReportCompositeView[]>;
  getReportsForDoctor(doctorId: string): Promise<ReportCompositeView[]>;
  getReportViewById(reportId: string): Promise<ReportCompositeView | null>;
  createReportBundle(input: CreateReportBundleInput, actor: SafeUser): Promise<ReportCompositeView>;
  updateReport(reportId: string, input: UpdateReportInput, actor: SafeUser): Promise<ReportCompositeView>;
  acknowledgeReport(reportId: string, doctor: SafeUser): Promise<DoctorAcknowledgement>;
  deleteReport(reportId: string, actor: SafeUser): Promise<void>;

  getAuditEvents(): Promise<AuditEvent[]>;
  logAuditEvent(event: Omit<AuditEvent, "id" | "timestamp">): Promise<void>;
  resetDemoData(actor: SafeUser): Promise<void>;
}

/**
 * Migration-ready authentication service interface.
 * Replace with Supabase Auth or FastAPI OAuth2/JWT in production.
 */
export interface IAuthService {
  login(username: string, password: string): Promise<SafeUser>;
  logout(): Promise<void>;
  getCurrentUser(): Promise<SafeUser | null>;
  getCurrentSession(): Promise<AuthSession | null>;
  hasInitialAdmin(): Promise<boolean>;
  setupInitialAdmin(input: {
    fullName: string;
    username: string;
    password: string;
    departmentId: string;
  }): Promise<SafeUser>;
  startDemoSession(role: UserRole): Promise<SafeUser>;
  switchDemoRole(role: UserRole): Promise<SafeUser>;
  resetDemoSession(): Promise<SafeUser>;
  getActiveMode(): AppMode | null;
}

export interface StoredFileResult {
  storageRef: string;
  fileName: string;
  fileType: "application/pdf" | "image/png" | "image/jpeg";
  fileSizeBytes: number;
  previewUrl: string;
}

/**
 * Migration-ready private file storage interface.
 * Replace with Supabase Storage or private S3 signed URLs in production.
 */
export interface IStorageService {
  validateFile(file: File): { valid: boolean; error?: string };
  uploadReportFile(file: File, onProgress?: (percent: number) => void): Promise<StoredFileResult>;
  getFilePreviewUrl(storageRef: string): Promise<string | null>;
  deleteReportFile(storageRef: string): Promise<void>;
  getStorageUsageSummary(): { usedBytes: number; estimatedLimitBytes: number };
}

export interface AnalyzeReportInput {
  fileName: string;
  mimeType: "application/pdf" | "image/png" | "image/jpeg";
  dataUrl: string;
  departmentName: string;
  labRiskLevel: RiskLevel;
  laboratorySummary: string;
  uploadedAt: string;
  isAcknowledged: boolean;
}

/**
 * Migration-ready AI report extraction and workflow intelligence interface.
 * Server route calls Gemini multimodal OCR/NLP; future production can route to Python FastAPI + Scikit-learn.
 */
export interface IAIProcessingService {
  analyzeReport(input: AnalyzeReportInput): Promise<Omit<AIAnalysisResult, "id" | "reportId">>;
}

export type {
  AIAnalysisResult,
  AuditEvent,
  AuthSession,
  Department,
  DoctorAcknowledgement,
  DoctorAssignment,
  MedicalReport,
  PatientRecord,
  ReportCompositeView,
  RoleDefinition,
  SafeUser,
  User,
};

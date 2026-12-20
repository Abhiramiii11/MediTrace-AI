import type {
  CreateReportBundleInput,
  CreateUserInput,
  IDatabaseService,
  UpdateReportInput,
  UpdateUserInput,
} from "./interfaces";
import type {
  AccountStatus,
  AuditEvent,
  Department,
  DoctorAcknowledgement,
  ReportCompositeView,
  RoleDefinition,
  SafeUser,
  User,
} from "../types/domain";
import { apiFetch, getApiPrefix, setInMemoryAuthToken } from "./apiClient";

async function parseErrorResponse(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Server-backed database service.
 * Strictly separates Real Staff records (/api/prod/*) from isolated Demo sandboxes (/api/demo/*).
 * Zero patient records, reports, or credentials are persisted in browser localStorage.
 */
export class BackendDatabaseService implements IDatabaseService {
  async initialize(): Promise<void> {
    // Initialization and seeding occur authoritatively on the server.
  }

  async getRoles(): Promise<RoleDefinition[]> {
    const res = await apiFetch(`${getApiPrefix()}/roles`);
    if (!res.ok) return [];
    const data = (await res.json()) as { roles?: RoleDefinition[] };
    return Array.isArray(data.roles) ? data.roles : [];
  }

  async getDepartments(): Promise<Department[]> {
    const res = await apiFetch(`${getApiPrefix()}/departments`);
    if (!res.ok) return [];
    const data = (await res.json()) as { departments?: Department[] };
    return Array.isArray(data.departments) ? data.departments : [];
  }

  async getUsers(): Promise<SafeUser[]> {
    const res = await apiFetch(`${getApiPrefix()}/users`);
    if (!res.ok) return [];
    const data = (await res.json()) as { users?: SafeUser[] };
    return Array.isArray(data.users) ? data.users : [];
  }

  async getRawUsers(): Promise<User[]> {
    // Never expose passwords to frontend; return sanitized list cast for legacy compatibility.
    const users = await this.getUsers();
    return users.map((u) => ({
      ...u,
      password: "",
    }));
  }

  async getUserById(userId: string): Promise<SafeUser | null> {
    const users = await this.getUsers();
    return users.find((u) => u.id === userId) ?? null;
  }

  async getDoctors(): Promise<SafeUser[]> {
    const res = await apiFetch(`${getApiPrefix()}/doctors`);
    if (!res.ok) return [];
    const data = (await res.json()) as { doctors?: SafeUser[] };
    return Array.isArray(data.doctors) ? data.doctors : [];
  }

  async getLabStaff(): Promise<SafeUser[]> {
    const res = await apiFetch(`${getApiPrefix()}/lab-staff`);
    if (!res.ok) return [];
    const data = (await res.json()) as { labStaff?: SafeUser[] };
    return Array.isArray(data.labStaff) ? data.labStaff : [];
  }

  async createUser(input: CreateUserInput, _actor: SafeUser | null): Promise<SafeUser> {
    const res = await apiFetch(`${getApiPrefix()}/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to create user account."));
    }
    const data = (await res.json()) as { user: SafeUser };
    return data.user;
  }

  async updateUser(userId: string, input: UpdateUserInput, _actor: SafeUser): Promise<SafeUser> {
    const res = await apiFetch(`${getApiPrefix()}/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to update user account."));
    }
    const data = (await res.json()) as { user: SafeUser };
    return data.user;
  }

  async resetUserPassword(userId: string, newPassword: string, _actor: SafeUser): Promise<void> {
    const res = await apiFetch(
      `${getApiPrefix()}/users/${encodeURIComponent(userId)}/reset-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword }),
      }
    );
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to reset password."));
    }
  }

  async setUserStatus(
    userId: string,
    status: AccountStatus,
    _actor: SafeUser
  ): Promise<SafeUser> {
    const res = await apiFetch(
      `${getApiPrefix()}/users/${encodeURIComponent(userId)}/status`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      }
    );
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to update account status."));
    }
    const data = (await res.json()) as { user: SafeUser };
    return data.user;
  }

  async getAllReportViews(): Promise<ReportCompositeView[]> {
    const res = await apiFetch(`${getApiPrefix()}/reports`);
    if (!res.ok) return [];
    const data = (await res.json()) as { reports?: ReportCompositeView[] };
    return Array.isArray(data.reports) ? data.reports : [];
  }

  async getReportsForDoctor(doctorId: string): Promise<ReportCompositeView[]> {
    const reports = await this.getAllReportViews();
    return reports.filter((r) => r.assignment.doctorId === doctorId);
  }

  async getReportViewById(reportId: string): Promise<ReportCompositeView | null> {
    const res = await apiFetch(`${getApiPrefix()}/reports/${encodeURIComponent(reportId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { report?: ReportCompositeView };
    return data.report ?? null;
  }

  async createReportBundle(
    input: CreateReportBundleInput,
    _actor: SafeUser
  ): Promise<ReportCompositeView> {
    const res = await apiFetch(`${getApiPrefix()}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to save report record."));
    }
    const data = (await res.json()) as { report: ReportCompositeView };
    return data.report;
  }

  async updateReport(
    reportId: string,
    input: UpdateReportInput,
    _actor: SafeUser
  ): Promise<ReportCompositeView> {
    const res = await apiFetch(`${getApiPrefix()}/reports/${encodeURIComponent(reportId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to update report metadata."));
    }
    const data = (await res.json()) as { report: ReportCompositeView };
    return data.report;
  }

  async acknowledgeReport(reportId: string, _doctor: SafeUser): Promise<DoctorAcknowledgement> {
    const res = await apiFetch(
      `${getApiPrefix()}/reports/${encodeURIComponent(reportId)}/acknowledge`,
      { method: "POST" }
    );
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to acknowledge report."));
    }
    const data = (await res.json()) as { acknowledgement: DoctorAcknowledgement };
    return data.acknowledgement;
  }

  async deleteReport(reportId: string, actor: SafeUser): Promise<void> {
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      throw new Error(
        "Unauthorized: Only Admin and Laboratory Staff accounts are permitted to delete medical reports."
      );
    }
    const res = await apiFetch(`${getApiPrefix()}/reports/${encodeURIComponent(reportId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to delete medical report."));
    }
  }

  async getAuditEvents(): Promise<AuditEvent[]> {
    const res = await apiFetch(`${getApiPrefix()}/audit-events`);
    if (!res.ok) return [];
    const data = (await res.json()) as { events?: AuditEvent[] };
    return Array.isArray(data.events) ? data.events : [];
  }

  async logAuditEvent(_event: Omit<AuditEvent, "id" | "timestamp">): Promise<void> {
    // Audit logging is performed authoritatively on the backend during state-changing operations.
  }

  async resetDemoData(_actor: SafeUser): Promise<void> {
    const prefix = getApiPrefix();
    const endpoint = prefix === "/api/demo" ? "/api/demo/reset" : "/api/prod/reset-defaults";
    const res = await apiFetch(endpoint, { method: "POST" });
    if (!res.ok) {
      throw new Error(await parseErrorResponse(res, "Failed to reset records."));
    }
    const data = (await res.json().catch(() => ({}))) as { token?: string; mode?: "real" | "demo" };
    if (data.token) {
      setInMemoryAuthToken(data.token, prefix === "/api/demo" ? "demo" : "real");
    }
  }
}

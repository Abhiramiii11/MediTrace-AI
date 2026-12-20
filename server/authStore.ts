import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { AccountStatus, UserRole } from "../src/types/domain";

export interface ServerUserRecord {
  id: string;
  fullName: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  departmentId: string;
  status: AccountStatus;
}

export type SessionMode = "real" | "demo";

export interface SessionTokenPayload {
  sub: string;
  role: UserRole;
  mode: SessionMode;
  sandboxId?: string;
  iat: number;
  exp: number;
}

export interface DemoSessionInfo {
  sandboxId: string;
  userId: string;
  role: UserRole;
}

interface PersistedServerState {
  users: ServerUserRecord[];
  deletedReportIds: string[];
}

const STATE_FILE_PATH = path.resolve(process.cwd(), ".meditrace-server-state.json");
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const DEMO_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

const SESSION_SECRET: Buffer = (() => {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash("sha256").update(configured).digest();
  }
  return crypto.randomBytes(32);
})();

function hashPassword(plainPassword: string, existingSalt?: string): string {
  const salt = existingSalt ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(plainPassword: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(plainPassword, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

function signPayload(payload: SessionTokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

function verifyPayload(token: string): SessionTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as Partial<SessionTokenPayload>;
    if (
      typeof payload.sub !== "string" ||
      (payload.role !== "admin" &&
        payload.role !== "laboratory" &&
        payload.role !== "doctor") ||
      (payload.mode !== "real" && payload.mode !== "demo") ||
      typeof payload.exp !== "number" ||
      Date.now() > payload.exp
    ) {
      return null;
    }
    return payload as SessionTokenPayload;
  } catch {
    return null;
  }
}

function createDefaultUsers(): ServerUserRecord[] {
  return [
    {
      id: "usr_admin_1",
      fullName: "Elena Vance",
      username: "admin",
      passwordHash: hashPassword("Admin@123"),
      role: "admin",
      departmentId: "dept_admin",
      status: "active",
    },
    {
      id: "usr_lab_1",
      fullName: "Priya Nair",
      username: "lab.priya",
      passwordHash: hashPassword("Lab@1234"),
      role: "laboratory",
      departmentId: "dept_pathology",
      status: "active",
    },
    {
      id: "usr_lab_2",
      fullName: "Marcus Bennett",
      username: "lab.marcus",
      passwordHash: hashPassword("Lab@1234"),
      role: "laboratory",
      departmentId: "dept_hematology",
      status: "active",
    },
    {
      id: "usr_doc_1",
      fullName: "Dr. Arjun Mehta",
      username: "dr.arjun",
      passwordHash: hashPassword("Doctor@123"),
      role: "doctor",
      departmentId: "dept_cardiology",
      status: "active",
    },
    {
      id: "usr_doc_2",
      fullName: "Dr. Claire Lin",
      username: "dr.claire",
      passwordHash: hashPassword("Doctor@123"),
      role: "doctor",
      departmentId: "dept_hematology",
      status: "active",
    },
    {
      id: "usr_doc_3",
      fullName: "Dr. Samuel Okafor",
      username: "dr.samuel",
      passwordHash: hashPassword("Doctor@123"),
      role: "doctor",
      departmentId: "dept_endocrinology",
      status: "active",
    },
    {
      id: "usr_doc_4",
      fullName: "Dr. Hannah Patel",
      username: "dr.hannah",
      passwordHash: hashPassword("Doctor@123"),
      role: "doctor",
      departmentId: "dept_internal",
      status: "active",
    },
  ];
}

class ServerAuthStore {
  private users: ServerUserRecord[] = [];
  private deletedReportIds = new Set<string>();

  constructor() {
    this.loadState();
  }

  private loadState(): void {
    try {
      if (fs.existsSync(STATE_FILE_PATH)) {
        const raw = fs.readFileSync(STATE_FILE_PATH, "utf8");
        const parsed = JSON.parse(raw) as Partial<PersistedServerState>;
        if (Array.isArray(parsed.users) && parsed.users.length > 0) {
          this.users = parsed.users;
          this.deletedReportIds = new Set(
            Array.isArray(parsed.deletedReportIds)
              ? parsed.deletedReportIds.filter((id): id is string => typeof id === "string")
              : []
          );
          return;
        }
      }
    } catch (err) {
      console.warn("[MediTrace AuthStore] Failed to load state file, resetting defaults:", err);
    }

    this.users = createDefaultUsers();
    this.deletedReportIds.clear();
    this.saveState();
  }

  private saveState(): void {
    try {
      const payload: PersistedServerState = {
        users: this.users,
        deletedReportIds: Array.from(this.deletedReportIds),
      };
      fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(payload, null, 2), "utf8");
    } catch (err) {
      console.warn("[MediTrace AuthStore] Unable to persist server state:", err);
    }
  }

  authenticate(username: string, password: string): ServerUserRecord | null {
    const normalized = username.trim().toLowerCase();
    if (!normalized || !password) return null;
    const found = this.users.find((u) => u.username.toLowerCase() === normalized);
    if (!found) return null;
    if (!verifyPassword(password, found.passwordHash)) return null;
    return found;
  }

  listUsers(): ServerUserRecord[] {
    return [...this.users];
  }

  getUserById(userId: string): ServerUserRecord | null {
    return this.users.find((u) => u.id === userId) ?? null;
  }

  hasAdmin(): boolean {
    return this.users.some((u) => u.role === "admin");
  }

  signSessionToken(user: ServerUserRecord): string {
    const now = Date.now();
    return signPayload({
      sub: user.id,
      role: user.role,
      mode: "real",
      iat: now,
      exp: now + SESSION_TTL_MS,
    });
  }

  signDemoToken(sandboxId: string, userId: string, role: UserRole): string {
    const now = Date.now();
    return signPayload({
      sub: userId,
      role,
      mode: "demo",
      sandboxId,
      iat: now,
      exp: now + DEMO_SESSION_TTL_MS,
    });
  }

  inspectTokenMode(token: string): SessionMode | null {
    const payload = verifyPayload(token);
    return payload ? payload.mode : null;
  }

  verifySessionToken(token: string): ServerUserRecord | null {
    const payload = verifyPayload(token);
    if (!payload || payload.mode !== "real") return null;
    return this.getUserById(payload.sub);
  }

  verifyDemoToken(token: string): DemoSessionInfo | null {
    const payload = verifyPayload(token);
    if (
      !payload ||
      payload.mode !== "demo" ||
      typeof payload.sandboxId !== "string" ||
      !payload.sandboxId
    ) {
      return null;
    }
    return {
      sandboxId: payload.sandboxId,
      userId: payload.sub,
      role: payload.role,
    };
  }

  usernameExists(username: string, excludeUserId?: string): boolean {
    const normalized = username.trim().toLowerCase();
    return this.users.some(
      (u) => u.id !== excludeUserId && u.username.toLowerCase() === normalized
    );
  }

  upsertUserFromAdmin(input: {
    id: string;
    fullName: string;
    username: string;
    password?: string;
    role: UserRole;
    departmentId: string;
    status?: AccountStatus;
  }): ServerUserRecord {
    const normalizedUsername = input.username.trim().toLowerCase();
    const existingIndex = this.users.findIndex((u) => u.id === input.id);
    if (existingIndex >= 0) {
      const existing = this.users[existingIndex];
      const updated: ServerUserRecord = {
        ...existing,
        fullName: input.fullName.trim(),
        username: normalizedUsername,
        role: input.role,
        departmentId: input.departmentId,
        status: input.status ?? existing.status,
        passwordHash: input.password ? hashPassword(input.password) : existing.passwordHash,
      };
      this.users[existingIndex] = updated;
      this.saveState();
      return updated;
    }

    if (!input.password) {
      throw new Error("Password is required when creating a user.");
    }

    const created: ServerUserRecord = {
      id: input.id,
      fullName: input.fullName.trim(),
      username: normalizedUsername,
      passwordHash: hashPassword(input.password),
      role: input.role,
      departmentId: input.departmentId,
      status: input.status ?? "active",
    };
    this.users = [created, ...this.users];
    this.saveState();
    return created;
  }

  resetUserPassword(userId: string, newPassword: string): void {
    const idx = this.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      throw new Error("User not found.");
    }
    this.users[idx] = {
      ...this.users[idx],
      passwordHash: hashPassword(newPassword),
    };
    this.saveState();
  }

  setUserStatus(userId: string, status: AccountStatus): void {
    const idx = this.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      throw new Error("User not found.");
    }
    this.users[idx] = {
      ...this.users[idx],
      status,
    };
    this.saveState();
  }

  resetDemoState(): void {
    this.users = createDefaultUsers();
    this.deletedReportIds.clear();
    this.saveState();
  }

  markReportDeleted(reportId: string): void {
    this.deletedReportIds.add(reportId);
    this.saveState();
  }

  isReportDeleted(reportId: string): boolean {
    return this.deletedReportIds.has(reportId);
  }
}

export const serverAuthStore = new ServerAuthStore();

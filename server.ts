import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  analyzeOcrWithRules,
  analyzeWithGroq,
  extractTextFromReport,
  getCandidateGroqModels,
  isGroqConfigured,
} from "./server/reportProcessor";
import { serverAuthStore, type ServerUserRecord } from "./server/authStore";
import { productionStore } from "./server/productionStore";
import { demoStore } from "./server/demoStore";
import { VALID_ID_REGEX, getDepartmentName, makeServerId } from "./server/sharedData";
import type { AccountStatus, SafeUser, UserRole } from "./src/types/domain";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_DECODED_FILE_BYTES = 8 * 1024 * 1024; // 8 MB decoded ceiling
const REAL_COOKIE_NAME = "meditrace_session";
const DEMO_COOKIE_NAME = "meditrace_demo_session";

const SUPPORTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
]);

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function getBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice("Bearer ".length).trim();
    if (bearer) return bearer;
  }
  return null;
}

function extractRealToken(req: express.Request): string | null {
  const bearer = getBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[REAL_COOKIE_NAME] || null;
}

function extractDemoToken(req: express.Request): string | null {
  const bearer = getBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[DEMO_COOKIE_NAME] || null;
}

function setCookie(
  req: express.Request,
  res: express.Response,
  name: string,
  value: string,
  maxAgeSeconds: number
): void {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSeconds}`,
    isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax",
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

function clearCookie(req: express.Request, res: express.Response, name: string): void {
  setCookie(req, res, name, "", 0);
}

function sanitizeServerUser(user: ServerUserRecord): SafeUser {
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

function hasValidStateChangeOriginOrHeader(req: express.Request): boolean {
  if (getBearerToken(req)) {
    return true;
  }
  if (req.headers["x-requested-with"]) {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin === "string" && typeof host === "string") {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function isValidRole(role: unknown): role is UserRole {
  return role === "admin" || role === "laboratory" || role === "doctor";
}

function authenticateRealRequest(
  req: express.Request,
  res: express.Response,
  options: { requireCsrfCheck?: boolean } = {}
): ServerUserRecord | null {
  if (options.requireCsrfCheck && !hasValidStateChangeOriginOrHeader(req)) {
    res.status(403).json({
      success: false,
      error: "Cross-site request rejected. Missing required request header.",
      code: "CSRF_CHECK_FAILED",
    });
    return null;
  }

  const token = extractRealToken(req);
  if (!token) {
    res.status(401).json({
      success: false,
      error: "Authentication required.",
      code: "UNAUTHORIZED",
    });
    return null;
  }

  // Explicitly block demo tokens from ever accessing real staff/production routes
  const mode = serverAuthStore.inspectTokenMode(token);
  if (mode === "demo") {
    res.status(403).json({
      success: false,
      error: "Forbidden: Demo sessions cannot access real hospital records.",
      code: "DEMO_MODE_FORBIDDEN",
    });
    return null;
  }

  const user = serverAuthStore.verifySessionToken(token);
  if (!user) {
    res.status(401).json({
      success: false,
      error: "Invalid or expired authentication session.",
      code: "INVALID_TOKEN",
    });
    return null;
  }

  if (user.status !== "active") {
    res.status(403).json({
      success: false,
      error: "This account is deactivated.",
      code: "ACCOUNT_INACTIVE",
    });
    return null;
  }

  return user;
}

function authenticateDemoRequest(
  req: express.Request,
  res: express.Response,
  options: { requireCsrfCheck?: boolean } = {}
): { sandboxId: string; user: SafeUser } | null {
  if (options.requireCsrfCheck && !hasValidStateChangeOriginOrHeader(req)) {
    res.status(403).json({
      success: false,
      error: "Cross-site request rejected. Missing required request header.",
      code: "CSRF_CHECK_FAILED",
    });
    return null;
  }

  const token = extractDemoToken(req);
  if (!token) {
    res.status(401).json({
      success: false,
      error: "Demo session required. Please start a demo session.",
      code: "DEMO_UNAUTHORIZED",
    });
    return null;
  }

  const mode = serverAuthStore.inspectTokenMode(token);
  if (mode === "real") {
    res.status(403).json({
      success: false,
      error: "Forbidden: Real staff sessions must use production endpoints.",
      code: "REAL_MODE_MISMATCH",
    });
    return null;
  }

  const demoInfo = serverAuthStore.verifyDemoToken(token);
  if (!demoInfo) {
    res.status(401).json({
      success: false,
      error: "Invalid or expired demo session.",
      code: "DEMO_INVALID_TOKEN",
    });
    return null;
  }

  const user = demoStore.getSandboxUser(demoInfo.sandboxId, demoInfo.userId);
  if (!user) {
    res.status(401).json({
      success: false,
      error: "Demo sandbox expired or was closed. Please start a new demo session.",
      code: "DEMO_SANDBOX_EXPIRED",
    });
    return null;
  }

  return { sandboxId: demoInfo.sandboxId, user };
}

function authenticateEitherForAi(
  req: express.Request,
  res: express.Response
): { mode: "real" | "demo"; role: UserRole; userId: string; sandboxId?: string } | null {
  if (!hasValidStateChangeOriginOrHeader(req)) {
    res.status(403).json({
      success: false,
      error: "Cross-site request rejected.",
      code: "CSRF_CHECK_FAILED",
    });
    return null;
  }

  const bearer = getBearerToken(req);
  const cookies = parseCookies(req.headers.cookie);
  const candidateToken = bearer || cookies[REAL_COOKIE_NAME] || cookies[DEMO_COOKIE_NAME] || null;

  if (!candidateToken) {
    res.status(401).json({
      success: false,
      error: "Authentication required to run medical report AI analysis.",
      code: "UNAUTHORIZED",
    });
    return null;
  }

  const mode = serverAuthStore.inspectTokenMode(candidateToken);
  if (mode === "real") {
    const user = serverAuthStore.verifySessionToken(candidateToken);
    if (!user || user.status !== "active") {
      res.status(401).json({
        success: false,
        error: "Invalid or expired staff session.",
        code: "INVALID_TOKEN",
      });
      return null;
    }
    if (user.role !== "admin" && user.role !== "laboratory") {
      res.status(403).json({
        success: false,
        error: "Only Admin and Laboratory Staff may run report analysis.",
        code: "FORBIDDEN_ROLE",
      });
      return null;
    }
    return { mode: "real", role: user.role, userId: user.id };
  }

  if (mode === "demo") {
    const info = serverAuthStore.verifyDemoToken(candidateToken);
    if (!info) {
      res.status(401).json({
        success: false,
        error: "Invalid or expired demo session.",
        code: "DEMO_INVALID_TOKEN",
      });
      return null;
    }
    const demoUser = demoStore.getSandboxUser(info.sandboxId, info.userId);
    if (!demoUser) {
      res.status(401).json({
        success: false,
        error: "Demo session expired.",
        code: "DEMO_SANDBOX_EXPIRED",
      });
      return null;
    }
    if (demoUser.role !== "admin" && demoUser.role !== "laboratory") {
      res.status(403).json({
        success: false,
        error: "Only Admin and Laboratory Staff may run report analysis.",
        code: "FORBIDDEN_ROLE",
      });
      return null;
    }
    return { mode: "demo", role: demoUser.role, userId: demoUser.id, sandboxId: info.sandboxId };
  }

  res.status(401).json({
    success: false,
    error: "Invalid authentication token.",
    code: "INVALID_TOKEN",
  });
  return null;
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", async (_req, res) => {
    const aiConfigured = isGroqConfigured();
    const candidates = aiConfigured ? await getCandidateGroqModels() : [];
    res.json({
      status: "ok",
      service: "MediTrace AI Server",
      aiProvider: "groq",
      groqModel: candidates[0] ?? "unavailable",
      aiConfigured,
    });
  });

  // =========================================================================
  // REAL STAFF AUTHENTICATION ROUTES (Strictly mode: "real")
  // =========================================================================

  app.get("/api/auth/has-initial-admin", (_req, res) => {
    res.json({ success: true, hasInitialAdmin: serverAuthStore.hasAdmin() });
  });

  app.post("/api/auth/login", (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string") {
      res.status(400).json({
        success: false,
        error: "Username and password are required.",
        code: "INVALID_CREDENTIALS_PAYLOAD",
      });
      return;
    }

    const user = serverAuthStore.authenticate(username, password);
    if (!user) {
      res.status(401).json({
        success: false,
        error: "Invalid username or password. Please verify your credentials.",
        code: "INVALID_CREDENTIALS",
      });
      return;
    }

    if (user.status !== "active") {
      res.status(403).json({
        success: false,
        error: "This account is currently deactivated. Contact your hospital administrator.",
        code: "ACCOUNT_INACTIVE",
      });
      return;
    }

    // Clear any leftover demo cookie when signing into real staff mode
    clearCookie(req, res, DEMO_COOKIE_NAME);
    const token = serverAuthStore.signSessionToken(user);
    setCookie(req, res, REAL_COOKIE_NAME, token, 86400);

    productionStore.logAuditEvent({
      actorUserId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actionType: "LOGIN",
      targetType: "user",
      targetId: user.id,
      description: `${user.fullName} (${user.role}) signed in.`,
    });

    res.json({
      success: true,
      mode: "real",
      token,
      user: sanitizeServerUser(user),
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = extractRealToken(req);
    const user = token ? serverAuthStore.verifySessionToken(token) : null;
    clearCookie(req, res, REAL_COOKIE_NAME);
    if (user) {
      productionStore.logAuditEvent({
        actorUserId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actionType: "LOGOUT",
        targetType: "user",
        targetId: user.id,
        description: `${user.fullName} signed out.`,
      });
    }
    res.json({ success: true });
  });

  app.get("/api/auth/me", (req, res) => {
    const user = authenticateRealRequest(req, res);
    if (!user) return;
    res.json({
      success: true,
      mode: "real",
      user: sanitizeServerUser(user),
    });
  });

  app.post("/api/auth/setup-initial-admin", (req, res) => {
    if (serverAuthStore.hasAdmin()) {
      res.status(403).json({
        success: false,
        error: "Initial administrator setup is locked because an Admin account already exists.",
        code: "ADMIN_ALREADY_EXISTS",
      });
      return;
    }

    const { fullName, username, password, departmentId } = req.body ?? {};
    if (
      typeof fullName !== "string" ||
      !fullName.trim() ||
      typeof username !== "string" ||
      !username.trim() ||
      typeof password !== "string" ||
      password.length < 6 ||
      typeof departmentId !== "string"
    ) {
      res.status(400).json({
        success: false,
        error: "Valid administrator account fields are required.",
        code: "INVALID_ADMIN_SETUP",
      });
      return;
    }

    const id = makeServerId("usr_admin");
    const created = serverAuthStore.upsertUserFromAdmin({
      id,
      fullName,
      username,
      password,
      role: "admin",
      departmentId,
      status: "active",
    });

    const token = serverAuthStore.signSessionToken(created);
    setCookie(req, res, REAL_COOKIE_NAME, token, 86400);

    productionStore.logAuditEvent({
      actorUserId: created.id,
      actorName: created.fullName,
      actorRole: created.role,
      actionType: "INITIAL_ADMIN_CREATED",
      targetType: "user",
      targetId: created.id,
      description: `Initial administrator account created for ${created.fullName}.`,
    });

    res.status(201).json({
      success: true,
      mode: "real",
      token,
      user: sanitizeServerUser(created),
    });
  });

  // Back-compat admin auth routes (strictly real Admin only)
  app.post("/api/auth/admin/users", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can manage user accounts.", code: "FORBIDDEN" });
      return;
    }
    const { id, fullName, username, password, role, departmentId, status } = req.body ?? {};
    const targetId = typeof id === "string" && VALID_ID_REGEX.test(id) ? id : makeServerId("usr");
    if (
      typeof fullName !== "string" || !fullName.trim() ||
      typeof username !== "string" || !username.trim() ||
      !isValidRole(role) ||
      typeof departmentId !== "string"
    ) {
      res.status(400).json({ success: false, error: "Invalid user account payload.", code: "INVALID_USER_PAYLOAD" });
      return;
    }
    try {
      const saved = serverAuthStore.upsertUserFromAdmin({
        id: targetId,
        fullName,
        username,
        password: typeof password === "string" && password ? password : undefined,
        role,
        departmentId,
        status: status === "inactive" ? "inactive" : "active",
      });
      res.json({ success: true, user: sanitizeServerUser(saved) });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to save user.", code: "USER_SAVE_FAILED" });
    }
  });

  app.post("/api/auth/admin/users/:userId/reset-password", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can reset user passwords.", code: "FORBIDDEN" });
      return;
    }
    const { userId } = req.params;
    const { newPassword } = req.body ?? {};
    if (!VALID_ID_REGEX.test(userId) || typeof newPassword !== "string" || newPassword.length < 6) {
      res.status(400).json({ success: false, error: "A valid userId and password (min 6 characters) are required.", code: "INVALID_PASSWORD_RESET" });
      return;
    }
    try {
      serverAuthStore.resetUserPassword(userId, newPassword);
      productionStore.logAuditEvent({
        actorUserId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actionType: "PASSWORD_RESET",
        targetType: "user",
        targetId: userId,
        description: `Reset password for staff account ${userId}.`,
      });
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(404).json({ success: false, error: err instanceof Error ? err.message : "User not found.", code: "USER_NOT_FOUND" });
    }
  });

  app.post("/api/auth/admin/users/:userId/status", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can change account status.", code: "FORBIDDEN" });
      return;
    }
    const { userId } = req.params;
    const { status } = req.body ?? {};
    if (!VALID_ID_REGEX.test(userId) || (status !== "active" && status !== "inactive")) {
      res.status(400).json({ success: false, error: "Invalid account status update request.", code: "INVALID_STATUS_PAYLOAD" });
      return;
    }
    if (userId === actor.id && status === "inactive") {
      res.status(400).json({ success: false, error: "You cannot deactivate your own active Admin session.", code: "SELF_DEACTIVATE_BLOCKED" });
      return;
    }
    try {
      serverAuthStore.setUserStatus(userId, status as AccountStatus);
      res.json({ success: true, user: productionStore.getUserById(userId) });
    } catch (err: unknown) {
      res.status(404).json({ success: false, error: err instanceof Error ? err.message : "User not found.", code: "USER_NOT_FOUND" });
    }
  });

  // Back-compat delete/status routes (strictly real mode!)
  app.get("/api/reports/:reportId/status", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report identifier.", code: "INVALID_REPORT_ID" });
      return;
    }
    res.json({ success: true, reportId, deleted: serverAuthStore.isReportDeleted(reportId) });
  });

  app.delete("/api/reports/:reportId", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report identifier.", code: "INVALID_REPORT_ID" });
      return;
    }
    const result = productionStore.deleteReport(reportId, actor);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error, code: result.status === 403 ? "FORBIDDEN_ROLE" : "NOT_FOUND" });
      return;
    }
    res.json({ success: true, deleted: true, reportId, deletedBy: sanitizeServerUser(actor) });
  });

  // =========================================================================
  // PRODUCTION DATA & FILE ROUTES (/api/prod/* — Strictly mode: "real")
  // =========================================================================

  app.get("/api/prod/roles", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    res.json({ success: true, roles: productionStore.getRoles() });
  });

  app.get("/api/prod/departments", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    res.json({ success: true, departments: productionStore.getDepartments() });
  });

  app.get("/api/prod/users", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    // Admin gets full directory; Lab/Doctor get directory for doctor assignment/display (no passwords ever)
    const users = productionStore.getUsers();
    if (actor.role === "admin") {
      res.json({ success: true, users });
      return;
    }
    if (actor.role === "laboratory") {
      res.json({ success: true, users: users.filter((u) => u.role === "doctor" || u.id === actor.id) });
      return;
    }
    // Doctors only receive their own profile
    res.json({ success: true, users: users.filter((u) => u.id === actor.id) });
  });

  app.get("/api/prod/doctors", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    if (actor.role === "doctor") {
      res.json({ success: true, doctors: productionStore.getDoctors().filter((d) => d.id === actor.id) });
      return;
    }
    res.json({ success: true, doctors: productionStore.getDoctors() });
  });

  app.get("/api/prod/lab-staff", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can view laboratory staff directory.", code: "FORBIDDEN" });
      return;
    }
    res.json({ success: true, labStaff: productionStore.getLabStaff() });
  });

  app.post("/api/prod/users", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can create accounts.", code: "FORBIDDEN" });
      return;
    }
    const { fullName, username, password, role, departmentId } = req.body ?? {};
    if (
      typeof fullName !== "string" || !fullName.trim() ||
      typeof username !== "string" || !username.trim() ||
      typeof password !== "string" || password.length < 6 ||
      !isValidRole(role) ||
      typeof departmentId !== "string"
    ) {
      res.status(400).json({ success: false, error: "Valid name, username, password (min 6 chars), role, and department are required.", code: "INVALID_USER_PAYLOAD" });
      return;
    }
    if (serverAuthStore.usernameExists(username)) {
      res.status(409).json({ success: false, error: `Username "${username.trim()}" is already registered.`, code: "USERNAME_EXISTS" });
      return;
    }
    try {
      const created = serverAuthStore.upsertUserFromAdmin({
        id: makeServerId("usr"),
        fullName,
        username,
        password,
        role,
        departmentId,
        status: "active",
      });
      productionStore.logAuditEvent({
        actorUserId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actionType: "USER_CREATED",
        targetType: "user",
        targetId: created.id,
        description: `Created ${role} account for ${created.fullName} (@${created.username}).`,
      });
      res.status(201).json({ success: true, user: sanitizeServerUser(created) });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to create user.", code: "USER_CREATE_FAILED" });
    }
  });

  app.patch("/api/prod/users/:userId", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can update accounts.", code: "FORBIDDEN" });
      return;
    }
    const { userId } = req.params;
    const { fullName, username, role, departmentId } = req.body ?? {};
    if (
      !VALID_ID_REGEX.test(userId) ||
      typeof fullName !== "string" || !fullName.trim() ||
      typeof username !== "string" || !username.trim() ||
      !isValidRole(role) ||
      typeof departmentId !== "string"
    ) {
      res.status(400).json({ success: false, error: "Invalid user update payload.", code: "INVALID_USER_PAYLOAD" });
      return;
    }
    const existing = serverAuthStore.getUserById(userId);
    if (!existing) {
      res.status(404).json({ success: false, error: "User account not found.", code: "USER_NOT_FOUND" });
      return;
    }
    if (serverAuthStore.usernameExists(username, userId)) {
      res.status(409).json({ success: false, error: `Username "${username.trim()}" is already registered.`, code: "USERNAME_EXISTS" });
      return;
    }
    const updated = serverAuthStore.upsertUserFromAdmin({
      id: userId,
      fullName,
      username,
      role,
      departmentId,
      status: existing.status,
    });
    productionStore.logAuditEvent({
      actorUserId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actionType: "USER_UPDATED",
      targetType: "user",
      targetId: userId,
      description: `Updated account details for ${updated.fullName}.`,
    });
    res.json({ success: true, user: sanitizeServerUser(updated) });
  });

  app.post("/api/prod/users/:userId/reset-password", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can reset passwords.", code: "FORBIDDEN" });
      return;
    }
    const { userId } = req.params;
    const { newPassword } = req.body ?? {};
    if (!VALID_ID_REGEX.test(userId) || typeof newPassword !== "string" || newPassword.length < 6) {
      res.status(400).json({ success: false, error: "Password must be at least 6 characters.", code: "INVALID_PASSWORD" });
      return;
    }
    try {
      serverAuthStore.resetUserPassword(userId, newPassword);
      productionStore.logAuditEvent({
        actorUserId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actionType: "PASSWORD_RESET",
        targetType: "user",
        targetId: userId,
        description: `Administrator reset password for user ${userId}.`,
      });
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(404).json({ success: false, error: err instanceof Error ? err.message : "User not found.", code: "USER_NOT_FOUND" });
    }
  });

  app.post("/api/prod/users/:userId/status", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can change account status.", code: "FORBIDDEN" });
      return;
    }
    const { userId } = req.params;
    const { status } = req.body ?? {};
    if (!VALID_ID_REGEX.test(userId) || (status !== "active" && status !== "inactive")) {
      res.status(400).json({ success: false, error: "Invalid account status.", code: "INVALID_STATUS" });
      return;
    }
    if (userId === actor.id && status === "inactive") {
      res.status(400).json({ success: false, error: "You cannot deactivate your own active Admin session.", code: "SELF_DEACTIVATE" });
      return;
    }
    try {
      serverAuthStore.setUserStatus(userId, status as AccountStatus);
      const user = productionStore.getUserById(userId);
      productionStore.logAuditEvent({
        actorUserId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actionType: "ACCOUNT_STATUS_CHANGED",
        targetType: "user",
        targetId: userId,
        description: `Set account status to ${status} for ${user?.fullName ?? userId}.`,
      });
      res.json({ success: true, user });
    } catch (err: unknown) {
      res.status(404).json({ success: false, error: err instanceof Error ? err.message : "User not found.", code: "USER_NOT_FOUND" });
    }
  });

  app.get("/api/prod/reports", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    res.json({ success: true, reports: productionStore.getAllReportViews(actor) });
  });

  app.get("/api/prod/reports/:reportId", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report identifier.", code: "INVALID_REPORT_ID" });
      return;
    }
    const result = productionStore.getReportViewById(reportId, actor);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error, code: result.status === 403 ? "FORBIDDEN" : "NOT_FOUND" });
      return;
    }
    res.json({ success: true, report: result.view });
  });

  app.get("/api/prod/reports/:reportId/status", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report identifier.", code: "INVALID_REPORT_ID" });
      return;
    }
    res.json({ success: true, reportId, deleted: serverAuthStore.isReportDeleted(reportId) });
  });

  app.post("/api/prod/files", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      res.status(403).json({ success: false, error: "Only Admin and Laboratory Staff can upload files.", code: "FORBIDDEN" });
      return;
    }
    const { dataUrl, fileName, mimeType } = req.body ?? {};
    if (typeof dataUrl !== "string" || typeof fileName !== "string" || typeof mimeType !== "string") {
      res.status(400).json({ success: false, error: "Missing file upload payload.", code: "INVALID_FILE_PAYLOAD" });
      return;
    }
    try {
      const saved = productionStore.saveUploadedFile(dataUrl, fileName, mimeType);
      res.status(201).json({ success: true, file: saved });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "File upload failed.", code: "FILE_UPLOAD_FAILED" });
    }
  });

  app.get("/api/prod/files/:storageRef", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    const result = productionStore.getFileData(req.params.storageRef, actor);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error, code: result.status === 403 ? "FORBIDDEN" : "NOT_FOUND" });
      return;
    }
    res.json({
      success: true,
      dataUrl: result.dataUrl,
      mimeType: result.mimeType,
      fileName: result.fileName,
    });
  });

  app.get("/api/prod/reports/:reportId/file", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    const viewRes = productionStore.getReportViewById(req.params.reportId, actor);
    if (viewRes.status !== 200) {
      res.status(viewRes.status).json({ success: false, error: viewRes.error });
      return;
    }
    const fileRes = productionStore.getFileData(viewRes.view.report.storageRef, actor);
    if (fileRes.status !== 200) {
      res.status(fileRes.status).json({ success: false, error: fileRes.error });
      return;
    }
    res.setHeader("Content-Type", fileRes.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${fileRes.fileName.replace(/["\r\n]/g, "_")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(fileRes.buffer);
  });

  app.delete("/api/prod/files/:storageRef", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      res.status(403).json({ success: false, error: "Forbidden.", code: "FORBIDDEN" });
      return;
    }
    productionStore.deleteFileRef(req.params.storageRef);
    res.json({ success: true });
  });

  app.post("/api/prod/reports", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin" && actor.role !== "laboratory") {
      res.status(403).json({ success: false, error: "Only Admin and Laboratory Staff can create reports.", code: "FORBIDDEN" });
      return;
    }
    try {
      const created = productionStore.createReportBundle(req.body, actor);
      res.status(201).json({ success: true, report: created });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to create report.", code: "REPORT_CREATE_FAILED" });
    }
  });

  app.patch("/api/prod/reports/:reportId", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report ID.", code: "INVALID_REPORT_ID" });
      return;
    }
    const result = productionStore.updateReport(reportId, req.body ?? {}, actor);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, report: result.view });
  });

  app.post("/api/prod/reports/:reportId/acknowledge", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report ID.", code: "INVALID_REPORT_ID" });
      return;
    }
    const result = productionStore.acknowledgeReport(reportId, actor);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, acknowledgement: result.acknowledgement });
  });

  app.delete("/api/prod/reports/:reportId", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    const { reportId } = req.params;
    if (!VALID_ID_REGEX.test(reportId)) {
      res.status(400).json({ success: false, error: "Invalid report ID.", code: "INVALID_REPORT_ID" });
      return;
    }
    const result = productionStore.deleteReport(reportId, actor);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, deleted: true, reportId });
  });

  app.get("/api/prod/audit-events", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can view audit events.", code: "FORBIDDEN" });
      return;
    }
    res.json({ success: true, events: productionStore.getAuditEvents() });
  });

  app.get("/api/prod/storage-summary", (req, res) => {
    const actor = authenticateRealRequest(req, res);
    if (!actor) return;
    res.json({ success: true, summary: productionStore.getStorageUsageSummary() });
  });

  app.post("/api/prod/reset-defaults", (req, res) => {
    const actor = authenticateRealRequest(req, res, { requireCsrfCheck: true });
    if (!actor) return;
    if (actor.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Administrators can restore default records.", code: "FORBIDDEN" });
      return;
    }
    productionStore.resetDefaults(actor);
    const adminUser = serverAuthStore.getUserById("usr_admin_1");
    if (adminUser) {
      const token = serverAuthStore.signSessionToken(adminUser);
      setCookie(req, res, REAL_COOKIE_NAME, token, 86400);
      res.json({ success: true, token });
      return;
    }
    res.json({ success: true });
  });

  // =========================================================================
  // ISOLATED PUBLIC DEMO SANDBOX ROUTES (/api/demo/* — Strictly mode: "demo")
  // =========================================================================

  app.post("/api/demo/start", (req, res) => {
    const { role } = req.body ?? {};
    const selectedRole: UserRole = isValidRole(role) ? role : "admin";

    // Always create a brand new isolated sandbox reset to clean sample state
    const { sandbox, user } = demoStore.createSandbox(selectedRole);
    const token = serverAuthStore.signDemoToken(sandbox.sandboxId, user.id, user.role);
    setCookie(req, res, DEMO_COOKIE_NAME, token, 7200);

    res.status(201).json({
      success: true,
      mode: "demo",
      token,
      user,
    });
  });

  app.get("/api/demo/me", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    res.json({ success: true, mode: "demo", user: session.user });
  });

  app.post("/api/demo/switch-role", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    const { role } = req.body ?? {};
    if (!isValidRole(role)) {
      res.status(400).json({ success: false, error: "Invalid demo role.", code: "INVALID_ROLE" });
      return;
    }
    const targetUserId = demoStore.getRoleDefaultUserId(role);
    const nextUser = demoStore.getSandboxUser(session.sandboxId, targetUserId);
    if (!nextUser) {
      res.status(404).json({ success: false, error: "Demo role user not found." });
      return;
    }
    const token = serverAuthStore.signDemoToken(session.sandboxId, nextUser.id, nextUser.role);
    setCookie(req, res, DEMO_COOKIE_NAME, token, 7200);
    res.json({ success: true, mode: "demo", token, user: nextUser });
  });

  app.post("/api/demo/reset", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    const reset = demoStore.resetSandbox(session.sandboxId, session.user.role);
    if (!reset) {
      res.status(404).json({ success: false, error: "Demo sandbox not found." });
      return;
    }
    const token = serverAuthStore.signDemoToken(session.sandboxId, reset.user.id, reset.user.role);
    setCookie(req, res, DEMO_COOKIE_NAME, token, 7200);
    res.json({ success: true, mode: "demo", token, user: reset.user });
  });

  app.post("/api/demo/logout", (req, res) => {
    const token = extractDemoToken(req);
    const info = token ? serverAuthStore.verifyDemoToken(token) : null;
    if (info) {
      demoStore.destroySandbox(info.sandboxId);
    }
    clearCookie(req, res, DEMO_COOKIE_NAME);
    res.json({ success: true });
  });

  app.get("/api/demo/roles", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    res.json({ success: true, roles: demoStore.getRoles() });
  });

  app.get("/api/demo/departments", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    res.json({ success: true, departments: demoStore.getDepartments() });
  });

  app.get("/api/demo/users", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    const users = demoStore.getUsers(session.sandboxId);
    if (session.user.role === "admin") {
      res.json({ success: true, users });
      return;
    }
    if (session.user.role === "laboratory") {
      res.json({ success: true, users: users.filter((u) => u.role === "doctor" || u.id === session.user.id) });
      return;
    }
    res.json({ success: true, users: users.filter((u) => u.id === session.user.id) });
  });

  app.get("/api/demo/doctors", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    const doctors = demoStore.getUsers(session.sandboxId).filter((u) => u.role === "doctor");
    if (session.user.role === "doctor") {
      res.json({ success: true, doctors: doctors.filter((d) => d.id === session.user.id) });
      return;
    }
    res.json({ success: true, doctors });
  });

  app.get("/api/demo/lab-staff", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    if (session.user.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Demo Admin can view laboratory staff directory." });
      return;
    }
    const labStaff = demoStore.getUsers(session.sandboxId).filter((u) => u.role === "laboratory");
    res.json({ success: true, labStaff });
  });

  app.post("/api/demo/users", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Admin can create demo users." });
      return;
    }
    const { fullName, username, role, departmentId } = req.body ?? {};
    if (typeof fullName !== "string" || typeof username !== "string" || !isValidRole(role) || typeof departmentId !== "string") {
      res.status(400).json({ success: false, error: "Invalid demo user payload." });
      return;
    }
    try {
      const created = demoStore.createUser(session.sandboxId, { fullName, username, role, departmentId }, session.user);
      res.status(201).json({ success: true, user: created });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to create demo user." });
    }
  });

  app.patch("/api/demo/users/:userId", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Admin can update demo users." });
      return;
    }
    const { fullName, username, role, departmentId } = req.body ?? {};
    if (typeof fullName !== "string" || typeof username !== "string" || !isValidRole(role) || typeof departmentId !== "string") {
      res.status(400).json({ success: false, error: "Invalid demo user payload." });
      return;
    }
    try {
      const updated = demoStore.updateUser(session.sandboxId, req.params.userId, { fullName, username, role, departmentId }, session.user);
      res.json({ success: true, user: updated });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to update demo user." });
    }
  });

  app.post("/api/demo/users/:userId/reset-password", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Admin can reset demo user passwords." });
      return;
    }
    res.json({ success: true });
  });

  app.post("/api/demo/users/:userId/status", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Admin can update demo account status." });
      return;
    }
    const { status } = req.body ?? {};
    if (status !== "active" && status !== "inactive") {
      res.status(400).json({ success: false, error: "Invalid status." });
      return;
    }
    try {
      const updated = demoStore.setUserStatus(session.sandboxId, req.params.userId, status as AccountStatus, session.user);
      res.json({ success: true, user: updated });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to update status." });
    }
  });

  app.get("/api/demo/reports", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    res.json({ success: true, reports: demoStore.getAllReportViews(session.sandboxId, session.user) });
  });

  app.get("/api/demo/reports/:reportId", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    const result = demoStore.getReportViewById(session.sandboxId, req.params.reportId, session.user);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, report: result.view });
  });

  app.get("/api/demo/reports/:reportId/status", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    const sandbox = demoStore.getSandbox(session.sandboxId);
    res.json({
      success: true,
      reportId: req.params.reportId,
      deleted: sandbox ? sandbox.deletedReportIds.has(req.params.reportId) : true,
    });
  });

  app.post("/api/demo/files", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin" && session.user.role !== "laboratory") {
      res.status(403).json({ success: false, error: "Only Admin and Laboratory Staff can upload demo files." });
      return;
    }
    const { dataUrl, fileName, mimeType } = req.body ?? {};
    if (typeof dataUrl !== "string" || typeof fileName !== "string" || typeof mimeType !== "string") {
      res.status(400).json({ success: false, error: "Missing file upload payload." });
      return;
    }
    try {
      const saved = demoStore.saveUploadedFile(session.sandboxId, dataUrl, fileName, mimeType);
      res.status(201).json({ success: true, file: saved });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Demo file upload failed." });
    }
  });

  app.get("/api/demo/files/:storageRef", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    const result = demoStore.getFileData(session.sandboxId, req.params.storageRef, session.user);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({
      success: true,
      dataUrl: result.dataUrl,
      mimeType: result.mimeType,
      fileName: result.fileName,
    });
  });

  app.delete("/api/demo/files/:storageRef", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin" && session.user.role !== "laboratory") {
      res.status(403).json({ success: false, error: "Forbidden." });
      return;
    }
    demoStore.deleteFileRef(session.sandboxId, req.params.storageRef);
    res.json({ success: true });
  });

  app.post("/api/demo/reports", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    if (session.user.role !== "admin" && session.user.role !== "laboratory") {
      res.status(403).json({ success: false, error: "Only Admin and Laboratory Staff can create demo reports." });
      return;
    }
    try {
      const created = demoStore.createReportBundle(session.sandboxId, req.body, session.user);
      res.status(201).json({ success: true, report: created });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : "Failed to create demo report." });
    }
  });

  app.patch("/api/demo/reports/:reportId", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    const result = demoStore.updateReport(session.sandboxId, req.params.reportId, req.body ?? {}, session.user);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, report: result.view });
  });

  app.post("/api/demo/reports/:reportId/acknowledge", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    const result = demoStore.acknowledgeReport(session.sandboxId, req.params.reportId, session.user);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, acknowledgement: result.acknowledgement });
  });

  app.delete("/api/demo/reports/:reportId", (req, res) => {
    const session = authenticateDemoRequest(req, res, { requireCsrfCheck: true });
    if (!session) return;
    const result = demoStore.deleteReport(session.sandboxId, req.params.reportId, session.user);
    if (result.status !== 200) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, deleted: true, reportId: req.params.reportId });
  });

  app.get("/api/demo/audit-events", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    if (session.user.role !== "admin") {
      res.status(403).json({ success: false, error: "Only Demo Admin can view audit events." });
      return;
    }
    res.json({ success: true, events: demoStore.getAuditEvents(session.sandboxId) });
  });

  app.get("/api/demo/storage-summary", (req, res) => {
    const session = authenticateDemoRequest(req, res);
    if (!session) return;
    res.json({ success: true, summary: demoStore.getStorageUsageSummary(session.sandboxId) });
  });

  // =========================================================================
  // GROQ AI + OCR ENDPOINT (Authenticated Admin/Lab in Real or Demo mode)
  // =========================================================================

  app.post("/api/ai/analyze-report", async (req, res) => {
    const auth = authenticateEitherForAi(req, res);
    if (!auth) return;

    if (auth.mode === "demo" && auth.sandboxId) {
      if (!demoStore.checkAiRateLimit(auth.sandboxId)) {
        res.status(429).json({
          error: "Demo AI analysis limit reached for this session. Please try again later.",
          code: "DEMO_RATE_LIMIT",
        });
        return;
      }
    }

    try {
      const {
        fileName,
        mimeType,
        base64Data,
        departmentName,
        labRiskLevel,
        laboratorySummary,
      } = req.body ?? {};

      if (
        typeof fileName !== "string" ||
        typeof mimeType !== "string" ||
        typeof base64Data !== "string" ||
        !fileName.trim() ||
        !mimeType.trim() ||
        !base64Data.trim()
      ) {
        res.status(400).json({
          error: "Missing required report file payload (fileName, mimeType, base64Data).",
          code: "INVALID_REQUEST",
        });
        return;
      }

      const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;
      if (!SUPPORTED_MIME_TYPES.has(normalizedMime)) {
        res.status(400).json({
          error: "Unsupported file format. Only PDF, PNG, and JPG/JPEG are accepted.",
          code: "UNSUPPORTED_MIME_TYPE",
        });
        return;
      }

      const cleanBase64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
      const fileBuffer = Buffer.from(cleanBase64, "base64");
      if (!fileBuffer.length || fileBuffer.length > MAX_DECODED_FILE_BYTES) {
        res.status(400).json({
          error: "Uploaded file payload is empty or exceeds the maximum supported size.",
          code: "INVALID_FILE_SIZE",
        });
        return;
      }

      const ocrResult = await extractTextFromReport(fileBuffer, normalizedMime);
      if (ocrResult.ocrMethod === "failed" || !ocrResult.text.trim()) {
        const ocrErr =
          ocrResult.error ||
          "Manual Review Required: OCR could not extract readable text from the uploaded document.";
        console.error("[MediTrace AI Server] OCR failed:", {
          fileName: fileName.trim(),
          mimeType: normalizedMime,
          ocrMethod: ocrResult.ocrMethod,
          error: ocrErr,
        });
        res.status(422).json({
          success: false,
          outcome: "ocr_failed",
          engine: "manual-review-required",
          ocrMethod: ocrResult.ocrMethod,
          ocrText: "",
          error: ocrErr,
          code: "OCR_FAILED",
        });
        return;
      }

      if (!isGroqConfigured()) {
        const fallbackData = analyzeOcrWithRules({
          ocrText: ocrResult.text,
          departmentName: typeof departmentName === "string" ? departmentName : undefined,
          labRiskLevel: typeof labRiskLevel === "string" ? labRiskLevel : undefined,
          laboratorySummary: typeof laboratorySummary === "string" ? laboratorySummary : undefined,
        });
        res.json({
          success: true,
          outcome: "ocr_rule_fallback",
          engine: "ocr-rule-fallback",
          groqConfigured: false,
          ocrMethod: ocrResult.ocrMethod,
          ocrExcerpt: ocrResult.text.slice(0, 1200),
          data: fallbackData,
        });
        return;
      }

      try {
        const groqData = await analyzeWithGroq({
          ocrText: ocrResult.text,
          fileName: fileName.trim(),
          departmentName: typeof departmentName === "string" ? departmentName : undefined,
          labRiskLevel: typeof labRiskLevel === "string" ? labRiskLevel : undefined,
          laboratorySummary: typeof laboratorySummary === "string" ? laboratorySummary : undefined,
        });

        const modelUsed = groqData.modelUsed ?? "groq";
        res.json({
          success: true,
          outcome: "groq_success",
          engine: `groq-${modelUsed}`,
          groqModel: modelUsed,
          groqConfigured: true,
          ocrMethod: ocrResult.ocrMethod,
          ocrExcerpt: ocrResult.text.slice(0, 1200),
          data: groqData,
        });
      } catch (groqErr: unknown) {
        const groqMsg = groqErr instanceof Error ? groqErr.message : "Groq API request failed.";
        const errCode =
          typeof groqErr === "object" &&
          groqErr !== null &&
          "code" in groqErr &&
          typeof (groqErr as { code?: unknown }).code === "string"
            ? (groqErr as { code: string }).code
            : "GROQ_API_UNAVAILABLE";
        const isJsonError =
          errCode === "GROQ_INVALID_JSON" || errCode === "GROQ_RESPONSE_TRUNCATED";
        console.error("[MediTrace AI Server] Groq API error:", { code: errCode, message: groqMsg });
        res.status(502).json({
          success: false,
          outcome: "groq_unavailable",
          engine: "groq-unavailable",
          groqConfigured: true,
          ocrMethod: ocrResult.ocrMethod,
          ocrExcerpt: ocrResult.text.slice(0, 1200),
          error: isJsonError
            ? `Groq AI returned an incomplete or invalid structured response (${groqMsg}). Manual Review Required — no clinical values were invented.`
            : `Groq AI service is currently unavailable (${groqMsg}). Manual Review Required — no clinical values were invented.`,
          code: errCode,
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown report processing failure.";
      console.error("[MediTrace AI Server] /api/ai/analyze-report error:", err);
      res.status(500).json({
        success: false,
        outcome: "server_error",
        engine: "manual-review-required",
        error: `Report processing failed: ${message}`,
        code: "REPORT_PROCESSING_FAILED",
      });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`MediTrace AI server running on http://localhost:${PORT}`);
  });
}

startServer();

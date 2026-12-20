import {
  apiFetch,
  getActiveApiMode,
  setActiveApiMode,
  setInMemoryAuthToken,
} from "./apiClient";
import type { IAuthService } from "./interfaces";
import type { AppMode, AuthSession, SafeUser, UserRole } from "../types/domain";

/**
 * Dual-mode authentication service.
 * - Real Staff Mode uses /api/auth/* (HttpOnly cookie `meditrace_session` + in-memory Bearer token).
 * - Public Demo Mode uses /api/demo/* (isolated sandbox cookie `meditrace_demo_session` + in-memory Bearer token).
 * Zero credentials, tokens, or patient records are persisted in localStorage.
 */
export class DualModeAuthService implements IAuthService {
  getActiveMode(): AppMode | null {
    return getActiveApiMode();
  }

  async login(username: string, password: string): Promise<SafeUser> {
    const normalized = username.trim().toLowerCase();
    if (!normalized || !password) {
      throw new Error("Please enter both username and password.");
    }

    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: normalized, password }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: SafeUser;
      error?: string;
    };

    if (!res.ok || !data.user) {
      setInMemoryAuthToken(null, null);
      throw new Error(
        data.error || "Invalid username or password. Please verify your credentials."
      );
    }

    setInMemoryAuthToken(data.token ?? null, "real");
    setActiveApiMode("real");
    return data.user;
  }

  async startDemoSession(role: UserRole): Promise<SafeUser> {
    const res = await apiFetch("/api/demo/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: SafeUser;
      error?: string;
    };

    if (!res.ok || !data.user) {
      throw new Error(data.error || "Failed to start isolated demo session.");
    }

    setInMemoryAuthToken(data.token ?? null, "demo");
    setActiveApiMode("demo");
    return data.user;
  }

  async switchDemoRole(role: UserRole): Promise<SafeUser> {
    const res = await apiFetch("/api/demo/switch-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: SafeUser;
      error?: string;
    };

    if (!res.ok || !data.user) {
      throw new Error(data.error || "Failed to switch demo role.");
    }

    setInMemoryAuthToken(data.token ?? null, "demo");
    setActiveApiMode("demo");
    return data.user;
  }

  async resetDemoSession(): Promise<SafeUser> {
    const res = await apiFetch("/api/demo/reset", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: SafeUser;
      error?: string;
    };

    if (!res.ok || !data.user) {
      throw new Error(data.error || "Failed to reset demo sandbox.");
    }

    setInMemoryAuthToken(data.token ?? null, "demo");
    setActiveApiMode("demo");
    return data.user;
  }

  async logout(): Promise<void> {
    const mode = getActiveApiMode();
    const isDemoPath =
      typeof window !== "undefined" && window.location.pathname.startsWith("/demo");
    const target = mode === "demo" || (!mode && isDemoPath)
      ? "/api/demo/logout"
      : "/api/auth/logout";

    try {
      await apiFetch(target, { method: "POST" });
    } finally {
      setInMemoryAuthToken(null, null);
      setActiveApiMode(null);
    }
  }

  async getCurrentSession(): Promise<AuthSession | null> {
    const user = await this.getCurrentUser();
    if (!user) return null;
    return {
      userId: user.id,
      role: user.role,
      loggedInAt: new Date().toISOString(),
    };
  }

  async getCurrentUser(): Promise<SafeUser | null> {
    const isDemoRoute =
      typeof window !== "undefined" && window.location.pathname.startsWith("/demo");

    if (isDemoRoute) {
      return this.fetchSessionUser("/api/demo/me", "demo");
    }

    // For real routes, only validate real staff session cookies/tokens.
    return this.fetchSessionUser("/api/auth/me", "real");
  }

  private async fetchSessionUser(
    endpoint: "/api/demo/me" | "/api/auth/me",
    expectedMode: AppMode
  ): Promise<SafeUser | null> {
    try {
      const res = await apiFetch(endpoint);
      if (!res.ok) {
        if (getActiveApiMode() === expectedMode) {
          setInMemoryAuthToken(null, null);
        }
        return null;
      }
      const data = (await res.json()) as { user?: SafeUser; mode?: AppMode };
      if (!data.user || data.user.status !== "active") {
        return null;
      }
      setActiveApiMode(expectedMode);
      return data.user;
    } catch {
      return null;
    }
  }

  async hasInitialAdmin(): Promise<boolean> {
    try {
      const res = await apiFetch("/api/auth/has-initial-admin");
      if (!res.ok) return true;
      const data = (await res.json()) as { hasInitialAdmin?: boolean };
      return data.hasInitialAdmin !== false;
    } catch {
      return true;
    }
  }

  async setupInitialAdmin(input: {
    fullName: string;
    username: string;
    password: string;
    departmentId: string;
  }): Promise<SafeUser> {
    const res = await apiFetch("/api/auth/setup-initial-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: SafeUser;
      error?: string;
    };
    if (!res.ok || !data.user) {
      throw new Error(data.error || "Failed to initialize administrator account.");
    }
    setInMemoryAuthToken(data.token ?? null, "real");
    setActiveApiMode("real");
    return data.user;
  }
}

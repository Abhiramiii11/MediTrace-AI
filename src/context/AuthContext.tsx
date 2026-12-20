import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authService } from "../services";
import type { AppMode, SafeUser, UserRole } from "../types/domain";

export interface NavItemConfig {
  label: string;
  path: string;
  iconName:
    | "overview"
    | "users"
    | "doctors"
    | "lab-staff"
    | "records"
    | "upload"
    | "reports"
    | "settings";
}

export const ROLE_HOME_ROUTES: Record<UserRole, string> = {
  admin: "/admin/overview",
  laboratory: "/lab/overview",
  doctor: "/doctor/overview",
};

export function getRoleHomeRoute(role: UserRole, mode: AppMode = "real"): string {
  const prefix = mode === "demo" ? "/demo" : "";
  return `${prefix}${ROLE_HOME_ROUTES[role]}`;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrator",
  laboratory: "Laboratory Staff",
  doctor: "Doctor",
};

export const ROLE_NAVIGATION: Record<UserRole, NavItemConfig[]> = {
  admin: [
    { label: "Overview", path: "/admin/overview", iconName: "overview" },
    { label: "Patient Reports", path: "/admin/records", iconName: "records" },
    { label: "Manage Users", path: "/admin/users", iconName: "users" },
    { label: "Doctors", path: "/admin/doctors", iconName: "doctors" },
    { label: "Laboratory Staff", path: "/admin/lab-staff", iconName: "lab-staff" },
    { label: "Settings", path: "/admin/settings", iconName: "settings" },
  ],
  laboratory: [
    { label: "Overview", path: "/lab/overview", iconName: "overview" },
    { label: "Patient Records", path: "/lab/records", iconName: "records" },
    { label: "Upload Report", path: "/lab/upload", iconName: "upload" },
    { label: "Doctors", path: "/lab/doctors", iconName: "doctors" },
    { label: "Settings", path: "/lab/settings", iconName: "settings" },
  ],
  doctor: [
    { label: "Overview", path: "/doctor/overview", iconName: "overview" },
    { label: "Assigned Reports", path: "/doctor/reports", iconName: "reports" },
    { label: "Settings", path: "/doctor/settings", iconName: "settings" },
  ],
};

export function getRoleNavigation(role: UserRole, mode: AppMode = "real"): NavItemConfig[] {
  const prefix = mode === "demo" ? "/demo" : "";
  return ROLE_NAVIGATION[role].map((item) => ({
    ...item,
    path: `${prefix}${item.path}`,
  }));
}

interface AuthContextValue {
  user: SafeUser | null;
  appMode: AppMode | null;
  routePrefix: "" | "/demo";
  isLoading: boolean;
  hasInitialAdmin: boolean;
  login: (username: string, password: string) => Promise<SafeUser>;
  startDemo: (role: UserRole) => Promise<SafeUser>;
  switchDemoRole: (role: UserRole) => Promise<SafeUser>;
  resetDemo: () => Promise<SafeUser>;
  logout: () => Promise<void>;
  setupInitialAdmin: (input: {
    fullName: string;
    username: string;
    password: string;
    departmentId: string;
  }) => Promise<SafeUser>;
  refreshAuth: () => Promise<void>;
  modePath: (path: string) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [appMode, setAppMode] = useState<AppMode | null>(null);
  const [hasInitialAdmin, setHasInitialAdmin] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const [currentUser, adminExists] = await Promise.all([
        authService.getCurrentUser(),
        authService.hasInitialAdmin(),
      ]);
      setUser(currentUser);
      setAppMode(currentUser ? authService.getActiveMode() : null);
      setHasInitialAdmin(adminExists);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (username: string, password: string) => {
    const loggedIn = await authService.login(username, password);
    setUser(loggedIn);
    setAppMode("real");
    setHasInitialAdmin(true);
    return loggedIn;
  }, []);

  const startDemo = useCallback(async (role: UserRole) => {
    const demoUser = await authService.startDemoSession(role);
    setUser(demoUser);
    setAppMode("demo");
    return demoUser;
  }, []);

  const switchDemoRole = useCallback(async (role: UserRole) => {
    const nextUser = await authService.switchDemoRole(role);
    setUser(nextUser);
    setAppMode("demo");
    return nextUser;
  }, []);

  const resetDemo = useCallback(async () => {
    const resetUser = await authService.resetDemoSession();
    setUser(resetUser);
    setAppMode("demo");
    return resetUser;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    setAppMode(null);
  }, []);

  const setupInitialAdmin = useCallback(
    async (input: {
      fullName: string;
      username: string;
      password: string;
      departmentId: string;
    }) => {
      const created = await authService.setupInitialAdmin(input);
      setUser(created);
      setAppMode("real");
      setHasInitialAdmin(true);
      return created;
    },
    []
  );

  const routePrefix: "" | "/demo" = appMode === "demo" ? "/demo" : "";

  const modePath = useCallback(
    (path: string) => {
      if (!path.startsWith("/")) return path;
      if (appMode === "demo" && !path.startsWith("/demo")) {
        return `/demo${path}`;
      }
      return path;
    },
    [appMode]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        appMode,
        routePrefix,
        isLoading,
        hasInitialAdmin,
        login,
        startDemo,
        switchDemoRole,
        resetDemo,
        logout,
        setupInitialAdmin,
        refreshAuth,
        modePath,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

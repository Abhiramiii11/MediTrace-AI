import React, { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  FlaskConical,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { getRoleHomeRoute, useAuth } from "../context/AuthContext";
import { dbService } from "../services";
import type { Department } from "../types/domain";
import { BrandMark } from "../components/common/BrandMark";
import { ThemeToggle } from "../components/common/ThemeToggle";

export function LoginPage() {
  const { user, appMode, isLoading, hasInitialAdmin, login, setupInitialAdmin } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [adminFullName, setAdminFullName] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminDeptId, setAdminDeptId] = useState("dept_admin");
  const [departments, setDepartments] = useState<Department[]>([]);

  useEffect(() => {
    if (!hasInitialAdmin) {
      void dbService.getDepartments().then(setDepartments);
    }
  }, [hasInitialAdmin]);

  if (!isLoading && user && appMode === "real") {
    return <Navigate to={getRoleHomeRoute(user.role, "real")} replace />;
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim()) {
      setError("Username is required.");
      return;
    }
    if (!password) {
      setError("Password is required.");
      return;
    }

    setSubmitting(true);
    try {
      const signedIn = await login(username, password);
      navigate(getRoleHomeRoute(signedIn.role, "real"), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!adminFullName.trim() || !adminUsername.trim() || adminPassword.length < 6) {
      setError(
        "Full name, username, and a password of at least 6 characters are required for initial administrator setup."
      );
      return;
    }

    setSubmitting(true);
    try {
      const createdAdmin = await setupInitialAdmin({
        fullName: adminFullName,
        username: adminUsername,
        password: adminPassword,
        departmentId: adminDeptId,
      });
      navigate(getRoleHomeRoute(createdAdmin.role, "real"), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Initial setup failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4faf6] dark:bg-[#181c20] flex flex-col">
      <header className="bg-white dark:bg-[#20252a] border-b border-[#dce8e0] dark:border-[#313840] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <BrandMark />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Welcome</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-md w-full bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#185c39] dark:text-[#89bfa0] mb-2">
              <Lock className="w-3.5 h-3.5" />
              <span>Authorized Hospital Staff Sign-In</span>
            </div>
            <h1 className="text-2xl font-bold text-[#14211a] dark:text-[#e4e8ec] tracking-tight">
              Staff Login
            </h1>
            <p className="text-xs text-[#47554d] dark:text-[#adb5bd] mt-1 leading-relaxed">
              Sign in with your assigned Admin, Laboratory Staff, or Doctor account to
              access protected hospital records.
            </p>
          </div>

          {!hasInitialAdmin ? (
            <form onSubmit={handleInitialAdminSubmit} className="space-y-4" noValidate>
              <div className="p-3.5 bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#bfe2cd] dark:border-[#2f4a3c] rounded-md">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#15492f] dark:text-[#89bfa0] mb-1">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Controlled Initial Administrator Setup</span>
                </div>
                <p className="text-xs text-[#334139] dark:text-[#c9d0d6] leading-relaxed">
                  No administrator exists yet. Create the primary Admin account to
                  initialize system access control.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="init-fullname"
                  className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
                >
                  Administrator Full Name
                </label>
                <input
                  id="init-fullname"
                  type="text"
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/35 dark:focus:ring-[#6ba887]/35 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
                />
              </div>

              <div>
                <label
                  htmlFor="init-username"
                  className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
                >
                  Administrator Username
                </label>
                <input
                  id="init-username"
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/35 dark:focus:ring-[#6ba887]/35 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
                />
              </div>

              <div>
                <label
                  htmlFor="init-dept"
                  className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
                >
                  Department
                </label>
                <select
                  id="init-dept"
                  value={adminDeptId}
                  onChange={(e) => setAdminDeptId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/35 dark:focus:ring-[#6ba887]/35 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                  {departments.length === 0 && (
                    <option value="dept_admin">Hospital Systems Administration</option>
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="init-password"
                  className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
                >
                  Temporary Password
                </label>
                <div className="relative">
                  <input
                    id="init-password"
                    type={showPassword ? "text" : "password"}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3 py-2 pr-10 text-sm bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/35 dark:focus:ring-[#6ba887]/35 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5c6b63] dark:text-[#8b949e]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] disabled:opacity-60 rounded-md transition-colors"
              >
                {submitting ? "Initializing..." : "Create Initial Admin Account"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
              {error && (
                <div
                  role="alert"
                  className="p-3 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
                >
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your assigned username"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/35 dark:focus:ring-[#6ba887]/35 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3 py-2 pr-10 text-sm bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/35 dark:focus:ring-[#6ba887]/35 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5c6b63] dark:text-[#8b949e] hover:text-[#14211a] dark:hover:text-[#e4e8ec]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] disabled:opacity-60 rounded-md transition-colors"
              >
                {submitting ? "Signing In..." : "Sign In"}
              </button>

              <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] leading-relaxed pt-1">
                Public self-registration is disabled. Accounts are managed exclusively by
                your Hospital System Administrator.
              </p>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-[#e8f0eb] dark:border-[#313840] flex items-center justify-between gap-3">
            <span className="text-xs text-[#5c6b63] dark:text-[#8b949e]">
              Just evaluating MediTrace AI?
            </span>
            <button
              type="button"
              onClick={() => navigate("/demo")}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#185c39] dark:text-[#89bfa0] hover:underline"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Explore Demo</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

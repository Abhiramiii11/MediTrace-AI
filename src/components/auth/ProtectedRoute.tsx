import React from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { getRoleHomeRoute, ROLE_LABELS, useAuth } from "../../context/AuthContext";
import type { AppMode, UserRole } from "../../types/domain";

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  requiredMode?: AppMode;
  children: React.ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  requiredMode = "real",
  children,
}: ProtectedRouteProps) {
  const { user, appMode, isLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#181c20] flex items-center justify-center">
        <p className="text-sm text-[#47554d] dark:text-[#adb5bd]">
          Verifying session...
        </p>
      </div>
    );
  }

  if (!user || appMode !== requiredMode) {
    const target = requiredMode === "demo" ? "/demo" : "/login";
    return <Navigate to={target} state={{ from: location.pathname }} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const homePath = getRoleHomeRoute(user.role, appMode);
    return (
      <div className="min-h-screen bg-[#f4faf6] dark:bg-[#181c20] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-md bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] flex items-center justify-center text-[#b91c1c] dark:text-[#d97777]">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                Access Restricted
              </h1>
              <p className="text-xs text-[#47554d] dark:text-[#adb5bd]">
                Role Authorization Policy
              </p>
            </div>
          </div>

          <p className="text-sm text-[#47554d] dark:text-[#adb5bd] leading-relaxed mb-5">
            Your signed-in role ({ROLE_LABELS[user.role]}) does not have permission to
            view{" "}
            <span className="font-mono text-xs text-[#14211a] dark:text-[#e4e8ec]">
              {location.pathname}
            </span>
            . Navigation is restricted to authorized clinical and administrative views.
          </p>

          <button
            type="button"
            onClick={() => navigate(homePath, { replace: true })}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to {ROLE_LABELS[user.role]} Dashboard
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

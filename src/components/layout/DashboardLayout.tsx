import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  ClipboardList,
  FilePlus2,
  FileSpreadsheet,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import {
  NavItemConfig,
  ROLE_LABELS,
  getRoleHomeRoute,
  getRoleNavigation,
  useAuth,
} from "../../context/AuthContext";
import type { UserRole } from "../../types/domain";
import { BrandMark } from "../common/BrandMark";
import { ThemeToggle } from "../common/ThemeToggle";

function NavIcon({ name }: { name: NavItemConfig["iconName"] }) {
  const cls = "w-4 h-4 shrink-0";
  switch (name) {
    case "overview":
      return <LayoutDashboard className={cls} />;
    case "users":
      return <Users className={cls} />;
    case "doctors":
      return <Stethoscope className={cls} />;
    case "lab-staff":
      return <FlaskConical className={cls} />;
    case "records":
      return <FileSpreadsheet className={cls} />;
    case "upload":
      return <FilePlus2 className={cls} />;
    case "reports":
      return <ClipboardList className={cls} />;
    case "settings":
      return <Settings className={cls} />;
  }
}

interface DashboardLayoutProps {
  pageTitle: string;
  pageSubtitle?: string;
  children: React.ReactNode;
}

export function DashboardLayout({
  pageTitle,
  pageSubtitle,
  children,
}: DashboardLayoutProps) {
  const { user, appMode, logout, switchDemoRole } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  if (!user) return null;

  const isDemo = appMode === "demo";
  const navItems = getRoleNavigation(user.role, isDemo ? "demo" : "real");

  const handleLogout = async () => {
    await logout();
    navigate(isDemo ? "/" : "/login", { replace: true });
  };

  const handleSwitchDemoRole = async (nextRole: UserRole) => {
    if (!isDemo || nextRole === user.role) return;
    setDemoBusy(true);
    try {
      await switchDemoRole(nextRole);
      navigate(getRoleHomeRoute(nextRole, "demo"), { replace: true });
    } finally {
      setDemoBusy(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#20252a] border-r border-[#dce8e0] dark:border-[#313840]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#dce8e0] dark:border-[#313840]">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark size="sm" />
          {isDemo && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#854d0e] dark:text-[#eab308] bg-[#fef9c3] dark:bg-[#332c14] border border-[#fde047] dark:border-[#5c4f21] rounded shrink-0">
              Demo
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] rounded"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav
        className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
        aria-label="Primary navigation"
      >
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={() => setMobileMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? "bg-[#edf7f1] dark:bg-[#25332c] text-[#15492f] dark:text-[#89bfa0] font-semibold"
                  : "text-[#47554d] dark:text-[#adb5bd] hover:bg-[#f6faf7] dark:hover:bg-[#262c32] hover:text-[#14211a] dark:hover:text-[#e4e8ec]"
              }`
            }
          >
            <NavIcon name={item.iconName} />
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-[#dce8e0] dark:border-[#313840] bg-[#f8fbf9] dark:bg-[#1c2025]">
        <p className="text-[11px] font-medium text-[#15492f] dark:text-[#89bfa0] mb-1">
          {isDemo ? "Isolated Demo Sandbox" : "Clinical Support Notice"}
        </p>
        <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] leading-relaxed">
          {isDemo
            ? "Fictional records only. Changes stay isolated and reset when starting a new demo session."
            : "Workflow support tool only. Physicians remain responsible for all clinical decisions."}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f6faf7] dark:bg-[#181c20] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[264px] max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {isDemo && (
          <div className="bg-[#fefce8] dark:bg-[#292412] border-b border-[#fde047] dark:border-[#5c4f21] px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#713f12] dark:text-[#eab308]">
              <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#fef08a] dark:bg-[#3f3617] border border-[#facc15] dark:border-[#6e5f27] rounded">
                DEMO
              </span>
              <span className="font-medium">
                Public Demo Mode — Fictional records isolated from real hospital data
              </span>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="demo-role-switcher" className="sr-only">
                Switch demo role
              </label>
              <select
                id="demo-role-switcher"
                disabled={demoBusy}
                value={user.role}
                onChange={(e) => handleSwitchDemoRole(e.target.value as UserRole)}
                className="px-2 py-1 text-[11px] font-medium bg-white dark:bg-[#1c2025] border border-[#facc15] dark:border-[#5c4f21] text-[#14211a] dark:text-[#e4e8ec] rounded"
              >
                <option value="admin">Switch: Admin</option>
                <option value="laboratory">Switch: Lab Staff</option>
                <option value="doctor">Switch: Doctor</option>
              </select>
            </div>
          </div>
        )}

        <header className="h-16 bg-white dark:bg-[#20252a] border-b border-[#dce8e0] dark:border-[#313840] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] rounded-md hover:bg-[#f4faf6] dark:hover:bg-[#262c32]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-[#14211a] dark:text-[#e4e8ec] truncate">
                {pageTitle}
              </h1>
              {pageSubtitle ? (
                <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] truncate hidden sm:block">
                  {pageSubtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-[#47554d] dark:text-[#adb5bd] mr-1">
              <span className="font-semibold text-[#14211a] dark:text-[#e4e8ec] whitespace-nowrap">
                {user.fullName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#185c39] dark:text-[#89bfa0] font-medium whitespace-nowrap">
                {ROLE_LABELS[user.role]}
              </span>
            </div>

            <ThemeToggle />

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#e3f2e8] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isDemo ? "Exit Demo" : "Logout"}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

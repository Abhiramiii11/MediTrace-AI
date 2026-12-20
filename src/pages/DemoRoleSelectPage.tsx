import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  FlaskConical,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { getRoleHomeRoute, useAuth } from "../context/AuthContext";
import type { UserRole } from "../types/domain";
import { BrandMark } from "../components/common/BrandMark";
import { ThemeToggle } from "../components/common/ThemeToggle";

interface RoleCardConfig {
  role: UserRole;
  title: string;
  subtitle: string;
  capabilities: string[];
  icon: React.ReactNode;
}

const ROLE_CARDS: RoleCardConfig[] = [
  {
    role: "admin",
    title: "Admin",
    subtitle: "Hospital Systems Oversight",
    capabilities: [
      "View all fictional patient reports",
      "Edit and delete sample reports",
      "Manage demo staff accounts & audit log",
    ],
    icon: <ShieldCheck className="w-5 h-5" />,
  },
  {
    role: "laboratory",
    title: "Laboratory Staff",
    subtitle: "Diagnostics & Report Routing",
    capabilities: [
      "Upload PDF or image lab reports",
      "Assign reports to demo doctors",
      "Edit and delete sample records",
    ],
    icon: <FlaskConical className="w-5 h-5" />,
  },
  {
    role: "doctor",
    title: "Doctor",
    subtitle: "Clinical Review & Acknowledgement",
    capabilities: [
      "Inspect assigned fictional reports",
      "Review extracted test findings",
      "Record timestamped acknowledgements",
    ],
    icon: <Stethoscope className="w-5 h-5" />,
  },
];

export function DemoRoleSelectPage() {
  const { startDemo } = useAuth();
  const navigate = useNavigate();
  const [startingRole, setStartingRole] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelectRole = async (role: UserRole) => {
    setError(null);
    setStartingRole(role);
    try {
      await startDemo(role);
      navigate(getRoleHomeRoute(role, "demo"), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to start demo session.");
      setStartingRole(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4faf6] dark:bg-[#181c20] flex flex-col">
      <header className="bg-white dark:bg-[#20252a] border-b border-[#dce8e0] dark:border-[#313840] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandMark />
            <span className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#854d0e] dark:text-[#eab308] bg-[#fef9c3] dark:bg-[#332c14] border border-[#fde047] dark:border-[#5c4f21] rounded">
              Demo
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] hover:text-[#14211a] dark:hover:text-[#e4e8ec] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-4xl w-full">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 px-3 py-1 mb-3 text-xs font-semibold text-[#854d0e] dark:text-[#eab308] bg-[#fef9c3] dark:bg-[#332c14] border border-[#fde047] dark:border-[#5c4f21] rounded-md">
              Isolated Public Demo Environment
            </div>
            <h1 className="text-2xl font-bold text-[#14211a] dark:text-[#e4e8ec] tracking-tight">
              Choose a Demo Role
            </h1>
            <p className="text-sm text-[#47554d] dark:text-[#adb5bd] mt-1.5 max-w-xl mx-auto">
              Each demo session starts fresh with fictional sample records, completely
              separate from real hospital accounts and patient data.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-6 p-3.5 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md text-center"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ROLE_CARDS.map((card) => {
              const isBusy = startingRole === card.role;
              return (
                <div
                  key={card.role}
                  className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="w-10 h-10 rounded-md bg-[#edf7f1] dark:bg-[#25332c] border border-[#cfe0d6] dark:border-[#354c40] flex items-center justify-center text-[#1e7347] dark:text-[#89bfa0] mb-4">
                      {card.icon}
                    </div>
                    <h2 className="text-base font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                      {card.title}
                    </h2>
                    <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] mb-4">
                      {card.subtitle}
                    </p>
                    <ul className="space-y-2 mb-6 text-xs text-[#334139] dark:text-[#c9d0d6]">
                      {card.capabilities.map((cap) => (
                        <li key={cap} className="flex items-start gap-2">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#1e7347] dark:bg-[#72b58e] shrink-0" />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={startingRole !== null}
                    onClick={() => handleSelectRole(card.role)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] disabled:opacity-60 rounded-md transition-colors"
                  >
                    <span>
                      {isBusy ? "Starting Sandbox..." : `Enter ${card.title} Demo`}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}

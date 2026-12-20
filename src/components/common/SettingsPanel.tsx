import React, { useEffect, useState } from "react";
import { RotateCcw, Shield, Database, CheckCircle2 } from "lucide-react";
import { useAuth, ROLE_LABELS } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { AuditEvent } from "../../types/domain";

export function SettingsPanel() {
  const { user, appMode, refreshAuth } = useAuth();
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const isDemo = appMode === "demo";

  useEffect(() => {
    if (user?.role === "admin") {
      void dbService.getAuditEvents().then(setAuditEvents);
    }
  }, [user, appMode]);

  if (!user) return null;

  const handleConfirmReset = async () => {
    await dbService.resetDemoData(user);
    await refreshAuth();
    const freshAudit = await dbService.getAuditEvents();
    setAuditEvents(freshAudit);
    setConfirmResetOpen(false);
    setResetNotice(
      isDemo
        ? "Demo sandbox has been reset to its initial fictional sample records."
        : "Default hospital sample records have been restored."
    );
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {resetNotice && (
        <div className="p-3.5 bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#bfe2cd] dark:border-[#2f4a3c] rounded-lg flex items-center gap-2 text-xs font-medium text-[#15492f] dark:text-[#85bfa0]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{resetNotice}</span>
        </div>
      )}

      {/* Account Profile */}
      <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-4 h-4 text-[#1e7347] dark:text-[#72b58e]" />
          <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
            Account &amp; Role Information
          </h2>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <dt className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">Full Name</dt>
            <dd className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              {user.fullName}
            </dd>
          </div>
          <div>
            <dt className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">Username</dt>
            <dd className="font-mono text-[#14211a] dark:text-[#dfe4e8]">
              {user.username}
            </dd>
          </div>
          <div>
            <dt className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">Assigned Role</dt>
            <dd className="font-semibold text-[#185c39] dark:text-[#89bfa0]">
              {ROLE_LABELS[user.role]}
            </dd>
          </div>
          <div>
            <dt className="text-[#5c6b63] dark:text-[#8b949e] mb-0.5">Department</dt>
            <dd className="text-[#14211a] dark:text-[#dfe4e8]">
              {user.departmentName}
            </dd>
          </div>
        </dl>
      </section>

      {/* Storage Mode & Isolation Notice */}
      <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6">
        <div className="flex items-center gap-2 mb-3">
          <Database className="w-4 h-4 text-[#1e7347] dark:text-[#72b58e]" />
          <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
            {isDemo ? "Isolated Demo Sandbox Storage" : "Server-Protected Storage"}
          </h2>
        </div>

        <p className="text-xs text-[#47554d] dark:text-[#adb5bd] leading-relaxed">
          {isDemo
            ? "You are currently in Public Demo Mode. All fictional records and test uploads live in an isolated temporary session sandbox that cannot read, edit, or delete real hospital records. Starting a new demo session resets all sample data."
            : "Staff accounts, patient reports, uploaded files, and audit events are stored on the backend server behind authenticated role-based access control. Demo sessions are completely isolated from these records."}
        </p>
      </section>

      {/* Admin-Only Restore Defaults (Real mode only) + Audit Log */}
      {user.role === "admin" && (
        <>
          {!isDemo && (
            <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                    Restore Default Sample Records
                  </h2>
                  <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] mt-1">
                    Restores the baseline hospital sample reports and staff directory. Any
                    custom reports or accounts created in this workspace will be cleared.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] hover:bg-[#fee2e2] dark:hover:bg-[#382627] border border-[#fecaca] dark:border-[#4a2e30] rounded-md transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore Defaults
                </button>
              </div>
            </section>
          )}

          <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
            <div className="px-6 py-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840]">
              <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {isDemo ? "Demo Sandbox Audit Events" : "System Audit Events"}
              </h2>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e8f0eb] dark:border-[#313840] text-[#5c6b63] dark:text-[#8b949e] bg-[#fafdfb] dark:bg-[#1c2126]">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f5f2] dark:divide-[#2a3037]">
                  {auditEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#5c6b63] dark:text-[#8b949e] whitespace-nowrap">
                        {new Date(ev.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-[#14211a] dark:text-[#e4e8ec] whitespace-nowrap">
                        {ev.actorName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#185c39] dark:text-[#89bfa0] whitespace-nowrap">
                        {ev.actionType}
                      </td>
                      <td className="py-2.5 px-4 text-[#47554d] dark:text-[#adb5bd]">
                        {ev.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-md w-full p-6">
            <h3 className="text-base font-semibold text-[#14211a] dark:text-[#e4e8ec] mb-2">
              {isDemo ? "Confirm Demo Sandbox Reset" : "Confirm Restore Defaults"}
            </h3>
            <p className="text-xs text-[#47554d] dark:text-[#adb5bd] leading-relaxed mb-5">
              {isDemo
                ? "This will reset all fictional demo records and accounts back to their initial sample state. Do you wish to proceed?"
                : "This will restore the default hospital sample records and accounts on the server. Do you wish to proceed?"}
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] hover:bg-[#f4faf6] dark:hover:bg-[#262c32] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-md"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

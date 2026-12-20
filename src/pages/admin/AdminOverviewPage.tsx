import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { UserPlus, Users, Stethoscope, FlaskConical, FileSpreadsheet } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { StatCard } from "../../components/common/StatCard";
import { AccountStatusIndicator } from "../../components/common/StatusIndicators";
import { dbService } from "../../services";
import type { AuditEvent, SafeUser } from "../../types/domain";
import { ROLE_LABELS, useAuth } from "../../context/AuthContext";

export function AdminOverviewPage() {
  const { modePath } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  useEffect(() => {
    void Promise.all([dbService.getUsers(), dbService.getAuditEvents()]).then(
      ([u, a]) => {
        setUsers(u);
        setAuditEvents(a.slice(0, 8));
      }
    );
  }, []);

  const totalUsers = users.length;
  const totalLabStaff = users.filter((u) => u.role === "laboratory").length;
  const totalDoctors = users.filter((u) => u.role === "doctor").length;
  const activeCount = users.filter((u) => u.status === "active").length;
  const inactiveCount = users.filter((u) => u.status === "inactive").length;

  return (
    <DashboardLayout
      pageTitle="Administrator Overview"
      pageSubtitle="System governance, user accounts, and clinical directory oversight"
    >
      <div className="space-y-6">
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard label="Total Registered Users" value={totalUsers} />
          <StatCard label="Laboratory Staff" value={totalLabStaff} />
          <StatCard label="Registered Doctors" value={totalDoctors} />
          <StatCard label="Active Accounts" value={activeCount} tone="good" />
          <StatCard
            label="Inactive Accounts"
            value={inactiveCount}
            tone={inactiveCount > 0 ? "medium" : "default"}
          />
        </section>

        {/* Quick Actions */}
        <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              Account Provisioning & Directory Management
            </h2>
            <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] mt-0.5">
              Create authorized Laboratory Staff or Doctor accounts and monitor active
              credentials.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(modePath("/admin/users?create=laboratory"))}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Lab Account
            </button>
            <button
              type="button"
              onClick={() => navigate(modePath("/admin/users?create=doctor"))}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#dcf2e4] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              Create Doctor Account
            </button>
            <button
              type="button"
              onClick={() => navigate(modePath("/admin/records"))}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#dcf2e4] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              View Patient Reports
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Recently Registered Users */}
          <section className="lg:col-span-7 bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1e7347] dark:text-[#72b58e]" />
                <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                  Registered Accounts Summary
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate(modePath("/admin/users"))}
                className="text-xs font-medium text-[#185c39] dark:text-[#89bfa0] hover:underline"
              >
                Manage All Users
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e8f0eb] dark:border-[#313840] text-[#5c6b63] dark:text-[#8b949e] bg-[#fafdfb] dark:bg-[#1c2126]">
                    <th className="py-2.5 px-4">Full Name</th>
                    <th className="py-2.5 px-4">Username</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f5f2] dark:divide-[#2a3037]">
                  {users.slice(0, 7).map((u) => (
                    <tr
                      key={u.id}
                      className="hover:bg-[#fafdfb] dark:hover:bg-[#262c32]"
                    >
                      <td className="py-2.5 px-4 font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                        {u.fullName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#47554d] dark:text-[#adb5bd]">
                        {u.username}
                      </td>
                      <td className="py-2.5 px-4 text-[#334139] dark:text-[#c9d0d6]">
                        {ROLE_LABELS[u.role]}
                      </td>
                      <td className="py-2.5 px-4">
                        <AccountStatusIndicator status={u.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Audit Activity */}
          <section className="lg:col-span-5 bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-[#1e7347] dark:text-[#72b58e]" />
                <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                  Recent Audit Activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate(modePath("/admin/settings"))}
                className="text-xs font-medium text-[#185c39] dark:text-[#89bfa0] hover:underline"
              >
                Full Log
              </button>
            </div>
            <div className="divide-y divide-[#f0f5f2] dark:divide-[#2a3037]">
              {auditEvents.length === 0 ? (
                <p className="p-5 text-xs text-[#5c6b63] dark:text-[#8b949e]">
                  No audit events recorded.
                </p>
              ) : (
                auditEvents.map((ev) => (
                  <div key={ev.id} className="px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                        {ev.actorName}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#64746b] dark:text-[#8b949e]">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-[#47554d] dark:text-[#adb5bd] leading-relaxed">
                      {ev.description}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}

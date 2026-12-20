import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { AccountStatusIndicator } from "../../components/common/StatusIndicators";
import { dbService } from "../../services";
import { useAuth } from "../../context/AuthContext";
import type { ReportCompositeView, SafeUser } from "../../types/domain";

export function AdminLabStaffPage() {
  const { modePath } = useAuth();
  const navigate = useNavigate();
  const [staff, setStaff] = useState<SafeUser[]>([]);
  const [reports, setReports] = useState<ReportCompositeView[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    void Promise.all([dbService.getLabStaff(), dbService.getAllReportViews()]).then(
      ([lab, reps]) => {
        setStaff(lab);
        setReports(reps);
      }
    );
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.departmentName.toLowerCase().includes(q)
    );
  }, [staff, search]);

  return (
    <DashboardLayout
      pageTitle="Laboratory Staff"
      pageSubtitle="View registered laboratory personnel, departments, and uploaded report counts"
    >
      <div className="space-y-5">
        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#64746b] dark:text-[#8b949e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search laboratory staff by name or department..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982]"
            />
          </div>

          <button
            type="button"
            onClick={() => navigate(modePath("/admin/users?create=laboratory"))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Create Lab Account
          </button>
        </div>

        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] font-semibold text-[#334139] dark:text-[#d0d6dc]">
                  <th className="py-3 px-4">Staff Name</th>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Reports Uploaded</th>
                  <th className="py-3 px-4">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf4ef] dark:divide-[#2a3037]">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-[#5c6b63] dark:text-[#8b949e]"
                    >
                      No laboratory staff accounts match your search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((member) => {
                    const uploadCount = reports.filter(
                      (r) => r.report.uploadedByUserId === member.id
                    ).length;

                    return (
                      <tr
                        key={member.id}
                        className="hover:bg-[#fafdfb] dark:hover:bg-[#262c32]"
                      >
                        <td className="py-3 px-4 font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                          {member.fullName}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#47554d] dark:text-[#adb5bd]">
                          {member.username}
                        </td>
                        <td className="py-3 px-4 text-[#334139] dark:text-[#c9d0d6]">
                          {member.departmentName}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#14211a] dark:text-[#e4e8ec]">
                          {uploadCount}
                        </td>
                        <td className="py-3 px-4">
                          <AccountStatusIndicator status={member.status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

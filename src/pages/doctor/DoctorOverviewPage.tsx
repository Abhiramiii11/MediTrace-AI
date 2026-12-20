import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClipboardList } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { StatCard } from "../../components/common/StatCard";
import { PatientRecordsTable } from "../../components/common/PatientRecordsTable";
import { useAuth } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { ReportCompositeView } from "../../types/domain";

export function DoctorOverviewPage() {
  const { user, modePath } = useAuth();
  const navigate = useNavigate();
  const [records, setRecords] = useState<ReportCompositeView[]>([]);

  useEffect(() => {
    if (!user) return;
    void dbService.getReportsForDoctor(user.id).then(setRecords);
  }, [user]);

  const totalAssigned = records.length;
  const goodCount = records.filter((r) => r.report.riskLevel === "Good").length;
  const mediumCount = records.filter(
    (r) => r.report.riskLevel === "Medium Risk"
  ).length;
  const highCount = records.filter((r) => r.report.riskLevel === "High Risk").length;
  const awaitingAck = records.filter((r) => !r.acknowledgement).length;

  return (
    <DashboardLayout
      pageTitle="Doctor Dashboard"
      pageSubtitle={`Assigned medical reports queue for ${user?.fullName ?? ""}`}
    >
      <div className="space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard label="Total Assigned Reports" value={totalAssigned} />
          <StatCard label="Good Reports" value={goodCount} tone="good" />
          <StatCard label="Medium Risk Reports" value={mediumCount} tone="medium" />
          <StatCard label="High Risk Reports" value={highCount} tone="high" />
          <StatCard
            label="Awaiting Acknowledgement"
            value={awaitingAck}
            tone={awaitingAck > 0 ? "medium" : "good"}
          />
        </section>

        {/* Assigned Patient Reports Queue */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#1e7347] dark:text-[#89bfa0]" />
              <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                My Assigned Patient Reports
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate(modePath("/doctor/reports"))}
              className="text-xs font-medium text-[#185c39] dark:text-[#89bfa0] hover:underline"
            >
              View All Assigned Reports
            </button>
          </div>

          <PatientRecordsTable
            records={records}
            showDoctorColumn={false}
            showDepartmentFilter={false}
            onSelectRecord={(item) =>
              navigate(modePath(`/doctor/reports/${item.report.id}`))
            }
            emptyTitle="No reports currently assigned"
            emptyDescription="When laboratory staff assign a patient report to your account, it will appear here for inspection and acknowledgement."
          />
        </section>
      </div>
    </DashboardLayout>
  );
}

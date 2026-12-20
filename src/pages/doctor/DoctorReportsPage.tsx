import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { PatientRecordsTable } from "../../components/common/PatientRecordsTable";
import { useAuth } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { ReportCompositeView } from "../../types/domain";

export function DoctorReportsPage() {
  const { user, modePath } = useAuth();
  const navigate = useNavigate();
  const [records, setRecords] = useState<ReportCompositeView[]>([]);

  useEffect(() => {
    if (!user) return;
    void dbService.getReportsForDoctor(user.id).then(setRecords);
  }, [user]);

  return (
    <DashboardLayout
      pageTitle="Assigned Reports"
      pageSubtitle="Inspect original laboratory documents alongside AI-extracted findings and record acknowledgement"
    >
      <div className="space-y-4">
        <p className="text-xs text-[#47554d] dark:text-[#adb5bd]">
          Showing only patient reports assigned to{" "}
          <span className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
            {user?.fullName}
          </span>
          . Click any patient record to open the side-by-side report review view.
        </p>

        <PatientRecordsTable
          records={records}
          showDoctorColumn={false}
          showDepartmentFilter={false}
          onSelectRecord={(item) =>
            navigate(modePath(`/doctor/reports/${item.report.id}`))
          }
          emptyTitle="No assigned medical reports"
          emptyDescription="Reports assigned to your account by laboratory personnel will appear in this table."
        />
      </div>
    </DashboardLayout>
  );
}

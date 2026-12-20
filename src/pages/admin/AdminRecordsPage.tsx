import React, { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { PatientRecordsTable } from "../../components/common/PatientRecordsTable";
import { ReportInspectModal } from "../../components/common/ReportInspectModal";
import { ConfirmDeleteReportModal } from "../../components/common/ConfirmDeleteReportModal";
import { EditReportModal } from "../../components/common/EditReportModal";
import { useAuth } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { Department, ReportCompositeView } from "../../types/domain";

export function AdminRecordsPage() {
  const { user, modePath } = useAuth();
  const [records, setRecords] = useState<ReportCompositeView[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<ReportCompositeView | null>(null);
  const [editTarget, setEditTarget] = useState<ReportCompositeView | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReportCompositeView | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      dbService.getAllReportViews(),
      dbService.getDepartments(),
    ]).then(([reps, depts]) => {
      setRecords(reps);
      setDepartments(depts);
    });
  }, []);

  const handleSavedEdit = (updated: ReportCompositeView) => {
    setRecords((prev) =>
      prev.map((item) => (item.report.id === updated.report.id ? updated : item))
    );
    if (selectedRecord?.report.id === updated.report.id) {
      setSelectedRecord(updated);
    }
    setEditTarget(null);
    setStatusNotice(
      `Report ${updated.patientRecord.uniqueFileNumber} (${updated.patientRecord.patientName}) has been updated.`
    );
  };

  const handleConfirmDelete = async (target: ReportCompositeView) => {
    if (!user) return;
    await dbService.deleteReport(target.report.id, user);
    setRecords((prev) => prev.filter((item) => item.report.id !== target.report.id));
    if (selectedRecord?.report.id === target.report.id) {
      setSelectedRecord(null);
    }
    setDeleteTarget(null);
    setStatusNotice(
      `Report ${target.patientRecord.uniqueFileNumber} (${target.patientRecord.patientName}) has been permanently deleted.`
    );
  };

  return (
    <DashboardLayout
      pageTitle="Patient Reports"
      pageSubtitle="Administrator oversight of all uploaded laboratory reports, editing, acknowledgement status, and deletion"
    >
      <div className="space-y-4">
        {statusNotice && (
          <div className="p-3.5 bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#bfe2cd] dark:border-[#2f4a3c] rounded-lg flex items-center justify-between gap-3 text-xs font-medium text-[#15492f] dark:text-[#85bfa0]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <p className="text-xs text-[#47554d] dark:text-[#adb5bd]">
          Search, filter, inspect, edit, or permanently remove laboratory reports across
          hospital departments.
        </p>

        <PatientRecordsTable
          records={records}
          departments={departments}
          showDoctorColumn={true}
          showDepartmentFilter={true}
          canEditReports={true}
          canDeleteReports={true}
          onSelectRecord={setSelectedRecord}
          onEditRecord={setEditTarget}
          onDeleteRecord={setDeleteTarget}
          emptyTitle="No medical reports in registry"
          emptyDescription="Reports uploaded by Laboratory Staff will appear here."
        />
      </div>

      <ReportInspectModal
        record={selectedRecord}
        onClose={() => setSelectedRecord(null)}
        canEdit={true}
        onEdit={setEditTarget}
        canDelete={true}
        onDelete={setDeleteTarget}
        detailPath={
          selectedRecord ? modePath(`/admin/reports/${selectedRecord.report.id}`) : undefined
        }
      />

      {user && (
        <EditReportModal
          record={editTarget}
          actor={user}
          onCancel={() => setEditTarget(null)}
          onSaved={handleSavedEdit}
        />
      )}

      <ConfirmDeleteReportModal
        record={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </DashboardLayout>
  );
}

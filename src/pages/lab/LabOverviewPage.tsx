import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FilePlus2, ArrowRight, AlertTriangle } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { StatCard } from "../../components/common/StatCard";
import { PatientRecordsTable } from "../../components/common/PatientRecordsTable";
import { ReportInspectModal } from "../../components/common/ReportInspectModal";
import { ConfirmDeleteReportModal } from "../../components/common/ConfirmDeleteReportModal";
import { EditReportModal } from "../../components/common/EditReportModal";
import { RiskLevelIndicator } from "../../components/common/StatusIndicators";
import { useAuth } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { Department, ReportCompositeView } from "../../types/domain";

export function LabOverviewPage() {
  const { user, modePath } = useAuth();
  const navigate = useNavigate();
  const [records, setRecords] = useState<ReportCompositeView[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<ReportCompositeView | null>(null);
  const [editTarget, setEditTarget] = useState<ReportCompositeView | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReportCompositeView | null>(null);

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
  };

  const handleConfirmDelete = async (target: ReportCompositeView) => {
    if (!user) return;
    await dbService.deleteReport(target.report.id, user);
    setRecords((prev) => prev.filter((item) => item.report.id !== target.report.id));
    if (selectedRecord?.report.id === target.report.id) {
      setSelectedRecord(null);
    }
    setDeleteTarget(null);
  };

  const totalUploaded = records.length;
  const goodCount = records.filter((r) => r.report.riskLevel === "Good").length;
  const mediumCount = records.filter(
    (r) => r.report.riskLevel === "Medium Risk"
  ).length;
  const highCount = records.filter((r) => r.report.riskLevel === "High Risk").length;
  const awaitingAckCount = records.filter((r) => !r.acknowledgement).length;

  const workflowAttentionList = records.filter(
    (r) =>
      !r.acknowledgement &&
      r.aiAnalysis &&
      r.aiAnalysis.workflowIntelligence.workflowDelayRisk !== "Low"
  );

  return (
    <DashboardLayout
      pageTitle="Laboratory Dashboard"
      pageSubtitle="Monitor uploaded medical reports, critical risk distribution, and doctor acknowledgement status"
    >
      <div className="space-y-6">
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard label="Total Reports Uploaded" value={totalUploaded} />
          <StatCard label="Good Reports" value={goodCount} tone="good" />
          <StatCard label="Medium Risk Reports" value={mediumCount} tone="medium" />
          <StatCard label="High Risk Reports" value={highCount} tone="high" />
          <StatCard
            label="Awaiting Acknowledgement"
            value={awaitingAckCount}
            tone={awaitingAckCount > 0 ? "medium" : "good"}
          />
        </section>

        <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              Submit Laboratory Report &amp; Run AI Extraction
            </h2>
            <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] mt-0.5">
              Upload PDF or image reports, assign the receiving doctor, and verify
              acknowledgement progress.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(modePath("/lab/upload"))}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              Upload Medical Report
            </button>
            <button
              type="button"
              onClick={() => navigate(modePath("/lab/doctors"))}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#dcf2e4] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap"
            >
              <span>Doctors Queue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {workflowAttentionList.length > 0 && (
          <section className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#eab308]" />
                <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                  Workflow Delay Intelligence Queue
                </h2>
              </div>
              <span className="text-[11px] text-[#5c6b63] dark:text-[#8b949e]">
                Separates delay risk from clinical urgency
              </span>
            </div>
            <div className="divide-y divide-[#edf4ef] dark:divide-[#2a3037]">
              {workflowAttentionList.map((item) => (
                <div
                  key={item.report.id}
                  onClick={() => setSelectedRecord(item)}
                  className="px-5 py-3.5 hover:bg-[#fafdfb] dark:hover:bg-[#262c32] cursor-pointer flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5 mb-1">
                      <span className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                        {item.patientRecord.patientName}
                      </span>
                      <span className="font-mono text-[#5c6b63] dark:text-[#8b949e]">
                        {item.patientRecord.uniqueFileNumber}
                      </span>
                      <span className="text-[#5c6b63] dark:text-[#8b949e]">·</span>
                      <span className="text-[#334139] dark:text-[#c9d0d6]">
                        {item.assignedDoctor?.fullName ?? "Unassigned"}
                      </span>
                      <RiskLevelIndicator level={item.report.riskLevel} />
                    </div>
                    <p className="text-[#47554d] dark:text-[#adb5bd]">
                      {item.aiAnalysis?.workflowIntelligence.predictedDelayReason}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-semibold text-[#946c00] dark:text-[#eab308]">
                      Delay Risk:{" "}
                      {item.aiAnalysis?.workflowIntelligence.workflowDelayRisk}
                    </span>
                    <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] mt-0.5">
                      {item.aiAnalysis?.workflowIntelligence.priorityScoreLabel}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              Recent Report Activity
            </h2>
            <button
              type="button"
              onClick={() => navigate(modePath("/lab/records"))}
              className="text-xs font-medium text-[#185c39] dark:text-[#89bfa0] hover:underline"
            >
              Open Full Records Table
            </button>
          </div>
          <PatientRecordsTable
            records={records.slice(0, 8)}
            departments={departments}
            showDoctorColumn={true}
            showDepartmentFilter={false}
            canEditReports={true}
            canDeleteReports={true}
            onSelectRecord={setSelectedRecord}
            onEditRecord={setEditTarget}
            onDeleteRecord={setDeleteTarget}
            emptyTitle="No medical reports uploaded yet"
            emptyDescription="Upload a laboratory report to begin monitoring doctor acknowledgements."
            emptyAction={
              <button
                type="button"
                onClick={() => navigate(modePath("/lab/upload"))}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md"
              >
                Upload First Report
              </button>
            }
          />
        </section>
      </div>

      <ReportInspectModal
        record={selectedRecord}
        onClose={() => setSelectedRecord(null)}
        canEdit={true}
        onEdit={setEditTarget}
        canDelete={true}
        onDelete={setDeleteTarget}
        detailPath={
          selectedRecord ? modePath(`/lab/reports/${selectedRecord.report.id}`) : undefined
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

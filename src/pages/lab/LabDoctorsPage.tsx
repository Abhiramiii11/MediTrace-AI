import React, { useEffect, useMemo, useState } from "react";
import { Search, Stethoscope } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { PatientRecordsTable } from "../../components/common/PatientRecordsTable";
import { ReportInspectModal } from "../../components/common/ReportInspectModal";
import { ConfirmDeleteReportModal } from "../../components/common/ConfirmDeleteReportModal";
import { AccountStatusIndicator } from "../../components/common/StatusIndicators";
import { useAuth } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { Department, ReportCompositeView, SafeUser } from "../../types/domain";

export function LabDoctorsPage() {
  const { user } = useAuth();
  const [doctors, setDoctors] = useState<SafeUser[]>([]);
  const [reports, setReports] = useState<ReportCompositeView[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [inspectRecord, setInspectRecord] = useState<ReportCompositeView | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<ReportCompositeView | null>(
    null
  );

  useEffect(() => {
    void Promise.all([
      dbService.getDoctors(),
      dbService.getAllReportViews(),
      dbService.getDepartments(),
    ]).then(([docs, reps, depts]) => {
      setDoctors(docs);
      setReports(reps);
      setDepartments(depts);
      if (docs.length > 0) {
        setSelectedDoctorId(docs[0].id);
      }
    });
  }, []);

  const filteredDoctors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return doctors;
    return doctors.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.departmentName.toLowerCase().includes(q)
    );
  }, [doctors, searchQuery]);

  const selectedDoctor = doctors.find((d) => d.id === selectedDoctorId) ?? null;

  const assignedReports = useMemo(() => {
    if (!selectedDoctorId) return [];
    return reports.filter((r) => r.assignment.doctorId === selectedDoctorId);
  }, [reports, selectedDoctorId]);

  const handleConfirmDelete = async (target: ReportCompositeView) => {
    if (!user) return;
    await dbService.deleteReport(target.report.id, user);
    setReports((prev) => prev.filter((item) => item.report.id !== target.report.id));
    if (inspectRecord?.report.id === target.report.id) {
      setInspectRecord(null);
    }
    setDeleteTarget(null);
  };

  return (
    <DashboardLayout
      pageTitle="Doctors Directory"
      pageSubtitle="Laboratory view: inspect patient reports assigned to each registered doctor"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Registered Doctors List */}
        <section className="lg:col-span-4 bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
          <div className="p-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840]">
            <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec] mb-3">
              Registered Doctors ({doctors.length})
            </h2>
            <div className="relative">
              <Search className="w-4 h-4 text-[#64746b] dark:text-[#8b949e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doctor or department..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982]"
              />
            </div>
          </div>

          <div className="divide-y divide-[#edf4ef] dark:divide-[#2a3037] max-h-[560px] overflow-y-auto">
            {filteredDoctors.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#5c6b63] dark:text-[#8b949e]">
                No registered doctors match your search.
              </p>
            ) : (
              filteredDoctors.map((doc) => {
                const count = reports.filter(
                  (r) => r.assignment.doctorId === doc.id
                ).length;
                const pending = reports.filter(
                  (r) => r.assignment.doctorId === doc.id && !r.acknowledgement
                ).length;
                const isSelected = doc.id === selectedDoctorId;

                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoctorId(doc.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                      isSelected
                        ? "bg-[#edf7f1] dark:bg-[#25332c]"
                        : "bg-white dark:bg-[#20252a] hover:bg-[#fafdfb] dark:hover:bg-[#262c32]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#14211a] dark:text-[#e4e8ec] truncate">
                        {doc.fullName}
                      </p>
                      <p className="text-[11px] text-[#47554d] dark:text-[#adb5bd] mt-0.5 truncate">
                        {doc.departmentName}
                      </p>
                      <div className="mt-1.5">
                        <AccountStatusIndicator status={doc.status} />
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block text-xs font-mono tabular-nums font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                        {count} reports
                      </span>
                      {pending > 0 ? (
                        <span className="block text-[11px] font-medium text-[#946c00] dark:text-[#eab308] tabular-nums mt-0.5">
                          {pending} pending
                        </span>
                      ) : (
                        <span className="block text-[11px] text-[#15803d] dark:text-[#72b58e] mt-0.5">
                          All clear
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Reports Assigned to Selected Doctor */}
        <section className="lg:col-span-8 space-y-4">
          {selectedDoctor ? (
            <>
              <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-md bg-[#edf7f1] dark:bg-[#25332c] border border-[#bfe2cd] dark:border-[#2f4a3c] flex items-center justify-center text-[#185c39] dark:text-[#89bfa0]">
                    <Stethoscope className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                      {selectedDoctor.fullName}
                    </h2>
                    <p className="text-xs text-[#5c6b63] dark:text-[#8b949e]">
                      {selectedDoctor.departmentName} ·{" "}
                      <span className="font-mono">{selectedDoctor.username}</span>
                    </p>
                  </div>
                </div>
                <div className="text-xs text-[#47554d] dark:text-[#adb5bd] tabular-nums">
                  Showing <span className="font-semibold">{assignedReports.length}</span>{" "}
                  assigned patient report{assignedReports.length === 1 ? "" : "s"}
                </div>
              </div>

              <PatientRecordsTable
                records={assignedReports}
                departments={departments}
                showDoctorColumn={false}
                showDepartmentFilter={false}
                canDeleteReports={true}
                onSelectRecord={setInspectRecord}
                onDeleteRecord={setDeleteTarget}
                emptyTitle={`No reports assigned to ${selectedDoctor.fullName}`}
                emptyDescription="Reports assigned to this doctor during upload will appear here."
              />
            </>
          ) : (
            <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-10 text-center text-xs text-[#5c6b63] dark:text-[#8b949e]">
              Select a doctor from the directory to view their assigned patient reports.
            </div>
          )}
        </section>
      </div>

      <ReportInspectModal
        record={inspectRecord}
        onClose={() => setInspectRecord(null)}
        canDelete={true}
        onDelete={setDeleteTarget}
        detailPath={
          inspectRecord ? `/lab/reports/${inspectRecord.report.id}` : undefined
        }
      />

      <ConfirmDeleteReportModal
        record={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </DashboardLayout>
  );
}

import React, { useEffect, useState } from "react";
import { Pencil, X } from "lucide-react";
import type {
  Department,
  ReportCompositeView,
  RiskLevel,
  SafeUser,
} from "../../types/domain";
import { dbService } from "../../services";

interface EditReportModalProps {
  record: ReportCompositeView | null;
  actor: SafeUser;
  onCancel: () => void;
  onSaved: (updated: ReportCompositeView) => void;
}

export function EditReportModal({
  record,
  actor,
  onCancel,
  onSaved,
}: EditReportModalProps) {
  const [patientName, setPatientName] = useState("");
  const [uniqueFileNumber, setUniqueFileNumber] = useState("");
  const [riskLevel, setRiskLevel] = useState<RiskLevel>("Good");
  const [departmentId, setDepartmentId] = useState("");
  const [assignedDoctorId, setAssignedDoctorId] = useState("");
  const [laboratorySummary, setLaboratorySummary] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<SafeUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!record) return;
    setPatientName(record.patientRecord.patientName);
    setUniqueFileNumber(record.patientRecord.uniqueFileNumber);
    setRiskLevel(record.report.riskLevel);
    setDepartmentId(record.department.id);
    setAssignedDoctorId(record.assignment.doctorId);
    setLaboratorySummary(record.report.laboratorySummary);
    setError(null);

    void Promise.all([dbService.getDepartments(), dbService.getDoctors()]).then(
      ([depts, docs]) => {
        setDepartments(depts.filter((d) => d.id !== "dept_admin"));
        setDoctors(docs.filter((d) => d.status === "active"));
      }
    );
  }, [record]);

  if (!record) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!patientName.trim() || !uniqueFileNumber.trim()) {
      setError("Patient name and unique file number are required.");
      return;
    }

    setSaving(true);
    try {
      const updated = await dbService.updateReport(
        record.report.id,
        {
          patientName: patientName.trim(),
          uniqueFileNumber: uniqueFileNumber.trim(),
          riskLevel,
          departmentId,
          assignedDoctorId,
          laboratorySummary: laboratorySummary.trim(),
        },
        actor
      );
      onSaved(updated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save report updates.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-report-title"
    >
      <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-lg w-full overflow-hidden">
        <div className="px-6 py-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-[#1e7347] dark:text-[#89bfa0]" />
            <h2
              id="edit-report-title"
              className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]"
            >
              Edit Medical Report Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close edit dialog"
            className="p-1 text-[#5c6b63] dark:text-[#8b949e] hover:text-[#14211a] dark:hover:text-[#e4e8ec] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-patient-name"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
              >
                Patient Name
              </label>
              <input
                id="edit-patient-name"
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-file-number"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
              >
                Unique File Number
              </label>
              <input
                id="edit-file-number"
                type="text"
                value={uniqueFileNumber}
                onChange={(e) => setUniqueFileNumber(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-risk-level"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
              >
                Risk Level
              </label>
              <select
                id="edit-risk-level"
                value={riskLevel}
                onChange={(e) => setRiskLevel(e.target.value as RiskLevel)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
              >
                <option value="Good">Good</option>
                <option value="Medium Risk">Medium Risk</option>
                <option value="High Risk">High Risk</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-department"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
              >
                Department
              </label>
              <select
                id="edit-department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-assigned-doctor"
              className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
            >
              Assigned Doctor
            </label>
            <select
              id="edit-assigned-doctor"
              value={assignedDoctorId}
              onChange={(e) => setAssignedDoctorId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
            >
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.fullName} · {doc.departmentName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="edit-lab-summary"
              className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1.5"
            >
              Laboratory Summary
            </label>
            <textarea
              id="edit-lab-summary"
              rows={3}
              value={laboratorySummary}
              onChange={(e) => setLaboratorySummary(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#e8f0eb] dark:border-[#313840]">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] hover:bg-[#f4faf6] dark:hover:bg-[#262c32] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] disabled:opacity-60 rounded-md"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

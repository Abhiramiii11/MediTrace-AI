import React, { useMemo, useState } from "react";
import { ArrowDownUp, Pencil, Search, FileSpreadsheet, Trash2 } from "lucide-react";
import type { Department, ReportCompositeView, RiskLevel } from "../../types/domain";
import {
  AcknowledgementStatusCell,
  RiskLevelIndicator,
} from "./StatusIndicators";

type SortField = "serial" | "patient" | "risk" | "acknowledgement" | "uploadedAt";
type SortDir = "asc" | "desc";

interface PatientRecordsTableProps {
  records: ReportCompositeView[];
  departments?: Department[];
  showDoctorColumn?: boolean;
  showDepartmentFilter?: boolean;
  canEditReports?: boolean;
  canDeleteReports?: boolean;
  onSelectRecord: (record: ReportCompositeView) => void;
  onEditRecord?: (record: ReportCompositeView) => void;
  onDeleteRecord?: (record: ReportCompositeView) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
}

const RISK_ORDER: Record<RiskLevel, number> = {
  "High Risk": 3,
  "Medium Risk": 2,
  Good: 1,
};

export function PatientRecordsTable({
  records,
  departments = [],
  showDoctorColumn = true,
  showDepartmentFilter = true,
  canEditReports = false,
  canDeleteReports = false,
  onSelectRecord,
  onEditRecord,
  onDeleteRecord,
  emptyTitle = "No medical reports found",
  emptyDescription = "Uploaded patient reports will appear here once submitted.",
  emptyAction,
}: PatientRecordsTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<string>("all");
  const [ackFilter, setAckFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("serial");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const showActionsColumn = Boolean(
    (canDeleteReports && onDeleteRecord) || (canEditReports && onEditRecord)
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "patient" ? "asc" : "desc");
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = records.filter((item) => {
      if (riskFilter !== "all" && item.report.riskLevel !== riskFilter) return false;
      if (ackFilter === "acknowledged" && !item.acknowledgement) return false;
      if (ackFilter === "pending" && item.acknowledgement) return false;
      if (deptFilter !== "all" && item.department.id !== deptFilter) return false;

      if (!q) return true;
      const docName = item.assignedDoctor?.fullName?.toLowerCase() ?? "";
      return (
        item.patientRecord.patientName.toLowerCase().includes(q) ||
        item.patientRecord.uniqueFileNumber.toLowerCase().includes(q) ||
        item.department.name.toLowerCase().includes(q) ||
        docName.includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "serial") {
        cmp = a.patientRecord.serialNumber - b.patientRecord.serialNumber;
      } else if (sortField === "patient") {
        cmp = a.patientRecord.patientName.localeCompare(b.patientRecord.patientName);
      } else if (sortField === "risk") {
        cmp = RISK_ORDER[a.report.riskLevel] - RISK_ORDER[b.report.riskLevel];
      } else if (sortField === "acknowledgement") {
        cmp = Number(Boolean(a.acknowledgement)) - Number(Boolean(b.acknowledgement));
      } else {
        cmp =
          new Date(a.report.uploadedAt).getTime() -
          new Date(b.report.uploadedAt).getTime();
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [records, searchQuery, riskFilter, ackFilter, deptFilter, sortField, sortDir]);

  if (records.length === 0) {
    return (
      <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-10 text-center">
        <FileSpreadsheet className="w-9 h-9 text-[#8ecba8] dark:text-[#72b58e] mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec] mb-1">
          {emptyTitle}
        </h3>
        <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] max-w-md mx-auto mb-4">
          {emptyDescription}
        </p>
        {emptyAction}
      </div>
    );
  }

  const totalColumns =
    (showDoctorColumn ? 7 : 6) + (showActionsColumn ? 1 : 0);

  return (
    <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-[#dce8e0] dark:border-[#313840] bg-[#fafdfb] dark:bg-[#1c2126] flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64746b] dark:text-[#8b949e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search patient name, file number, or doctor..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/30 dark:focus:ring-[#6ba887]/30 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
          />
        </div>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          aria-label="Filter by risk level"
          className="px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
        >
          <option value="all">All Risk Levels</option>
          <option value="High Risk">High Risk</option>
          <option value="Medium Risk">Medium Risk</option>
          <option value="Good">Good</option>
        </select>

        <select
          value={ackFilter}
          onChange={(e) => setAckFilter(e.target.value)}
          aria-label="Filter by acknowledgement status"
          className="px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
        >
          <option value="all">All Acknowledgements</option>
          <option value="pending">Pending Acknowledgement</option>
          <option value="acknowledged">Acknowledged</option>
        </select>

        {showDepartmentFilter && departments.length > 0 && (
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] focus:outline-none focus:border-[#1e7347] dark:focus:border-[#6ba887]"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Excel-style Hospital Record Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] text-xs font-semibold text-[#334139] dark:text-[#d0d6dc]">
              <th className="py-3 px-4 whitespace-nowrap border-r border-[#e8f0eb] dark:border-[#313840] w-20">
                <button
                  type="button"
                  onClick={() => handleSort("serial")}
                  className="inline-flex items-center gap-1 hover:text-[#14211a] dark:hover:text-white"
                >
                  <span>Sr. No</span>
                  <ArrowDownUp className="w-3 h-3 text-[#64746b] dark:text-[#8b949e]" />
                </button>
              </th>
              <th className="py-3 px-4 whitespace-nowrap border-r border-[#e8f0eb] dark:border-[#313840]">
                <button
                  type="button"
                  onClick={() => handleSort("patient")}
                  className="inline-flex items-center gap-1 hover:text-[#14211a] dark:hover:text-white"
                >
                  <span>Patient Name</span>
                  <ArrowDownUp className="w-3 h-3 text-[#64746b] dark:text-[#8b949e]" />
                </button>
              </th>
              <th className="py-3 px-4 whitespace-nowrap border-r border-[#e8f0eb] dark:border-[#313840]">
                Unique File Number
              </th>
              {showDoctorColumn && (
                <th className="py-3 px-4 whitespace-nowrap border-r border-[#e8f0eb] dark:border-[#313840]">
                  Assigned Doctor
                </th>
              )}
              <th className="py-3 px-4 whitespace-nowrap border-r border-[#e8f0eb] dark:border-[#313840]">
                Department
              </th>
              <th className="py-3 px-4 whitespace-nowrap border-r border-[#e8f0eb] dark:border-[#313840]">
                <button
                  type="button"
                  onClick={() => handleSort("risk")}
                  className="inline-flex items-center gap-1 hover:text-[#14211a] dark:hover:text-white"
                >
                  <span>Risk Level</span>
                  <ArrowDownUp className="w-3 h-3 text-[#64746b] dark:text-[#8b949e]" />
                </button>
              </th>
              <th
                className={`py-3 px-4 whitespace-nowrap ${
                  showActionsColumn
                    ? "border-r border-[#e8f0eb] dark:border-[#313840]"
                    : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSort("acknowledgement")}
                  className="inline-flex items-center gap-1 hover:text-[#14211a] dark:hover:text-white"
                >
                  <span>
                    {showDoctorColumn ? "Doctor Acknowledgement" : "Acknowledgement Status"}
                  </span>
                  <ArrowDownUp className="w-3 h-3 text-[#64746b] dark:text-[#8b949e]" />
                </button>
              </th>
              {showActionsColumn && (
                <th className="py-3 px-4 whitespace-nowrap text-right w-24">
                  Actions
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#e8f0eb] dark:divide-[#2a3037] text-xs">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td
                  colSpan={totalColumns}
                  className="py-8 px-4 text-center text-xs text-[#5c6b63] dark:text-[#8b949e]"
                >
                  No records match the selected search or filter criteria.
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((item) => (
                <tr
                  key={item.report.id}
                  onClick={() => onSelectRecord(item)}
                  className="hover:bg-[#f4faf6] dark:hover:bg-[#262c32] transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4 font-mono tabular-nums text-[#47554d] dark:text-[#adb5bd] border-r border-[#f0f5f2] dark:border-[#2a3037]">
                    {String(item.patientRecord.serialNumber).padStart(3, "0")}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#14211a] dark:text-[#e4e8ec] border-r border-[#f0f5f2] dark:border-[#2a3037] whitespace-nowrap">
                    {item.patientRecord.patientName}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#334139] dark:text-[#c9d0d6] border-r border-[#f0f5f2] dark:border-[#2a3037] whitespace-nowrap">
                    {item.patientRecord.uniqueFileNumber}
                  </td>
                  {showDoctorColumn && (
                    <td className="py-3 px-4 text-[#14211a] dark:text-[#dfe4e8] border-r border-[#f0f5f2] dark:border-[#2a3037] whitespace-nowrap">
                      {item.assignedDoctor?.fullName ?? "Unassigned"}
                    </td>
                  )}
                  <td className="py-3 px-4 text-[#47554d] dark:text-[#adb5bd] border-r border-[#f0f5f2] dark:border-[#2a3037] whitespace-nowrap">
                    {item.department.name}
                  </td>
                  <td className="py-3 px-4 border-r border-[#f0f5f2] dark:border-[#2a3037]">
                    <RiskLevelIndicator level={item.report.riskLevel} />
                  </td>
                  <td
                    className={`py-3 px-4 ${
                      showActionsColumn
                        ? "border-r border-[#f0f5f2] dark:border-[#2a3037]"
                        : ""
                    }`}
                  >
                    <AcknowledgementStatusCell acknowledgement={item.acknowledgement} />
                  </td>
                  {showActionsColumn && (
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canEditReports && onEditRecord && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditRecord(item);
                            }}
                            aria-label={`Edit report ${item.patientRecord.uniqueFileNumber}`}
                            title="Edit report"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#dcf2e4] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDeleteReports && onDeleteRecord && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteRecord(item);
                            }}
                            aria-label={`Delete report ${item.patientRecord.uniqueFileNumber}`}
                            title="Delete report"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] hover:bg-[#fee2e2] dark:hover:bg-[#382627] border border-[#fecaca] dark:border-[#4a2e30] rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-2.5 bg-[#fafdfb] dark:bg-[#1c2126] border-t border-[#dce8e0] dark:border-[#313840] flex items-center justify-between text-xs text-[#5c6b63] dark:text-[#8b949e]">
        <span className="tabular-nums">
          Showing {filteredAndSorted.length} of {records.length} record
          {records.length === 1 ? "" : "s"}
        </span>
        <span>Click any row to inspect report details</span>
      </div>
    </div>
  );
}

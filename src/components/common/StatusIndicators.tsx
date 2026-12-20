import React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ShieldAlert,
} from "lucide-react";
import type {
  AccountStatus,
  DoctorAcknowledgement,
  ExtractedTestStatus,
  RiskLevel,
} from "../../types/domain";

export function RiskLevelIndicator({ level }: { level: RiskLevel }) {
  if (level === "High Risk") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#b91c1c] dark:text-[#d97777] whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>High Risk</span>
      </span>
    );
  }
  if (level === "Medium Risk") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#946c00] dark:text-[#eab308] whitespace-nowrap">
        <AlertTriangle
          className="w-3.5 h-3.5 shrink-0 text-[#eab308]"
          aria-hidden="true"
        />
        <span>Medium Risk</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803d] dark:text-[#72b58e] whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Good</span>
    </span>
  );
}

export function AcknowledgementStatusCell({
  acknowledgement,
}: {
  acknowledgement: DoctorAcknowledgement | null;
}) {
  if (acknowledgement) {
    const formatted = new Date(acknowledgement.acknowledgedAt).toLocaleString([], {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

    return (
      <div className="inline-flex items-center gap-1.5 text-[#15803d] dark:text-[#72b58e]">
        <span className="w-4 h-4 rounded-sm bg-[#dcf2e4] dark:bg-[#23342b] border border-[#b4dfc5] dark:border-[#355242] flex items-center justify-center shrink-0">
          <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
        </span>
        <span className="text-xs font-medium whitespace-nowrap">
          Acknowledged
        </span>
        <span className="text-[11px] font-mono text-[#64746b] dark:text-[#8b949e] tabular-nums hidden xl:inline">
          · {formatted}
        </span>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#946c00] dark:text-[#eab308] whitespace-nowrap">
      <Clock
        className="w-3.5 h-3.5 shrink-0 text-[#eab308]"
        aria-hidden="true"
      />
      <span>Pending Acknowledgement</span>
    </span>
  );
}

export function AccountStatusIndicator({ status }: { status: AccountStatus }) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803d] dark:text-[#72b58e]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Active</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64746b] dark:text-[#8b949e]">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Inactive</span>
    </span>
  );
}

export function ExtractedTestStatusLabel({
  status,
}: {
  status: ExtractedTestStatus;
}) {
  switch (status) {
    case "Critical":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#b91c1c] dark:text-[#d97777] whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Critical
        </span>
      );
    case "Abnormal":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#946c00] dark:text-[#eab308] whitespace-nowrap">
          <AlertTriangle
            className="w-3.5 h-3.5 shrink-0 text-[#eab308]"
            aria-hidden="true"
          />
          Abnormal
        </span>
      );
    case "Unable to Extract":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569] dark:text-[#adb5bd] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Manual Review
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803d] dark:text-[#72b58e] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Normal
        </span>
      );
  }
}

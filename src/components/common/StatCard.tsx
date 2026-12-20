import React from "react";

interface StatCardProps {
  label: string;
  value: number | string;
  subtext?: string;
  tone?: "default" | "good" | "medium" | "high";
}

export function StatCard({
  label,
  value,
  subtext,
  tone = "default",
}: StatCardProps) {
  const toneClasses =
    tone === "high"
      ? "text-[#b91c1c] dark:text-[#d97777]"
      : tone === "medium"
      ? "text-[#b58500] dark:text-[#eab308]"
      : tone === "good"
      ? "text-[#15803d] dark:text-[#72b58e]"
      : "text-[#14211a] dark:text-[#e4e8ec]";

  return (
    <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-5">
      <p className="text-xs font-medium text-[#5c6b63] dark:text-[#8b949e] mb-2">
        {label}
      </p>
      <p className={`text-2xl font-display font-bold tabular-nums ${toneClasses}`}>
        {value}
      </p>
      {subtext ? (
        <p className="text-xs text-[#64746b] dark:text-[#8b949e] mt-1.5">
          {subtext}
        </p>
      ) : null}
    </div>
  );
}

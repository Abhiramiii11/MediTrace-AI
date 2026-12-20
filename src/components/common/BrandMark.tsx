import React from "react";

interface BrandMarkProps {
  size?: "sm" | "md";
}

export function BrandMark({ size = "md" }: BrandMarkProps) {
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <div
        className={`${
          size === "sm" ? "w-7 h-7" : "w-8 h-8"
        } rounded-md bg-[#1e7347] dark:bg-[#276749] flex items-center justify-center text-white dark:text-[#eef3ef] shrink-0`}
        aria-hidden="true"
      >
        <svg
          width={size === "sm" ? "16" : "18"}
          height={size === "sm" ? "16" : "18"}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 4v16" />
          <path d="M4 12h16" />
          <path d="M5 17h3l2-4 3 6 2-3h4" strokeOpacity="0.85" strokeWidth="1.6" />
        </svg>
      </div>
      <span
        className={`font-display font-bold tracking-tight text-[#14211a] dark:text-[#e4e8ec] whitespace-nowrap ${
          size === "sm" ? "text-base" : "text-lg"
        }`}
      >
        MediTrace AI
      </span>
    </div>
  );
}

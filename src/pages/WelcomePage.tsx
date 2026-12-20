import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, FlaskConical, Lock } from "lucide-react";
import { BrandMark } from "../components/common/BrandMark";
import { ThemeToggle } from "../components/common/ThemeToggle";

export function WelcomePage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#f4faf6] dark:bg-[#181c20] flex flex-col">
      <header className="bg-white dark:bg-[#20252a] border-b border-[#dce8e0] dark:border-[#313840] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <BrandMark />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-xl w-full bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-8 sm:p-12 text-center">
          <div className="flex justify-center mb-6">
            <BrandMark size="md" />
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold text-[#14211a] dark:text-[#e4e8ec] tracking-tight mb-3">
            MediTrace AI
          </h1>

          <p className="text-sm text-[#47554d] dark:text-[#adb5bd] mb-10">
            Hospital Clinical Report &amp; Workflow Platform
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => navigate("/demo")}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md transition-colors"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Explore Demo</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/login")}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-[#15492f] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#e3f2e8] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors"
            >
              <Lock className="w-4 h-4" />
              <span>Staff Login</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

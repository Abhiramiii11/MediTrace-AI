import React from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { SettingsPanel } from "../../components/common/SettingsPanel";

export function DoctorSettingsPage() {
  return (
    <DashboardLayout
      pageTitle="Settings"
      pageSubtitle="Doctor account profile and prototype storage information"
    >
      <SettingsPanel />
    </DashboardLayout>
  );
}

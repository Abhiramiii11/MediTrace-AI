import React from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { SettingsPanel } from "../../components/common/SettingsPanel";

export function LabSettingsPage() {
  return (
    <DashboardLayout
      pageTitle="Settings"
      pageSubtitle="Laboratory staff account profile and prototype storage information"
    >
      <SettingsPanel />
    </DashboardLayout>
  );
}

import React from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { SettingsPanel } from "../../components/common/SettingsPanel";

export function AdminSettingsPage() {
  return (
    <DashboardLayout
      pageTitle="System Settings"
      pageSubtitle="Administrator system configuration, audit log, and prototype demo data reset"
    >
      <SettingsPanel />
    </DashboardLayout>
  );
}

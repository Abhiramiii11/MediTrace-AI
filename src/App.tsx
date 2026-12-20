import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { WelcomePage } from "./pages/WelcomePage";
import { DemoRoleSelectPage } from "./pages/DemoRoleSelectPage";
import { LoginPage } from "./pages/LoginPage";
import { AdminOverviewPage } from "./pages/admin/AdminOverviewPage";
import { AdminRecordsPage } from "./pages/admin/AdminRecordsPage";
import { AdminUsersPage } from "./pages/admin/AdminUsersPage";
import { AdminDoctorsPage } from "./pages/admin/AdminDoctorsPage";
import { AdminLabStaffPage } from "./pages/admin/AdminLabStaffPage";
import { AdminSettingsPage } from "./pages/admin/AdminSettingsPage";
import { StaffReportDetailPage } from "./pages/common/StaffReportDetailPage";
import { LabOverviewPage } from "./pages/lab/LabOverviewPage";
import { LabRecordsPage } from "./pages/lab/LabRecordsPage";
import { LabUploadPage } from "./pages/lab/LabUploadPage";
import { LabDoctorsPage } from "./pages/lab/LabDoctorsPage";
import { LabSettingsPage } from "./pages/lab/LabSettingsPage";
import { DoctorOverviewPage } from "./pages/doctor/DoctorOverviewPage";
import { DoctorReportsPage } from "./pages/doctor/DoctorReportsPage";
import { DoctorReportDetailPage } from "./pages/doctor/DoctorReportDetailPage";
import { DoctorSettingsPage } from "./pages/doctor/DoctorSettingsPage";
import type { AppMode } from "./types/domain";

function buildRoleRoutes(prefix: string, mode: AppMode) {
  const base = prefix;
  return (
    <>
      {/* Admin Routes */}
      <Route path={`${base}/admin`} element={<Navigate to={`${base}/admin/overview`} replace />} />
      <Route
        path={`${base}/admin/overview`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <AdminOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/admin/records`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <AdminRecordsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/admin/reports/:reportId`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <StaffReportDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/admin/users`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <AdminUsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/admin/doctors`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <AdminDoctorsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/admin/lab-staff`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <AdminLabStaffPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/admin/settings`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["admin"]}>
            <AdminSettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Laboratory Staff Routes */}
      <Route path={`${base}/lab`} element={<Navigate to={`${base}/lab/overview`} replace />} />
      <Route
        path={`${base}/lab/overview`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["laboratory"]}>
            <LabOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/lab/records`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["laboratory"]}>
            <LabRecordsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/lab/reports/:reportId`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["laboratory"]}>
            <StaffReportDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/lab/upload`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["laboratory"]}>
            <LabUploadPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/lab/doctors`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["laboratory"]}>
            <LabDoctorsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/lab/settings`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["laboratory"]}>
            <LabSettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Doctor Routes */}
      <Route path={`${base}/doctor`} element={<Navigate to={`${base}/doctor/overview`} replace />} />
      <Route
        path={`${base}/doctor/overview`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["doctor"]}>
            <DoctorOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/doctor/reports`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["doctor"]}>
            <DoctorReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/doctor/reports/:reportId`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["doctor"]}>
            <DoctorReportDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={`${base}/doctor/settings`}
        element={
          <ProtectedRoute requiredMode={mode} allowedRoles={["doctor"]}>
            <DoctorSettingsPage />
          </ProtectedRoute>
        }
      />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<WelcomePage />} />
            <Route path="/demo" element={<DemoRoleSelectPage />} />
            <Route path="/login" element={<LoginPage />} />

            {/* Real Staff Mode Routes */}
            {buildRoleRoutes("", "real")}

            {/* Isolated Public Demo Mode Routes */}
            {buildRoleRoutes("/demo", "demo")}

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Power,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { AccountStatusIndicator } from "../../components/common/StatusIndicators";
import { ROLE_LABELS, useAuth } from "../../context/AuthContext";
import { dbService } from "../../services";
import type { Department, SafeUser, UserRole } from "../../types/domain";

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [users, setUsers] = useState<SafeUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createFullName, setCreateFullName] = useState("");
  const [createUsername, setCreateUsername] = useState("");
  const [createRole, setCreateRole] = useState<UserRole>("laboratory");
  const [createDeptId, setCreateDeptId] = useState("dept_pathology");
  const [createPassword, setCreatePassword] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<SafeUser | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editRole, setEditRole] = useState<UserRole>("laboratory");
  const [editDeptId, setEditDeptId] = useState("");

  const [resetUser, setResetUser] = useState<SafeUser | null>(null);
  const [newTempPassword, setNewTempPassword] = useState("");

  const loadData = useCallback(async () => {
    const [u, d] = await Promise.all([
      dbService.getUsers(),
      dbService.getDepartments(),
    ]);
    setUsers(u);
    setDepartments(d);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const createParam = searchParams.get("create");
    if (createParam === "laboratory" || createParam === "doctor") {
      setCreateRole(createParam);
      setCreateDeptId(
        createParam === "laboratory" ? "dept_pathology" : "dept_cardiology"
      );
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.departmentName.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const handleOpenCreate = (presetRole: UserRole = "laboratory") => {
    setModalError(null);
    setCreateFullName("");
    setCreateUsername("");
    setCreatePassword("");
    setCreateRole(presetRole);
    setCreateDeptId(
      presetRole === "laboratory" ? "dept_pathology" : "dept_cardiology"
    );
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!createFullName.trim() || !createUsername.trim()) {
      setModalError("Full name and username are required.");
      return;
    }
    if (createPassword.length < 6) {
      setModalError("Temporary password must be at least 6 characters.");
      return;
    }
    if (!currentUser) return;

    try {
      const created = await dbService.createUser(
        {
          fullName: createFullName,
          username: createUsername,
          password: createPassword,
          role: createRole,
          departmentId: createDeptId,
        },
        currentUser
      );
      await loadData();
      setCreateOpen(false);
      setBannerError(null);
      setBannerMessage(
        `Created ${ROLE_LABELS[created.role]} account "${created.username}" for ${created.fullName}.`
      );
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Failed to create account.");
    }
  };

  const handleOpenEdit = (target: SafeUser) => {
    setModalError(null);
    setEditingUser(target);
    setEditFullName(target.fullName);
    setEditUsername(target.username);
    setEditRole(target.role);
    setEditDeptId(target.departmentId);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !currentUser) return;
    setModalError(null);

    if (!editFullName.trim() || !editUsername.trim()) {
      setModalError("Full name and username are required.");
      return;
    }

    try {
      const updated = await dbService.updateUser(
        editingUser.id,
        {
          fullName: editFullName,
          username: editUsername,
          role: editRole,
          departmentId: editDeptId,
        },
        currentUser
      );
      await loadData();
      setEditingUser(null);
      setBannerError(null);
      setBannerMessage(`Updated account details for ${updated.fullName}.`);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Failed to update user.");
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser || !currentUser) return;
    setModalError(null);

    if (newTempPassword.length < 6) {
      setModalError("New temporary password must be at least 6 characters.");
      return;
    }

    try {
      await dbService.resetUserPassword(resetUser.id, newTempPassword, currentUser);
      setResetUser(null);
      setNewTempPassword("");
      setBannerError(null);
      setBannerMessage(`Password reset for "${resetUser.username}".`);
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Failed to reset password."
      );
    }
  };

  const handleToggleStatus = async (target: SafeUser) => {
    if (!currentUser) return;
    setBannerError(null);
    setBannerMessage(null);
    try {
      const nextStatus = target.status === "active" ? "inactive" : "active";
      await dbService.setUserStatus(target.id, nextStatus, currentUser);
      await loadData();
      setBannerMessage(
        `Account "${target.username}" is now ${nextStatus === "active" ? "Active" : "Inactive"}.`
      );
    } catch (err: unknown) {
      setBannerError(err instanceof Error ? err.message : "Status update failed.");
    }
  };

  return (
    <DashboardLayout
      pageTitle="Manage Users"
      pageSubtitle="Create, edit, reset passwords, and manage Laboratory Staff and Doctor accounts"
    >
      <div className="space-y-5">
        {bannerMessage && (
          <div className="p-3.5 bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#bfe2cd] dark:border-[#2f4a3c] rounded-lg flex items-center justify-between text-xs font-medium text-[#15492f] dark:text-[#85bfa0]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{bannerMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="text-[#15492f] dark:text-[#85bfa0] hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {bannerError && (
          <div className="p-3.5 bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-lg text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e]">
            {bannerError}
          </div>
        )}

        {/* Controls Bar */}
        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-[#64746b] dark:text-[#8b949e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by full name or username..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/30 dark:focus:ring-[#6ba887]/30 focus:border-[#1e7347] dark:focus:border-[#6ba887]"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter by role"
              className="px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
            >
              <option value="all">All Roles</option>
              <option value="admin">Administrator</option>
              <option value="laboratory">Laboratory Staff</option>
              <option value="doctor">Doctor</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenCreate("laboratory")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Lab Account
            </button>
            <button
              type="button"
              onClick={() => handleOpenCreate("doctor")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#185c39] dark:text-[#c9d0d6] bg-[#f4faf6] dark:bg-[#262c32] hover:bg-[#dcf2e4] dark:hover:bg-[#2f363e] border border-[#cfe0d6] dark:border-[#39414a] rounded-md transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Doctor Account
            </button>
          </div>
        </div>

        {/* Users Table */}
        <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] text-[#334139] dark:text-[#d0d6dc] font-semibold">
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf4ef] dark:divide-[#2a3037]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-4 text-center text-[#5c6b63] dark:text-[#8b949e]"
                    >
                      No registered users match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr
                      key={u.id}
                      className="hover:bg-[#fafdfb] dark:hover:bg-[#262c32]"
                    >
                      <td className="py-3 px-4 font-semibold text-[#14211a] dark:text-[#e4e8ec] whitespace-nowrap">
                        {u.fullName}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#47554d] dark:text-[#adb5bd] whitespace-nowrap">
                        {u.username}
                      </td>
                      <td className="py-3 px-4 text-[#14211a] dark:text-[#dfe4e8] whitespace-nowrap">
                        {ROLE_LABELS[u.role]}
                      </td>
                      <td className="py-3 px-4 text-[#47554d] dark:text-[#adb5bd] whitespace-nowrap">
                        {u.departmentName}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AccountStatusIndicator status={u.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#14211a] dark:text-[#dfe4e8] bg-white dark:bg-[#181c20] hover:bg-[#f4faf6] dark:hover:bg-[#2f363e] border border-[#cbd9d0] dark:border-[#39414a] rounded transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setNewTempPassword("");
                              setResetUser(u);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#14211a] dark:text-[#dfe4e8] bg-white dark:bg-[#181c20] hover:bg-[#f4faf6] dark:hover:bg-[#2f363e] border border-[#cbd9d0] dark:border-[#39414a] rounded transition-colors"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset Password
                          </button>
                          <button
                            type="button"
                            disabled={u.id === currentUser?.id}
                            onClick={() => handleToggleStatus(u)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border rounded transition-colors disabled:opacity-40 ${
                              u.status === "active"
                                ? "text-[#b45309] dark:text-[#d4a259] bg-[#fffbeb] dark:bg-[#29241c] hover:bg-[#fef3c7] dark:hover:bg-[#332c21] border-[#fde68a] dark:border-[#473c2b]"
                                : "text-[#15803d] dark:text-[#72b58e] bg-[#f4faf6] dark:bg-[#1e2b24] hover:bg-[#dcf2e4] dark:hover:bg-[#25332c] border-[#bfe2cd] dark:border-[#2f4a3c]"
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            {u.status === "active" ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                Create Staff Account
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-[#5c6b63] dark:text-[#8b949e] hover:text-[#14211a] dark:hover:text-[#e4e8ec]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4">
              {modalError && (
                <div className="p-2.5 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Assigned Role
                </label>
                <select
                  value={createRole}
                  onChange={(e) => {
                    const role = e.target.value as UserRole;
                    setCreateRole(role);
                    if (role === "laboratory") setCreateDeptId("dept_pathology");
                    if (role === "doctor") setCreateDeptId("dept_cardiology");
                  }}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
                >
                  <option value="laboratory">Laboratory Staff</option>
                  <option value="doctor">Doctor</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={createFullName}
                  onChange={(e) => setCreateFullName(e.target.value)}
                  placeholder={
                    createRole === "doctor" ? "e.g. Dr. Maya Verma" : "e.g. Liam Carter"
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={createUsername}
                  onChange={(e) => setCreateUsername(e.target.value)}
                  placeholder={
                    createRole === "doctor" ? "e.g. dr.maya" : "e.g. lab.liam"
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Department
                </label>
                <select
                  value={createDeptId}
                  onChange={(e) => setCreateDeptId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Temporary Password
                </label>
                <input
                  type="password"
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] border border-[#cbd9d0] dark:border-[#39414a] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                Edit User Details
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-[#5c6b63] dark:text-[#8b949e] hover:text-[#14211a] dark:hover:text-[#e4e8ec]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-5 space-y-4">
              {modalError && (
                <div className="p-2.5 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Role
                </label>
                <select
                  value={editRole}
                  disabled={editingUser.id === currentUser?.id}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] disabled:bg-[#f4faf6] dark:disabled:bg-[#262c32]"
                >
                  <option value="admin">Administrator</option>
                  <option value="laboratory">Laboratory Staff</option>
                  <option value="doctor">Doctor</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  Department
                </label>
                <select
                  value={editDeptId}
                  onChange={(e) => setEditDeptId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] border border-[#cbd9d0] dark:border-[#39414a] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-[#f4faf6] dark:bg-[#262c32] border-b border-[#dce8e0] dark:border-[#313840] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                Reset Temporary Password
              </h3>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="p-1 text-[#5c6b63] dark:text-[#8b949e] hover:text-[#14211a] dark:hover:text-[#e4e8ec]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPasswordSubmit} className="p-5 space-y-4">
              <p className="text-xs text-[#47554d] dark:text-[#adb5bd]">
                Set a new temporary password for{" "}
                <span className="font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                  {resetUser.fullName}
                </span>{" "}
                (<span className="font-mono">{resetUser.username}</span>).
              </p>
              {modalError && (
                <div className="p-2.5 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#14211a] dark:text-[#dfe4e8] mb-1">
                  New Temporary Password
                </label>
                <input
                  type="password"
                  value={newTempPassword}
                  onChange={(e) => setNewTempPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#adb5bd] border border-[#cbd9d0] dark:border-[#39414a] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] rounded-md"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

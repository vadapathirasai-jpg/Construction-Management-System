import { useState } from "react";
import { useAppData } from "../context/AppData";
import { roleOptions } from "../data";
import { Button, Card, Badge, StatusBadge, PageHeader, Switch, Modal, Field } from "../components/UI";

export default function DataGovernance() {
  const {
    users = [],
    add,
    update,
    remove,
    currentUser,
    can,
  } = useAppData();

  // User Management Form Modal
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userForm, setUserForm] = useState({ name: "", email: "", password: "", confirmPassword: "", role: "NONE", status: "Active" });
  const [userFormError, setUserFormError] = useState("");
  const [savingUser, setSavingUser] = useState(false);

  // User Delete Confirmation
  const [deleteUserConfirm, setDeleteUserConfirm] = useState({ isOpen: false, user: null });

  const canManageUsers = can("manageUsers") || currentUser?.role === "Admin";

  // ==========================================
  // USER MANAGEMENT ACTIONS
  // ==========================================
  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!userForm.name.trim() || !userForm.email.includes("@") || !userForm.role) {
      setUserFormError("Please enter a valid name, email address, and role.");
      return;
    }
    if (userForm.password.length < 6) {
      setUserFormError("Password must be at least 6 characters.");
      return;
    }
    if (userForm.password !== userForm.confirmPassword) {
      setUserFormError("Passwords do not match.");
      return;
    }

    setSavingUser(true);
    setUserFormError("");

    try {
      const { confirmPassword, ...payload } = userForm;
      const result = await add("users", payload);
      if (result?.success) {
        setIsUserModalOpen(false);
        setUserForm({ name: "", email: "", password: "", confirmPassword: "", role: "NONE", status: "Active" });
      } else {
        setUserFormError(result?.error || "Failed to create user account.");
      }
    } catch (err) {
      console.error("User save error:", err);
      setUserFormError("Network error while creating user.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserConfirm.user) return;
    try {
      await remove("users", deleteUserConfirm.user.id);
      setDeleteUserConfirm({ isOpen: false, user: null });
    } catch (err) {
      console.error("User delete error:", err);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="User Management"
        description="Manage system user accounts, assign roles, and control access."
      >
        <div className="flex flex-wrap items-center gap-3">
          {canManageUsers && (
            <Button variant="primary" onClick={() => setIsUserModalOpen(true)}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
              Add System User
            </Button>
          )}
        </div>
      </PageHeader>

      {/* Users Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy">
              System User Directory ({users.length} Accounts)
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              Manage login accounts, assign operational roles, and toggle access states.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                <th className="py-3 px-4 font-bold">User Name &amp; ID</th>
                <th className="py-3 px-4 font-bold">Email Address</th>
                <th className="py-3 px-4 font-bold">Assigned Role</th>
                <th className="py-3 px-4 font-bold">Account Access</th>
                <th className="py-3 px-4 font-bold text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {users.map((u) => {
                const isSelf = u.id === currentUser?.id;

                return (
                  <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-bold text-blueprint-navy">
                        {u.name} {isSelf && <span className="ml-1 text-[10px] text-safety-orange font-mono">(You)</span>}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">{u.id}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-mono">{u.email}</td>
                    <td className="py-3 px-4">
                      {canManageUsers && !isSelf ? (
                        <select
                          value={u.role?.toUpperCase()}
                          onChange={(e) => update("users", { ...u, role: e.target.value })}
                          className="form-control text-xs font-mono py-1 w-auto bg-white"
                        >
                          {roleOptions.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone="blue">{u.role}</Badge>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <Switch
                          checked={u.status === "Active"}
                          onChange={(val) => update("users", { ...u, status: val ? "Active" : "Disabled" })}
                          disabled={isSelf || !canManageUsers}
                        />
                        <StatusBadge status={u.status || "Active"} />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {canManageUsers && !isSelf && (
                        <button
                          onClick={() => setDeleteUserConfirm({ isOpen: true, user: u })}
                          className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                          title="Delete User"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ADD USER MODAL */}
      {isUserModalOpen && (
        <Modal
          title="Add System User"
          description="Create a credentials profile and assign RBAC permission role."
          onClose={() => setIsUserModalOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setIsUserModalOpen(false)} disabled={savingUser}>
                Cancel
              </Button>
              <Button onClick={handleSaveUser} disabled={savingUser}>
                {savingUser ? "Saving..." : "Create User Account"}
              </Button>
            </>
          }
        >
          {userFormError && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-mono">
              {userFormError}
            </div>
          )}

          <div className="space-y-4">
            <Field label="Full Name">
              <input
                className="form-control text-xs"
                placeholder="e.g. Sarah Connor"
                value={userForm.name}
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
              />
            </Field>
            <Field label="Email Address">
              <input
                className="form-control text-xs"
                type="email"
                placeholder="name@company.com"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Password">
                <input
                  className="form-control text-xs"
                  type="password"
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                />
              </Field>
              <Field label="Confirm Password">
                <input
                  className="form-control text-xs"
                  type="password"
                  value={userForm.confirmPassword}
                  onChange={(e) => setUserForm({ ...userForm, confirmPassword: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Operational Role">
              <select
                className="form-control text-xs font-mono"
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
              >
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {/* DELETE USER CONFIRMATION MODAL */}
      {deleteUserConfirm.isOpen && deleteUserConfirm.user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-sm bg-white border border-rose-300 shadow-2xl p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center bg-rose-100 text-rose-600 mb-3">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </div>
            <h3 className="font-industry text-lg font-bold text-blueprint-navy">
              Delete User Account?
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-1">
              Are you sure you want to remove <strong>{deleteUserConfirm.user.name}</strong> ({deleteUserConfirm.user.email})?
            </p>

            <div className="mt-6 flex justify-center gap-3">
              <Button
                variant="secondary"
                onClick={() => setDeleteUserConfirm({ isOpen: false, user: null })}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleDeleteUser}
              >
                Confirm Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

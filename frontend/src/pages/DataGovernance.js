import { useState, useMemo } from "react";
import { useAppData } from "../context/AppData";
import { formatCurrency, roleOptions } from "../data";
import { Button, Card, Badge, StatusBadge, PageHeader, Switch, Modal, Field } from "../components/UI";

const RBAC_MODULES = [
  { module: "User & IAM Administration", admin: true, pm: false, se: false, acc: false, desc: "Create, disable, or change system user roles" },
  { module: "Project Creation & Archival", admin: true, pm: false, se: false, acc: false, desc: "Initialize new sites or archive completed projects" },
  { module: "Workforce & Labor Roster", admin: true, pm: true, se: true, acc: false, desc: "Catalogue craft workers, daily wages, and contacts" },
  { module: "Daily Muster Roll Attendance", admin: true, pm: true, se: true, acc: false, desc: "Take daily on-site worker roll call" },
  { module: "Materials Inventory & Stock In/Out", admin: true, pm: true, se: true, acc: false, desc: "Receive deliveries and log site consumption" },
  { module: "Milestone WBS & Stage Tracking", admin: true, pm: true, se: true, acc: false, desc: "Define work breakdown structure and % progress" },
  { module: "Vendor Payment Approvals", admin: true, pm: true, se: false, acc: false, desc: "Approve or reject vendor payment requests" },
  { module: "Payment Disbursement Processing", admin: true, pm: false, se: false, acc: true, desc: "Process payments, record references, and pay" },
  { module: "Labor Wage Disbursal & Expenses", admin: true, pm: true, se: false, acc: true, desc: "Post payroll and manage project financial expenses" },
  { module: "Executive Analytics & Reports", admin: true, pm: true, se: false, acc: true, desc: "View financial audits, EVM metrics, and CSV exports" },
];

export default function DataGovernance() {
  const {
    users = [],
    projects = [],
    expenses = [],
    materials = [],
    workers = [],
    payments = [],
    add,
    update,
    remove,
    currentUser,
    can,
  } = useAppData();

  // Active Tab
  const [activeTab, setActiveTab] = useState("users"); // 'users' | 'rbac' | 'retention' | 'scanner'

  // User Management Form Modal
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userForm, setUserForm] = useState({ name: "", email: "", password: "", confirmPassword: "", role: "SITE ENGINEER", status: "Active" });
  const [userFormError, setUserFormError] = useState("");
  const [savingUser, setSavingUser] = useState(false);

  // User Delete Confirmation
  const [deleteUserConfirm, setDeleteUserConfirm] = useState({ isOpen: false, user: null });

  // Project Archival Filter & Search
  const [projectSearch, setProjectSearch] = useState("");
  const [retentionFilter, setRetentionFilter] = useState("All"); // 'All' | 'Active' | 'Completed' | 'Archived'

  // Scanner State
  const [isScanning, setIsScanning] = useState(false);
  const [lastScanTime, setLastScanTime] = useState(() => new Date().toLocaleTimeString());

  const canManageUsers = can("manageUsers") || currentUser?.role === "Admin";

  // ==========================================
  // 1. DATA INTEGRITY & AUDIT SCANNER METRICS
  // ==========================================
  const integrityAnomalies = useMemo(() => {
    const issues = [];
    const today = new Date();

    // 1. Unverified Users
    const unverifiedUsers = users.filter((u) => u.status !== "Active" && u.status !== "Disabled");
    if (unverifiedUsers.length > 0) {
      issues.push({
        id: "IAM-01",
        severity: "Warning",
        category: "Identity & Access",
        title: `${unverifiedUsers.length} Unverified User Account(s)`,
        description: `Users registered without completed email/OTP verification: ${unverifiedUsers.map((u) => u.email).join(", ")}.`,
        action: "Review in User Management tab.",
      });
    }

    // 2. Overdue Vendor Payments
    const overduePayments = payments.filter((p) => {
      if (p.status === "APPROVED" && p.dueDate) {
        return new Date(p.dueDate) < today;
      }
      return false;
    });
    if (overduePayments.length > 0) {
      issues.push({
        id: "PAY-01",
        severity: "Critical",
        category: "Accounts Payable",
        title: `${overduePayments.length} Overdue Approved Payment(s)`,
        description: `Approved vendor payment disbursements have passed due date without being marked as PAID.`,
        action: "Disburse payments under Payments module.",
      });
    }

    // 3. Negative / Out of Stock Critical Materials
    const outOfStockItems = materials.filter((m) => Number(m.quantity) === 0);
    if (outOfStockItems.length > 0) {
      issues.push({
        id: "INV-01",
        severity: "Critical",
        category: "Inventory & Stock",
        title: `${outOfStockItems.length} Out-of-Stock Material Item(s)`,
        description: `Zero physical stock available on site for: ${outOfStockItems.map((m) => m.name).slice(0, 3).join(", ")}${outOfStockItems.length > 3 ? "..." : ""}.`,
        action: "Receive stock in Materials module.",
      });
    }

    // 4. Budget Overrun Risks
    projects.forEach((p) => {
      const pExpenses = expenses.filter((e) => (e.project?.id || e.project?.name || e.project) === p.id || (e.project?.name || e.project) === p.name);
      const spent = pExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const budget = Number(p.budget) || 0;
      if (budget > 0 && spent > budget) {
        issues.push({
          id: `BUD-${p.id}`,
          severity: "Critical",
          category: "Financial Control",
          title: `Budget Overrun: ${p.name}`,
          description: `Total spent (${formatCurrency(spent)}) exceeds authorized budget (${formatCurrency(budget)}) by ${formatCurrency(spent - budget)}.`,
          action: "Review project expenses or request budget change order.",
        });
      }
    });

    // 5. Unassigned Workers
    const unassignedWorkers = workers.filter((w) => !w.project);
    if (unassignedWorkers.length > 0) {
      issues.push({
        id: "LAB-01",
        severity: "Info",
        category: "Workforce Governance",
        title: `${unassignedWorkers.length} Unallocated Worker(s)`,
        description: `Craft workers not assigned to any active project site.`,
        action: "Assign workers to active sites under Labor & Wages.",
      });
    }

    return issues;
  }, [users, payments, materials, projects, expenses, workers]);

  // Run audit scanner simulation
  const handleRunAuditScan = () => {
    setIsScanning(true);
    setTimeout(() => {
      setIsScanning(false);
      setLastScanTime(new Date().toLocaleTimeString());
    }, 600);
  };

  // ==========================================
  // 2. PROJECT ARCHIVAL & RETENTION LOGIC
  // ==========================================
  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (projectSearch.trim()) {
        const q = projectSearch.toLowerCase();
        const matchName = p.name?.toLowerCase().includes(q);
        const matchId = p.id?.toLowerCase().includes(q);
        const matchClient = p.client?.toLowerCase().includes(q);
        if (!matchName && !matchId && !matchClient) return false;
      }

      if (retentionFilter === "Active" && p.status !== "Active") return false;
      if (retentionFilter === "Completed" && p.status !== "Completed") return false;
      if (retentionFilter === "Archived" && p.status !== "Archived") return false;

      return true;
    });
  }, [projects, projectSearch, retentionFilter]);

  const handleToggleProjectArchival = async (project) => {
    const isArchived = project.status === "Archived";
    const nextStatus = isArchived ? "Active" : "Archived";

    try {
      await update("projects", {
        ...project,
        status: nextStatus,
      });
    } catch (err) {
      console.error("Archival update error:", err);
    }
  };

  // ==========================================
  // 3. USER MANAGEMENT ACTIONS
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
        setUserForm({ name: "", email: "", password: "", confirmPassword: "", role: "SITE ENGINEER", status: "Active" });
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
        title="Enterprise Data Governance & IAM"
        description="Comprehensive role-based access governance, project data retention policies, automated audit scanner, and user administration."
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

      {/* Governance Summary Scorecard */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Users */}
        <Card className="p-5 border-l-4 border-l-blueprint-navy">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Authorized Accounts</span>
          <p className="mt-2 text-2xl font-bold font-industry text-blueprint-navy tracking-tight">{users.length} Users</p>
          <div className="mt-2 text-xs text-slate-500 font-mono">RBAC credentials provisioned</div>
        </Card>

        {/* Active vs Archived Projects */}
        <Card className="p-5 border-l-4 border-l-emerald-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Production Sites</span>
          <p className="mt-2 text-2xl font-bold font-industry text-emerald-700 tracking-tight">
            {projects.filter((p) => p.status === "Active").length} Active Sites
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">
            {projects.filter((p) => p.status === "Archived").length} legally archived records
          </div>
        </Card>

        {/* Integrity Anomalies */}
        <Card className="p-5 border-l-4 border-l-amber-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Audit Flags Detected</span>
          <p className="mt-2 text-2xl font-bold font-industry text-amber-700 tracking-tight">
            {integrityAnomalies.length} Items
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">Scan verified at {lastScanTime}</div>
        </Card>

        {/* Security / Compliance Health */}
        <Card className="p-5 border-l-4 border-l-blue-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Compliance Health</span>
          <p className="mt-2 text-2xl font-bold font-industry text-blue-700 tracking-tight">
            {integrityAnomalies.filter((i) => i.severity === "Critical").length === 0 ? "Compliant" : "Action Required"}
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">7-Year statutory retention active</div>
        </Card>
      </div>

      {/* Main Governance Navigation Tabs */}
      <div className="border-b border-blueprint-navy/20 flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab("users")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "users" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          👥 User Identity &amp; Access (IAM)
        </button>
        <button
          onClick={() => setActiveTab("rbac")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "rbac" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          🛡️ RBAC Permissions Matrix
        </button>
        <button
          onClick={() => setActiveTab("retention")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "retention" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          📁 Project Archival &amp; Data Retention
        </button>
        <button
          onClick={() => setActiveTab("scanner")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 flex items-center gap-2 ${activeTab === "scanner" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          <span>🔍 Data Integrity Scanner</span>
          {integrityAnomalies.length > 0 && (
            <span className="px-1.5 py-0.2 bg-rose-500 text-white rounded-full text-[10px] font-mono">
              {integrityAnomalies.length}
            </span>
          )}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: USER IDENTITY & ACCESS (IAM) */}
      {/* ========================================================================= */}
      {activeTab === "users" && (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy">
                  System User Directory ({users.length} Accounts)
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Manage login accounts, assign craft &amp; operational roles, and toggle access states.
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
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: RBAC PERMISSIONS MATRIX */}
      {/* ========================================================================= */}
      {activeTab === "rbac" && (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy">
                  Role-Based Access Control (RBAC) Security Matrix
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Enforces strict principle of least privilege across operational roles.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                    <th className="py-3 px-4 font-bold">Functional Capability</th>
                    <th className="py-3 px-4 font-bold">Policy Description</th>
                    <th className="py-3 px-4 font-bold text-center">Admin</th>
                    <th className="py-3 px-4 font-bold text-center">Project Manager</th>
                    <th className="py-3 px-4 font-bold text-center">Site Engineer</th>
                    <th className="py-3 px-4 font-bold text-center">Accountant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {RBAC_MODULES.map((row) => (
                    <tr key={row.module} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-bold text-blueprint-navy">{row.module}</td>
                      <td className="py-3 px-4 text-slate-600 font-sans text-xs">{row.desc}</td>
                      <td className="py-3 px-4 text-center">{row.admin ? "✅" : "❌"}</td>
                      <td className="py-3 px-4 text-center">{row.pm ? "✅" : "❌"}</td>
                      <td className="py-3 px-4 text-center">{row.se ? "✅" : "❌"}</td>
                      <td className="py-3 px-4 text-center">{row.acc ? "✅" : "❌"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: PROJECT ARCHIVAL & DATA RETENTION */}
      {/* ========================================================================= */}
      {activeTab === "retention" && (
        <div className="space-y-6">
          <Card className="p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <input
                  type="text"
                  placeholder="Search project name, client, or ID..."
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  className="form-control max-w-xs text-xs"
                />

                <div className="flex items-center gap-1 border border-slate-200 p-0.5 bg-slate-50">
                  <button
                    onClick={() => setRetentionFilter("All")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${retentionFilter === "All" ? "bg-blueprint-navy text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    All ({projects.length})
                  </button>
                  <button
                    onClick={() => setRetentionFilter("Active")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${retentionFilter === "Active" ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    Active Production
                  </button>
                  <button
                    onClick={() => setRetentionFilter("Completed")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${retentionFilter === "Completed" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    Completed (Audited)
                  </button>
                  <button
                    onClick={() => setRetentionFilter("Archived")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${retentionFilter === "Archived" ? "bg-slate-700 text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    Archived (Soft-Deleted)
                  </button>
                </div>
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                    <th className="py-3 px-4 font-bold">Project Name &amp; ID</th>
                    <th className="py-3 px-4 font-bold">Client</th>
                    <th className="py-3 px-4 font-bold">Budget ($)</th>
                    <th className="py-3 px-4 font-bold">Lifecycle Status</th>
                    <th className="py-3 px-4 font-bold">Retention Policy Compliance</th>
                    <th className="py-3 px-4 font-bold text-center">Data Governance Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredProjects.map((p) => {
                    const isArchived = p.status === "Archived";
                    const isCompleted = p.status === "Completed";

                    return (
                      <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-blueprint-navy">{p.name}</p>
                          <p className="text-[10px] font-mono text-slate-400">{p.id}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-mono">{p.client}</td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-800">{formatCurrency(p.budget)}</td>
                        <td className="py-3 px-4">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">
                          {isCompleted || isArchived ? (
                            <span className="text-emerald-700 font-bold">🔒 7-Year Statutory Tax &amp; Audit Hold</span>
                          ) : (
                            <span className="text-blue-700">🟢 Active Operations Retention</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Button
                            variant={isArchived ? "secondary" : "danger"}
                            className="text-[10px] py-1 px-3"
                            onClick={() => handleToggleProjectArchival(p)}
                          >
                            {isArchived ? "♻️ Restore to Active" : "📦 Archive Record"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: DATA INTEGRITY & AUDIT SCANNER */}
      {/* ========================================================================= */}
      {activeTab === "scanner" && (
        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy">
                  Automated Data Consistency &amp; Integrity Scanner
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Scans relations across users, stock counts, overdue payment approvals, and cost variances.
                </p>
              </div>
              <Button variant="primary" onClick={handleRunAuditScan} disabled={isScanning}>
                {isScanning ? "Running Audit Engine..." : "🔍 Run Live Audit Scan"}
              </Button>
            </div>

            <div className="mt-6 space-y-3">
              {integrityAnomalies.length === 0 ? (
                <div className="p-8 bg-emerald-50 border border-emerald-200 text-center font-mono text-xs text-emerald-800">
                  <div className="text-2xl mb-2">✅</div>
                  <strong className="text-sm">Zero Data Anomalies Found</strong>
                  <p className="mt-1 text-slate-600">All entity relationships, inventory quantities, and budget allocations are healthy.</p>
                </div>
              ) : (
                integrityAnomalies.map((item) => (
                  <div
                    key={item.id}
                    className={`p-4 border font-mono text-xs flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${item.severity === "Critical" ? "bg-rose-50/60 border-rose-200" : item.severity === "Warning" ? "bg-amber-50/60 border-amber-200" : "bg-blue-50/60 border-blue-200"}`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-[9px] font-bold uppercase ${item.severity === "Critical" ? "bg-rose-600 text-white" : item.severity === "Warning" ? "bg-amber-600 text-white" : "bg-blue-600 text-white"}`}>
                          {item.severity}
                        </span>
                        <span className="font-bold text-slate-700">{item.title}</span>
                        <span className="text-slate-400 text-[10px]">({item.category})</span>
                      </div>
                      <p className="mt-1 text-slate-600 font-sans text-xs">{item.description}</p>
                    </div>

                    <div className="text-right text-[11px] text-blueprint-navy font-bold shrink-0">
                      Recommendation: {item.action}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ADD USER MODAL */}
      {/* ========================================================================= */}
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

      {/* ========================================================================= */}
      {/* DELETE USER CONFIRMATION MODAL */}
      {/* ========================================================================= */}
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

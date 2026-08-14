import { useState, useMemo, useEffect, useCallback } from "react";
import { useAppData } from "../context/AppData";
import { formatCurrency } from "../data";
import { Button, Card, Badge, StatusBadge, PageHeader } from "../components/UI";

const TRADE_ROLES = [
  "Labourer",
  "Mason",
  "Carpenter",
  "Electrician",
  "Plumber",
  "Painter",
  "Site Engineer",
  "Supervisor",
  "Machine Operator",
  "Welder",
  "Bar Bender",
  "Helper"
];

const WORKER_STATUSES = ["On Site", "Available", "On Leave"];

export default function LaborWages() {
  const {
    workers = [],
    accessibleProjects: projects = [],
    add,
    update,
    remove,
    can,
    authFetch,
    API_BASE,
  } = useAppData();

  // Active Tab
  const [activeTab, setActiveTab] = useState("roster"); // 'roster' | 'attendance' | 'payroll'

  // Global Filter State
  const [selectedProject, setSelectedProject] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Roster Tab State
  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'table'
  const [selectedRole, setSelectedRole] = useState("");
  const [selectedWorkerStatus, setSelectedWorkerStatus] = useState("");
  const [sortBy, setSortBy] = useState("name-asc");

  // Worker Create / Edit Modal State
  const [isWorkerModalOpen, setIsWorkerModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState(null);
  const [workerForm, setWorkerForm] = useState({});
  const [workerErrors, setWorkerErrors] = useState({});
  const [savingWorker, setSavingWorker] = useState(false);
  const [workerSaveError, setWorkerSaveError] = useState("");

  // Worker Delete Confirmation
  const [deleteConfirm, setDeleteConfirm] = useState({
    isOpen: false,
    worker: null,
    deleting: false
  });

  // Attendance Tab State
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dailyAttendance, setDailyAttendance] = useState({}); // { [workerId]: { status: 'Present'|'Half Day'|'Absent', remarks: '' } }
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [attendanceFeedback, setAttendanceFeedback] = useState({ message: "", error: false });

  // Payroll Tab State
  const [payrollPeriod, setPayrollPeriod] = useState("this-month"); // 'this-week' | 'this-month' | 'custom'
  const [payrollStart, setPayrollStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [payrollEnd, setPayrollEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [payrollData, setPayrollData] = useState([]);
  const [loadingPayroll, setLoadingPayroll] = useState(false);
  const [expensePosting, setExpensePosting] = useState(false);
  const [expenseFeedback, setExpenseFeedback] = useState({ message: "", error: false });

  const canManageWorkers = can("manageWorkers");
  const canManageExpenses = can("manageExpenses");

  // Set default project on load if not chosen
  useEffect(() => {
    if (!selectedProject && projects.length > 0) {
      setSelectedProject(projects[0].id || projects[0].name);
    }
  }, [projects, selectedProject]);

  // ==========================================
  // 1. FILTERED WORKERS (ROSTER)
  // ==========================================
  const filteredWorkers = useMemo(() => {
    return workers
      .filter((w) => {
        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = w.name?.toLowerCase().includes(q);
          const matchRole = w.role?.toLowerCase().includes(q);
          const matchPhone = w.phone?.toLowerCase().includes(q);
          const matchId = w.id?.toLowerCase().includes(q);
          const matchProject = (w.project?.name || w.project || "").toLowerCase().includes(q);
          if (!matchName && !matchRole && !matchPhone && !matchId && !matchProject) {
            return false;
          }
        }

        // Project filter
        if (selectedProject) {
          const pName = w.project?.name || w.project;
          const pId = w.project?.id || w.project;
          const projectObj = projects.find((p) => p.id === selectedProject);
          const projectName = projectObj ? projectObj.name : "";
          if (pName !== selectedProject && pId !== selectedProject && pName !== projectName) {
            return false;
          }
        }

        // Role / Trade filter
        if (selectedRole && w.role !== selectedRole) {
          return false;
        }

        // Status filter
        if (selectedWorkerStatus && w.status !== selectedWorkerStatus) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case "name-asc":
            return (a.name || "").localeCompare(b.name || "");
          case "name-desc":
            return (b.name || "").localeCompare(a.name || "");
          case "wage-desc":
            return (Number(b.wage) || 0) - (Number(a.wage) || 0);
          case "wage-asc":
            return (Number(a.wage) || 0) - (Number(b.wage) || 0);
          case "role-asc":
            return (a.role || "").localeCompare(b.role || "");
          default:
            return 0;
        }
      });
  }, [workers, searchQuery, selectedProject, selectedRole, selectedWorkerStatus, sortBy]);

  // Executive KPI stats
  const rosterStats = useMemo(() => {
    const total = workers.length;
    const onSite = workers.filter((w) => w.status === "On Site").length;
    const available = workers.filter((w) => w.status === "Available").length;
    const onLeave = workers.filter((w) => w.status === "On Leave").length;

    let totalWage = 0;
    workers.forEach((w) => {
      totalWage += Number(w.wage) || 0;
    });
    const avgWage = total > 0 ? totalWage / total : 0;

    return { total, onSite, available, onLeave, avgWage, totalDailyCapacity: totalWage };
  }, [workers]);

  // ==========================================
  // 2. ATTENDANCE LOGIC
  // ==========================================
  // Fetch existing attendance records for the selected date
  const loadAttendanceForDate = useCallback(async () => {
    if (!attendanceDate) return;
    setLoadingAttendance(true);
    setAttendanceFeedback({ message: "", error: false });

    try {
      const response = await authFetch(`${API_BASE}/attendance/date/${attendanceDate}`);
      if (response.ok) {
        const records = await response.json();
        const map = {};
        if (Array.isArray(records)) {
          records.forEach((rec) => {
            map[rec.workerId] = {
              status: rec.status || "Present",
              remarks: rec.remarks || "",
              attendanceId: rec.attendanceId,
            };
          });
        }
        setDailyAttendance(map);
      }
    } catch (err) {
      console.error("Error loading attendance:", err);
    } finally {
      setLoadingAttendance(false);
    }
  }, [attendanceDate, authFetch, API_BASE]);

  useEffect(() => {
    if (activeTab === "attendance") {
      loadAttendanceForDate();
    }
  }, [activeTab, attendanceDate, loadAttendanceForDate]);

  // Change individual attendance status
  const setWorkerAttendanceStatus = (workerId, status) => {
    setDailyAttendance((prev) => ({
      ...prev,
      [workerId]: {
        ...(prev[workerId] || {}),
        status,
      },
    }));
  };

  // Change individual attendance remark
  const setWorkerAttendanceRemark = (workerId, remarks) => {
    setDailyAttendance((prev) => ({
      ...prev,
      [workerId]: {
        ...(prev[workerId] || { status: "Present" }),
        remarks,
      },
    }));
  };

  // Batch actions for Attendance
  const markAllWorkersAttendance = (status) => {
    const updated = { ...dailyAttendance };
    filteredWorkers.forEach((w) => {
      updated[w.id] = {
        ...(updated[w.id] || {}),
        status,
      };
    });
    setDailyAttendance(updated);
  };

  // Calculate today's labor liability based on current roll call
  const attendanceTally = useMemo(() => {
    let presentCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;
    let unrecordedCount = 0;
    let totalEstimatedWage = 0;

    filteredWorkers.forEach((w) => {
      const record = dailyAttendance[w.id];
      const wage = Number(w.wage) || 0;

      if (!record || !record.status) {
        unrecordedCount++;
      } else if (record.status === "Present") {
        presentCount++;
        totalEstimatedWage += wage;
      } else if (record.status === "Half Day") {
        halfDayCount++;
        totalEstimatedWage += wage * 0.5;
      } else if (record.status === "Absent") {
        absentCount++;
      }
    });

    return {
      presentCount,
      halfDayCount,
      absentCount,
      unrecordedCount,
      totalEstimatedWage,
    };
  }, [filteredWorkers, dailyAttendance]);

  // Save / Submit Roll Call
  const handleSaveAttendance = async () => {
    setSavingAttendance(true);
    setAttendanceFeedback({ message: "", error: false });

    try {
      const payload = filteredWorkers.map((w) => {
        const rec = dailyAttendance[w.id] || { status: "Present" };
        return {
          workerId: w.id,
          workerName: w.name,
          project: w.project?.id || w.project || selectedProject || "",
          date: attendanceDate,
          status: rec.status || "Present",
          remarks: rec.remarks || "",
        };
      });

      const response = await authFetch(`${API_BASE}/attendance/batch`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        setAttendanceFeedback({
          message: `Muster roll for ${attendanceDate} saved successfully (${payload.length} workers recorded).`,
          error: false,
        });
        await loadAttendanceForDate();
      } else {
        const msg = await response.text();
        setAttendanceFeedback({ message: msg || "Failed to save muster roll.", error: true });
      }
    } catch (err) {
      console.error("Save attendance error:", err);
      setAttendanceFeedback({ message: "Network error while saving muster roll.", error: true });
    } finally {
      setSavingAttendance(false);
    }
  };

  // ==========================================
  // 3. PAYROLL & WAGE CALCULATOR LOGIC
  // ==========================================
  // Set date ranges according to preset
  useEffect(() => {
    const now = new Date();
    if (payrollPeriod === "this-week") {
      const firstDay = new Date(now.setDate(now.getDate() - now.getDay() + 1));
      const lastDay = new Date(now.setDate(now.getDate() - now.getDay() + 7));
      setPayrollStart(firstDay.toISOString().slice(0, 10));
      setPayrollEnd(lastDay.toISOString().slice(0, 10));
    } else if (payrollPeriod === "this-month") {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setPayrollStart(firstDay.toISOString().slice(0, 10));
      setPayrollEnd(lastDay.toISOString().slice(0, 10));
    } else if (payrollPeriod === "last-30") {
      const prior = new Date();
      prior.setDate(prior.getDate() - 30);
      setPayrollStart(prior.toISOString().slice(0, 10));
      setPayrollEnd(new Date().toISOString().slice(0, 10));
    }
  }, [payrollPeriod]);

  // Load payroll data for date range
  const loadPayrollSummary = useCallback(async () => {
    if (!payrollStart || !payrollEnd) return;
    setLoadingPayroll(true);
    setExpenseFeedback({ message: "", error: false });

    try {
      let url = `${API_BASE}/attendance/range?startDate=${payrollStart}&endDate=${payrollEnd}`;
      if (selectedProject) {
        url += `&project=${encodeURIComponent(selectedProject)}`;
      }

      const res = await authFetch(url);
      if (res.ok) {
        const attendanceLogs = await res.json();

        // Group attendance logs by workerId
        const workerLogMap = {};
        attendanceLogs.forEach((att) => {
          if (!workerLogMap[att.workerId]) {
            workerLogMap[att.workerId] = {
              present: 0,
              halfDay: 0,
              absent: 0,
              totalDays: 0,
            };
          }
          if (att.status === "Present") {
            workerLogMap[att.workerId].present++;
            workerLogMap[att.workerId].totalDays += 1.0;
          } else if (att.status === "Half Day") {
            workerLogMap[att.workerId].halfDay++;
            workerLogMap[att.workerId].totalDays += 0.5;
          } else if (att.status === "Absent") {
            workerLogMap[att.workerId].absent++;
          }
        });

        // Map over filtered workers
        const calculated = filteredWorkers.map((w) => {
          const stats = workerLogMap[w.id] || { present: 0, halfDay: 0, absent: 0, totalDays: 0 };
          const dailyRate = Number(w.wage) || 0;
          const grossPay = stats.totalDays * dailyRate;

          return {
            workerId: w.id,
            name: w.name,
            role: w.role,
            phone: w.phone,
            project: w.project?.name || w.project || "Unassigned",
            dailyRate,
            presentDays: stats.present,
            halfDays: stats.halfDay,
            absentDays: stats.absent,
            effectiveShifts: stats.totalDays,
            grossPay,
          };
        });

        setPayrollData(calculated);
      }
    } catch (err) {
      console.error("Payroll calculation error:", err);
    } finally {
      setLoadingPayroll(false);
    }
  }, [payrollStart, payrollEnd, selectedProject, filteredWorkers, authFetch, API_BASE]);

  useEffect(() => {
    if (activeTab === "payroll") {
      loadPayrollSummary();
    }
  }, [activeTab, payrollStart, payrollEnd, selectedProject, loadPayrollSummary]);

  // Payroll Summary Totals
  const payrollTotals = useMemo(() => {
    let totalShifts = 0;
    let totalGrossPay = 0;
    let activeWorkers = 0;

    payrollData.forEach((row) => {
      totalShifts += row.effectiveShifts;
      totalGrossPay += row.grossPay;
      if (row.effectiveShifts > 0) {
        activeWorkers++;
      }
    });

    return { totalShifts, totalGrossPay, activeWorkers };
  }, [payrollData]);

  // 1-Click Post Payroll to Project Expenses
  const handlePostPayrollToExpenses = async () => {
    if (payrollTotals.totalGrossPay <= 0) {
      setExpenseFeedback({ message: "No accrued wages to disburse for this period.", error: true });
      return;
    }

    const proj = projects.find((p) => p.id === selectedProject || p.name === selectedProject) || projects[0];
    if (!proj) {
      setExpenseFeedback({ message: "Please select a valid project to assign this labor expense.", error: true });
      return;
    }

    setExpensePosting(true);
    setExpenseFeedback({ message: "", error: false });

    try {
      const expensePayload = {
        date: payrollEnd,
        description: `Labor Wages Disbursal (${payrollStart} to ${payrollEnd}) - ${payrollTotals.activeWorkers} Workers / ${payrollTotals.totalShifts} Shifts`,
        category: "Labor",
        amount: Number(payrollTotals.totalGrossPay.toFixed(2)),
        approval: "Approved",
        project: { id: proj.id },
      };

      const result = await add("expenses", expensePayload);
      if (result?.success) {
        setExpenseFeedback({
          message: `Successfully booked ${formatCurrency(payrollTotals.totalGrossPay)} to project "${proj.name}" under Labor expenses!`,
          error: false,
        });
      } else {
        setExpenseFeedback({ message: result?.error || "Failed to record expense.", error: true });
      }
    } catch (err) {
      console.error("Expense post error:", err);
      setExpenseFeedback({ message: "Failed to record labor expense.", error: true });
    } finally {
      setExpensePosting(false);
    }
  };

  // Export Payroll CSV
  const handleExportPayrollCSV = () => {
    if (!payrollData.length) return;

    const headers = ["Worker ID", "Name", "Trade Role", "Phone", "Project", "Daily Wage Rate", "Full Days", "Half Days", "Absent Days", "Total Effective Shifts", "Gross Payout ($)"];
    const rows = payrollData.map((p) => [
      `"${p.workerId}"`,
      `"${(p.name || "").replace(/"/g, '""')}"`,
      `"${p.role || ""}"`,
      `"${p.phone || ""}"`,
      `"${p.project || ""}"`,
      p.dailyRate,
      p.presentDays,
      p.halfDays,
      p.absentDays,
      p.effectiveShifts,
      p.grossPay.toFixed(2),
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Labor_Payroll_${payrollStart}_to_${payrollEnd}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ==========================================
  // 4. WORKER CREATE / EDIT / DELETE MODAL
  // ==========================================
  const handleOpenWorkerModal = (worker = null) => {
    setEditingWorker(worker);
    setWorkerSaveError("");
    setWorkerErrors({});

    if (worker) {
      setWorkerForm({
        id: worker.id,
        name: worker.name || "",
        role: worker.role || TRADE_ROLES[0],
        phone: worker.phone || "",
        wage: worker.wage ?? "",
        project: worker.project?.id || worker.project || (projects[0]?.id || ""),
        status: worker.status || "On Site",
      });
    } else {
      setWorkerForm({
        name: "",
        role: TRADE_ROLES[0],
        phone: "",
        wage: "",
        project: selectedProject || projects[0]?.id || "",
        status: "On Site",
      });
    }
    setIsWorkerModalOpen(true);
  };

  const handleSaveWorker = async (e) => {
    e.preventDefault();
    const errors = {};

    if (!workerForm.name?.trim()) errors.name = "Worker name is required";
    if (!workerForm.role?.trim()) errors.role = "Role/Trade is required";
    if (workerForm.wage === "" || isNaN(workerForm.wage) || Number(workerForm.wage) <= 0) {
      errors.wage = "Valid daily wage rate is required (> 0)";
    }
    if (!workerForm.project) errors.project = "Project assignment is required";

    if (Object.keys(errors).length > 0) {
      setWorkerErrors(errors);
      return;
    }

    setSavingWorker(true);
    setWorkerSaveError("");

    try {
      const payload = {
        name: workerForm.name.trim(),
        role: workerForm.role.trim(),
        phone: workerForm.phone?.trim() || "",
        wage: Number(workerForm.wage),
        status: workerForm.status || "On Site",
        project: { id: workerForm.project },
      };

      let result;
      if (editingWorker) {
        result = await update("workers", { ...payload, id: editingWorker.id });
      } else {
        result = await add("workers", payload);
      }

      if (result?.success) {
        setIsWorkerModalOpen(false);
      } else {
        setWorkerSaveError(result?.error || "Failed to save worker profile.");
      }
    } catch (err) {
      console.error("Worker save error:", err);
      setWorkerSaveError("An unexpected error occurred.");
    } finally {
      setSavingWorker(false);
    }
  };

  const handleDeleteWorker = async () => {
    if (!deleteConfirm.worker) return;
    setDeleteConfirm((prev) => ({ ...prev, deleting: true }));
    try {
      const res = await remove("workers", deleteConfirm.worker.id);
      if (res?.success) {
        setDeleteConfirm({ isOpen: false, worker: null, deleting: false });
      }
    } catch (err) {
      console.error("Delete error:", err);
    } finally {
      setDeleteConfirm((prev) => ({ ...prev, deleting: false }));
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Labor, Attendance & Wages"
        description="End-to-end workforce management, 1-click site muster roll attendance, daily wage tracking, and payroll expense ledger."
      >
        <div className="flex flex-wrap items-center gap-3">
          {activeTab === "payroll" && (
            <Button variant="secondary" onClick={handleExportPayrollCSV} disabled={!payrollData.length}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Export Payroll CSV
            </Button>
          )}

          {canManageWorkers && (
            <Button variant="primary" onClick={() => handleOpenWorkerModal()}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Register Worker
            </Button>
          )}
        </div>
      </PageHeader>

      {/* Main Tab Navigation */}
      <div className="border-b border-blueprint-navy/20 flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab("roster")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "roster" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          👷 Workforce Roster ({workers.length})
        </button>
        <button
          onClick={() => setActiveTab("attendance")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 flex items-center gap-2 ${activeTab === "attendance" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          <span>📋 Daily Muster Roll (Roll Call)</span>
          {attendanceTally.unrecordedCount > 0 && (
            <span className="px-1.5 py-0.2 bg-amber-500 text-white rounded-full text-[10px] font-mono">
              {attendanceTally.unrecordedCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab("payroll")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "payroll" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          💰 Wage Sheet &amp; Payroll Calculator
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: WORKFORCE ROSTER */}
      {/* ========================================================================= */}
      {activeTab === "roster" && (
        <div className="space-y-6">
          {/* Executive Stats Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5 border-l-4 border-l-blueprint-navy">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Total Workforce</span>
              <p className="mt-2 text-2xl font-bold font-industry text-blueprint-navy tracking-tight">{rosterStats.total}</p>
              <div className="mt-2 text-xs text-slate-500 font-mono">Across all trade disciplines</div>
            </Card>

            <Card className="p-5 border-l-4 border-l-emerald-500">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Active On Site</span>
              <p className="mt-2 text-2xl font-bold font-industry text-emerald-700 tracking-tight">{rosterStats.onSite}</p>
              <div className="mt-2 text-xs text-slate-500 font-mono">Currently assigned on active projects</div>
            </Card>

            <Card className="p-5 border-l-4 border-l-blue-500">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Daily Wage Capacity</span>
              <p className="mt-2 text-2xl font-bold font-industry text-blue-700 tracking-tight">{formatCurrency(rosterStats.totalDailyCapacity)}</p>
              <div className="mt-2 text-xs text-slate-500 font-mono">Full daily labor payroll rate</div>
            </Card>

            <Card className="p-5 border-l-4 border-l-amber-500">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Average Daily Wage</span>
              <p className="mt-2 text-2xl font-bold font-industry text-amber-700 tracking-tight">{formatCurrency(rosterStats.avgWage)} / day</p>
              <div className="mt-2 text-xs text-slate-500 font-mono">Standard prevailing craft rate</div>
            </Card>
          </div>

          {/* Roster Controls */}
          <Card className="p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                {/* Search */}
                <div className="relative min-w-[220px] flex-1">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    placeholder="Search by worker name, ID, trade, or phone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="form-control pl-9 text-xs"
                  />
                </div>

                {/* Project Filter */}
                <select
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                  className="form-control w-auto min-w-[150px] text-xs font-mono"
                >
                  <option value="">All Projects ({projects.length})</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                {/* Trade Filter */}
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="form-control w-auto min-w-[140px] text-xs font-mono"
                >
                  <option value="">All Trades</option>
                  {TRADE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>

                {/* Status Filter */}
                <select
                  value={selectedWorkerStatus}
                  onChange={(e) => setSelectedWorkerStatus(e.target.value)}
                  className="form-control w-auto min-w-[130px] text-xs font-mono"
                >
                  <option value="">All Statuses</option>
                  {WORKER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {/* View Switcher & Sort */}
              <div className="flex items-center gap-3">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="form-control w-auto text-xs font-mono py-1"
                >
                  <option value="name-asc">Name (A-Z)</option>
                  <option value="name-desc">Name (Z-A)</option>
                  <option value="wage-desc">Wage (High to Low)</option>
                  <option value="wage-asc">Wage (Low to High)</option>
                  <option value="role-asc">Trade Role</option>
                </select>

                <div className="flex items-center border border-blueprint-navy/20 p-0.5 bg-white">
                  <button
                    onClick={() => setViewMode("grid")}
                    className={`p-1.5 transition-colors ${viewMode === "grid" ? "bg-blueprint-navy text-white" : "text-slate-500 hover:text-blueprint-navy"}`}
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => setViewMode("table")}
                    className={`p-1.5 transition-colors ${viewMode === "table" ? "bg-blueprint-navy text-white" : "text-slate-500 hover:text-blueprint-navy"}`}
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {/* Roster Listing */}
          {filteredWorkers.length === 0 ? (
            <Card className="p-12 text-center">
              <p className="text-sm font-bold text-slate-600 font-industry">No Workers Found</p>
              <p className="text-xs text-slate-400 font-mono mt-1">Try adjusting your filters or register a new worker.</p>
            </Card>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredWorkers.map((w) => (
                <Card key={w.id} className="p-5 flex flex-col justify-between border border-blueprint-navy/15 hover:shadow-md transition-all">
                  <div>
                    <div className="flex items-start justify-between">
                      <Badge tone="blue">{w.role || "General"}</Badge>
                      <StatusBadge status={w.status || "Available"} />
                    </div>

                    <div className="mt-3">
                      <h4 className="font-bold text-base text-blueprint-navy">{w.name}</h4>
                      <p className="text-xs text-slate-500 font-mono">{w.id} &bull; {w.project?.name || w.project || "Unassigned"}</p>
                    </div>

                    <div className="mt-4 p-3 bg-slate-50 border border-slate-200/60 font-mono text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-slate-400 uppercase text-[10px]">Daily Wage:</span>
                        <strong className="text-blueprint-navy text-sm">{formatCurrency(w.wage)}/day</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 uppercase text-[10px]">Phone:</span>
                        <span className="text-slate-700">{w.phone || "No phone listed"}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <button
                      onClick={() => {
                        setActiveTab("attendance");
                      }}
                      className="text-xs font-mono font-bold text-safety-orange hover:underline flex items-center gap-1"
                    >
                      <span>Take Attendance &rarr;</span>
                    </button>

                    {canManageWorkers && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleOpenWorkerModal(w)}
                          className="p-1 text-slate-400 hover:text-blueprint-navy"
                          title="Edit"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => setDeleteConfirm({ isOpen: true, worker: w, deleting: false })}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                      <th className="py-3 px-4 font-bold">Worker &amp; ID</th>
                      <th className="py-3 px-4 font-bold">Trade Role</th>
                      <th className="py-3 px-4 font-bold">Assigned Project</th>
                      <th className="py-3 px-4 font-bold">Phone</th>
                      <th className="py-3 px-4 font-bold text-right">Daily Wage Rate</th>
                      <th className="py-3 px-4 font-bold">Status</th>
                      <th className="py-3 px-4 font-bold text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredWorkers.map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-blueprint-navy">{w.name}</p>
                          <p className="text-[10px] font-mono text-slate-400">{w.id}</p>
                        </td>
                        <td className="py-3 px-4">
                          <Badge tone="blue">{w.role}</Badge>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-mono">{w.project?.name || w.project || "Unassigned"}</td>
                        <td className="py-3 px-4 text-slate-600 font-mono">{w.phone || "—"}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">{formatCurrency(w.wage)}/day</td>
                        <td className="py-3 px-4">
                          <StatusBadge status={w.status || "Available"} />
                        </td>
                        <td className="py-3 px-4 text-center">
                          {canManageWorkers && (
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => handleOpenWorkerModal(w)}
                                className="p-1 text-slate-400 hover:text-blueprint-navy"
                                title="Edit"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ isOpen: true, worker: w, deleting: false })}
                                className="p-1 text-slate-400 hover:text-rose-600"
                                title="Delete"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: DAILY MUSTER ROLL & ATTENDANCE */}
      {/* ========================================================================= */}
      {activeTab === "attendance" && (
        <div className="space-y-6">
          {/* Roll Call Date & Project Selector Bar */}
          <Card className="p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                {/* Date Picker */}
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Muster Roll Date</label>
                  <input
                    type="date"
                    value={attendanceDate}
                    onChange={(e) => setAttendanceDate(e.target.value)}
                    className="form-control text-xs font-mono font-bold"
                  />
                </div>

                {/* Project Filter */}
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Site / Project</label>
                  <select
                    value={selectedProject}
                    onChange={(e) => setSelectedProject(e.target.value)}
                    className="form-control text-xs font-mono"
                  >
                    <option value="">All Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Batch Roll-Call Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => markAllWorkersAttendance("Present")}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-mono font-bold border border-emerald-300"
                >
                  ⚡ All Present
                </button>
                <button
                  onClick={() => markAllWorkersAttendance("Half Day")}
                  className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-mono font-bold border border-amber-300"
                >
                  ⚡ All Half Day
                </button>
                <button
                  onClick={() => markAllWorkersAttendance("Absent")}
                  className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-mono font-bold border border-rose-300"
                >
                  ⚡ All Absent
                </button>
              </div>
            </div>
          </Card>

          {/* Roll Call Daily Summary Bar */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 font-mono text-xs">
              <span className="text-[10px] uppercase font-bold text-emerald-700">Present (1.0x)</span>
              <p className="text-xl font-bold font-industry mt-1">{attendanceTally.presentCount} Workers</p>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 font-mono text-xs">
              <span className="text-[10px] uppercase font-bold text-amber-700">Half Day (0.5x)</span>
              <p className="text-xl font-bold font-industry mt-1">{attendanceTally.halfDayCount} Workers</p>
            </div>
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 font-mono text-xs">
              <span className="text-[10px] uppercase font-bold text-rose-700">Absent (0.0x)</span>
              <p className="text-xl font-bold font-industry mt-1">{attendanceTally.absentCount} Workers</p>
            </div>
            <div className="p-3 bg-blueprint-navy/5 border border-blueprint-navy/20 text-blueprint-navy font-mono text-xs">
              <span className="text-[10px] uppercase font-bold text-blueprint-navy">Est. Daily Wage Cost</span>
              <p className="text-xl font-bold font-industry mt-1">{formatCurrency(attendanceTally.totalEstimatedWage)}</p>
            </div>
          </div>

          {/* Feedback Banner */}
          {attendanceFeedback.message && (
            <div className={`p-3 text-xs font-mono border ${attendanceFeedback.error ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-emerald-50 border-emerald-200 text-emerald-700"}`}>
              {attendanceFeedback.message}
            </div>
          )}

          {/* Roll Call Roster Table */}
          {loadingAttendance ? (
            <Card className="p-8 text-center font-mono text-xs text-slate-500">Loading daily attendance records...</Card>
          ) : filteredWorkers.length === 0 ? (
            <Card className="p-8 text-center font-mono text-xs text-slate-500">No workers available in selected site.</Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                      <th className="py-3 px-4 font-bold">Worker &amp; Trade</th>
                      <th className="py-3 px-4 font-bold">Daily Wage Rate</th>
                      <th className="py-3 px-4 font-bold text-center">Attendance Status</th>
                      <th className="py-3 px-4 font-bold text-right">Day Wage Payout</th>
                      <th className="py-3 px-4 font-bold">Shift Notes / Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredWorkers.map((w) => {
                      const rec = dailyAttendance[w.id] || { status: "Present", remarks: "" };
                      const wage = Number(w.wage) || 0;
                      const dayPayout = rec.status === "Present" ? wage : rec.status === "Half Day" ? wage * 0.5 : 0;

                      return (
                        <tr key={w.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-blueprint-navy">{w.name}</p>
                            <p className="text-[10px] font-mono text-slate-400">{w.role} &bull; {w.id}</p>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-700">
                            {formatCurrency(wage)}/day
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="inline-flex border border-slate-300 p-0.5 bg-slate-50">
                              <button
                                type="button"
                                onClick={() => setWorkerAttendanceStatus(w.id, "Present")}
                                className={`px-2.5 py-1 text-xs font-mono font-bold transition-colors ${rec.status === "Present" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-200"}`}
                              >
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => setWorkerAttendanceStatus(w.id, "Half Day")}
                                className={`px-2.5 py-1 text-xs font-mono font-bold transition-colors ${rec.status === "Half Day" ? "bg-amber-500 text-white shadow-sm" : "text-slate-600 hover:bg-slate-200"}`}
                              >
                                Half Day
                              </button>
                              <button
                                type="button"
                                onClick={() => setWorkerAttendanceStatus(w.id, "Absent")}
                                className={`px-2.5 py-1 text-xs font-mono font-bold transition-colors ${rec.status === "Absent" ? "bg-rose-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-200"}`}
                              >
                                Absent
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-sm">
                            <span className={rec.status === "Present" ? "text-emerald-700" : rec.status === "Half Day" ? "text-amber-700" : "text-slate-400"}>
                              {formatCurrency(dayPayout)}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <input
                              type="text"
                              placeholder="e.g. Overtime 2hrs, late arrival"
                              value={rec.remarks || ""}
                              onChange={(e) => setWorkerAttendanceRemark(w.id, e.target.value)}
                              className="form-control text-xs py-1"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Bottom Action Button */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <div className="text-xs font-mono text-slate-500">
                  Total muster roll liability for <strong>{attendanceDate}</strong>: <strong className="text-blueprint-navy font-bold">{formatCurrency(attendanceTally.totalEstimatedWage)}</strong>
                </div>
                <Button variant="primary" onClick={handleSaveAttendance} disabled={savingAttendance}>
                  {savingAttendance ? "Saving Muster Roll..." : "💾 Save Muster Roll"}
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: PAYROLL & WAGE SHEET CALCULATOR */}
      {/* ========================================================================= */}
      {activeTab === "payroll" && (
        <div className="space-y-6">
          {/* Payroll Range Controls */}
          <Card className="p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                {/* Period Preset */}
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Pay Period Preset</label>
                  <select
                    value={payrollPeriod}
                    onChange={(e) => setPayrollPeriod(e.target.value)}
                    className="form-control text-xs font-mono"
                  >
                    <option value="this-month">Current Calendar Month</option>
                    <option value="this-week">Current Work Week</option>
                    <option value="last-30">Last 30 Days</option>
                    <option value="custom">Custom Date Range</option>
                  </select>
                </div>

                {/* Start Date */}
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Period From</label>
                  <input
                    type="date"
                    value={payrollStart}
                    onChange={(e) => {
                      setPayrollPeriod("custom");
                      setPayrollStart(e.target.value);
                    }}
                    className="form-control text-xs font-mono"
                  />
                </div>

                {/* End Date */}
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Period To</label>
                  <input
                    type="date"
                    value={payrollEnd}
                    onChange={(e) => {
                      setPayrollPeriod("custom");
                      setPayrollEnd(e.target.value);
                    }}
                    className="form-control text-xs font-mono"
                  />
                </div>

                {/* Project Filter */}
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Project Filter</label>
                  <select
                    value={selectedProject}
                    onChange={(e) => setSelectedProject(e.target.value)}
                    className="form-control text-xs font-mono"
                  >
                    <option value="">All Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Recalculate Button */}
              <div className="self-end">
                <Button variant="secondary" onClick={loadPayrollSummary} disabled={loadingPayroll}>
                  {loadingPayroll ? "Computing..." : "🔄 Recalculate"}
                </Button>
              </div>
            </div>
          </Card>

          {/* Payroll KPIs & Disbursal Card */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="p-5 border-l-4 border-l-blueprint-navy">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Gross Labor Payout</span>
              <p className="mt-2 text-2xl font-bold font-industry text-blueprint-navy tracking-tight">{formatCurrency(payrollTotals.totalGrossPay)}</p>
              <div className="mt-2 text-xs text-slate-500 font-mono">For period {payrollStart} to {payrollEnd}</div>
            </Card>

            <Card className="p-5 border-l-4 border-l-emerald-500">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Total Effective Shifts</span>
              <p className="mt-2 text-2xl font-bold font-industry text-emerald-700 tracking-tight">{payrollTotals.totalShifts} Man-Days</p>
              <div className="mt-2 text-xs text-slate-500 font-mono">{payrollTotals.activeWorkers} workers with recorded shifts</div>
            </Card>

            <Card className="p-5 border-l-4 border-l-safety-orange bg-safety-orange/5 flex flex-col justify-between">
              <div>
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-safety-orange">Book into Project Expenses</span>
                <p className="text-xs text-slate-600 mt-1 font-mono">
                  Push this wage total directly into Project Expenses under category <strong>Labor</strong>.
                </p>
              </div>
              <div className="mt-3">
                {canManageExpenses && (
                  <Button
                    variant="primary"
                    onClick={handlePostPayrollToExpenses}
                    disabled={expensePosting || payrollTotals.totalGrossPay <= 0}
                    className="w-full"
                  >
                    {expensePosting ? "Booking Expense..." : `💳 Book ${formatCurrency(payrollTotals.totalGrossPay)} as Expense`}
                  </Button>
                )}
              </div>
            </Card>
          </div>

          {/* Expense Posting Feedback */}
          {expenseFeedback.message && (
            <div className={`p-3 text-xs font-mono border ${expenseFeedback.error ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-emerald-50 border-emerald-200 text-emerald-700"}`}>
              {expenseFeedback.message}
            </div>
          )}

          {/* Payroll Breakdown Table */}
          {loadingPayroll ? (
            <Card className="p-8 text-center font-mono text-xs text-slate-500">Calculating wage sheets from attendance ledger...</Card>
          ) : payrollData.length === 0 ? (
            <Card className="p-8 text-center font-mono text-xs text-slate-500">No payroll records found for this period.</Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                      <th className="py-3 px-4 font-bold">Worker &amp; ID</th>
                      <th className="py-3 px-4 font-bold">Trade Role</th>
                      <th className="py-3 px-4 font-bold">Site Project</th>
                      <th className="py-3 px-4 font-bold text-right">Daily Rate</th>
                      <th className="py-3 px-4 font-bold text-center">Full Days</th>
                      <th className="py-3 px-4 font-bold text-center">Half Days</th>
                      <th className="py-3 px-4 font-bold text-center">Total Shifts</th>
                      <th className="py-3 px-4 font-bold text-right">Gross Wages</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {payrollData.map((row) => (
                      <tr key={row.workerId} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-blueprint-navy">{row.name}</p>
                          <p className="text-[10px] font-mono text-slate-400">{row.workerId}</p>
                        </td>
                        <td className="py-3 px-4">
                          <Badge tone="blue">{row.role}</Badge>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-mono">{row.project}</td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">{formatCurrency(row.dailyRate)}</td>
                        <td className="py-3 px-4 text-center font-mono text-emerald-700 font-bold">{row.presentDays}</td>
                        <td className="py-3 px-4 text-center font-mono text-amber-700">{row.halfDays}</td>
                        <td className="py-3 px-4 text-center font-mono font-bold">{row.effectiveShifts}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-blueprint-navy text-sm">
                          {formatCurrency(row.grossPay)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-mono font-bold text-xs border-t-2 border-slate-300">
                      <td colSpan="6" className="py-3 px-4 text-right uppercase text-slate-600">Period Grand Totals:</td>
                      <td className="py-3 px-4 text-center text-blueprint-navy">{payrollTotals.totalShifts} Shifts</td>
                      <td className="py-3 px-4 text-right text-base text-safety-orange">{formatCurrency(payrollTotals.totalGrossPay)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* WORKER REGISTRATION / EDIT MODAL */}
      {/* ========================================================================= */}
      {isWorkerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-md bg-white border border-blueprint-navy/30 shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-blueprint-navy/15 pb-4">
              <div>
                <h3 className="font-industry text-xl font-bold uppercase text-blueprint-navy">
                  {editingWorker ? "Edit Worker Profile" : "Register New Worker"}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {editingWorker ? `Editing ID: ${editingWorker.id}` : "Catalogue craft trade, wage rate, and project allocation"}
                </p>
              </div>
              <button
                onClick={() => setIsWorkerModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {workerSaveError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-mono">
                {workerSaveError}
              </div>
            )}

            <form onSubmit={handleSaveWorker} className="mt-4 space-y-4">
              {/* Full Name */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Worker Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ramesh Kumar or David Chen"
                  value={workerForm.name}
                  onChange={(e) => setWorkerForm({ ...workerForm, name: e.target.value })}
                  className="form-control text-xs"
                  disabled={savingWorker}
                />
                {workerErrors.name && <p className="text-xs text-rose-500 font-mono mt-1">{workerErrors.name}</p>}
              </div>

              {/* Trade Role & Status in 2 cols */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Trade / Craft <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={workerForm.role}
                    onChange={(e) => setWorkerForm({ ...workerForm, role: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingWorker}
                  >
                    {TRADE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  {workerErrors.role && <p className="text-xs text-rose-500 font-mono mt-1">{workerErrors.role}</p>}
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Status <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={workerForm.status}
                    onChange={(e) => setWorkerForm({ ...workerForm, status: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingWorker}
                  >
                    {WORKER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Daily Wage Rate & Phone in 2 cols */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Daily Wage ($) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    placeholder="e.g. 150.00"
                    value={workerForm.wage}
                    onChange={(e) => setWorkerForm({ ...workerForm, wage: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingWorker}
                  />
                  {workerErrors.wage && <p className="text-xs text-rose-500 font-mono mt-1">{workerErrors.wage}</p>}
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    placeholder="+1 555-0192"
                    value={workerForm.phone}
                    onChange={(e) => setWorkerForm({ ...workerForm, phone: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingWorker}
                  />
                </div>
              </div>

              {/* Assigned Project */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Project Allocation <span className="text-rose-500">*</span>
                </label>
                <select
                  value={workerForm.project}
                  onChange={(e) => setWorkerForm({ ...workerForm, project: e.target.value })}
                  className="form-control text-xs font-mono"
                  disabled={savingWorker}
                >
                  <option value="">Select Project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.id})
                    </option>
                  ))}
                </select>
                {workerErrors.project && <p className="text-xs text-rose-500 font-mono mt-1">{workerErrors.project}</p>}
              </div>

              <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsWorkerModalOpen(false)} disabled={savingWorker}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={savingWorker}>
                  {savingWorker ? "Saving..." : editingWorker ? "Update Profile" : "Register Worker"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DELETE WORKER CONFIRMATION MODAL */}
      {/* ========================================================================= */}
      {deleteConfirm.isOpen && deleteConfirm.worker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-sm bg-white border border-rose-300 shadow-2xl p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center bg-rose-100 text-rose-600 mb-3">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </div>
            <h3 className="font-industry text-lg font-bold text-blueprint-navy">
              Delete Worker Record?
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-1">
              Are you sure you want to remove <strong>{deleteConfirm.worker.name}</strong> ({deleteConfirm.worker.id})? Past attendance logs will be preserved.
            </p>

            <div className="mt-6 flex justify-center gap-3">
              <Button
                variant="secondary"
                onClick={() => setDeleteConfirm({ isOpen: false, worker: null, deleting: false })}
                disabled={deleteConfirm.deleting}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleDeleteWorker}
                disabled={deleteConfirm.deleting}
              >
                {deleteConfirm.deleting ? "Deleting..." : "Confirm Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

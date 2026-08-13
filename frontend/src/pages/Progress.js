import { useState, useMemo, useEffect, useCallback } from "react";
import { useAppData } from "../context/AppData";
import { formatCurrency, formatDate } from "../data";
import { Button, Card, Badge, StatusBadge, PageHeader } from "../components/UI";
import GanttChart from "../components/GanttChart";

const CONSTRUCTION_STAGES = [
  "Planning & Design",
  "Excavation & Foundation",
  "Superstructure / RCC Framing",
  "Masonry & MEP Rough-in",
  "Plastering & Flooring",
  "Interiors, Painting & Fixtures",
  "Testing, Snagging & Handover",
  "Completed",
];

const MILESTONE_STATUSES = ["Not Started", "In Progress", "Completed", "Delayed"];

export default function Progress() {
  const {
    accessibleProjects: projects = [],
    dailyReports = [],
    getMilestones,
    addMilestone,
    updateMilestone,
    removeMilestone,
    update,
    can,
  } = useAppData();

  // Selected Project for deep dive
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Active"); // 'All' | 'Active' | 'Completed' | 'Delayed'
  const [activeView, setActiveView] = useState("cards"); // 'cards' | 'gantt'

  // Milestone management state
  const [projectMilestones, setProjectMilestones] = useState({}); // { [projectId]: Milestone[] }
  const [isMilestoneModalOpen, setIsMilestoneModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState(null);
  const [targetProjectId, setTargetProjectId] = useState("");
  const [milestoneForm, setMilestoneForm] = useState({});
  const [milestoneErrors, setMilestoneErrors] = useState({});
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [milestoneFeedback, setMilestoneFeedback] = useState({ message: "", error: false });

  // Stage change modal / feedback
  const [updatingStage, setUpdatingStage] = useState(false);

  const canManageMilestones = can("manageMilestones") || can("createProject");

  // Default selected project
  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  // Fetch milestones for all projects
  const fetchAllMilestones = useCallback(async () => {
    const map = {};
    for (const p of projects) {
      try {
        const list = await getMilestones(p.id);
        map[p.id] = list || [];
      } catch (err) {
        console.error(`Error loading milestones for ${p.id}:`, err);
        map[p.id] = [];
      }
    }
    setProjectMilestones(map);
  }, [projects, getMilestones]);

  useEffect(() => {
    if (projects.length > 0) {
      fetchAllMilestones();
    }
  }, [projects, fetchAllMilestones]);

  // Project Health & Schedule Calculations
  const projectMetrics = useMemo(() => {
    return projects.map((p) => {
      const milestones = projectMilestones[p.id] || [];
      const isCompleted = p.status === "Completed";

      // Compute weighted milestone progress
      let computedProgress = p.progress || 0;
      if (milestones.length > 0) {
        let weightSum = 0;
        let weightedScore = 0;
        let allHaveWeights = true;

        milestones.forEach((m) => {
          if (m.weightPercent == null || m.weightPercent < 0) allHaveWeights = false;
          weightSum += m.weightPercent || 0;
        });

        if (allHaveWeights && Math.abs(weightSum - 100) <= 2 && weightSum > 0) {
          milestones.forEach((m) => {
            weightedScore += (m.percentComplete || 0) * ((m.weightPercent || 0) / weightSum);
          });
          computedProgress = Math.round(weightedScore);
        } else {
          const sum = milestones.reduce((acc, m) => acc + (m.percentComplete || 0), 0);
          computedProgress = Math.round(sum / milestones.length);
        }
      }

      if (isCompleted) {
        computedProgress = 100;
      }

      // Timeline Schedule Elapsed Calculation
      const startDate = p.start ? new Date(p.start) : null;
      const endDate = p.end ? new Date(p.end) : null;
      const today = new Date();

      let timelineElapsedPercent = 0;
      let daysRemaining = 0;
      let isBehindSchedule = false;

      if (startDate && endDate && endDate > startDate) {
        const totalDuration = endDate.getTime() - startDate.getTime();
        const elapsed = today.getTime() - startDate.getTime();
        timelineElapsedPercent = Math.max(0, Math.min(100, Math.round((elapsed / totalDuration) * 100)));
        daysRemaining = Math.max(0, Math.ceil((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)));

        // Flag as behind schedule if elapsed time is 15% ahead of physical progress
        if (!isCompleted && timelineElapsedPercent > computedProgress + 15) {
          isBehindSchedule = true;
        }
      }

      // Associated Daily Reports
      const reports = dailyReports.filter((r) => r.projectId === p.id);
      const latestReport = reports.length ? reports[0] : null;

      return {
        ...p,
        computedProgress,
        timelineElapsedPercent,
        daysRemaining,
        isBehindSchedule,
        milestones,
        latestReport,
      };
    });
  }, [projects, projectMilestones, dailyReports]);

  // Executive KPI summary stats
  const executiveStats = useMemo(() => {
    let totalProjects = projectMetrics.length;
    let sumProgress = 0;
    let onTrackCount = 0;
    let delayedCount = 0;
    let completedCount = 0;
    let totalMilestones = 0;

    projectMetrics.forEach((p) => {
      sumProgress += p.computedProgress;
      totalMilestones += p.milestones.length;

      if (p.status === "Completed" || p.computedProgress === 100) {
        completedCount++;
      } else if (p.isBehindSchedule) {
        delayedCount++;
      } else {
        onTrackCount++;
      }
    });

    const averageProgress = totalProjects > 0 ? Math.round(sumProgress / totalProjects) : 0;

    return {
      totalProjects,
      averageProgress,
      onTrackCount,
      delayedCount,
      completedCount,
      totalMilestones,
    };
  }, [projectMetrics]);

  // Filtered Project List
  const filteredProjects = useMemo(() => {
    return projectMetrics.filter((p) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.name?.toLowerCase().includes(q);
        const matchClient = p.client?.toLowerCase().includes(q);
        const matchStage = p.stage?.toLowerCase().includes(q);
        const matchId = p.id?.toLowerCase().includes(q);
        if (!matchName && !matchClient && !matchStage && !matchId) return false;
      }

      // Status
      if (statusFilter === "Active" && p.status !== "Active") return false;
      if (statusFilter === "Completed" && p.status !== "Completed") return false;
      if (statusFilter === "Delayed" && !p.isBehindSchedule) return false;

      return true;
    });
  }, [projectMetrics, searchQuery, statusFilter]);



  // ========================================================
  // MILESTONE ACTIONS (CREATE / EDIT / QUICK % / DELETE)
  // ========================================================
  const handleOpenMilestoneModal = (projectId, milestone = null) => {
    setTargetProjectId(projectId);
    setEditingMilestone(milestone);
    setMilestoneErrors({});
    setMilestoneFeedback({ message: "", error: false });

    if (milestone) {
      setMilestoneForm({
        id: milestone.id,
        name: milestone.name || "",
        plannedStart: milestone.plannedStart || "",
        plannedEnd: milestone.plannedEnd || "",
        weightPercent: milestone.weightPercent ?? 20,
        percentComplete: milestone.percentComplete ?? 0,
        status: milestone.status || "Not Started",
      });
    } else {
      setMilestoneForm({
        name: "",
        plannedStart: new Date().toISOString().slice(0, 10),
        plannedEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        weightPercent: 20,
        percentComplete: 0,
        status: "Not Started",
      });
    }
    setIsMilestoneModalOpen(true);
  };

  const handleSaveMilestone = async (e) => {
    e.preventDefault();
    const errors = {};

    if (!milestoneForm.name?.trim()) errors.name = "Milestone name is required";
    if (!milestoneForm.plannedStart) errors.plannedStart = "Planned start date is required";
    if (!milestoneForm.plannedEnd) errors.plannedEnd = "Planned completion date is required";
    if (milestoneForm.plannedStart && milestoneForm.plannedEnd && milestoneForm.plannedEnd < milestoneForm.plannedStart) {
      errors.plannedEnd = "Completion date cannot be earlier than start date";
    }
    if (milestoneForm.weightPercent === "" || isNaN(milestoneForm.weightPercent) || Number(milestoneForm.weightPercent) < 0) {
      errors.weightPercent = "Valid weight percentage (0-100%) is required";
    }

    if (Object.keys(errors).length > 0) {
      setMilestoneErrors(errors);
      return;
    }

    setSavingMilestone(true);
    setMilestoneFeedback({ message: "", error: false });

    try {
      const payload = {
        name: milestoneForm.name.trim(),
        plannedStart: milestoneForm.plannedStart,
        plannedEnd: milestoneForm.plannedEnd,
        weightPercent: Number(milestoneForm.weightPercent),
        percentComplete: Number(milestoneForm.percentComplete) || 0,
        status: Number(milestoneForm.percentComplete) === 100 ? "Completed" : milestoneForm.status || "In Progress",
      };

      let result;
      if (editingMilestone) {
        result = await updateMilestone({ ...payload, id: editingMilestone.id, projectId: targetProjectId });
      } else {
        result = await addMilestone(targetProjectId, payload);
      }

      if (result?.success) {
        setIsMilestoneModalOpen(false);
        await fetchAllMilestones();
      } else {
        setMilestoneFeedback({ message: result?.error || "Failed to save milestone.", error: true });
      }
    } catch (err) {
      console.error("Save milestone error:", err);
      setMilestoneFeedback({ message: "An error occurred while saving.", error: true });
    } finally {
      setSavingMilestone(false);
    }
  };

  // Quick Inline Milestone Progress Slider / Pill Click
  const handleQuickProgressUpdate = async (milestone, newPct) => {
    try {
      const nextStatus = newPct === 100 ? "Completed" : newPct > 0 ? "In Progress" : "Not Started";
      const updated = {
        ...milestone,
        percentComplete: newPct,
        status: nextStatus,
      };

      // Optimistic update
      setProjectMilestones((prev) => ({
        ...prev,
        [milestone.projectId]: (prev[milestone.projectId] || []).map((m) => (m.id === milestone.id ? updated : m)),
      }));

      await updateMilestone(updated);
      await fetchAllMilestones();
    } catch (err) {
      console.error("Quick progress update error:", err);
    }
  };

  // Delete Milestone
  const handleDeleteMilestone = async (milestoneId) => {
    if (!window.confirm("Are you sure you want to delete this milestone task?")) return;
    try {
      await removeMilestone(milestoneId);
      await fetchAllMilestones();
    } catch (err) {
      console.error("Delete milestone error:", err);
    }
  };

  // Stage Lifecycle update
  const handleAdvanceStage = async (project, nextStage) => {
    setUpdatingStage(true);
    try {
      const isFinishing = nextStage === "Completed";
      const updated = {
        ...project,
        stage: nextStage,
        status: isFinishing ? "Completed" : project.status,
        progress: isFinishing ? 100 : project.computedProgress,
      };
      await update("projects", updated);
    } catch (err) {
      console.error("Stage update error:", err);
    } finally {
      setUpdatingStage(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Project Progress & Scheduling"
        description="Comprehensive Work Breakdown Structure (WBS), weighted milestone tracking, timeline slippage detection, and lifecycle phase advancement."
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center border border-blueprint-navy/20 p-0.5 bg-white">
            <button
              onClick={() => setActiveView("cards")}
              className={`px-3 py-1.5 text-xs font-mono font-bold transition-colors ${activeView === "cards" ? "bg-blueprint-navy text-white" : "text-slate-600 hover:text-blueprint-navy"}`}
            >
              📊 WBS &amp; Stage Cards
            </button>
            <button
              onClick={() => setActiveView("gantt")}
              className={`px-3 py-1.5 text-xs font-mono font-bold transition-colors ${activeView === "gantt" ? "bg-blueprint-navy text-white" : "text-slate-600 hover:text-blueprint-navy"}`}
            >
              📅 Master Gantt Timeline
            </button>
          </div>
        </div>
      </PageHeader>

      {/* Executive Progress & Schedule KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Portfolio Average Progress */}
        <Card className="p-5 border-l-4 border-l-blueprint-navy">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Portfolio Average Progress</span>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-3xl font-bold font-industry text-blueprint-navy">{executiveStats.averageProgress}%</p>
            <span className="text-xs font-mono text-slate-500">{executiveStats.totalProjects} active projects</span>
          </div>
          <div className="mt-2 h-2 w-full bg-slate-100 overflow-hidden">
            <div className="h-full bg-safety-orange transition-all duration-500" style={{ width: `${executiveStats.averageProgress}%` }} />
          </div>
        </Card>

        {/* On-Track Projects */}
        <Card className="p-5 border-l-4 border-l-emerald-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">On Track / Healthy</span>
          <p className="mt-2 text-3xl font-bold font-industry text-emerald-700">{executiveStats.onTrackCount}</p>
          <div className="mt-2 text-xs text-slate-500 font-mono">Milestone progress aligned with schedule</div>
        </Card>

        {/* Schedule Delay Risk */}
        <Card className="p-5 border-l-4 border-l-rose-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Schedule Slippage Risk</span>
          <p className="mt-2 text-3xl font-bold font-industry text-rose-600">{executiveStats.delayedCount}</p>
          <div className="mt-2 text-xs text-slate-500 font-mono">Timeline elapsed exceeds progress by &gt;15%</div>
        </Card>

        {/* Total Active Milestones */}
        <Card className="p-5 border-l-4 border-l-blue-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Tracked WBS Milestones</span>
          <p className="mt-2 text-3xl font-bold font-industry text-blue-700">{executiveStats.totalMilestones}</p>
          <div className="mt-2 text-xs text-slate-500 font-mono">Work breakdown items across sites</div>
        </Card>
      </div>

      {/* MASTER GANTT VIEW */}
      {activeView === "gantt" ? (
        <div className="space-y-4">
          <GanttChart />
        </div>
      ) : (
        /* WBS & STAGE PROGRESS VIEW */
        <div className="space-y-6">
          {/* Filter Bar */}
          <Card className="p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <input
                  type="text"
                  placeholder="Search project name, client, or stage..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="form-control max-w-xs text-xs"
                />

                <div className="flex items-center gap-1 border border-slate-200 p-0.5 bg-slate-50">
                  <button
                    onClick={() => setStatusFilter("Active")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${statusFilter === "Active" ? "bg-blueprint-navy text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    Active Sites
                  </button>
                  <button
                    onClick={() => setStatusFilter("Delayed")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${statusFilter === "Delayed" ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    Delayed Sites ({executiveStats.delayedCount})
                  </button>
                  <button
                    onClick={() => setStatusFilter("All")}
                    className={`px-3 py-1 text-xs font-mono font-bold ${statusFilter === "All" ? "bg-blueprint-navy text-white" : "text-slate-600 hover:bg-slate-200"}`}
                  >
                    All ({projects.length})
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {/* Project Progress Cards Grid */}
          <div className="grid grid-cols-1 gap-6">
            {filteredProjects.map((p) => {
              const isSelected = selectedProjectId === p.id;

              return (
                <Card
                  key={p.id}
                  className={`p-6 border transition-all ${isSelected ? "ring-2 ring-safety-orange border-safety-orange/40 shadow-lg" : "border-blueprint-navy/15 hover:border-blueprint-navy/30"}`}
                >
                  {/* Top Bar: Title, Stage & Schedule Status */}
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-400 font-bold">{p.id}</span>
                        <Badge tone={p.status === "Completed" ? "green" : "blue"}>{p.status}</Badge>
                        {p.isBehindSchedule && (
                          <span className="px-2 py-0.5 bg-rose-100 text-rose-800 text-[10px] font-mono font-bold uppercase border border-rose-300 animate-pulse">
                            ⚠️ Schedule Slip
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-xl font-bold font-industry text-blueprint-navy">{p.name}</h3>
                      <p className="text-xs text-slate-500 font-mono">
                        Client: <strong className="text-slate-700">{p.client}</strong> &bull; Location: <strong className="text-slate-700">{p.location}</strong> &bull; Budget: <strong>{formatCurrency(p.budget)}</strong>
                      </p>
                    </div>

                    {/* Overall Progress Gauge */}
                    <div className="flex items-center gap-4 bg-slate-50 p-3 border border-slate-200 self-start">
                      <div className="text-right">
                        <span className="text-[10px] font-mono uppercase text-slate-400 block">Overall Completion</span>
                        <span className="text-2xl font-bold font-industry text-blueprint-navy">{p.computedProgress}%</span>
                      </div>
                      <div className="w-24">
                        <div className="h-2.5 w-full bg-slate-200 overflow-hidden">
                          <div className="h-full bg-safety-orange transition-all duration-500" style={{ width: `${p.computedProgress}%` }} />
                        </div>
                        <span className="text-[9px] font-mono text-slate-400 block mt-1">
                          {p.milestones.length} milestones
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Stage Lifecycle Progress Pipeline */}
                  <div className="mt-6 pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-mono font-bold uppercase text-slate-500">
                        Construction Lifecycle Stage: <strong className="text-blueprint-navy">{p.stage || "Planning & Design"}</strong>
                      </span>
                      {canManageMilestones && p.status !== "Completed" && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono text-slate-400">Advance Phase:</span>
                          <select
                            value={p.stage || CONSTRUCTION_STAGES[0]}
                            onChange={(e) => handleAdvanceStage(p, e.target.value)}
                            disabled={updatingStage}
                            className="form-control text-xs font-mono py-0.5 px-2 w-auto bg-white"
                          >
                            {CONSTRUCTION_STAGES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Visual Phase Pipeline Dots */}
                    <div className="hidden sm:grid grid-cols-8 gap-1 pt-1 font-mono text-[9px]">
                      {CONSTRUCTION_STAGES.map((stageName, idx) => {
                        const currentIdx = CONSTRUCTION_STAGES.indexOf(p.stage || CONSTRUCTION_STAGES[0]);
                        const isPast = idx <= currentIdx;
                        const isCurrent = idx === currentIdx;

                        return (
                          <div key={stageName} className="flex flex-col items-center text-center">
                            <div
                              className={`h-2 w-full transition-colors ${isCurrent ? "bg-safety-orange" : isPast ? "bg-blueprint-navy" : "bg-slate-200"}`}
                            />
                            <span className={`mt-1 line-clamp-1 ${isCurrent ? "font-bold text-safety-orange" : isPast ? "text-slate-700" : "text-slate-400"}`}>
                              {stageName}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Schedule Duration Timeline Bar */}
                  <div className="mt-5 p-3.5 bg-slate-50 border border-slate-200/80 font-mono text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                      <div>
                        <span className="text-slate-400 text-[10px] uppercase">Timeline: </span>
                        <strong>{formatDate(p.start)}</strong> &rarr; <strong>{formatDate(p.end)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] uppercase">Schedule Elapsed: </span>
                        <strong className={p.isBehindSchedule ? "text-rose-600 font-bold" : "text-slate-800"}>
                          {p.timelineElapsedPercent}% elapsed ({p.daysRemaining} days left)
                        </strong>
                      </div>
                    </div>
                    {/* Comparative Dual Progress Bar */}
                    <div className="mt-2 relative h-3 w-full bg-slate-200 overflow-hidden">
                      {/* Elapsed Time Underlay */}
                      <div
                        className="absolute inset-y-0 left-0 bg-slate-300 opacity-60"
                        style={{ width: `${p.timelineElapsedPercent}%` }}
                        title={`Time Elapsed: ${p.timelineElapsedPercent}%`}
                      />
                      {/* Physical Progress Overlay */}
                      <div
                        className={`absolute inset-y-0 left-0 transition-all duration-500 ${p.isBehindSchedule ? "bg-rose-500" : "bg-emerald-600"}`}
                        style={{ width: `${p.computedProgress}%` }}
                        title={`Milestone Progress: ${p.computedProgress}%`}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 bg-emerald-600 inline-block" /> Physical Completion: {p.computedProgress}%
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 bg-slate-400 inline-block" /> Calendar Time Elapsed: {p.timelineElapsedPercent}%
                      </span>
                    </div>
                  </div>

                  {/* Milestones Work Breakdown Structure (WBS) Section */}
                  <div className="mt-6 pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-industry text-sm font-bold uppercase text-blueprint-navy flex items-center gap-2">
                        <span>Work Breakdown Milestones</span>
                        <Badge tone="blue">{p.milestones.length} Tasks</Badge>
                      </h4>

                      {canManageMilestones && (
                        <button
                          onClick={() => handleOpenMilestoneModal(p.id)}
                          className="px-2.5 py-1 bg-blueprint-navy text-white text-xs font-mono font-bold hover:bg-blueprint-navy/90 flex items-center gap-1"
                        >
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                          </svg>
                          + Add Milestone
                        </button>
                      )}
                    </div>

                    {/* Milestones Table */}
                    {p.milestones.length === 0 ? (
                      <div className="p-4 bg-slate-50 border border-dashed border-slate-300 text-center font-mono text-xs text-slate-500">
                        No work breakdown milestones created for this project yet. Click "+ Add Milestone" to define structure.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {p.milestones.map((m) => {
                          const isDone = m.percentComplete === 100;

                          return (
                            <div
                              key={m.id}
                              className={`p-3 border transition-all flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between ${isDone ? "bg-emerald-50/30 border-emerald-200" : "bg-white border-slate-200 hover:border-slate-300"}`}
                            >
                              {/* Left: Milestone Info */}
                              <div className="flex-1 min-w-[200px]">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-sm text-blueprint-navy">{m.name}</span>
                                  <StatusBadge status={m.status || "In Progress"} />
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500">
                                  <span>Weight: <strong>{m.weightPercent}%</strong> of project</span>
                                  <span>&bull;</span>
                                  <span>Target: {formatDate(m.plannedStart)} &rarr; {formatDate(m.plannedEnd)}</span>
                                </div>
                              </div>

                              {/* Middle: Progress Bar & Quick % Buttons */}
                              <div className="flex items-center gap-4">
                                <div className="w-36">
                                  <div className="flex justify-between text-[10px] font-mono font-bold mb-1">
                                    <span>Progress</span>
                                    <span className={isDone ? "text-emerald-700" : "text-blueprint-navy"}>{m.percentComplete}%</span>
                                  </div>
                                  <div className="h-2 w-full bg-slate-100 overflow-hidden">
                                    <div
                                      className={`h-full transition-all duration-300 ${isDone ? "bg-emerald-600" : "bg-safety-orange"}`}
                                      style={{ width: `${m.percentComplete}%` }}
                                    />
                                  </div>
                                </div>

                                {/* 1-Click Quick Update Buttons */}
                                {canManageMilestones && (
                                  <div className="flex items-center border border-slate-200 p-0.5 bg-slate-50">
                                    {[0, 25, 50, 75, 100].map((pct) => (
                                      <button
                                        key={pct}
                                        onClick={() => handleQuickProgressUpdate(m, pct)}
                                        className={`px-1.5 py-0.5 text-[10px] font-mono font-bold transition-colors ${m.percentComplete === pct ? "bg-blueprint-navy text-white" : "text-slate-600 hover:bg-slate-200"}`}
                                        title={`Set progress to ${pct}%`}
                                      >
                                        {pct}%
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Right: Actions */}
                              {canManageMilestones && (
                                <div className="flex items-center gap-1.5 self-end lg:self-auto">
                                  <button
                                    onClick={() => handleOpenMilestoneModal(p.id, m)}
                                    className="p-1 text-slate-400 hover:text-blueprint-navy"
                                    title="Edit Milestone"
                                  >
                                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                    </svg>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteMilestone(m.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600"
                                    title="Delete Milestone"
                                  >
                                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ADD / EDIT MILESTONE MODAL */}
      {/* ========================================================================= */}
      {isMilestoneModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-md bg-white border border-blueprint-navy/30 shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-blueprint-navy/15 pb-4">
              <div>
                <h3 className="font-industry text-xl font-bold uppercase text-blueprint-navy">
                  {editingMilestone ? "Edit Work Milestone" : "Add Work Breakdown Milestone"}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Define project phase, planned schedule, and progress weight
                </p>
              </div>
              <button
                onClick={() => setIsMilestoneModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {milestoneFeedback.message && (
              <div className={`mt-4 p-3 text-xs font-mono border ${milestoneFeedback.error ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-emerald-50 border-emerald-200 text-emerald-700"}`}>
                {milestoneFeedback.message}
              </div>
            )}

            <form onSubmit={handleSaveMilestone} className="mt-4 space-y-4">
              {/* Milestone Name */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Milestone Task Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ground Floor Slab & Column Pour"
                  value={milestoneForm.name}
                  onChange={(e) => setMilestoneForm({ ...milestoneForm, name: e.target.value })}
                  className="form-control text-xs"
                  disabled={savingMilestone}
                  autoFocus
                />
                {milestoneErrors.name && <p className="text-xs text-rose-500 font-mono mt-1">{milestoneErrors.name}</p>}
              </div>

              {/* Planned Dates in 2 cols */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Planned Start <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={milestoneForm.plannedStart}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, plannedStart: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingMilestone}
                  />
                  {milestoneErrors.plannedStart && <p className="text-xs text-rose-500 font-mono mt-1">{milestoneErrors.plannedStart}</p>}
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Planned Target End <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={milestoneForm.plannedEnd}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, plannedEnd: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingMilestone}
                  />
                  {milestoneErrors.plannedEnd && <p className="text-xs text-rose-500 font-mono mt-1">{milestoneErrors.plannedEnd}</p>}
                </div>
              </div>

              {/* Weight % & Current % in 2 cols */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Weight in Project (%) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    placeholder="20"
                    value={milestoneForm.weightPercent}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, weightPercent: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingMilestone}
                  />
                  {milestoneErrors.weightPercent && <p className="text-xs text-rose-500 font-mono mt-1">{milestoneErrors.weightPercent}</p>}
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Current Progress (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="0"
                    value={milestoneForm.percentComplete}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, percentComplete: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={savingMilestone}
                  />
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Status
                </label>
                <select
                  value={milestoneForm.status}
                  onChange={(e) => setMilestoneForm({ ...milestoneForm, status: e.target.value })}
                  className="form-control text-xs font-mono"
                  disabled={savingMilestone}
                >
                  {MILESTONE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsMilestoneModalOpen(false)} disabled={savingMilestone}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={savingMilestone}>
                  {savingMilestone ? "Saving..." : editingMilestone ? "Update Milestone" : "Create Milestone"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

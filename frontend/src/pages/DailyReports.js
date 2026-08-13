import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Card, Field, PageHeader } from "../components/UI";
import { useAppData } from "../context/AppData";
import { workerRoles } from "../data";

const initialRoleCounts = Object.fromEntries(workerRoles.map((role) => [role, 0]));

export default function DailyReports() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const {
    accessibleProjects: projects,
    addDailyReport,
    loading,
    error: loadError,
    authFetch,
    API_BASE,
    dailyReports = [],
    workers = [],
    materials = [],
  } = useAppData();

  const [step, setStep] = useState(1);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState({});
  const [polishLoading, setPolishLoading] = useState(false);
  const [polishHint, setPolishHint] = useState("");
  const [draftRestored, setDraftRestored] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState("");

  const [form, setForm] = useState({
    projectId: state?.projectId || "",
    date: new Date().toISOString().slice(0, 10),
    absent: 0,
    progress: 0,
    cement: 0,
    sand: 0,
    remarks: "",
    ...initialRoleCounts,
  });

  // Set default project if not set
  useEffect(() => {
    if (!form.projectId && projects[0]?.id) {
      setForm((current) => ({ ...current, projectId: state?.projectId || projects[0].id }));
    }
  }, [form.projectId, projects, state?.projectId]);

  // Draft Autosave key (per project + date)
  const draftKey = form.projectId && form.date ? `btrk_report_draft_${form.projectId}_${form.date}` : null;

  // Restore draft from localStorage when projectId + date is selected
  useEffect(() => {
    if (!draftKey || saved) return;
    try {
      const savedDraft = localStorage.getItem(draftKey);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        setForm((current) => ({ ...current, ...parsed }));
        setDraftRestored(true);
        const timer = setTimeout(() => setDraftRestored(false), 4000);
        return () => clearTimeout(timer);
      }
    } catch (e) {
      // Ignore JSON parse errors
    }
  }, [draftKey, saved]);

  // Autosave form state to localStorage (debounced)
  useEffect(() => {
    if (!draftKey || saved) return;
    const timeout = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(form));
        setLastSavedTime(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      } catch (e) {
        // Ignore localStorage quota errors
      }
    }, 600);
    return () => clearTimeout(timeout);
  }, [form, draftKey, saved]);

  // Form field modification helpers
  const change = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const changeRoleCount = (role, value) => {
    if (errors.present) {
      setErrors((prev) => ({ ...prev, present: undefined }));
    }
    if (value === "") {
      change(role, "");
    } else {
      change(role, Math.max(0, Number(value) || 0));
    }
  };

  // Total workers present
  const totalPresent = useMemo(
    () => workerRoles.reduce((sum, role) => sum + Number(form[role] || 0), 0),
    [form]
  );

  // Find most recent prior daily report for this project (Prefill from Yesterday)
  const lastReport = useMemo(() => {
    if (!form.projectId || !form.date) return null;
    const prior = dailyReports.filter((r) => r.projectId === form.projectId && r.date < form.date);
    if (!prior.length) return null;
    prior.sort((a, b) => new Date(b.date) - new Date(a.date));
    return prior[0];
  }, [dailyReports, form.projectId, form.date]);

  const fillFromYesterday = (roleName = null) => {
    if (!lastReport) return;
    if (roleName) {
      const count = Number(lastReport[roleName]) || 0;
      change(roleName, count);
    } else {
      setForm((curr) => {
        const updated = { ...curr };
        workerRoles.forEach((role) => {
          updated[role] = Number(lastReport[role]) || 0;
        });
        return updated;
      });
    }
    if (errors.present) {
      setErrors((prev) => ({ ...prev, present: undefined }));
    }
  };

  // Project Roster & Auto-calculate Absent
  const assignedWorkers = useMemo(() => {
    if (!form.projectId) return [];
    return workers.filter((w) => w.project?.id === form.projectId || w.project === form.projectId);
  }, [workers, form.projectId]);

  const rosterCount = assignedWorkers.length;
  const isAutoAbsent = rosterCount > 0;
  const calculatedAbsent = isAutoAbsent ? Math.max(0, rosterCount - totalPresent) : Number(form.absent) || 0;

  // Project Materials available on site
  const projectMaterials = useMemo(() => {
    if (!form.projectId) return [];
    return materials.filter((m) => m.project?.id === form.projectId || m.project === form.projectId);
  }, [materials, form.projectId]);

  // Handle custom material consumption change
  const handleMaterialUsageChange = (material, value) => {
    const numVal = value === "" ? "" : Math.max(0, Number(value) || 0);
    const nameLower = (material.name || "").toLowerCase();
    const catLower = (material.category || "").toLowerCase();

    if (nameLower.contains("cement") || catLower.contains("cement")) {
      change("cement", numVal);
    } else if (nameLower.contains("sand") || catLower.contains("sand") || catLower.contains("aggregate")) {
      change("sand", numVal);
    }
  };

  // AI Remarks Polishing
  const polishRemarks = async () => {
    const notesText = form.remarks.trim();
    if (!notesText) {
      setPolishHint("Type some notes first");
      setTimeout(() => setPolishHint(""), 3000);
      return;
    }
    setPolishLoading(true);
    setPolishHint("");
    try {
      const response = await authFetch(`${API_BASE}/daily-reports/polish-remarks`, {
        method: "POST",
        body: JSON.stringify({ notes: notesText }),
      });
      if (response.ok) {
        const data = await response.json();
        change("remarks", data.polished);
      } else {
        setPolishHint("AI unavailable, please write manually");
        setTimeout(() => setPolishHint(""), 4000);
      }
    } catch (err) {
      setPolishHint("AI unavailable, please write manually");
      setTimeout(() => setPolishHint(""), 4000);
    } finally {
      setPolishLoading(false);
    }
  };

  // Step Validations
  const validateStep1 = () => {
    const stepErrors = {};
    if (!form.projectId) stepErrors.projectId = "Please select a site project.";
    if (!form.date) stepErrors.date = "Please select a valid report date.";
    if (totalPresent <= 0) stepErrors.present = "At least 1 worker must be recorded as present on site.";
    setErrors(stepErrors);
    return Object.keys(stepErrors).length === 0;
  };

  const handleNext = () => {
    if (step === 1) {
      if (!validateStep1()) return;
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    }
  };

  const handleBack = () => {
    setStep((prev) => Math.max(1, prev - 1));
  };

  // Submit Handler
  const submit = (event) => {
    event.preventDefault();
    const finalErrors = {};
    if (!form.projectId) finalErrors.projectId = "Please select a project.";
    if (!form.date) finalErrors.date = "Please select a report date.";
    if (totalPresent <= 0) finalErrors.present = "At least 1 worker must be recorded as present.";
    if (!form.remarks || !form.remarks.trim()) finalErrors.remarks = "Work completed / supervisor remarks are required.";

    if (Object.keys(finalErrors).length > 0) {
      setErrors(finalErrors);
      if (finalErrors.projectId || finalErrors.date || finalErrors.present) setStep(1);
      else if (finalErrors.remarks) setStep(3);
      return;
    }

    const normalizedForm = {
      ...form,
      present: totalPresent,
      absent: calculatedAbsent,
    };
    workerRoles.forEach((role) => {
      normalizedForm[role] = Number(form[role]) || 0;
    });
    normalizedForm.cement = Number(form.cement) || 0;
    normalizedForm.sand = Number(form.sand) || 0;
    normalizedForm.progress = Number(form.progress) || 0;

    addDailyReport(normalizedForm);

    // Clear autosave draft on success
    if (draftKey) {
      try {
        localStorage.removeItem(draftKey);
      } catch (e) {}
    }

    setErrors({});
    setSaved(true);
  };

  const steps = [
    { num: 1, title: "Attendance", sub: "Crew & Project" },
    { num: 2, title: "Materials & Progress", sub: "Stock & Consumption" },
    { num: 3, title: "Notes & Submit", sub: "Remarks & Verification" },
  ];

  return (
    <>
      <PageHeader title="Daily Site Report" description="Record workforce attendance, material consumption, and physical progress." />
      {loadError && <Card className="mb-4 border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">{loadError}</Card>}

      <Card className="mx-auto max-w-4xl p-5 sm:p-7 bg-white relative">
        {saved ? (
          <div className="py-12 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center border-2 border-emerald-500 bg-emerald-50 text-emerald-600">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </div>
            <h2 className="text-xl font-extrabold font-industry tracking-wider text-blueprint-navy uppercase">Daily report logged successfully</h2>
            <p className="mt-2 text-sm text-blueprint-navy/60">Project records, material inventory stock, and attendance metrics have been updated in real-time.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button onClick={() => navigate(`/projects/${form.projectId}`)}>View Project Dashboard</Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setSaved(false);
                  setStep(1);
                }}
              >
                Create Another Report
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            {/* Draft Autosave Notification & Step Indicator */}
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-blueprint-navy/15 pb-4">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-blueprint-navy/60">
                  {lastSavedTime ? `Autosaved at ${lastSavedTime}` : "Draft Autosave Active"}
                </span>
                {draftRestored && (
                  <span className="border border-safety-orange bg-safety-orange/10 px-2 py-0.5 text-[10px] font-bold text-safety-orange uppercase">
                    Restored from Draft
                  </span>
                )}
              </div>
            </div>

            {/* 3-Step Wizard Navigation Indicator */}
            <div className="mb-8">
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                {steps.map((s) => {
                  const isActive = step === s.num;
                  const isCompleted = step > s.num;
                  return (
                    <button
                      type="button"
                      key={s.num}
                      onClick={() => {
                        if (s.num < step) setStep(s.num);
                        else if (s.num === 2 && step === 1 && validateStep1()) setStep(2);
                        else if (s.num === 3 && step === 2) setStep(3);
                      }}
                      className={`flex flex-col sm:flex-row items-start sm:items-center gap-2 p-2.5 transition-all text-left border ${
                        isActive
                          ? "border-safety-orange bg-safety-orange/5"
                          : isCompleted
                          ? "border-blueprint-navy/30 bg-blueprint-navy/[0.02]"
                          : "border-blueprint-navy/10 bg-transparent opacity-60"
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 items-center justify-center text-xs font-bold font-mono shrink-0 ${
                          isActive
                            ? "bg-safety-orange text-white"
                            : isCompleted
                            ? "bg-blueprint-navy text-white"
                            : "bg-blueprint-navy/10 text-blueprint-navy"
                        }`}
                      >
                        {isCompleted ? "✓" : s.num}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold font-industry uppercase tracking-wider truncate leading-tight ${
                            isActive ? "text-safety-orange" : "text-blueprint-navy"
                          }`}
                        >
                          {s.title}
                        </p>
                        <p className="hidden sm:block text-[10px] text-blueprint-navy/50 uppercase font-industry truncate mt-0.5">
                          {s.sub}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* STEP 1: ATTENDANCE */}
            {step === 1 && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-blueprint-navy/10 pb-3">
                  <div>
                    <h2 className="font-extrabold font-industry tracking-wider text-blueprint-navy uppercase text-base">
                      01. SITE LOG & WORKFORCE ATTENDANCE
                    </h2>
                    <p className="text-xs text-blueprint-navy/60 mt-0.5">Select site project, log date, and tally workers on-site today.</p>
                  </div>

                  {/* Prefill from Yesterday Button */}
                  {lastReport && (
                    <button
                      type="button"
                      onClick={() => fillFromYesterday()}
                      className="inline-flex items-center gap-1.5 border border-safety-orange/60 bg-safety-orange/10 px-3 py-1.5 text-xs font-bold font-industry uppercase tracking-wider text-safety-orange hover:bg-safety-orange hover:text-white transition-all shrink-0"
                    >
                      <span>⚡ Same as Yesterday</span>
                      <span className="font-mono text-[10px] opacity-80">({lastReport.date})</span>
                    </button>
                  )}
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <Field label="Project *">
                      <select
                        className={`form-control ${errors.projectId ? "border-red-500 bg-red-50/20" : ""}`}
                        value={form.projectId}
                        disabled={loading || !projects.length}
                        onChange={(e) => change("projectId", e.target.value)}
                      >
                        {projects.length ? (
                          projects.map((project) => (
                            <option key={project.id} value={project.id}>
                              {project.name}
                            </option>
                          ))
                        ) : (
                          <option value="">No projects available</option>
                        )}
                      </select>
                    </Field>
                    {errors.projectId && <p className="mt-1 text-xs font-bold text-red-600">{errors.projectId}</p>}
                  </div>

                  <div>
                    <Field label="Report Date *">
                      <input
                        className={`form-control ${errors.date ? "border-red-500 bg-red-50/20" : ""}`}
                        type="date"
                        value={form.date}
                        onChange={(e) => change("date", e.target.value)}
                      />
                    </Field>
                    {errors.date && <p className="mt-1 text-xs font-bold text-red-600">{errors.date}</p>}
                  </div>

                  <div>
                    <Field label="Total Workers Present">
                      <input
                        className="form-control bg-blueprint-navy/[0.04] font-bold text-blueprint-navy font-mono"
                        type="number"
                        min="0"
                        value={totalPresent}
                        readOnly
                      />
                    </Field>
                    {errors.present && <p className="mt-1 text-xs font-bold text-red-600">{errors.present}</p>}
                  </div>

                  <div>
                    <Field
                      label={
                        <span className="flex items-center justify-between w-full">
                          <span>Workers Absent</span>
                          {isAutoAbsent ? (
                            <span className="text-[10px] font-mono text-emerald-600 font-bold uppercase">
                              Auto-calculated ({rosterCount} on roster)
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono text-blueprint-navy/50 uppercase">Manual Estimate</span>
                          )}
                        </span>
                      }
                    >
                      <input
                        className={`form-control font-mono ${isAutoAbsent ? "bg-blueprint-navy/[0.04] font-bold text-blueprint-navy" : ""}`}
                        type="number"
                        min="0"
                        value={isAutoAbsent ? calculatedAbsent : form.absent}
                        readOnly={isAutoAbsent}
                        onChange={(e) => change("absent", e.target.value === "" ? "" : Number(e.target.value))}
                      />
                    </Field>
                  </div>
                </div>

                <div className="pt-4 border-t border-blueprint-navy/10">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                    <div>
                      <h3 className="font-extrabold font-industry tracking-wider text-blueprint-navy uppercase text-sm">
                        Workers Present by Trade / Role *
                      </h3>
                      <p className="text-[11px] text-blueprint-navy/60">Tap + / − or enter counts directly (min 44px tap targets for mobile)</p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {workerRoles.map((role) => {
                      const count = Number(form[role]) || 0;
                      const yesterdayCount = lastReport ? Number(lastReport[role]) || 0 : null;

                      return (
                        <div
                          key={role}
                          className="flex items-center justify-between p-3 border border-blueprint-navy/15 bg-blueprint-navy/[0.015] hover:border-blueprint-navy/30 transition-colors"
                        >
                          <div className="min-w-0 pr-2">
                            <span className="block text-xs font-extrabold font-industry tracking-wider text-blueprint-navy uppercase truncate">
                              {role}
                            </span>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] font-mono text-blueprint-navy/50">
                                {count > 0 ? `${count} on-site` : "None"}
                              </span>
                              {yesterdayCount !== null && yesterdayCount > 0 && yesterdayCount !== count && (
                                <button
                                  type="button"
                                  onClick={() => fillFromYesterday(role)}
                                  className="text-[10px] font-mono text-safety-orange hover:underline"
                                  title="Quick-fill yesterday's count"
                                >
                                  (Yday: {yesterdayCount})
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-stretch shrink-0">
                            {/* Decrement Button (Min 44px tap target) */}
                            <button
                              type="button"
                              onClick={() => changeRoleCount(role, Math.max(0, count - 1))}
                              disabled={count <= 0}
                              aria-label={`Decrease ${role}`}
                              className="flex h-11 w-11 items-center justify-center border border-blueprint-navy/20 bg-white font-bold text-lg text-blueprint-navy hover:bg-blueprint-navy/5 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all select-none"
                            >
                              −
                            </button>

                            {/* Center Direct Editable Value Input */}
                            <input
                              type="number"
                              min="0"
                              value={form[role] === 0 ? "" : form[role]}
                              placeholder="0"
                              onChange={(e) => changeRoleCount(role, e.target.value)}
                              className="h-11 w-14 border-y border-blueprint-navy/20 bg-white text-center font-mono text-sm font-bold text-blueprint-navy focus:outline-none focus:bg-safety-orange/[0.04]"
                            />

                            {/* Increment Button (Min 44px tap target) */}
                            <button
                              type="button"
                              onClick={() => changeRoleCount(role, count + 1)}
                              aria-label={`Increase ${role}`}
                              className="flex h-11 w-11 items-center justify-center border border-safety-orange bg-safety-orange font-bold text-lg text-white hover:bg-[#d96b14] active:scale-95 transition-all select-none"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: MATERIALS & PROGRESS (DYNAMIC SITE STOCK CONSUMPTION) */}
            {step === 2 && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-blueprint-navy/10 pb-3">
                  <div>
                    <h2 className="font-extrabold font-industry tracking-wider text-blueprint-navy uppercase text-base">
                      02. MATERIAL CONSUMPTION & PROGRESS
                    </h2>
                    <p className="text-xs text-blueprint-navy/60 mt-0.5">
                      Log materials used today. Stock quantities are automatically deducted from project inventory upon submission.
                    </p>
                  </div>
                  {projectMaterials.length > 0 && (
                    <span className="border border-emerald-600/30 bg-emerald-50 px-2.5 py-1 text-[11px] font-mono font-bold text-emerald-700 uppercase">
                      ✓ Real-time Inventory Linked
                    </span>
                  )}
                </div>

                {/* Dynamic Material Stock Selector Cards */}
                {projectMaterials.length > 0 ? (
                  <div>
                    <h3 className="font-extrabold font-industry tracking-wider text-blueprint-navy uppercase text-xs mb-3">
                      On-Site Material Inventory ({projectMaterials.length} Tracked Items)
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {projectMaterials.map((mat) => {
                        const nameLower = (mat.name || "").toLowerCase();
                        const isCement = nameLower.includes("cement");
                        const isSand = nameLower.includes("sand");
                        const currentVal = isCement ? form.cement : isSand ? form.sand : 0;
                        const available = Number(mat.quantity) || 0;
                        const remaining = Math.max(0, available - Number(currentVal || 0));
                        const isExceeded = Number(currentVal || 0) > available;

                        return (
                          <div
                            key={mat.id}
                            className={`p-4 border transition-all ${
                              isExceeded
                                ? "border-amber-400 bg-amber-50/30"
                                : Number(currentVal) > 0
                                ? "border-safety-orange/50 bg-safety-orange/[0.02]"
                                : "border-blueprint-navy/15 bg-white"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 mb-3">
                              <div>
                                <span className="block font-bold text-sm text-blueprint-navy">{mat.name}</span>
                                <span className="text-[10px] font-mono text-blueprint-navy/60 uppercase">
                                  {mat.category || "General"} • Supplier: {mat.supplier || "Site"}
                                </span>
                              </div>
                              <span
                                className={`text-[10px] font-mono font-bold px-2 py-0.5 uppercase shrink-0 ${
                                  available === 0
                                    ? "bg-red-100 text-red-700"
                                    : available < 20
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-emerald-100 text-emerald-700"
                                }`}
                              >
                                Stock: {available} {mat.unit}
                              </span>
                            </div>

                            {/* Stepper + Input */}
                            <div className="flex items-center justify-between gap-3 pt-2 border-t border-blueprint-navy/10">
                              <span className="text-xs font-industry font-bold uppercase text-blueprint-navy/80">
                                Quantity Used:
                              </span>

                              <div className="flex items-stretch shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleMaterialUsageChange(mat, Math.max(0, Number(currentVal || 0) - 1))}
                                  disabled={Number(currentVal || 0) <= 0}
                                  className="flex h-11 w-11 items-center justify-center border border-blueprint-navy/20 bg-white font-bold text-lg text-blueprint-navy hover:bg-blueprint-navy/5 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all select-none"
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  step={isSand ? "0.1" : "1"}
                                  value={currentVal === 0 ? "" : currentVal}
                                  placeholder="0"
                                  onChange={(e) => handleMaterialUsageChange(mat, e.target.value)}
                                  className="h-11 w-16 border-y border-blueprint-navy/20 bg-white text-center font-mono text-sm font-bold text-blueprint-navy focus:outline-none focus:bg-safety-orange/[0.04]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleMaterialUsageChange(mat, Number(currentVal || 0) + 1)}
                                  className="flex h-11 w-11 items-center justify-center border border-safety-orange bg-safety-orange font-bold text-lg text-white hover:bg-[#d96b14] active:scale-95 transition-all select-none"
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            {/* Remaining stock projection */}
                            <div className="mt-2 flex items-center justify-between text-[11px] font-mono">
                              <span className="text-blueprint-navy/60">Stock after today:</span>
                              <span className={`font-bold ${isExceeded ? "text-amber-600" : "text-emerald-700"}`}>
                                {remaining} {mat.unit} {isExceeded && "(Exceeds stock!)"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Fallback if project has no customized material records yet */
                  <div className="space-y-4">
                    <div className="border border-blueprint-navy/15 bg-blueprint-navy/[0.02] p-3 text-xs text-blueprint-navy/70">
                      ℹ️ <strong>Standard Material Logging:</strong> You can log primary construction aggregates here, or register custom project materials under the <strong>Materials</strong> menu.
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field label="Cement Used (bags)">
                        <input
                          className="form-control font-mono"
                          type="number"
                          min="0"
                          value={form.cement}
                          onChange={(e) => change("cement", e.target.value === "" ? "" : Number(e.target.value))}
                        />
                      </Field>
                      <Field label="Sand Used (tons)">
                        <input
                          className="form-control font-mono"
                          type="number"
                          min="0"
                          step="0.1"
                          value={form.sand}
                          onChange={(e) => change("sand", e.target.value === "" ? "" : Number(e.target.value))}
                        />
                      </Field>
                    </div>
                  </div>
                )}

                {/* Overall Stage Advancement Progress */}
                <div className="pt-4 border-t border-blueprint-navy/10">
                  <div className="grid gap-5 sm:grid-cols-2 items-center">
                    <Field label="Overall Project Work Progress (%)">
                      <div className="flex items-center gap-3">
                        <input
                          className="form-control font-mono font-bold w-24 text-center"
                          type="number"
                          min="0"
                          max="100"
                          value={form.progress}
                          onChange={(e) => change("progress", e.target.value === "" ? "" : Number(e.target.value))}
                        />
                        <div className="flex-1">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={form.progress || 0}
                            onChange={(e) => change("progress", Number(e.target.value))}
                            className="w-full accent-safety-orange"
                          />
                        </div>
                      </div>
                    </Field>

                    <div className="border border-blueprint-navy/10 bg-blueprint-navy/[0.02] p-4 text-xs text-blueprint-navy/70">
                      <span className="font-bold text-blueprint-navy">Daily Log Summary: </span>
                      <strong>{totalPresent} crew present</strong> • Consuming <strong>{form.cement || 0} bags cement</strong> & <strong>{form.sand || 0} tons sand</strong> on date <strong>{form.date}</strong>.
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: NOTES & SUBMIT */}
            {step === 3 && (
              <div className="space-y-6">
                <div className="border-b border-blueprint-navy/10 pb-2">
                  <h2 className="font-extrabold font-industry tracking-wider text-blueprint-navy uppercase text-base">
                    03. WORK SUMMARY & SUPERVISOR REMARKS
                  </h2>
                  <p className="text-xs text-blueprint-navy/60 mt-0.5">Detail completed milestones, inspections, delays, or equipment notes.</p>
                </div>

                <div>
                  <Field
                    label={
                      <span className="flex items-center justify-between w-full">
                        <span>Work Completed / Remarks *</span>
                        <span className="flex items-center gap-2 normal-case font-sans">
                          {polishHint && <span className="text-[10px] text-safety-orange font-bold uppercase">{polishHint}</span>}
                          <button
                            type="button"
                            onClick={polishRemarks}
                            disabled={polishLoading}
                            className="inline-flex items-center gap-1 text-[11px] font-bold font-industry uppercase tracking-wider text-safety-orange hover:text-[#d96b14] disabled:opacity-50"
                          >
                            {polishLoading ? (
                              <span className="flex items-center gap-1">
                                <svg className="animate-spin h-3 w-3 text-safety-orange" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                Polishing...
                              </span>
                            ) : (
                              "✨ Polish with AI"
                            )}
                          </button>
                        </span>
                      </span>
                    }
                  >
                    <textarea
                      className={`form-control min-h-28 ${errors.remarks ? "border-red-500 bg-red-50/20" : ""}`}
                      value={form.remarks}
                      onChange={(e) => change("remarks", e.target.value)}
                      placeholder="Example: Completed slab reinforcement on Floor 2. Ready for structural inspection tomorrow morning."
                    />
                  </Field>
                  {errors.remarks && <p className="mt-1 text-xs font-bold text-red-600">{errors.remarks}</p>}
                </div>
              </div>
            )}

            {/* Navigation Buttons Bar */}
            <div className="mt-8 flex items-center justify-between border-t border-blueprint-navy/15 pt-5">
              {step > 1 ? (
                <Button type="button" variant="secondary" onClick={handleBack}>
                  ← Back
                </Button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <Button type="button" onClick={handleNext}>
                  Next: {steps[step].title} →
                </Button>
              ) : (
                <Button type="submit" disabled={loading || !projects.length}>
                  Submit Daily Report
                </Button>
              )}
            </div>
          </form>
        )}
      </Card>
    </>
  );
}

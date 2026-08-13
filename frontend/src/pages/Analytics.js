import { useState, useMemo } from "react";
import { useAppData } from "../context/AppData";
import { formatCurrency, formatDate } from "../data";
import { Button, Card, Badge, PageHeader } from "../components/UI";

const CATEGORY_COLORS = {
  Materials: { bar: "bg-blue-600", text: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200" },
  Labor: { bar: "bg-safety-orange", text: "text-safety-orange", bg: "bg-orange-50", border: "border-orange-200" },
  Equipment: { bar: "bg-amber-500", text: "text-amber-700", bg: "bg-amber-50", border: "border-amber-200" },
  Permits: { bar: "bg-emerald-600", text: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
  Transport: { bar: "bg-purple-600", text: "text-purple-700", bg: "bg-purple-50", border: "border-purple-200" },
  Other: { bar: "bg-slate-600", text: "text-slate-700", bg: "bg-slate-50", border: "border-slate-200" },
};

export default function Analytics() {
  const {
    accessibleProjects: projects = [],
    expenses = [],
    materials = [],
    workers = [],
  } = useAppData();

  // Active Analytics Tab
  const [activeTab, setActiveTab] = useState("financials"); // 'financials' | 'evm' | 'materials' | 'workforce'

  // Scope Filters
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState("all"); // 'all' | '30d' | '90d' | 'year'

  // Date Filtered Expenses
  const filteredExpenses = useMemo(() => {
    const now = new Date();
    return expenses.filter((e) => {
      // Project filter
      if (selectedProjectId) {
        const pId = e.project?.id || e.project;
        const pName = e.project?.name || e.project;
        if (pId !== selectedProjectId && pName !== selectedProjectId) return false;
      }

      // Period filter
      if (selectedPeriod !== "all" && e.date) {
        const expDate = new Date(e.date);
        if (isNaN(expDate.getTime())) return true;

        if (selectedPeriod === "30d") {
          const prior = new Date();
          prior.setDate(prior.getDate() - 30);
          if (expDate < prior) return false;
        } else if (selectedPeriod === "90d") {
          const prior = new Date();
          prior.setDate(prior.getDate() - 90);
          if (expDate < prior) return false;
        } else if (selectedPeriod === "year") {
          const prior = new Date(now.getFullYear(), 0, 1);
          if (expDate < prior) return false;
        }
      }

      return true;
    });
  }, [expenses, selectedProjectId, selectedPeriod]);

  // Filtered Projects for Analytics Scope
  const scopedProjects = useMemo(() => {
    if (!selectedProjectId) return projects;
    return projects.filter((p) => p.id === selectedProjectId || p.name === selectedProjectId);
  }, [projects, selectedProjectId]);

  // Filtered Materials Scope
  const scopedMaterials = useMemo(() => {
    if (!selectedProjectId) return materials;
    return materials.filter((m) => (m.project?.id || m.project?.name || m.project) === selectedProjectId);
  }, [materials, selectedProjectId]);

  // Filtered Workers Scope
  const scopedWorkers = useMemo(() => {
    if (!selectedProjectId) return workers;
    return workers.filter((w) => (w.project?.id || w.project?.name || w.project) === selectedProjectId);
  }, [workers, selectedProjectId]);

  // ==========================================
  // 1. FINANCIAL & COST BREAKDOWN METRICS
  // ==========================================
  const financialMetrics = useMemo(() => {
    const totalBudget = scopedProjects.reduce((sum, p) => sum + (Number(p.budget) || 0), 0);
    const totalSpent = filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const remainingBudget = totalBudget - totalSpent;
    const burnRatePercent = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

    // Category breakdown
    const categoryTotals = {
      Materials: 0,
      Labor: 0,
      Equipment: 0,
      Permits: 0,
      Transport: 0,
      Other: 0,
    };

    filteredExpenses.forEach((e) => {
      const cat = e.category || "Other";
      if (categoryTotals[cat] !== undefined) {
        categoryTotals[cat] += Number(e.amount) || 0;
      } else {
        categoryTotals.Other += Number(e.amount) || 0;
      }
    });

    const categoryBreakdown = Object.entries(categoryTotals).map(([name, amount]) => {
      const percent = totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0;
      return {
        name,
        amount,
        percent,
        color: CATEGORY_COLORS[name] || CATEGORY_COLORS.Other,
      };
    }).sort((a, b) => b.amount - a.amount);

    return {
      totalBudget,
      totalSpent,
      remainingBudget,
      burnRatePercent,
      categoryBreakdown,
    };
  }, [scopedProjects, filteredExpenses]);

  // ==========================================
  // 2. PROJECT HEALTH & EVM ANALYTICS
  // ==========================================
  const projectHealthMatrix = useMemo(() => {
    const today = new Date();

    return scopedProjects.map((p) => {
      const pExpenses = expenses.filter((e) => (e.project?.id || e.project?.name || e.project) === p.id || (e.project?.name || e.project) === p.name);
      const spent = pExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const budget = Number(p.budget) || 0;
      const budgetSpentPercent = budget > 0 ? Math.round((spent / budget) * 100) : 0;

      const physicalProgress = p.progress || 0;

      // Schedule timeline elapsed
      const startDate = p.start ? new Date(p.start) : null;
      const endDate = p.end ? new Date(p.end) : null;
      let timelineElapsedPercent = 0;

      if (startDate && endDate && endDate > startDate) {
        const totalDuration = endDate.getTime() - startDate.getTime();
        const elapsed = today.getTime() - startDate.getTime();
        timelineElapsedPercent = Math.max(0, Math.min(100, Math.round((elapsed / totalDuration) * 100)));
      }

      // Risk determinations
      const isCostOverrun = budgetSpentPercent > physicalProgress + 15;
      const isScheduleSlip = !["Completed"].includes(p.status) && timelineElapsedPercent > physicalProgress + 15;

      let healthStatus = "Optimal";
      let healthBadge = "green";

      if (p.status === "Completed") {
        healthStatus = "Completed";
        healthBadge = "green";
      } else if (isCostOverrun && isScheduleSlip) {
        healthStatus = "Critical Overrun & Delay";
        healthBadge = "red";
      } else if (isCostOverrun) {
        healthStatus = "Cost Overrun Risk";
        healthBadge = "amber";
      } else if (isScheduleSlip) {
        healthStatus = "Schedule Delay Risk";
        healthBadge = "amber";
      }

      return {
        id: p.id,
        name: p.name,
        client: p.client,
        stage: p.stage || "Planning",
        budget,
        spent,
        variance: budget - spent,
        budgetSpentPercent,
        physicalProgress,
        timelineElapsedPercent,
        healthStatus,
        healthBadge,
      };
    });
  }, [scopedProjects, expenses]);

  // ==========================================
  // 3. MATERIAL PROCUREMENT & STOCK ASSETS
  // ==========================================
  const materialAnalytics = useMemo(() => {
    let totalStockValuation = 0;
    let adequateStockCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    scopedMaterials.forEach((m) => {
      const qty = Number(m.quantity) || 0;
      const cost = Number(m.cost) || 0;
      totalStockValuation += qty * cost;

      if (qty === 0) outOfStockCount++;
      else if (qty < 20) lowStockCount++;
      else adequateStockCount++;
    });

    // Top high-value materials
    const topValuedMaterials = [...scopedMaterials]
      .map((m) => ({
        ...m,
        valuation: (Number(m.quantity) || 0) * (Number(m.cost) || 0),
      }))
      .sort((a, b) => b.valuation - a.valuation)
      .slice(0, 5);

    return {
      totalStockValuation,
      adequateStockCount,
      lowStockCount,
      outOfStockCount,
      totalCount: scopedMaterials.length,
      topValuedMaterials,
    };
  }, [scopedMaterials]);

  // ==========================================
  // 4. WORKFORCE & PRODUCTIVITY ANALYTICS
  // ==========================================
  const workforceAnalytics = useMemo(() => {
    let totalWorkers = scopedWorkers.length;
    let totalDailyCapacity = 0;
    const tradeCounts = {};

    scopedWorkers.forEach((w) => {
      totalDailyCapacity += Number(w.wage) || 0;
      const trade = w.role || "General Labourer";
      tradeCounts[trade] = (tradeCounts[trade] || 0) + 1;
    });

    const averageDailyWage = totalWorkers > 0 ? totalDailyCapacity / totalWorkers : 0;
    const tradeList = Object.entries(tradeCounts)
      .map(([trade, count]) => ({
        trade,
        count,
        percent: totalWorkers > 0 ? Math.round((count / totalWorkers) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      totalWorkers,
      totalDailyCapacity,
      averageDailyWage,
      tradeList,
    };
  }, [scopedWorkers]);

  // ==========================================
  // EXPORT EXECUTIVE REPORT (CSV)
  // ==========================================
  const handleExportExecutiveReport = () => {
    const headers = [
      "Project ID",
      "Project Name",
      "Client",
      "Current Stage",
      "Approved Budget ($)",
      "Total Recorded Spent ($)",
      "Budget Variance ($)",
      "Budget Utilized (%)",
      "Physical Progress (%)",
      "Timeline Elapsed (%)",
      "Health Assessment",
    ];

    const rows = projectHealthMatrix.map((p) => [
      `"${p.id}"`,
      `"${(p.name || "").replace(/"/g, '""')}"`,
      `"${(p.client || "").replace(/"/g, '""')}"`,
      `"${p.stage}"`,
      p.budget.toFixed(2),
      p.spent.toFixed(2),
      p.variance.toFixed(2),
      `${p.budgetSpentPercent}%`,
      `${p.physicalProgress}%`,
      `${p.timelineElapsedPercent}%`,
      `"${p.healthStatus}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Executive_Portfolio_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Analytics & Executive Intelligence"
        description="Cross-portfolio financial audit, Earned Value performance metrics (EVM), procurement inventory valuation, and labor utilization."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={handleExportExecutiveReport}>
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export Executive Report (CSV)
          </Button>
        </div>
      </PageHeader>

      {/* Global Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {/* Project Selector */}
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Portfolio Scope</label>
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="form-control text-xs font-mono min-w-[200px]"
              >
                <option value="">Full Portfolio ({projects.length} Projects)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </div>

            {/* Timeframe Selector */}
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-500 font-bold mb-1">Accounting Period</label>
              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="form-control text-xs font-mono min-w-[150px]"
              >
                <option value="all">Lifetime / All Records</option>
                <option value="year">Year to Date (YTD)</option>
                <option value="90d">Last 90 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>
          </div>

          <div className="text-right text-xs font-mono text-slate-500">
            Audit Date: <strong className="text-blueprint-navy">{formatDate(new Date().toISOString().slice(0, 10))}</strong>
          </div>
        </div>
      </Card>

      {/* Executive Financial Scorecard KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Budget */}
        <Card className="p-5 border-l-4 border-l-blueprint-navy">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Approved Budget Capital</span>
          <p className="mt-2 text-2xl font-bold font-industry text-blueprint-navy tracking-tight">
            {formatCurrency(financialMetrics.totalBudget)}
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">
            {scopedProjects.length} active construction sites
          </div>
        </Card>

        {/* Recorded Expenses */}
        <Card className="p-5 border-l-4 border-l-safety-orange">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Total Actual Outflow</span>
          <p className="mt-2 text-2xl font-bold font-industry text-safety-orange tracking-tight">
            {formatCurrency(financialMetrics.totalSpent)}
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">
            {financialMetrics.burnRatePercent}% of approved budget committed
          </div>
        </Card>

        {/* Uncommitted Capital */}
        <Card className="p-5 border-l-4 border-l-emerald-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Uncommitted Capital Remaining</span>
          <p className="mt-2 text-2xl font-bold font-industry text-emerald-700 tracking-tight">
            {formatCurrency(financialMetrics.remainingBudget)}
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">
            Available project cash liquidity
          </div>
        </Card>

        {/* Inventory Stock Valuation */}
        <Card className="p-5 border-l-4 border-l-blue-500">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">On-Site Inventory Assets</span>
          <p className="mt-2 text-2xl font-bold font-industry text-blue-700 tracking-tight">
            {formatCurrency(materialAnalytics.totalStockValuation)}
          </p>
          <div className="mt-2 text-xs text-slate-500 font-mono">
            {materialAnalytics.totalCount} active material SKUs held
          </div>
        </Card>
      </div>

      {/* Analytics Tabs Navigation */}
      <div className="border-b border-blueprint-navy/20 flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab("financials")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "financials" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          📊 Cost &amp; Expense Breakdown
        </button>
        <button
          onClick={() => setActiveTab("evm")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "evm" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          🏗️ Project EVM &amp; Health Matrix
        </button>
        <button
          onClick={() => setActiveTab("materials")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "materials" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          🧱 Material Procurement Assets
        </button>
        <button
          onClick={() => setActiveTab("workforce")}
          className={`py-3 px-5 text-xs font-industry uppercase font-bold tracking-wider transition-all border-b-2 ${activeTab === "workforce" ? "border-safety-orange text-safety-orange bg-safety-orange/5" : "border-transparent text-slate-500 hover:text-blueprint-navy"}`}
        >
          👷 Workforce &amp; Craft Utilization
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: COST & FINANCIAL ANALYTICS */}
      {/* ========================================================================= */}
      {activeTab === "financials" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Category Expense Distribution Chart */}
            <Card className="p-6 lg:col-span-2">
              <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy mb-4">
                Expenditure Distribution by Cost Category
              </h3>

              <div className="space-y-4">
                {financialMetrics.categoryBreakdown.map((cat) => (
                  <div key={cat.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <div className="flex items-center gap-2">
                        <span className={`h-3 w-3 rounded-none ${cat.color.bar}`} />
                        <span className="font-bold text-slate-700">{cat.name}</span>
                      </div>
                      <div className="space-x-3">
                        <strong className="text-blueprint-navy">{formatCurrency(cat.amount)}</strong>
                        <span className="text-slate-400">({cat.percent}%)</span>
                      </div>
                    </div>
                    {/* Progress Bar */}
                    <div className="h-3 w-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full ${cat.color.bar} transition-all duration-500`}
                        style={{ width: `${cat.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Budget Utilization Health Gauge */}
            <Card className="p-6 flex flex-col justify-between">
              <div>
                <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy mb-2">
                  Portfolio Capital Burn Rate
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Ratio of total disbursed expenses against approved budget.
                </p>

                <div className="my-8 text-center">
                  <div className="inline-flex flex-col items-center justify-center h-32 w-32 rounded-full border-8 border-slate-100 relative">
                    <span className="text-3xl font-bold font-industry text-blueprint-navy">
                      {financialMetrics.burnRatePercent}%
                    </span>
                    <span className="text-[10px] font-mono uppercase text-slate-400">Utilized</span>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 font-mono text-xs space-y-1 text-slate-600">
                <div className="flex justify-between">
                  <span>Total Budget:</span>
                  <strong className="text-slate-800">{formatCurrency(financialMetrics.totalBudget)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Total Spent:</span>
                  <strong className="text-safety-orange">{formatCurrency(financialMetrics.totalSpent)}</strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span>Remaining:</span>
                  <strong className="text-emerald-700">{formatCurrency(financialMetrics.remainingBudget)}</strong>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PROJECT EVM & HEALTH MATRIX */}
      {/* ========================================================================= */}
      {activeTab === "evm" && (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy">
                  Earned Value &amp; Schedule Adherence Matrix
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Comparative performance analysis: Physical Completion vs Budget Spend vs Calendar Timeline
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                    <th className="py-3 px-4 font-bold">Project &amp; Client</th>
                    <th className="py-3 px-4 font-bold">Current Stage</th>
                    <th className="py-3 px-4 font-bold text-right">Budget ($)</th>
                    <th className="py-3 px-4 font-bold text-right">Spent ($)</th>
                    <th className="py-3 px-4 font-bold text-center">Budget Spent</th>
                    <th className="py-3 px-4 font-bold text-center">Physical Progress</th>
                    <th className="py-3 px-4 font-bold text-center">Calendar Elapsed</th>
                    <th className="py-3 px-4 font-bold">Health Assessment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {projectHealthMatrix.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-bold text-blueprint-navy">{p.name}</p>
                        <p className="text-[10px] font-mono text-slate-400">{p.client} &bull; {p.id}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{p.stage}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">{formatCurrency(p.budget)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">{formatCurrency(p.spent)}</td>
                      <td className="py-3 px-4 text-center font-mono font-bold">
                        <span className={p.budgetSpentPercent > p.physicalProgress + 15 ? "text-rose-600" : "text-slate-800"}>
                          {p.budgetSpentPercent}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-emerald-700">
                        {p.physicalProgress}%
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-slate-500">
                        {p.timelineElapsedPercent}%
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone={p.healthBadge}>{p.healthStatus}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: MATERIAL PROCUREMENT ASSETS */}
      {/* ========================================================================= */}
      {activeTab === "materials" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Stock Level Ratios */}
            <Card className="p-6">
              <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy mb-4">
                Inventory Stock Health Ratios
              </h3>

              <div className="space-y-4 font-mono text-xs">
                <div className="p-3 bg-emerald-50 border border-emerald-200 flex justify-between items-center text-emerald-900">
                  <span>Adequate Stock (&ge; 20 units)</span>
                  <strong className="text-base font-bold">{materialAnalytics.adequateStockCount} SKUs</strong>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 flex justify-between items-center text-amber-900">
                  <span>Low Stock Warnings (&lt; 20 units)</span>
                  <strong className="text-base font-bold">{materialAnalytics.lowStockCount} SKUs</strong>
                </div>
                <div className="p-3 bg-rose-50 border border-rose-200 flex justify-between items-center text-rose-900">
                  <span>Out of Stock Emergencies (0 units)</span>
                  <strong className="text-base font-bold">{materialAnalytics.outOfStockCount} SKUs</strong>
                </div>
              </div>
            </Card>

            {/* Top Valuable Material Assets */}
            <Card className="p-6 lg:col-span-2">
              <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy mb-4">
                Highest Valuation Material Inventory Assets
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse font-mono">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2.5 px-3 font-bold">Material</th>
                      <th className="py-2.5 px-3 font-bold">Category</th>
                      <th className="py-2.5 px-3 font-bold text-right">In Stock</th>
                      <th className="py-2.5 px-3 font-bold text-right">Unit Rate</th>
                      <th className="py-2.5 px-3 font-bold text-right">Total Asset Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {materialAnalytics.topValuedMaterials.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 px-3 font-bold text-blueprint-navy">{m.name}</td>
                        <td className="py-2.5 px-3 text-slate-600">{m.category}</td>
                        <td className="py-2.5 px-3 text-right">{m.quantity} {m.unit}</td>
                        <td className="py-2.5 px-3 text-right">{formatCurrency(m.cost)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-blueprint-navy">{formatCurrency(m.valuation)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: WORKFORCE & PRODUCTIVITY */}
      {/* ========================================================================= */}
      {activeTab === "workforce" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Workforce Key Statistics */}
            <Card className="p-6">
              <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy mb-4">
                Labor &amp; Payroll Metrics
              </h3>

              <div className="space-y-3 font-mono text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 flex justify-between">
                  <span className="text-slate-500">Registered Workforce:</span>
                  <strong className="text-blueprint-navy">{workforceAnalytics.totalWorkers} Workers</strong>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 flex justify-between">
                  <span className="text-slate-500">Total Daily Capacity:</span>
                  <strong className="text-blueprint-navy">{formatCurrency(workforceAnalytics.totalDailyCapacity)}/day</strong>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 flex justify-between">
                  <span className="text-slate-500">Average Daily Wage:</span>
                  <strong className="text-blueprint-navy">{formatCurrency(workforceAnalytics.averageDailyWage)}/day</strong>
                </div>
              </div>
            </Card>

            {/* Trade & Craft Distribution */}
            <Card className="p-6 lg:col-span-2">
              <h3 className="font-industry text-base font-bold uppercase text-blueprint-navy mb-4">
                Craft Trade Distribution Across Sites
              </h3>

              <div className="space-y-3">
                {workforceAnalytics.tradeList.map((t) => (
                  <div key={t.trade} className="space-y-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold text-slate-700">{t.trade}</span>
                      <span className="text-slate-500">{t.count} Workers ({t.percent}%)</span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-blueprint-navy transition-all duration-500" style={{ width: `${t.percent}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, useMemo } from "react";
import { useAppData } from "../context/AppData";
import { formatCurrency } from "../data";
import { Button, Card, Badge, StatusBadge, PageHeader } from "../components/UI";

const CATEGORY_OPTIONS = [
  "Civil & Cement",
  "Steel & Reinforcement",
  "Aggregates & Sand",
  "Masonry & Blocks",
  "Electrical & Cabling",
  "Plumbing & Sanitary",
  "Paints & Finishes",
  "Timber & Formwork",
  "Hardware & Tools",
  "Safety & PPE",
  "Other"
];

const UNIT_OPTIONS = [
  "Bags",
  "Metric Tons (MT)",
  "Kilograms (Kg)",
  "Cubic Meters (m³)",
  "Cubic Feet (cft)",
  "Square Feet (sq.ft)",
  "Square Meters (m²)",
  "Pieces (Nos)",
  "Liters (L)",
  "Bundles",
  "Rolls",
  "Truckloads"
];

export default function Materials() {
  const {
    materials = [],
    accessibleProjects: projects = [],
    vendors = [],
    add,
    update,
    remove,
    can,
    authFetch,
    API_BASE,
  } = useAppData();

  // View state
  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'table'
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [sortBy, setSortBy] = useState("name-asc");

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [formValues, setFormValues] = useState({});
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Stock Movement Modal (Receive / Consume / Reconcile)
  const [movementModal, setMovementModal] = useState({
    isOpen: false,
    material: null,
    type: "receive", // 'receive' | 'consume' | 'adjust'
    quantity: "",
    notes: ""
  });
  const [movementSaving, setMovementSaving] = useState(false);
  const [movementError, setMovementError] = useState("");

  // AI Trend Explanation Modal
  const [trendModal, setTrendModal] = useState({
    isOpen: false,
    material: null,
    trend: null,
    explanation: "",
    loading: false
  });

  // Delete Confirmation Modal
  const [deleteConfirm, setDeleteConfirm] = useState({
    isOpen: false,
    material: null,
    deleting: false
  });

  // Check user permissions
  const canManage = can("manageMaterials");

  // Filter & Sort Materials
  const filteredMaterials = useMemo(() => {
    return materials
      .filter((m) => {
        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = m.name?.toLowerCase().includes(q);
          const matchCategory = m.category?.toLowerCase().includes(q);
          const matchSupplier = m.supplier?.toLowerCase().includes(q);
          const matchId = m.id?.toLowerCase().includes(q);
          const matchProject = (m.project?.name || m.project || "").toLowerCase().includes(q);
          if (!matchName && !matchCategory && !matchSupplier && !matchId && !matchProject) {
            return false;
          }
        }

        // Project filter
        if (selectedProject) {
          const pName = m.project?.name || m.project;
          const pId = m.project?.id || m.project;
          const projectObj = projects.find((p) => p.id === selectedProject);
          const projectName = projectObj ? projectObj.name : "";
          if (pName !== selectedProject && pId !== selectedProject && pName !== projectName) {
            return false;
          }
        }

        // Category filter
        if (selectedCategory && m.category !== selectedCategory) {
          return false;
        }

        // Status filter
        if (selectedStatus) {
          const qty = Number(m.quantity) || 0;
          if (selectedStatus === "Out of Stock" && qty > 0) return false;
          if (selectedStatus === "Low Stock" && (qty === 0 || qty >= 20)) return false;
          if (selectedStatus === "Available" && qty < 20) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const valA = (Number(a.quantity) || 0) * (Number(a.cost) || 0);
        const valB = (Number(b.quantity) || 0) * (Number(b.cost) || 0);

        switch (sortBy) {
          case "name-asc":
            return (a.name || "").localeCompare(b.name || "");
          case "name-desc":
            return (b.name || "").localeCompare(a.name || "");
          case "qty-desc":
            return (b.quantity || 0) - (a.quantity || 0);
          case "qty-asc":
            return (a.quantity || 0) - (b.quantity || 0);
          case "val-desc":
            return valB - valA;
          case "val-asc":
            return valA - valB;
          case "cost-desc":
            return (b.cost || 0) - (a.cost || 0);
          case "cost-asc":
            return (a.cost || 0) - (b.cost || 0);
          default:
            return 0;
        }
      });
  }, [materials, searchQuery, selectedProject, selectedCategory, selectedStatus, sortBy]);

  // Executive KPI Calculations
  const stats = useMemo(() => {
    let totalItems = materials.length;
    let totalValuation = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let availableCount = 0;

    materials.forEach((m) => {
      const qty = Number(m.quantity) || 0;
      const cost = Number(m.cost) || 0;
      totalValuation += qty * cost;

      if (qty === 0) {
        outOfStockCount++;
      } else if (qty < 20) {
        lowStockCount++;
      } else {
        availableCount++;
      }
    });

    return {
      totalItems,
      totalValuation,
      lowStockCount,
      outOfStockCount,
      availableCount,
    };
  }, [materials]);

  // Open Form Modal for Create / Edit
  const handleOpenForm = (material = null) => {
    setEditingMaterial(material);
    setSaveError("");
    setFormErrors({});

    if (material) {
      setFormValues({
        id: material.id,
        name: material.name || "",
        category: material.category || CATEGORY_OPTIONS[0],
        quantity: material.quantity ?? 0,
        unit: material.unit || "Bags",
        supplier: material.supplier || "",
        cost: material.cost ?? "",
        project: material.project?.id || material.project || (projects[0]?.id || ""),
      });
    } else {
      setFormValues({
        name: "",
        category: CATEGORY_OPTIONS[0],
        quantity: 0,
        unit: "Bags",
        supplier: vendors[0]?.name || "",
        cost: "",
        project: selectedProject || projects[0]?.id || "",
      });
    }
    setIsFormOpen(true);
  };

  // Submit Material Create/Edit
  const handleSaveMaterial = async (e) => {
    e.preventDefault();
    const errors = {};

    if (!formValues.name?.trim()) errors.name = "Material name is required";
    if (!formValues.category?.trim()) errors.category = "Category is required";
    if (formValues.quantity === "" || isNaN(formValues.quantity) || Number(formValues.quantity) < 0) {
      errors.quantity = "Valid stock quantity is required (>= 0)";
    }
    if (!formValues.unit?.trim()) errors.unit = "Unit of measurement is required";
    if (formValues.cost === "" || isNaN(formValues.cost) || Number(formValues.cost) < 0) {
      errors.cost = "Valid unit cost is required (>= 0)";
    }
    if (!formValues.project) errors.project = "Project assignment is required";

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      const payload = {
        name: formValues.name.trim(),
        category: formValues.category.trim(),
        quantity: Number(formValues.quantity),
        unit: formValues.unit.trim(),
        supplier: formValues.supplier?.trim() || "Unspecified",
        cost: Number(formValues.cost),
        project: { id: formValues.project },
      };

      let result;
      if (editingMaterial) {
        result = await update("materials", { ...payload, id: editingMaterial.id });
      } else {
        result = await add("materials", payload);
      }

      if (result?.success) {
        setIsFormOpen(false);
      } else {
        setSaveError(result?.error || "Failed to save material record.");
      }
    } catch (err) {
      console.error("Save material error:", err);
      setSaveError("An unexpected error occurred while saving.");
    } finally {
      setSaving(false);
    }
  };

  // Quick Stock Movement Submit
  const handleQuickMovement = (material, type = "receive") => {
    setMovementModal({
      isOpen: true,
      material,
      type,
      quantity: "",
      notes: "",
    });
    setMovementError("");
  };

  const handleSaveMovement = async (e) => {
    e.preventDefault();
    const { material, type, quantity } = movementModal;
    const amount = Number(quantity);

    if (!quantity || isNaN(amount) || amount <= 0) {
      setMovementError("Please enter a valid positive quantity.");
      return;
    }

    const currentQty = Number(material.quantity) || 0;
    let newQty = currentQty;

    if (type === "receive") {
      newQty = currentQty + amount;
    } else if (type === "consume") {
      if (amount > currentQty) {
        setMovementError(`Cannot consume ${amount} ${material.unit}. Current stock is only ${currentQty} ${material.unit}.`);
        return;
      }
      newQty = currentQty - amount;
    } else if (type === "adjust") {
      newQty = amount;
    }

    setMovementSaving(true);
    setMovementError("");

    try {
      const payload = {
        id: material.id,
        name: material.name,
        category: material.category,
        quantity: newQty,
        unit: material.unit,
        supplier: material.supplier,
        cost: material.cost,
        project: { id: material.project?.id || material.project },
      };

      const result = await update("materials", payload);
      if (result?.success) {
        setMovementModal({ isOpen: false, material: null, type: "receive", quantity: "", notes: "" });
      } else {
        setMovementError(result?.error || "Failed to update stock quantity.");
      }
    } catch (err) {
      console.error("Stock movement error:", err);
      setMovementError("Failed to update stock.");
    } finally {
      setMovementSaving(false);
    }
  };

  // Delete Material
  const handleDelete = async () => {
    if (!deleteConfirm.material) return;
    setDeleteConfirm((prev) => ({ ...prev, deleting: true }));
    try {
      const res = await remove("materials", deleteConfirm.material.id);
      if (res?.success) {
        setDeleteConfirm({ isOpen: false, material: null, deleting: false });
      }
    } catch (err) {
      console.error("Delete error:", err);
    } finally {
      setDeleteConfirm((prev) => ({ ...prev, deleting: false }));
    }
  };

  // Load AI Price Trend Analysis
  const handleOpenTrend = async (material) => {
    setTrendModal({
      isOpen: true,
      material,
      trend: null,
      explanation: "",
      loading: true,
    });

    try {
      const trendRes = await authFetch(`${API_BASE}/materials/${material.id}/price-trend`);
      let trendVal = null;
      if (trendRes.ok) {
        const json = await trendRes.json();
        trendVal = json.annualTrendPercent;
      }

      const expRes = await authFetch(`${API_BASE}/materials/${material.id}/price-trend-explanation`);
      let expVal = "No detailed price history available yet.";
      if (expRes.ok) {
        const json = await expRes.json();
        expVal = json.explanation;
      }

      setTrendModal({
        isOpen: true,
        material,
        trend: trendVal,
        explanation: expVal,
        loading: false,
      });
    } catch (err) {
      console.error("Trend fetch error:", err);
      setTrendModal((prev) => ({
        ...prev,
        explanation: "Unable to load AI price trend insights.",
        loading: false,
      }));
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (!filteredMaterials.length) return;

    const headers = ["Material ID", "Name", "Category", "Project", "Quantity", "Unit", "Unit Cost", "Total Valuation", "Stock Status", "Supplier"];
    const rows = filteredMaterials.map((m) => [
      `"${m.id}"`,
      `"${(m.name || "").replace(/"/g, '""')}"`,
      `"${m.category || ""}"`,
      `"${m.project?.name || m.project || "Unassigned"}"`,
      m.quantity || 0,
      `"${m.unit || ""}"`,
      m.cost || 0,
      ((Number(m.quantity) || 0) * (Number(m.cost) || 0)).toFixed(2),
      `"${m.quantity === 0 ? "Out of Stock" : m.quantity < 20 ? "Low Stock" : "Available"}"`,
      `"${(m.supplier || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Materials_Inventory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Materials & Site Inventory"
        description="Comprehensive procurement tracking, real-time stock levels, valuation, and AI price trend intelligence."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={handleExportCSV} disabled={!filteredMaterials.length}>
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export CSV
          </Button>

          {canManage && (
            <Button variant="primary" onClick={() => handleOpenForm()}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Register Material
            </Button>
          )}
        </div>
      </PageHeader>

      {/* Executive KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Valuation */}
        <Card className="p-5 border-l-4 border-l-blueprint-navy relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Total Stock Value</span>
            <span className="p-2 bg-blueprint-navy/5 text-blueprint-navy">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-industry text-blueprint-navy tracking-tight">
            {formatCurrency(stats.totalValuation)}
          </p>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 font-mono">
            <span>{stats.totalItems} active tracked items</span>
          </div>
        </Card>

        {/* Healthy In Stock */}
        <Card 
          className={`p-5 border-l-4 border-l-emerald-500 cursor-pointer transition-all hover:bg-emerald-50/20 ${selectedStatus === "Available" ? "ring-2 ring-emerald-500" : ""}`}
          onClick={() => setSelectedStatus(selectedStatus === "Available" ? "" : "Available")}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Adequate Stock</span>
            <span className="p-2 bg-emerald-50 text-emerald-600">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-industry text-emerald-700 tracking-tight">
            {stats.availableCount}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs font-mono text-slate-500">
            <span>&ge; 20 units healthy level</span>
            {selectedStatus === "Available" && <span className="text-emerald-600 font-bold">Filtered</span>}
          </div>
        </Card>

        {/* Low Stock Warning */}
        <Card 
          className={`p-5 border-l-4 border-l-amber-500 cursor-pointer transition-all hover:bg-amber-50/20 ${selectedStatus === "Low Stock" ? "ring-2 ring-amber-500" : ""}`}
          onClick={() => setSelectedStatus(selectedStatus === "Low Stock" ? "" : "Low Stock")}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Low Stock Alert</span>
            <span className="p-2 bg-amber-50 text-amber-600">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-industry text-amber-700 tracking-tight">
            {stats.lowStockCount}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs font-mono text-slate-500">
            <span>Needs reordering soon</span>
            {selectedStatus === "Low Stock" && <span className="text-amber-600 font-bold">Filtered</span>}
          </div>
        </Card>

        {/* Out of Stock Critical */}
        <Card 
          className={`p-5 border-l-4 border-l-safety-orange cursor-pointer transition-all hover:bg-rose-50/20 ${selectedStatus === "Out of Stock" ? "ring-2 ring-safety-orange" : ""}`}
          onClick={() => setSelectedStatus(selectedStatus === "Out of Stock" ? "" : "Out of Stock")}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500">Out of Stock</span>
            <span className="p-2 bg-rose-50 text-rose-600">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
              </svg>
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-industry text-safety-orange tracking-tight">
            {stats.outOfStockCount}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs font-mono text-slate-500">
            <span>Critical site blocker</span>
            {selectedStatus === "Out of Stock" && <span className="text-safety-orange font-bold">Filtered</span>}
          </div>
        </Card>
      </div>

      {/* Control & Filter Toolbar */}
      <Card className="p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Search and Filters */}
          <div className="flex flex-1 flex-wrap items-center gap-3">
            {/* Search Input */}
            <div className="relative min-w-[240px] flex-1">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                type="text"
                placeholder="Search by name, ID, category, or supplier..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="form-control pl-9 text-xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Project Filter */}
            <select
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
              className="form-control w-auto min-w-[160px] text-xs font-mono"
            >
              <option value="">All Projects ({projects.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="form-control w-auto min-w-[150px] text-xs font-mono"
            >
              <option value="">All Categories</option>
              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="form-control w-auto min-w-[140px] text-xs font-mono"
            >
              <option value="">All Statuses</option>
              <option value="Available">Adequate (&ge;20)</option>
              <option value="Low Stock">Low Stock (&lt;20)</option>
              <option value="Out of Stock">Out of Stock (0)</option>
            </select>

            {/* Reset Filters */}
            {(searchQuery || selectedProject || selectedCategory || selectedStatus) && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSelectedProject("");
                  setSelectedCategory("");
                  setSelectedStatus("");
                }}
                className="text-xs font-mono font-bold text-slate-500 hover:text-safety-orange underline px-2"
              >
                Reset Filters
              </button>
            )}
          </div>

          {/* Sort & View Mode Switcher */}
          <div className="flex items-center gap-3 self-end lg:self-auto">
            {/* Sort Selector */}
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-slate-500 uppercase">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="form-control w-auto text-xs font-mono py-1"
              >
                <option value="name-asc">Name (A-Z)</option>
                <option value="name-desc">Name (Z-A)</option>
                <option value="qty-desc">Stock (High to Low)</option>
                <option value="qty-asc">Stock (Low to High)</option>
                <option value="val-desc">Valuation (Highest)</option>
                <option value="cost-desc">Unit Cost (Highest)</option>
              </select>
            </div>

            {/* View Mode Toggle Buttons */}
            <div className="flex items-center border border-blueprint-navy/20 p-0.5 bg-white">
              <button
                onClick={() => setViewMode("grid")}
                title="Grid Cards View"
                className={`p-1.5 transition-colors ${viewMode === "grid" ? "bg-blueprint-navy text-white" : "text-slate-500 hover:text-blueprint-navy"}`}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>
              <button
                onClick={() => setViewMode("table")}
                title="Tabular Data View"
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

      {/* Materials Listing View */}
      {filteredMaterials.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="mx-auto max-w-md space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center bg-slate-100 text-slate-400">
              <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <h3 className="text-lg font-bold font-industry text-blueprint-navy">No Material Records Found</h3>
            <p className="text-xs text-slate-500 font-mono">
              {searchQuery || selectedProject || selectedCategory || selectedStatus
                ? "No materials matched your filter criteria. Try clearing some filters."
                : "No materials are currently catalogued in this project scope."}
            </p>
            {canManage && (
              <Button variant="primary" onClick={() => handleOpenForm()}>
                Register First Material
              </Button>
            )}
          </div>
        </Card>
      ) : viewMode === "grid" ? (
        /* GRID CARDS VIEW */
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredMaterials.map((m) => {
            const qty = Number(m.quantity) || 0;
            const cost = Number(m.cost) || 0;
            const valuation = qty * cost;
            const isOutOfStock = qty === 0;
            const isLowStock = qty > 0 && qty < 20;

            // Stock Health percent for gauge (scaled: 50+ is full bar)
            const gaugePercent = Math.min(100, Math.round((qty / 50) * 100));

            return (
              <Card
                key={m.id}
                className="flex flex-col justify-between p-5 transition-all duration-200 hover:shadow-md border border-blueprint-navy/15 group"
              >
                <div>
                  {/* Top Bar: Category & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <Badge tone="blue">{m.category || "General"}</Badge>
                    <StatusBadge status={isOutOfStock ? "Out of Stock" : isLowStock ? "Low Stock" : "Available"} />
                  </div>

                  {/* Title & Project */}
                  <div className="mt-3">
                    <h3 className="font-bold text-base text-blueprint-navy group-hover:text-safety-orange transition-colors">
                      {m.name}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 flex items-center gap-1.5">
                      <span className="font-bold text-slate-700">{m.project?.name || m.project || "Unassigned"}</span>
                      <span>&bull;</span>
                      <span className="text-[10px] text-slate-400">{m.id}</span>
                    </p>
                  </div>

                  {/* Stock Quantity & Health Meter */}
                  <div className="mt-4 p-3 bg-slate-50 border border-slate-200/60">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[11px] font-mono font-bold uppercase text-slate-500">In Stock</span>
                      <div className="text-right">
                        <span className={`text-xl font-bold font-industry ${isOutOfStock ? "text-rose-600" : isLowStock ? "text-amber-600" : "text-slate-800"}`}>
                          {qty.toLocaleString()}
                        </span>
                        <span className="ml-1 text-xs font-mono text-slate-500">{m.unit}</span>
                      </div>
                    </div>

                    {/* Progress Level Bar */}
                    <div className="mt-2 h-2 w-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${isOutOfStock ? "bg-rose-500 w-0" : isLowStock ? "bg-amber-500" : "bg-emerald-500"}`}
                        style={{ width: isOutOfStock ? "0%" : `${gaugePercent}%` }}
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500">
                      <span>Rate: <strong>{formatCurrency(cost)}</strong>/{m.unit}</span>
                      <span>Total: <strong className="text-blueprint-navy">{formatCurrency(valuation)}</strong></span>
                    </div>
                  </div>

                  {/* Supplier Info */}
                  <div className="mt-3 text-xs text-slate-600 flex items-center justify-between font-mono">
                    <span className="text-slate-400">Supplier:</span>
                    <span className="font-medium truncate max-w-[180px] text-slate-700">{m.supplier || "Not assigned"}</span>
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="mt-5 pt-3 border-t border-slate-100 flex flex-col gap-2">
                  {/* Quick Movement Buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleQuickMovement(m, "receive")}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-mono font-bold border border-emerald-300 transition-colors"
                      title="Log Inward Delivery"
                    >
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                      </svg>
                      + Receive
                    </button>
                    <button
                      onClick={() => handleQuickMovement(m, "consume")}
                      disabled={isOutOfStock}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-mono font-bold border border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      title="Log Site Usage"
                    >
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M20 12H4" />
                      </svg>
                      - Consume
                    </button>
                  </div>

                  {/* Secondary Management Links */}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={() => handleOpenTrend(m)}
                      className="text-[11px] font-mono text-blue-600 hover:text-blue-800 flex items-center gap-1 underline"
                    >
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                      </svg>
                      AI Price Trend
                    </button>

                    <div className="flex items-center gap-2">
                      {canManage && (
                        <>
                          <button
                            onClick={() => handleOpenForm(m)}
                            className="p-1 text-slate-400 hover:text-blueprint-navy transition-colors"
                            title="Edit Material Details"
                          >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => setDeleteConfirm({ isOpen: true, material: m, deleting: false })}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                            title="Delete Material"
                          >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* TABLE VIEW */
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-blueprint-navy/20 bg-slate-100 font-mono uppercase text-slate-600 text-[11px]">
                  <th className="py-3.5 px-4 font-bold">Material & ID</th>
                  <th className="py-3.5 px-4 font-bold">Category</th>
                  <th className="py-3.5 px-4 font-bold">Project</th>
                  <th className="py-3.5 px-4 font-bold text-right">In Stock</th>
                  <th className="py-3.5 px-4 font-bold">Unit</th>
                  <th className="py-3.5 px-4 font-bold text-right">Unit Rate</th>
                  <th className="py-3.5 px-4 font-bold text-right">Total Value</th>
                  <th className="py-3.5 px-4 font-bold">Supplier</th>
                  <th className="py-3.5 px-4 font-bold">Status</th>
                  <th className="py-3.5 px-4 font-bold text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredMaterials.map((m) => {
                  const qty = Number(m.quantity) || 0;
                  const cost = Number(m.cost) || 0;
                  const val = qty * cost;
                  const isOutOfStock = qty === 0;
                  const isLowStock = qty > 0 && qty < 20;

                  return (
                    <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-bold text-blueprint-navy">{m.name}</p>
                        <p className="text-[10px] font-mono text-slate-400">{m.id}</p>
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone="blue">{m.category || "General"}</Badge>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-mono">
                        {m.project?.name || m.project || "Unassigned"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-sm">
                        <span className={isOutOfStock ? "text-rose-600" : isLowStock ? "text-amber-600" : "text-slate-800"}>
                          {qty.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono">{m.unit}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">{formatCurrency(cost)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-blueprint-navy">{formatCurrency(val)}</td>
                      <td className="py-3 px-4 text-slate-600 font-mono">{m.supplier || "—"}</td>
                      <td className="py-3 px-4">
                        <StatusBadge status={isOutOfStock ? "Out of Stock" : isLowStock ? "Low Stock" : "Available"} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Quick Movement */}
                          <button
                            onClick={() => handleQuickMovement(m, "receive")}
                            className="p-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200"
                            title="Receive Stock (+)"
                          >
                            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                          </button>
                          <button
                            onClick={() => handleQuickMovement(m, "consume")}
                            disabled={isOutOfStock}
                            className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 disabled:opacity-40"
                            title="Consume Stock (-)"
                          >
                            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                            </svg>
                          </button>

                          {/* AI Trend */}
                          <button
                            onClick={() => handleOpenTrend(m)}
                            className="p-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200"
                            title="AI Trend Intelligence"
                          >
                            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                            </svg>
                          </button>

                          {/* Edit / Delete */}
                          {canManage && (
                            <>
                              <button
                                onClick={() => handleOpenForm(m)}
                                className="p-1 text-slate-400 hover:text-blueprint-navy"
                                title="Edit"
                              >
                                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ isOpen: true, material: m, deleting: false })}
                                className="p-1 text-slate-400 hover:text-rose-600"
                                title="Delete"
                              >
                                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ============================================================ */}
      {/* 1. REGISTER / EDIT MATERIAL MODAL */}
      {/* ============================================================ */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white border border-blueprint-navy/30 shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-blueprint-navy/15 pb-4">
              <div>
                <h3 className="font-industry text-xl font-bold uppercase text-blueprint-navy">
                  {editingMaterial ? "Edit Material Record" : "Register New Material"}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {editingMaterial ? `Editing material ID: ${editingMaterial.id}` : "Catalogue a project material and inventory threshold"}
                </p>
              </div>
              <button
                onClick={() => setIsFormOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {saveError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-mono">
                {saveError}
              </div>
            )}

            <form onSubmit={handleSaveMaterial} className="mt-4 space-y-4">
              {/* Project Assignment */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Project Assignment <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formValues.project}
                  onChange={(e) => setFormValues({ ...formValues, project: e.target.value })}
                  className="form-control text-xs font-mono"
                  disabled={saving}
                >
                  <option value="">Select Project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.id})
                    </option>
                  ))}
                </select>
                {formErrors.project && <p className="text-xs text-rose-500 font-mono mt-1">{formErrors.project}</p>}
              </div>

              {/* Material Name */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Material Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. UltraTech OPC 53 Cement or TMT Rebar 12mm"
                  value={formValues.name}
                  onChange={(e) => setFormValues({ ...formValues, name: e.target.value })}
                  className="form-control text-xs"
                  disabled={saving}
                />
                {formErrors.name && <p className="text-xs text-rose-500 font-mono mt-1">{formErrors.name}</p>}
              </div>

              {/* Category & Unit in 2 Columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Category <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formValues.category}
                    onChange={(e) => setFormValues({ ...formValues, category: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={saving}
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  {formErrors.category && <p className="text-xs text-rose-500 font-mono mt-1">{formErrors.category}</p>}
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Unit of Measurement <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formValues.unit}
                    onChange={(e) => setFormValues({ ...formValues, unit: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={saving}
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  {formErrors.unit && <p className="text-xs text-rose-500 font-mono mt-1">{formErrors.unit}</p>}
                </div>
              </div>

              {/* Quantity & Unit Cost in 2 Columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Initial / Current Stock <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={formValues.quantity}
                    onChange={(e) => setFormValues({ ...formValues, quantity: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={saving}
                  />
                  {formErrors.quantity && <p className="text-xs text-rose-500 font-mono mt-1">{formErrors.quantity}</p>}
                </div>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                    Unit Cost ($) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={formValues.cost}
                    onChange={(e) => setFormValues({ ...formValues, cost: e.target.value })}
                    className="form-control text-xs font-mono"
                    disabled={saving}
                  />
                  {formErrors.cost && <p className="text-xs text-rose-500 font-mono mt-1">{formErrors.cost}</p>}
                </div>
              </div>

              {/* Supplier / Vendor */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Supplier / Vendor
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter vendor name or select from list"
                    value={formValues.supplier}
                    onChange={(e) => setFormValues({ ...formValues, supplier: e.target.value })}
                    className="form-control text-xs"
                    disabled={saving}
                  />
                  {vendors.length > 0 && (
                    <select
                      onChange={(e) => e.target.value && setFormValues({ ...formValues, supplier: e.target.value })}
                      className="form-control w-auto text-xs font-mono"
                      defaultValue=""
                    >
                      <option value="">Vendors...</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.name}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Live Initial Valuation Calculation */}
              {formValues.quantity && formValues.cost && !isNaN(formValues.quantity) && !isNaN(formValues.cost) && (
                <div className="p-3 bg-slate-50 border border-slate-200 text-xs font-mono flex items-center justify-between text-slate-700">
                  <span>Calculated Valuation:</span>
                  <strong className="text-blueprint-navy font-bold text-sm">
                    {formatCurrency(Number(formValues.quantity) * Number(formValues.cost))}
                  </strong>
                </div>
              )}

              {/* Form Buttons */}
              <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsFormOpen(false)} disabled={saving}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? "Saving Record..." : editingMaterial ? "Update Material" : "Register Material"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 2. QUICK STOCK MOVEMENT MODAL (RECEIVE / CONSUME / RECONCILE) */}
      {/* ============================================================ */}
      {movementModal.isOpen && movementModal.material && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md bg-white border border-blueprint-navy/30 shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-blueprint-navy/15 pb-4">
              <div>
                <h3 className="font-industry text-lg font-bold uppercase text-blueprint-navy">
                  Log Stock Movement
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {movementModal.material.name} &bull; Current: {movementModal.material.quantity} {movementModal.material.unit}
                </p>
              </div>
              <button
                onClick={() => setMovementModal({ isOpen: false, material: null, type: "receive", quantity: "", notes: "" })}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {movementError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-mono">
                {movementError}
              </div>
            )}

            <form onSubmit={handleSaveMovement} className="mt-4 space-y-4">
              {/* Movement Type Radio Tabs */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setMovementModal({ ...movementModal, type: "receive" })}
                  className={`py-2 px-2 text-center text-xs font-mono font-bold border transition-colors ${movementModal.type === "receive" ? "bg-emerald-600 text-white border-emerald-700" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"}`}
                >
                  + Receive Stock
                </button>
                <button
                  type="button"
                  onClick={() => setMovementModal({ ...movementModal, type: "consume" })}
                  className={`py-2 px-2 text-center text-xs font-mono font-bold border transition-colors ${movementModal.type === "consume" ? "bg-safety-orange text-white border-safety-orange" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"}`}
                >
                  - Use on Site
                </button>
                <button
                  type="button"
                  onClick={() => setMovementModal({ ...movementModal, type: "adjust" })}
                  className={`py-2 px-2 text-center text-xs font-mono font-bold border transition-colors ${movementModal.type === "adjust" ? "bg-blueprint-navy text-white border-blueprint-navy" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"}`}
                >
                  = Audit Count
                </button>
              </div>

              {/* Quantity Input */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  {movementModal.type === "receive" ? "Delivered Quantity" : movementModal.type === "consume" ? "Quantity Used" : "Reconciled Physical Quantity"} ({movementModal.material.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  placeholder={`Enter quantity in ${movementModal.material.unit}`}
                  value={movementModal.quantity}
                  onChange={(e) => setMovementModal({ ...movementModal, quantity: e.target.value })}
                  className="form-control text-sm font-mono"
                  autoFocus
                  disabled={movementSaving}
                />
              </div>

              {/* Notes / Reference */}
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-700 mb-1">
                  Reference / Delivery Slip / Purpose
                </label>
                <input
                  type="text"
                  placeholder="e.g. Delivery Slip #9021 from Ultratech or Slab Casting Pour"
                  value={movementModal.notes}
                  onChange={(e) => setMovementModal({ ...movementModal, notes: e.target.value })}
                  className="form-control text-xs"
                  disabled={movementSaving}
                />
              </div>

              {/* Projected Stock Calculation */}
              {movementModal.quantity && !isNaN(movementModal.quantity) && (
                <div className="p-3 bg-slate-100 border border-slate-300 text-xs font-mono space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span>Current In-Stock:</span>
                    <span>{movementModal.material.quantity} {movementModal.material.unit}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>
                      {movementModal.type === "receive" ? "+ Incoming Delivery:" : movementModal.type === "consume" ? "- Site Consumption:" : "Reconciled Stock:"}
                    </span>
                    <span className={movementModal.type === "receive" ? "text-emerald-700" : movementModal.type === "consume" ? "text-rose-700" : "text-blueprint-navy"}>
                      {movementModal.type === "receive" ? "+" : movementModal.type === "consume" ? "-" : ""}{movementModal.quantity} {movementModal.material.unit}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 font-bold text-blueprint-navy">
                    <span>New Balance:</span>
                    <span className="text-sm">
                      {movementModal.type === "receive"
                        ? Number(movementModal.material.quantity) + Number(movementModal.quantity)
                        : movementModal.type === "consume"
                        ? Math.max(0, Number(movementModal.material.quantity) - Number(movementModal.quantity))
                        : Number(movementModal.quantity)} {movementModal.material.unit}
                    </span>
                  </div>
                </div>
              )}

              {/* Buttons */}
              <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setMovementModal({ isOpen: false, material: null, type: "receive", quantity: "", notes: "" })}
                  disabled={movementSaving}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={movementSaving}>
                  {movementSaving ? "Recording Movement..." : "Confirm & Update Stock"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 3. AI PRICE TREND & INTELLIGENCE MODAL */}
      {/* ============================================================ */}
      {trendModal.isOpen && trendModal.material && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg bg-white border border-blueprint-navy/30 shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-blueprint-navy/15 pb-4">
              <div>
                <h3 className="font-industry text-lg font-bold uppercase text-blueprint-navy flex items-center gap-2">
                  <span>AI Material Intelligence</span>
                  <Badge tone="blue">Price Analysis</Badge>
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {trendModal.material.name} &bull; {trendModal.material.category}
                </p>
              </div>
              <button
                onClick={() => setTrendModal({ isOpen: false, material: null, trend: null, explanation: "", loading: false })}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {trendModal.loading ? (
                <div className="py-8 text-center text-xs font-mono text-slate-500">
                  <div className="mx-auto h-6 w-6 animate-spin border-2 border-safety-orange border-t-transparent mb-2 rounded-full" />
                  Analyzing price history with AI model...
                </div>
              ) : (
                <>
                  {/* Current Unit Rate & Annual Trend Badge */}
                  <div className="grid grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-[10px] font-mono uppercase text-slate-400">Current Unit Cost</p>
                      <p className="text-xl font-bold font-industry text-blueprint-navy">
                        {formatCurrency(trendModal.material.cost)} / {trendModal.material.unit}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-mono uppercase text-slate-400">Annual Price Velocity</p>
                      <p className="text-xl font-bold font-industry">
                        {trendModal.trend !== null ? (
                          <span className={trendModal.trend > 0 ? "text-rose-600" : trendModal.trend < 0 ? "text-emerald-600" : "text-slate-700"}>
                            {trendModal.trend > 0 ? `+${trendModal.trend}% / year` : `${trendModal.trend}% / year`}
                          </span>
                        ) : (
                          <span className="text-slate-500 text-sm">Stable / No historical shifts</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* AI Explanation Text */}
                  <div className="p-4 bg-blueprint-navy/5 border-l-4 border-blueprint-navy text-xs leading-relaxed text-slate-700 font-sans">
                    <p className="font-bold font-mono text-[11px] uppercase text-blueprint-navy mb-1">
                      Historical Trend Intelligence:
                    </p>
                    <p>{trendModal.explanation}</p>
                  </div>

                  {/* Recommendations */}
                  <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-mono">
                    <p className="font-bold mb-1">💡 Procurement Recommendation:</p>
                    {trendModal.trend && trendModal.trend > 10 ? (
                      <p>High price inflation observed. Consider bulk advance procurement contracts with suppliers to lock in current rates.</p>
                    ) : (
                      <p>Price levels are steady. Maintain standard lean inventory replenishment based on weekly site consumption.</p>
                    )}
                  </div>
                </>
              )}

              <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
                <Button
                  variant="secondary"
                  onClick={() => setTrendModal({ isOpen: false, material: null, trend: null, explanation: "", loading: false })}
                >
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 4. DELETE CONFIRMATION DIALOG */}
      {/* ============================================================ */}
      {deleteConfirm.isOpen && deleteConfirm.material && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blueprint-navy/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-sm bg-white border border-rose-300 shadow-2xl p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center bg-rose-100 text-rose-600 mb-3">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </div>
            <h3 className="font-industry text-lg font-bold text-blueprint-navy">
              Delete Material Record?
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-1">
              Are you sure you want to remove <strong>{deleteConfirm.material.name}</strong> ({deleteConfirm.material.id})? This action cannot be undone.
            </p>

            <div className="mt-6 flex justify-center gap-3">
              <Button
                variant="secondary"
                onClick={() => setDeleteConfirm({ isOpen: false, material: null, deleting: false })}
                disabled={deleteConfirm.deleting}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleDelete}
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

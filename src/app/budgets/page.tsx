"use client";

import { useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import {
  calculateDashboardSummary,
  evaluateBudgetStatus,
} from "@/lib/calculations/dashboard";
import { formatINR } from "@/lib/formatting/currency";
import type { BudgetItem } from "@/types/finance";
import { cn } from "@/lib/utils";
import {
  getSubmissionIdentity,
  type SubmissionIdentity,
} from "@/lib/data/submission-identity";

export default function BudgetsPage() {
  const {
    activeMonthKey,
    activeDataset,
    budgetsForMonth,
    overallBudgetLimit,
    categories,
    saveBudget,
    deleteBudget,
    saveOverallBudget,
  } = useDashboardState();

  const [overallDialogOpen, setOverallDialogOpen] = useState(false);
  const [overallInput, setOverallInput] = useState("");

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [limitInput, setLimitInput] = useState("");
  const [thresholdInput, setThresholdInput] = useState("80");
  const [savingCategoryBudget, setSavingCategoryBudget] = useState(false);
  const [savingOverallBudget, setSavingOverallBudget] = useState(false);
  const savingCategoryBudgetRef = useRef(false);
  const savingOverallBudgetRef = useRef(false);
  const categoryBudgetSubmissionRef = useRef<SubmissionIdentity | null>(null);
  const overallBudgetSubmissionRef = useRef<SubmissionIdentity | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense"),
    [categories]
  );

  const summary = useMemo(
    () =>
      calculateDashboardSummary(
        activeDataset.transactions,
        overallBudgetLimit
      ),
    [activeDataset.transactions, overallBudgetLimit]
  );

  const alerts = useMemo(() => {
    return budgetsForMonth
      .map((b) => ({ budget: b, evalResult: evaluateBudgetStatus(b) }))
      .filter((x) => x.evalResult.status !== "safe");
  }, [budgetsForMonth]);

  const openAddBudget = () => {
    setEditingBudget(null);
    setCategoryId(expenseCategories[0]?.id ?? "");
    setLimitInput("");
    setThresholdInput("80");
    setBudgetModalOpen(true);
  };

  const openEditBudget = (b: BudgetItem) => {
    setEditingBudget(b);
    setCategoryId(b.categoryId);
    setLimitInput(String(b.limitAmount));
    setThresholdInput(String(b.warningThreshold));
    setBudgetModalOpen(true);
  };

  const handleSaveCategoryBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCategoryBudgetRef.current) return;
    savingCategoryBudgetRef.current = true;
    setSavingCategoryBudget(true);
    try {
    const limit = Number(limitInput);
    const threshold = Math.min(100, Math.max(1, Number(thresholdInput) || 80));
    if (!categoryId || Number.isNaN(limit) || limit <= 0) {
      toast.error("Choose a category and enter a valid limit greater than ₹0.");
      return;
    }

    const [y, m] = activeMonthKey.split("-").map(Number);
    const cat = expenseCategories.find((c) => c.id === categoryId);
    const submission = editingBudget
      ? null
      : getSubmissionIdentity(
          categoryBudgetSubmissionRef,
          JSON.stringify({ categoryId, limit, threshold, month: m, year: y })
        );

    const ok = await saveBudget({
      id: editingBudget?.id,
      idempotencyKey: submission?.id,
      categoryId,
      categoryName: cat?.name ?? editingBudget?.categoryName ?? "Category",
      limitAmount: limit,
      warningThreshold: threshold,
      month: m,
      year: y,
    });

    if (ok) {
      categoryBudgetSubmissionRef.current = null;
      toast.success(
        editingBudget ? "Budget limit updated" : "Category budget added"
      );
      setBudgetModalOpen(false);
    }
    } finally {
      savingCategoryBudgetRef.current = false;
      setSavingCategoryBudget(false);
    }
  };

  const handleSaveOverall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingOverallBudgetRef.current) return;
    savingOverallBudgetRef.current = true;
    setSavingOverallBudget(true);
    try {
    const limit = Number(overallInput);
    if (Number.isNaN(limit) || limit <= 0) {
      toast.error("Enter a valid overall monthly budget.");
      return;
    }
    const submission = getSubmissionIdentity(
      overallBudgetSubmissionRef,
      JSON.stringify({ limit, activeMonthKey })
    );
    const ok = await saveOverallBudget(limit, submission.id);
    if (ok) {
      overallBudgetSubmissionRef.current = null;
      toast.success("Overall monthly budget updated");
      setOverallDialogOpen(false);
    }
    } finally {
      savingOverallBudgetRef.current = false;
      setSavingOverallBudget(false);
    }
  };

  const overallPercent =
    overallBudgetLimit > 0
      ? Math.round((summary.totalExpenses / overallBudgetLimit) * 100)
      : 0;
  const overallStatus =
    overallBudgetLimit > 0 && summary.totalExpenses > overallBudgetLimit
      ? "over"
      : overallPercent >= 80
        ? "warning"
        : "safe";

  return (
    <AppShell
      title="Budgets"
      subtitle={`Monthly spending limits & alerts for ${activeDataset.label}`}
    >
      <div className="space-y-5">
        {/* Inline alerts when near or over limit */}
        {alerts.length > 0 && (
          <div className="space-y-2">
            {alerts.map(({ budget, evalResult }) => (
              <div
                key={budget.id}
                className={cn(
                  "flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium",
                  evalResult.status === "over"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                )}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>{budget.categoryName}</strong> is{" "}
                  {evalResult.status === "over"
                    ? `over budget by ${formatINR(Math.abs(evalResult.remaining))}`
                    : `at ${evalResult.percentage}% of its ${formatINR(budget.limitAmount)} limit`}{" "}
                  (threshold {budget.warningThreshold}%).
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Overall Monthly Budget Card */}
        <section className="mev-card mev-card-wide rounded-3xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Target className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-foreground">
                  Overall Monthly Budget
                </h2>
                <p className="text-xs text-muted">{activeDataset.label}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOverallInput(
                  overallBudgetLimit > 0 ? String(overallBudgetLimit) : ""
                );
                setOverallDialogOpen(true);
              }}
              className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-muted px-4 text-xs font-bold text-foreground hover:border-accent/40 hover:bg-accent-soft"
            >
              <Pencil className="h-3.5 w-3.5" />
              {overallBudgetLimit > 0 ? "Edit Limit" : "Set Limit"}
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-surface-muted p-4">
              <p className="text-xs text-muted">Budget Limit</p>
              <p className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                {formatINR(overallBudgetLimit)}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-muted p-4">
              <p className="text-xs text-muted">Actual Spent</p>
              <p className="mt-1 text-2xl font-extrabold text-rose-500 tabular-nums">
                {formatINR(summary.totalExpenses)}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-muted p-4">
              <p className="text-xs text-muted">Remaining</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-extrabold tabular-nums",
                  summary.budgetRemaining < 0
                    ? "text-rose-500"
                    : "text-emerald-600 dark:text-emerald-400"
                )}
              >
                {formatINR(summary.budgetRemaining)}
              </p>
            </div>
          </div>

          {overallBudgetLimit > 0 && (
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-muted">Monthly Utilization</span>
                <span
                  className={cn(
                    overallStatus === "over"
                      ? "text-rose-500"
                      : overallStatus === "warning"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400"
                  )}
                >
                  {overallPercent}%
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    overallStatus === "over"
                      ? "bg-rose-500"
                      : overallStatus === "warning"
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                  )}
                  style={{ width: `${Math.min(100, Math.max(2, overallPercent))}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Category Budgets */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Category Budgets
              </h2>
              <p className="text-xs text-muted">
                Green within budget • Orange near threshold • Red exceeded
              </p>
            </div>
            <button
              type="button"
              onClick={openAddBudget}
              className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Add Budget
            </button>
          </div>

          {budgetsForMonth.length === 0 ? (
            <div className="mev-card rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">
                No category budgets for {activeDataset.label}
              </p>
              <p className="text-xs text-muted">
                Create a limit for Food, Travel, Bills, or any custom category.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {budgetsForMonth.map((budget) => {
                const { percentage, remaining, status } =
                  evaluateBudgetStatus(budget);
                return (
                  <div
                    key={budget.id}
                    className="mev-card mev-card-interactive rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-foreground">
                          {budget.categoryName}
                        </h3>
                        <p className="text-xs text-muted">
                          Warning alert at {budget.warningThreshold}%
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <span
                          className={cn(
                            "mr-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums",
                            status === "over"
                              ? "bg-rose-500/15 text-rose-500"
                              : status === "warning"
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                                : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          )}
                        >
                          {status === "over" ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : status === "safe" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : null}
                          {percentage}%
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditBudget(budget)}
                          aria-label={`Edit ${budget.categoryName} budget`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteBudget(budget.id);
                            toast.success("Budget deleted");
                          }}
                          aria-label={`Delete ${budget.categoryName} budget`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between text-sm tabular-nums">
                      <span>
                        <strong className="text-foreground">
                          {formatINR(budget.spentAmount)}
                        </strong>{" "}
                        <span className="text-xs text-muted">
                          of {formatINR(budget.limitAmount)}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-xs font-bold",
                          remaining < 0
                            ? "text-rose-500"
                            : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {remaining >= 0
                          ? `${formatINR(remaining)} left`
                          : `${formatINR(Math.abs(remaining))} over`}
                      </span>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          status === "over"
                            ? "bg-rose-500"
                            : status === "warning"
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                        )}
                        style={{
                          width: `${Math.min(100, Math.max(2, percentage))}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Overall Budget Modal */}
      <Dialog.Root open={overallDialogOpen} onOpenChange={setOverallDialogOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-foreground">
                Overall Monthly Budget
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={handleSaveOverall} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Monthly Limit (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={overallInput}
                  onChange={(e) => setOverallInput(e.target.value)}
                  placeholder="25000"
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-bold text-foreground outline-none focus:border-accent"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOverallDialogOpen(false)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOverallBudget}
                  className="mev-cta inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
                >
                  {savingOverallBudget ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    "Save Limit"
                  )}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Category Budget Modal */}
      <Dialog.Root open={budgetModalOpen} onOpenChange={setBudgetModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-foreground">
                {editingBudget ? "Edit Category Budget" : "Add Category Budget"}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={handleSaveCategoryBudget} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Category
                </label>
                <select
                  value={categoryId}
                  disabled={Boolean(editingBudget)}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-medium text-foreground outline-none disabled:opacity-70"
                >
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    Limit (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                    placeholder="8000"
                    className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-bold text-foreground outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    Warning at (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-bold text-foreground outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCategoryBudget}
                  className="mev-cta inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
                >
                  {savingCategoryBudget ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : editingBudget ? (
                    "Update Budget"
                  ) : (
                    "Save Budget"
                  )}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

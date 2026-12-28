"use client";

import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowUpDown,
  Filter,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { CategoryIcon } from "@/components/ui/category-icon";
import { PAYMENT_METHODS } from "@/lib/data/demo-data";
import { formatINR, formatSignedINR } from "@/lib/formatting/currency";
import type { TransactionRecord } from "@/types/finance";
import { cn } from "@/lib/utils";

type TypeFilter = "all" | "expense" | "income" | "savings";
type SortOption = "date-desc" | "date-asc" | "amount-desc" | "amount-asc";

const PAGE_SIZE = 12;

function formatDate(iso: string): string {
  try {
    return format(parseISO(iso), "MMM dd, yyyy");
  } catch {
    return iso;
  }
}

export default function TransactionsPage() {
  const {
    allTransactions,
    categories,
    recurringRules,
    openQuickAdd,
    openEditTransaction,
    deleteTransaction,
    toggleRecurringRule,
    deleteRecurringRule,
  } = useDashboardState();

  const [activeTab, setActiveTab] = useState<"entries" | "recurring">("entries");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("date-desc");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showFilters, setShowFilters] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<TransactionRecord | null>(
    null
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allTransactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (categoryFilter !== "all" && tx.categoryId !== categoryFilter && tx.categoryName !== categoryFilter) {
        return false;
      }
      if (methodFilter !== "all" && tx.paymentMethod !== methodFilter) {
        return false;
      }
      if (fromDate && tx.date < fromDate) return false;
      if (toDate && tx.date > toDate) return false;
      if (q) {
        const matchesDesc = tx.description.toLowerCase().includes(q);
        const matchesCat = tx.categoryName.toLowerCase().includes(q);
        const matchesAmount = String(tx.amount).includes(q);
        if (!matchesDesc && !matchesCat && !matchesAmount) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case "date-asc":
          return a.date > b.date ? 1 : -1;
        case "amount-desc":
          return b.amount - a.amount;
        case "amount-asc":
          return a.amount - b.amount;
        default:
          return a.date < b.date ? 1 : -1;
      }
    });

    return list;
  }, [
    allTransactions,
    typeFilter,
    search,
    categoryFilter,
    methodFilter,
    fromDate,
    toDate,
    sortBy,
  ]);

  const totals = useMemo(() => {
    let income = 0;
    let expenses = 0;
    let savings = 0;
    for (const tx of filtered) {
      if (tx.type === "income") income += tx.amount;
      else if (tx.type === "savings") savings += tx.amount;
      else expenses += tx.amount;
    }
    return { income, expenses, savings, net: income - expenses };
  }, [filtered]);

  const displayed = filtered.slice(0, visibleCount);
  const hasFilters =
    typeFilter !== "all" ||
    search.trim() !== "" ||
    categoryFilter !== "all" ||
    methodFilter !== "all" ||
    fromDate !== "" ||
    toDate !== "";

  const clearFilters = () => {
    setTypeFilter("all");
    setSearch("");
    setCategoryFilter("all");
    setMethodFilter("all");
    setFromDate("");
    setToDate("");
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <AppShell
      title="Transactions"
      subtitle="Search, filter, sort, and manage all income & expenses"
    >
      <div className="space-y-4">
        {/* Top Mode Tabs + Add Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-border bg-surface p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab("entries")}
              className={cn(
                "rounded-xl px-4 py-2 text-xs font-bold transition",
                activeTab === "entries"
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-foreground"
              )}
            >
              All Entries ({allTransactions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("recurring")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition",
                activeTab === "recurring"
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-foreground"
              )}
            >
              <Repeat className="h-3.5 w-3.5" />
              Recurring ({recurringRules.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => openQuickAdd("expense")}
            className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold sm:text-sm"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Add Entry
          </button>
        </div>

        {activeTab === "entries" ? (
          <>
            {/* Filtered Summary Strip */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="mev-card mev-card-interactive rounded-2xl p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-muted">
                  Filtered Income
                </p>
                <p className="mt-0.5 text-base font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums sm:text-xl">
                  {formatINR(totals.income)}
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-muted">
                  Filtered Expenses
                </p>
                <p className="mt-0.5 text-base font-extrabold text-rose-500 tabular-nums sm:text-xl">
                  {formatINR(totals.expenses)}
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-muted">
                  Recorded Savings
                </p>
                <p className="mt-0.5 text-base font-extrabold text-violet-600 dark:text-violet-400 tabular-nums sm:text-xl">
                  {formatINR(totals.savings)}
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-3.5 sm:p-4">
                <p className="text-[11px] font-medium text-muted">
                  Net (Inc − Exp)
                </p>
                <p
                  className={cn(
                    "mt-0.5 text-base font-extrabold tabular-nums sm:text-xl",
                    totals.net >= 0 ? "text-foreground" : "text-rose-500"
                  )}
                >
                  {totals.net >= 0 ? "+" : "-"}
                  {formatINR(Math.abs(totals.net))}
                </p>
              </div>
            </div>

            {/* Search & Filters Card */}
            <div className="mev-card mev-card-wide rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search description, category, or amount..."
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted pl-10 pr-3 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface"
                  />
                </div>

                {/* Type chips */}
                <div className="inline-flex flex-wrap rounded-xl border border-border bg-surface-muted p-0.5">
                  {(["all", "expense", "income", "savings"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition",
                        typeFilter === t
                          ? "bg-surface text-foreground shadow-xs"
                          : "text-muted hover:text-foreground"
                      )}
                    >
                      {t === "all"
                        ? "All"
                        : t === "expense"
                          ? "Expenses"
                          : t === "income"
                            ? "Income"
                            : "Savings"}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={cn(
                    "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition",
                    showFilters || hasFilters
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface-muted text-foreground"
                  )}
                >
                  <Filter className="h-3.5 w-3.5" />
                  Filters
                </button>

                <div className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface-muted px-2.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-muted" />
                  <select
                    aria-label="Sort transactions"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="bg-transparent text-xs font-semibold text-foreground outline-none"
                  >
                    <option value="date-desc">Newest first</option>
                    <option value="date-asc">Oldest first</option>
                    <option value="amount-desc">Highest amount</option>
                    <option value="amount-asc">Lowest amount</option>
                  </select>
                </div>
              </div>

              {showFilters && (
                <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      Category
                    </label>
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none"
                    >
                      <option value="all">All Categories</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.type})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      Payment Method
                    </label>
                    <select
                      value={methodFilter}
                      onChange={(e) => setMethodFilter(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none"
                    >
                      <option value="all">All Methods</option>
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none"
                    />
                  </div>
                </div>
              )}

              {hasFilters && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">
                    Showing <strong className="text-foreground">{filtered.length}</strong>{" "}
                    matching transactions
                  </span>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reset filters
                  </button>
                </div>
              )}
            </div>

            {/* Transaction List */}
            <div className="mev-card mev-card-wide rounded-2xl p-4 sm:p-5">
              {displayed.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm font-semibold text-foreground">
                    No matching transactions found
                  </p>
                  <p className="text-xs text-muted">
                    Try adjusting your filters or record your first expense or
                    income entry.
                  </p>
                  <button
                    type="button"
                    onClick={() => openQuickAdd("expense")}
                    className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold"
                  >
                    <Plus className="h-4 w-4" />
                    Add First Entry
                  </button>
                </div>
              ) : (
                <>
                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[680px] border-collapse text-left">
                      <thead>
                        <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted">
                          <th className="pb-3 pl-1">Category</th>
                          <th className="pb-3">Description</th>
                          <th className="pb-3">Date</th>
                          <th className="pb-3">Method</th>
                          <th className="pb-3 text-right">Amount</th>
                          <th className="pb-3 pr-1 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {displayed.map((tx) => (
                          <tr
                            key={tx.id}
                            className="transition hover:bg-surface-muted/60"
                          >
                            <td className="py-3 pl-1">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                                  style={{ backgroundColor: tx.categoryColor }}
                                >
                                  <CategoryIcon
                                    name={tx.categoryIcon}
                                    className="h-4 w-4"
                                  />
                                </span>
                                <span className="text-sm font-semibold text-foreground">
                                  {tx.categoryName}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 text-sm text-foreground">
                              {tx.description || tx.categoryName}
                            </td>
                            <td className="py-3 text-xs text-muted whitespace-nowrap">
                              {formatDate(tx.date)}
                            </td>
                            <td className="py-3">
                              <span className="rounded-lg bg-surface-muted px-2 py-1 text-[11px] font-semibold text-muted">
                                {tx.paymentMethod}
                              </span>
                            </td>
                            <td
                              className={cn(
                                "py-3 text-right text-sm font-bold tabular-nums whitespace-nowrap",
                                tx.type === "income"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : tx.type === "savings"
                                    ? "text-violet-600 dark:text-violet-400"
                                    : "text-rose-500"
                              )}
                            >
                              {formatSignedINR(tx.amount, tx.type)}
                            </td>
                            <td className="py-3 pr-1 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditTransaction(tx)}
                                  aria-label={`Edit ${tx.description || tx.categoryName}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDelete(tx)}
                                  aria-label={`Delete ${tx.description || tx.categoryName}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-rose-500/15 hover:text-rose-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="space-y-2.5 md:hidden">
                    {displayed.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface-muted/45 p-3"
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: tx.categoryColor }}
                        >
                          <CategoryIcon
                            name={tx.categoryIcon}
                            className="h-4.5 w-4.5"
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {tx.description || tx.categoryName}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-muted">
                            {tx.categoryName} • {formatDate(tx.date)} •{" "}
                            {tx.paymentMethod}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={cn(
                              "text-sm font-extrabold tabular-nums",
                              tx.type === "income"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : tx.type === "savings"
                                  ? "text-violet-600 dark:text-violet-400"
                                  : "text-rose-500"
                            )}
                          >
                            {formatSignedINR(tx.amount, tx.type)}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditTransaction(tx)}
                              className="rounded p-1 text-muted hover:text-accent"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(tx)}
                              className="rounded p-1 text-muted hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {filtered.length > visibleCount && (
                    <div className="mt-4 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                        className="mev-btn rounded-full border border-border bg-surface-muted px-5 py-2 text-xs font-bold text-foreground hover:border-accent/40 hover:bg-accent-soft"
                      >
                        Load more ({filtered.length - visibleCount} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          /* Recurring Rules Tab */
          <div className="mev-card mev-card-wide rounded-2xl p-5 space-y-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Recurring Rules
              </h2>
              <p className="text-xs text-muted">
                Toggle Recurring on any new transaction to track daily, weekly,
                or monthly repeats without duplicates.
              </p>
            </div>
            {recurringRules.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">
                No recurring entries yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recurringRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="mev-pressable flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-muted/50 p-4 hover:border-accent/30 hover:bg-surface-muted/80"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-foreground">
                          {rule.template.description || rule.template.categoryName}
                        </p>
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                          {rule.frequency}
                        </span>
                        {!rule.active && (
                          <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold text-muted">
                            Paused
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {rule.template.categoryName} •{" "}
                        {rule.template.paymentMethod} • Next:{" "}
                        <span className="font-semibold text-foreground">
                          {formatDate(rule.nextDate)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "text-sm font-extrabold tabular-nums",
                          rule.template.type === "income"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : rule.template.type === "savings"
                              ? "text-violet-600 dark:text-violet-400"
                              : "text-rose-500"
                        )}
                      >
                        {formatSignedINR(
                          rule.template.amount,
                          rule.template.type
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          toggleRecurringRule(rule.id, !rule.active);
                          toast.success(
                            rule.active ? "Rule paused" : "Rule resumed"
                          );
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-foreground hover:bg-accent-soft hover:text-accent"
                        aria-label={rule.active ? "Pause rule" : "Resume rule"}
                      >
                        {rule.active ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteRecurringRule(rule.id);
                          toast.success("Recurring rule removed");
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted hover:bg-rose-500/15 hover:text-rose-500"
                        aria-label="Delete rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation */}
      <Dialog.Root
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <Dialog.Title className="text-base font-bold text-foreground">
              Delete transaction?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-muted">
              Remove{" "}
              <span className="font-semibold text-foreground">
                {confirmDelete
                  ? confirmDelete.description || confirmDelete.categoryName
                  : ""}
              </span>{" "}
              ({confirmDelete ? formatINR(confirmDelete.amount) : ""})? All
              dashboard and budget totals update immediately.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold text-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!confirmDelete) return;
                  await deleteTransaction(confirmDelete.id);
                  toast.success("Transaction deleted");
                  setConfirmDelete(null);
                }}
                className="h-10 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white hover:bg-rose-600"
              >
                Delete
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

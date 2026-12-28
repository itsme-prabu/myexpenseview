"use client";

import { useEffect, useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from "date-fns";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  Calendar,
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Lightbulb,
  Plus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { useTheme } from "@/components/themes/theme-provider";
import { ExpenseBreakdownChart } from "@/components/charts/expense-breakdown-chart";
import { BudgetProgressCard } from "@/components/dashboard/budget-progress-card";
import {
  buildIncomeExpenseComparison,
  buildSpendingSeries,
  computeAnalyticsSummary,
  computePaymentMethodBreakdown,
  filterTransactionsByRange,
  formatShortRangeLabel,
  generateFactualObservations,
  isValidDateString,
  validateDateRange,
  type AnalyticsPeriodMode,
  type SpendingGranularity,
} from "@/lib/calculations/analytics";
import { calculateExpenseBreakdown } from "@/lib/calculations/dashboard";
import { formatCompactINR, formatINR } from "@/lib/formatting/currency";
import { cn } from "@/lib/utils";

const PERIOD_MODES: { key: AnalyticsPeriodMode; label: string }[] = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "custom", label: "Custom Range" },
];

function computeAnchorRange(
  mode: Exclude<AnalyticsPeriodMode, "custom">,
  anchorDateStr: string
): { fromDate: string; toDate: string } {
  const safeAnchor = isValidDateString(anchorDateStr)
    ? parseISO(anchorDateStr)
    : new Date();
  if (mode === "daily") {
    const d = format(safeAnchor, "yyyy-MM-dd");
    return { fromDate: d, toDate: d };
  }
  if (mode === "weekly") {
    return {
      fromDate: format(startOfWeek(safeAnchor, { weekStartsOn: 1 }), "yyyy-MM-dd"),
      toDate: format(endOfWeek(safeAnchor, { weekStartsOn: 1 }), "yyyy-MM-dd"),
    };
  }
  return {
    fromDate: format(startOfMonth(safeAnchor), "yyyy-MM-dd"),
    toDate: format(endOfMonth(safeAnchor), "yyyy-MM-dd"),
  };
}

export default function AnalyticsPage() {
  const { allTransactions, allBudgets, activeMonthKey, openQuickAdd } =
    useDashboardState();
  const { theme } = useTheme();

  const [periodMode, setPeriodMode] = useState<AnalyticsPeriodMode>("monthly");
  const [anchorDate, setAnchorDate] = useState<string>(`${activeMonthKey}-01`);
  const [customFrom, setCustomFrom] = useState<string>("2024-10-01");
  const [customTo, setCustomTo] = useState<string>("2024-10-31");
  const [granularity, setGranularity] = useState<SpendingGranularity>("daily");

  // Keep the default anchor aligned with the header month selector (consistent with Dashboard & Reports).
  useEffect(() => {
    const currentMonthKey = format(new Date(), "yyyy-MM");
    let nextAnchor = `${activeMonthKey}-01`;
    if (activeMonthKey === currentMonthKey) {
      nextAnchor = format(new Date(), "yyyy-MM-dd");
    } else {
      const monthTxDates = allTransactions
        .filter((t) => t.date.startsWith(activeMonthKey))
        .map((t) => t.date.slice(0, 10))
        .sort();
      if (monthTxDates.length > 0) {
        nextAnchor = monthTxDates[monthTxDates.length - 1];
      }
    }
    setAnchorDate(nextAnchor);

    try {
      const dt = parseISO(`${activeMonthKey}-01`);
      setCustomFrom(format(startOfMonth(dt), "yyyy-MM-dd"));
      setCustomTo(format(endOfMonth(dt), "yyyy-MM-dd"));
    } catch {
      // keep existing custom dates
    }
    // Only re-anchor when the active month changes, not on every transaction edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMonthKey]);

  const activeRange = useMemo(() => {
    if (periodMode === "custom") {
      return { fromDate: customFrom, toDate: customTo };
    }
    return computeAnchorRange(periodMode, anchorDate);
  }, [periodMode, anchorDate, customFrom, customTo]);

  const { fromDate, toDate } = activeRange;

  const dateValidationError = useMemo(() => {
    if (periodMode !== "custom") return null;
    return validateDateRange(customFrom, customTo);
  }, [periodMode, customFrom, customTo]);

  const activeRangeLabel = useMemo(() => {
    if (dateValidationError) return "Invalid date range";
    return formatShortRangeLabel(fromDate, toDate) || "Select a period";
  }, [fromDate, toDate, dateValidationError]);

  const handleModeChange = (nextMode: AnalyticsPeriodMode) => {
    setPeriodMode(nextMode);
    if (nextMode === "custom") {
      if (isValidDateString(fromDate) && isValidDateString(toDate)) {
        setCustomFrom(fromDate);
        setCustomTo(toDate);
      }
      return;
    }

    // Smart default anchor when switching into Daily or Weekly
    if (nextMode === "daily" || nextMode === "weekly") {
      const currentMonthKey = format(new Date(), "yyyy-MM");
      if (activeMonthKey === currentMonthKey) {
        setAnchorDate(format(new Date(), "yyyy-MM-dd"));
      } else {
        const monthDates = allTransactions
          .filter((t) => t.date.startsWith(activeMonthKey))
          .map((t) => t.date.slice(0, 10))
          .sort();
        if (monthDates.length > 0) {
          setAnchorDate(monthDates[monthDates.length - 1]);
        }
      }
    }

    if (nextMode === "daily" || nextMode === "weekly") {
      setGranularity("daily");
    } else if (nextMode === "monthly") {
      setGranularity("daily");
    }
  };

  const shiftPeriod = (direction: -1 | 1) => {
    if (periodMode === "custom") return;
    const base = isValidDateString(anchorDate) ? parseISO(anchorDate) : new Date();
    const shifted =
      periodMode === "daily"
        ? direction > 0
          ? addDays(base, 1)
          : subDays(base, 1)
        : periodMode === "weekly"
          ? direction > 0
            ? addWeeks(base, 1)
            : subWeeks(base, 1)
          : direction > 0
            ? addMonths(base, 1)
            : subMonths(base, 1);
    setAnchorDate(format(shifted, "yyyy-MM-dd"));
  };

  const applyCustomPreset = (preset: "last7" | "3m" | "6m" | "all") => {
    setPeriodMode("custom");
    const base = isValidDateString(anchorDate) ? parseISO(anchorDate) : new Date();
    if (preset === "last7") {
      setCustomFrom(format(subDays(base, 6), "yyyy-MM-dd"));
      setCustomTo(format(base, "yyyy-MM-dd"));
      setGranularity("daily");
    } else if (preset === "3m") {
      setCustomFrom(format(startOfMonth(subMonths(base, 2)), "yyyy-MM-dd"));
      setCustomTo(format(endOfMonth(base), "yyyy-MM-dd"));
      setGranularity("weekly");
    } else if (preset === "6m") {
      setCustomFrom(format(startOfMonth(subMonths(base, 5)), "yyyy-MM-dd"));
      setCustomTo(format(endOfMonth(base), "yyyy-MM-dd"));
      setGranularity("monthly");
    } else {
      const dates = allTransactions.map((t) => t.date.slice(0, 10)).sort();
      setCustomFrom(dates[0] ?? format(startOfMonth(base), "yyyy-MM-dd"));
      setCustomTo(dates[dates.length - 1] ?? format(endOfMonth(base), "yyyy-MM-dd"));
      setGranularity("monthly");
    }
  };

  const inRange = useMemo(() => {
    if (dateValidationError) return [];
    return filterTransactionsByRange(allTransactions, fromDate, toDate);
  }, [allTransactions, fromDate, toDate, dateValidationError]);

  const summary = useMemo(
    () =>
      computeAnalyticsSummary(
        allTransactions,
        dateValidationError ? "" : fromDate,
        dateValidationError ? "" : toDate,
        periodMode
      ),
    [allTransactions, fromDate, toDate, periodMode, dateValidationError]
  );

  const spendingSeries = useMemo(
    () => buildSpendingSeries(inRange, granularity),
    [inRange, granularity]
  );

  const breakdown = useMemo(
    () => calculateExpenseBreakdown(inRange, theme.charts.series),
    [inRange, theme.charts.series]
  );

  const paymentMethods = useMemo(
    () => computePaymentMethodBreakdown(inRange),
    [inRange]
  );

  const comparison = useMemo(
    () =>
      buildIncomeExpenseComparison(
        allTransactions,
        dateValidationError ? "" : fromDate,
        dateValidationError ? "" : toDate,
        periodMode
      ),
    [allTransactions, fromDate, toDate, periodMode, dateValidationError]
  );

  // Budgets computed for the selected range's month so Analytics stays consistent with Dashboard/Reports
  const selectedMonthKey = isValidDateString(fromDate)
    ? fromDate.slice(0, 7)
    : activeMonthKey;
  const selectedMonthBudgets = useMemo(() => {
    const [yearStr, monthStr] = selectedMonthKey.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const monthExpenses = allTransactions.filter(
      (t) => t.type === "expense" && t.date.startsWith(selectedMonthKey)
    );
    return allBudgets
      .filter((b) => b.year === year && b.month === month)
      .map((b) => {
        const spentAmount = monthExpenses
          .filter(
            (t) =>
              t.categoryId === b.categoryId ||
              t.categoryName.toLowerCase() === b.categoryName.toLowerCase()
          )
          .reduce((acc, t) => acc + t.amount, 0);
        return { ...b, spentAmount };
      });
  }, [allBudgets, allTransactions, selectedMonthKey]);

  const observations = useMemo(
    () =>
      dateValidationError
        ? []
        : generateFactualObservations(
            inRange,
            allTransactions,
            fromDate,
            toDate,
            periodMode
          ),
    [inRange, allTransactions, fromDate, toDate, periodMode, dateValidationError]
  );

  return (
    <AppShell
      title="Analytics"
      subtitle="Spending breakdowns, comparisons & factual trends"
    >
      <div className="space-y-5">
        {/* Unified Time Filter Bar */}
        <section className="mev-card mev-card-wide rounded-2xl p-4 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Primary Time Filter Segmented Control */}
            <div
              role="tablist"
              aria-label="Analytics time filter"
              className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface-muted p-1 sm:inline-grid sm:grid-cols-4"
            >
              {PERIOD_MODES.map((m) => {
                const active = periodMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleModeChange(m.key)}
                    className={cn(
                      "mev-btn h-9 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap transition",
                      active
                        ? "bg-accent text-white shadow-sm"
                        : "text-muted hover:bg-surface/60 hover:text-foreground"
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* Active Period Navigator OR Custom Quick Presets */}
            {periodMode !== "custom" ? (
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => shiftPeriod(-1)}
                  aria-label="Previous period"
                  className="mev-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="inline-flex min-w-[168px] items-center justify-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-3.5 py-1.5 text-xs font-bold text-accent">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{activeRangeLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={() => shiftPeriod(1)}
                  aria-label="Next period"
                  className="mev-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["last7", "Last 7 Days"],
                    ["3m", "3 Months"],
                    ["6m", "6 Months"],
                    ["all", "All Time"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyCustomPreset(key)}
                    className="mev-btn rounded-full border border-border bg-surface-muted px-3 py-1.5 text-[11px] font-semibold text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Custom Date Range Inputs + Inline Validation */}
          {periodMode === "custom" && (
            <div className="space-y-2 border-t border-border/70 pt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:items-center">
                <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                  <label
                    htmlFor="analytics-from-date"
                    className="text-xs font-semibold text-muted"
                  >
                    From
                  </label>
                  <input
                    id="analytics-from-date"
                    type="date"
                    aria-label="From date"
                    value={customFrom}
                    max={customTo || undefined}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className={cn(
                      "h-10 rounded-xl border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none transition focus:bg-surface",
                      dateValidationError
                        ? "border-rose-500 focus:border-rose-500"
                        : "border-border focus:border-accent"
                    )}
                  />
                </div>
                <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                  <label
                    htmlFor="analytics-to-date"
                    className="text-xs font-semibold text-muted"
                  >
                    To
                  </label>
                  <input
                    id="analytics-to-date"
                    type="date"
                    aria-label="To date"
                    value={customTo}
                    min={customFrom || undefined}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className={cn(
                      "h-10 rounded-xl border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none transition focus:bg-surface",
                      dateValidationError
                        ? "border-rose-500 focus:border-rose-500"
                        : "border-border focus:border-accent"
                    )}
                  />
                </div>
                {!dateValidationError && (
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent lg:ml-auto">
                    <Calendar className="h-3.5 w-3.5" />
                    {activeRangeLabel} ({summary.daysInRange}{" "}
                    {summary.daysInRange === 1 ? "day" : "days"})
                  </span>
                )}
              </div>

              {dateValidationError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{dateValidationError}</span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Invalid Custom Range State */}
        {dateValidationError ? (
          <div className="mev-card rounded-3xl p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-500">
              <AlertCircle className="h-6 w-6" />
            </div>
            <p className="text-base font-bold text-foreground">
              Fix the custom date range to view analytics
            </p>
            <p className="mx-auto max-w-md text-xs text-muted">
              {dateValidationError}
            </p>
            <button
              type="button"
              onClick={() => handleModeChange("monthly")}
              className="mev-btn mt-1 inline-flex h-10 items-center justify-center rounded-full border border-border bg-surface px-5 text-xs font-bold text-foreground hover:bg-surface-muted"
            >
              Reset to Monthly
            </button>
          </div>
        ) : inRange.length === 0 ? (
          /* Helpful Empty State */
          <div className="mev-card rounded-3xl p-10 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
              <CalendarX2 className="h-7 w-7" />
            </div>
            <p className="text-base font-extrabold text-foreground">
              No transactions found for {activeRangeLabel}
            </p>
            <p className="mx-auto max-w-md text-xs text-muted leading-relaxed">
              Add an income, expense, or savings entry in this period, or choose
              a wider time filter to view spending charts and comparisons.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => openQuickAdd("expense")}
                className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                Add Entry
              </button>
              {periodMode !== "monthly" && (
                <button
                  type="button"
                  onClick={() => handleModeChange("monthly")}
                  className="mev-btn inline-flex h-10 items-center rounded-full border border-border bg-surface px-4 text-xs font-semibold text-foreground hover:bg-surface-muted"
                >
                  View Monthly
                </button>
              )}
              {allTransactions.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyCustomPreset("all")}
                  className="mev-btn inline-flex h-10 items-center rounded-full border border-border bg-surface px-4 text-xs font-semibold text-foreground hover:bg-surface-muted"
                >
                  View All Time
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Totals Row (consistent with Dashboard & Reports) */}
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">Total Income</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatINR(summary.totalIncome)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">{activeRangeLabel}</p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">Total Expenses</p>
                <p className="mt-1 text-2xl font-extrabold text-rose-500 tabular-nums">
                  {formatINR(summary.totalExpenses)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                  Avg {formatINR(summary.avgDailyExpense)}/day
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">Net Balance</p>
                <p className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                  {formatINR(summary.netBalance)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                  Surplus rate {summary.savingsRate}%
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">Recorded Savings</p>
                <p className="mt-1 text-2xl font-extrabold text-violet-600 dark:text-violet-400 tabular-nums">
                  {formatINR(summary.recordedSavings)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Separate from expenses
                </p>
              </div>
            </section>

            {/* Insights KPI Row */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">
                  Average Daily Expense
                </p>
                <p className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                  {formatINR(summary.avgDailyExpense)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Across {summary.daysInRange}{" "}
                  {summary.daysInRange === 1 ? "day" : "days"}
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">
                  Highest Category
                </p>
                <p className="mt-1 truncate text-xl font-extrabold text-foreground">
                  {summary.highestCategory?.name ?? "—"}
                </p>
                <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                  {summary.highestCategory
                    ? formatINR(summary.highestCategory.amount)
                    : "No expenses"}
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">
                  vs Previous Period
                </p>
                {summary.expenseChangePercent === null ? (
                  <>
                    <p className="mt-1 text-xl font-extrabold text-muted">—</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      No expenses in {summary.prevPeriodLabel}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="mt-1 flex items-center gap-1.5">
                      {summary.expenseChangePercent > 0 ? (
                        <TrendingUp className="h-5 w-5 text-rose-500" />
                      ) : (
                        <TrendingDown className="h-5 w-5 text-emerald-500" />
                      )}
                      <span
                        className={cn(
                          "text-2xl font-extrabold tabular-nums",
                          summary.expenseChangePercent > 0
                            ? "text-rose-500"
                            : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {summary.expenseChangePercent > 0 ? "+" : ""}
                        {summary.expenseChangePercent}%
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                      Prior ({summary.prevPeriodLabel}):{" "}
                      {formatINR(summary.prevPeriodExpense)}
                    </p>
                  </>
                )}
              </div>
            </section>

            {/* Daily / Weekly / Monthly Spending Chart */}
            <section className="mev-card mev-card-wide rounded-2xl p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    Spending Over Time
                  </h2>
                  <p className="text-xs text-muted">
                    Grouped expenses for {activeRangeLabel}
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-border bg-surface-muted p-0.5">
                  {(["daily", "weekly", "monthly"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      className={cn(
                        "rounded-lg px-3 py-1 text-xs font-semibold capitalize transition",
                        granularity === g
                          ? "bg-surface text-foreground shadow-xs"
                          : "text-muted hover:text-foreground"
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              {spendingSeries.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted">
                  No expenses recorded for this period.
                </p>
              ) : (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={spendingSeries}
                      margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="analyticsGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={theme.charts.balance}
                            stopOpacity={0.32}
                          />
                          <stop
                            offset="100%"
                            stopColor={theme.charts.balance}
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--border-soft)"
                      />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => formatCompactINR(v)}
                        tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                      />
                      <Tooltip
                        formatter={(value: number) => [formatINR(value), "Spent"]}
                        contentStyle={{
                          backgroundColor: "var(--bg-card)",
                          border: "1px solid var(--border-soft)",
                          borderRadius: "12px",
                          color: "var(--text-primary)",
                          fontSize: "12px",
                          fontWeight: 600,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="amount"
                        stroke={theme.charts.balance}
                        strokeWidth={3}
                        fill="url(#analyticsGrad)"
                        dot={{
                          r: 4,
                          fill: theme.charts.balance,
                          stroke: "var(--bg-card)",
                          strokeWidth: 2,
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Category Breakdown + Payment Method */}
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-6">
                <ExpenseBreakdownChart
                  data={breakdown}
                  emptyMessage="No expenses recorded for this period."
                />
              </div>

              <div className="mev-card mev-card-chart rounded-2xl p-5 xl:col-span-6">
                <div className="mb-4 flex items-center gap-2">
                  <CreditCard className="h-4.5 w-4.5 text-accent" />
                  <div>
                    <h2 className="text-base font-bold text-foreground">
                      Spending by Payment Method
                    </h2>
                    <p className="text-xs text-muted">
                      Breakdown across UPI, cards, cash &amp; transfers
                    </p>
                  </div>
                </div>
                {paymentMethods.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">
                    No expense entries in this period.
                  </p>
                ) : (
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={paymentMethods}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          horizontal={false}
                          stroke="var(--border-soft)"
                        />
                        <XAxis
                          type="number"
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => formatCompactINR(v)}
                          tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                        />
                        <YAxis
                          type="category"
                          dataKey="method"
                          axisLine={false}
                          tickLine={false}
                          width={96}
                          tick={{
                            fill: "var(--text-primary)",
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        />
                        <Tooltip
                          formatter={(value: number) => [
                            formatINR(value),
                            "Spent",
                          ]}
                          contentStyle={{
                            backgroundColor: "var(--bg-card)",
                            border: "1px solid var(--border-soft)",
                            borderRadius: "12px",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="amount" radius={[0, 8, 8, 0]} maxBarSize={26}>
                          {paymentMethods.map((item, idx) => (
                            <Cell
                              key={item.method}
                              fill={
                                theme.charts.series[
                                  idx % theme.charts.series.length
                                ]
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </section>

            {/* Period-Aware Income vs Expenses + Budget Progress */}
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="mev-card mev-card-chart rounded-2xl p-5 xl:col-span-6">
                <h2 className="text-base font-bold text-foreground">
                  {comparison.title}
                </h2>
                <p className="mb-3 text-xs text-muted">{comparison.subtitle}</p>
                {comparison.points.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">
                    No income or expense entries to compare.
                  </p>
                ) : (
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={comparison.points}
                        margin={{ top: 8, right: 6, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="var(--border-soft)"
                        />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => formatCompactINR(v)}
                          tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                        />
                        <Tooltip
                          formatter={(value: number, name: string) => [
                            formatINR(value),
                            name === "income" ? "Income" : "Expenses",
                          ]}
                          contentStyle={{
                            backgroundColor: "var(--bg-card)",
                            border: "1px solid var(--border-soft)",
                            borderRadius: "12px",
                            fontSize: "12px",
                          }}
                        />
                        <Bar
                          dataKey="income"
                          fill={theme.charts.income}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={24}
                        />
                        <Bar
                          dataKey="expenses"
                          fill={theme.charts.expense}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={24}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="xl:col-span-6">
                <BudgetProgressCard budgets={selectedMonthBudgets} />
              </div>
            </section>

            {/* Factual Observations */}
            {observations.length > 0 && (
              <section className="mev-card mev-card-wide rounded-2xl p-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <Lightbulb className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-foreground">
                      Factual Observations
                    </h2>
                    <p className="text-xs text-muted">
                      Calculated directly from your recorded transactions
                    </p>
                  </div>
                </div>
                <ul className="space-y-2">
                  {observations.map((obs) => (
                    <li
                      key={obs}
                      className="rounded-xl border border-border/70 bg-surface-muted/50 px-4 py-2.5 text-sm text-foreground"
                    >
                      {obs}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

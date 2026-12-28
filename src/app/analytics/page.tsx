"use client";

import { useEffect, useMemo, useState } from "react";
import { endOfMonth, format, parseISO, startOfMonth, subMonths } from "date-fns";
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
  Calendar,
  CreditCard,
  Lightbulb,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { useTheme } from "@/components/themes/theme-provider";
import { ExpenseBreakdownChart } from "@/components/charts/expense-breakdown-chart";
import { BudgetProgressCard } from "@/components/dashboard/budget-progress-card";
import {
  buildSpendingSeries,
  computeAnalyticsSummary,
  computePaymentMethodBreakdown,
  filterTransactionsByRange,
  generateFactualObservations,
  type SpendingGranularity,
} from "@/lib/calculations/analytics";
import {
  buildMonthlyComparison,
  calculateExpenseBreakdown,
} from "@/lib/calculations/dashboard";
import { formatCompactINR, formatINR } from "@/lib/formatting/currency";
import { cn } from "@/lib/utils";

export default function AnalyticsPage() {
  const { allTransactions, activeMonthKey, budgetsForMonth } =
    useDashboardState();
  const { theme } = useTheme();

  const [fromDate, setFromDate] = useState("2024-10-01");
  const [toDate, setToDate] = useState("2024-10-31");
  const [granularity, setGranularity] = useState<SpendingGranularity>("daily");

  // Sync default range to active month
  useEffect(() => {
    try {
      const dt = parseISO(`${activeMonthKey}-01`);
      setFromDate(format(startOfMonth(dt), "yyyy-MM-dd"));
      setToDate(format(endOfMonth(dt), "yyyy-MM-dd"));
    } catch {
      // keep existing
    }
  }, [activeMonthKey]);

  const applyPreset = (preset: "month" | "last-month" | "3m" | "6m" | "all") => {
    const anchor = parseISO(`${activeMonthKey}-01`);
    if (preset === "month") {
      setFromDate(format(startOfMonth(anchor), "yyyy-MM-dd"));
      setToDate(format(endOfMonth(anchor), "yyyy-MM-dd"));
    } else if (preset === "last-month") {
      const prev = subMonths(anchor, 1);
      setFromDate(format(startOfMonth(prev), "yyyy-MM-dd"));
      setToDate(format(endOfMonth(prev), "yyyy-MM-dd"));
    } else if (preset === "3m") {
      setFromDate(format(startOfMonth(subMonths(anchor, 2)), "yyyy-MM-dd"));
      setToDate(format(endOfMonth(anchor), "yyyy-MM-dd"));
    } else if (preset === "6m") {
      setFromDate(format(startOfMonth(subMonths(anchor, 5)), "yyyy-MM-dd"));
      setToDate(format(endOfMonth(anchor), "yyyy-MM-dd"));
    } else {
      const dates = allTransactions.map((t) => t.date).sort();
      setFromDate(dates[0] ?? format(startOfMonth(anchor), "yyyy-MM-dd"));
      setToDate(
        dates[dates.length - 1] ?? format(endOfMonth(anchor), "yyyy-MM-dd")
      );
    }
  };

  const inRange = useMemo(
    () => filterTransactionsByRange(allTransactions, fromDate, toDate),
    [allTransactions, fromDate, toDate]
  );

  const summary = useMemo(
    () => computeAnalyticsSummary(allTransactions, fromDate, toDate),
    [allTransactions, fromDate, toDate]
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

  const monthlyComparison = useMemo(
    () => buildMonthlyComparison(allTransactions, activeMonthKey, 6),
    [allTransactions, activeMonthKey]
  );

  const observations = useMemo(
    () =>
      generateFactualObservations(inRange, allTransactions, fromDate, toDate),
    [inRange, allTransactions, fromDate, toDate]
  );

  return (
    <AppShell
      title="Analytics"
      subtitle="Spending breakdowns, comparisons & factual trends"
    >
      <div className="space-y-5">
        {/* Date Range Bar */}
        <section className="mev-card mev-card-wide rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Calendar className="h-4 w-4 text-accent" />
                Range
              </span>
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
              />
              <span className="text-xs text-muted">to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["month", "This Month"],
                  ["last-month", "Last Month"],
                  ["3m", "3 Months"],
                  ["6m", "6 Months"],
                  ["all", "All"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(key)}
                  className="mev-btn rounded-full border border-border bg-surface-muted px-3 py-1 text-[11px] font-semibold text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {inRange.length === 0 ? (
          <div className="mev-card rounded-3xl p-12 text-center space-y-2">
            <p className="text-base font-bold text-foreground">
              Insufficient data for this date range
            </p>
            <p className="text-xs text-muted">
              Select a wider range or add transactions to generate spending
              charts and observations.
            </p>
          </div>
        ) : (
          <>
            {/* KPI Row */}
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">
                  Average Daily Expense
                </p>
                <p className="mt-1 text-2xl font-extrabold text-foreground tabular-nums">
                  {formatINR(summary.avgDailyExpense)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Across {summary.daysInRange} days
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">
                  Recorded Savings
                </p>
                <p className="mt-1 text-2xl font-extrabold text-violet-600 dark:text-violet-400 tabular-nums">
                  {formatINR(summary.recordedSavings)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Separate from expenses
                </p>
              </div>
              <div className="mev-card mev-card-interactive rounded-2xl p-4">
                <p className="text-xs font-medium text-muted">Surplus Rate</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {summary.savingsRate}%
                </p>
                <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                  Net {formatINR(summary.netBalance)}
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
                      No prior data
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
                      Prior: {formatINR(summary.prevPeriodExpense)}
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
                    Toggle between daily, weekly, and monthly totals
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
            </section>

            {/* Category Breakdown + Payment Method */}
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-6">
                <ExpenseBreakdownChart data={breakdown} />
              </div>

              <div className="mev-card mev-card-chart rounded-2xl p-5 xl:col-span-6">
                <div className="mb-4 flex items-center gap-2">
                  <CreditCard className="h-4.5 w-4.5 text-accent" />
                  <div>
                    <h2 className="text-base font-bold text-foreground">
                      Spending by Payment Method
                    </h2>
                    <p className="text-xs text-muted">
                      Breakdown across UPI, cards, cash & transfers
                    </p>
                  </div>
                </div>
                {paymentMethods.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">
                    No expense entries in this range.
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

            {/* 6-Month Income vs Expenses + Budget Progress */}
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="mev-card mev-card-chart rounded-2xl p-5 xl:col-span-6">
                <h2 className="text-base font-bold text-foreground">
                  Income vs Expenses (6 Months)
                </h2>
                <p className="mb-3 text-xs text-muted">
                  Monthly cashflow trajectory
                </p>
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monthlyComparison}
                      margin={{ top: 8, right: 6, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--border-soft)"
                      />
                      <XAxis
                        dataKey="month"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "var(--text-muted)", fontSize: 12 }}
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
              </div>

              <div className="xl:col-span-6">
                <BudgetProgressCard budgets={budgetsForMonth} />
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

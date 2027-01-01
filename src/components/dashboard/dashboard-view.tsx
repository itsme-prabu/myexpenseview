"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { useTheme } from "@/components/themes/theme-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useSocialFinance } from "@/components/social/social-provider";
import { SummaryCards } from "@/components/dashboard/summary-cards";
import { ChartSkeleton } from "@/components/charts/chart-skeleton";
import { BudgetProgressCard } from "@/components/dashboard/budget-progress-card";
import { TopCategoriesCard } from "@/components/dashboard/top-categories-card";
import { SharedAndLoanSummaries } from "@/components/dashboard/shared-loan-summaries";
import { RecentTransactionsCard } from "@/components/dashboard/recent-transactions-card";
import {
  calculateDashboardSummary,
  calculateExpenseBreakdown,
} from "@/lib/calculations/dashboard";

const ExpenseBreakdownChart = dynamic(
  () =>
    import("@/components/charts/expense-breakdown-chart").then(
      (m) => m.ExpenseBreakdownChart
    ),
  { ssr: false, loading: () => <ChartSkeleton height={220} title="Expense Breakdown" /> }
);

const IncomeVsExpensesChart = dynamic(
  () =>
    import("@/components/charts/income-vs-expenses-chart").then(
      (m) => m.IncomeVsExpensesChart
    ),
  { ssr: false, loading: () => <ChartSkeleton height={220} title="Income vs Expenses" /> }
);

const SpendingTrendChart = dynamic(
  () =>
    import("@/components/charts/spending-trend-chart").then(
      (m) => m.SpendingTrendChart
    ),
  { ssr: false, loading: () => <ChartSkeleton height={215} title="Spending Trend" /> }
);

function getTimeBasedGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

export function DashboardView() {
  const { activeDataset } = useDashboardState();
  const { theme } = useTheme();
  const { user, profile, loading, configured } = useAuth();
  const { sharedSummary, loanSummary } = useSocialFinance();

  const metadataDisplayName =
    typeof user?.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "";
  const greetingName =
    profile?.display_name?.trim() ||
    metadataDisplayName ||
    user?.email?.split("@")[0] ||
    "Preview";
  // Render a timezone-neutral greeting during SSR/hydration, then upgrade to
  // the user's local time-based greeting after mount (and keep it updated).
  const [greetingPhrase, setGreetingPhrase] = useState("Welcome Back");

  useEffect(() => {
    const updateGreeting = () => setGreetingPhrase(getTimeBasedGreeting());
    updateGreeting();
    const timer = window.setInterval(updateGreeting, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const summary = useMemo(
    () =>
      calculateDashboardSummary(
        activeDataset.transactions,
        activeDataset.overallBudgetLimit
      ),
    [activeDataset.transactions, activeDataset.overallBudgetLimit]
  );

  const breakdown = useMemo(
    () =>
      calculateExpenseBreakdown(
        activeDataset.transactions,
        theme.charts.series
      ),
    [activeDataset.transactions, theme.charts.series]
  );

  return (
    <AppShell
      title="Dashboard"
      subtitle={`${activeDataset.label} financial overview`}
    >
      <div className="space-y-6">
        {/* Stylish Theme-Aware Greeting Hero */}
        <section className="animate-fade-up flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <h2 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl lg:text-[2.15rem] lg:leading-tight">
              {greetingPhrase},{" "}
              <span
                className="bg-clip-text text-transparent"
                style={{
                  backgroundImage: `linear-gradient(90deg, ${theme.preview.accent}, ${theme.preview.cta})`,
                }}
              >
                {greetingName}
              </span>
            </h2>
            <p className="text-xs font-medium text-muted sm:text-sm">
              Here&apos;s your financial snapshot for{" "}
              <span className="font-semibold text-foreground">
                {activeDataset.label}
              </span>
              .
            </p>
          </div>

          {!loading && !user && (
            <Link
              href="/login"
              className="mev-btn inline-flex w-fit items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-3.5 py-1.5 text-xs font-bold text-accent hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {configured ? "Sign in to sync" : "Demo Preview Mode"}
            </Link>
          )}
        </section>

        {/* 5 Summary KPI Cards */}
        <SummaryCards metrics={summary} />

        {/* Row 2: Expense Breakdown Donut + Income vs Expenses Bar */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-5">
            <ExpenseBreakdownChart data={breakdown} />
          </div>
          <div className="xl:col-span-7">
            <IncomeVsExpensesChart data={activeDataset.monthlyComparison} />
          </div>
        </section>

        {/* Row 3: Spending Trend + Budget vs Actual */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-6">
            <SpendingTrendChart data={activeDataset.spendingTrend} />
          </div>
          <div className="xl:col-span-6">
            <BudgetProgressCard budgets={activeDataset.budgets} />
          </div>
        </section>

        {/* Row 4: Top Spending Categories + Shared & Loan Summaries */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-4">
            <TopCategoriesCard categories={breakdown} />
          </div>
          <div className="xl:col-span-8">
            <SharedAndLoanSummaries
              shared={sharedSummary}
              loans={loanSummary}
            />
          </div>
        </section>

        {/* Row 5: Recent Transactions */}
        <RecentTransactionsCard transactions={activeDataset.transactions} />
      </div>
    </AppShell>
  );
}

"use client";

import {
  ArrowDown,
  ArrowUp,
  PiggyBank,
  Target,
  Wallet,
} from "lucide-react";
import { formatINR } from "@/lib/formatting/currency";
import type { DashboardSummaryMetrics } from "@/lib/calculations/dashboard";
import { cn } from "@/lib/utils";

export function SummaryCards({ metrics }: { metrics: DashboardSummaryMetrics }) {
  const cards = [
    {
      label: "Total Income",
      value: formatINR(metrics.totalIncome),
      sub: "This month",
      icon: ArrowUp,
      iconBg: "bg-emerald-500/15",
      iconColor: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Total Expenses",
      value: formatINR(metrics.totalExpenses),
      sub: `${metrics.budgetUsedPercent}% of budget`,
      icon: ArrowDown,
      iconBg: "bg-rose-500/15",
      iconColor: "text-rose-500 dark:text-rose-400",
    },
    {
      label: "Current Balance",
      value: formatINR(metrics.currentBalance),
      sub: "Income − Expenses",
      icon: Wallet,
      iconBg: "bg-blue-500/15",
      iconColor: "text-blue-600 dark:text-blue-400",
    },
    {
      label: "Savings (Recorded)",
      value: formatINR(metrics.recordedSavings),
      sub: `${metrics.savingsRate}% surplus rate`,
      icon: PiggyBank,
      iconBg: "bg-violet-500/15",
      iconColor: "text-violet-600 dark:text-violet-400",
      badge: `${metrics.savingsRate}%`,
    },
    {
      label: "Budget Remaining",
      value: formatINR(metrics.budgetRemaining),
      sub: `of ${formatINR(metrics.overallBudgetLimit)} plan`,
      icon: Target,
      iconBg: "bg-amber-500/15",
      iconColor:
        metrics.budgetRemaining < 0
          ? "text-rose-600 dark:text-rose-400"
          : "text-amber-600 dark:text-amber-400",
      negative: metrics.budgetRemaining < 0,
    },
  ];

  return (
    <section
      aria-label="Monthly summary"
      className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 xl:grid-cols-5"
    >
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            style={{ animationDelay: `${idx * 45}ms` }}
            className={cn(
              "mev-card mev-card-interactive animate-fade-up flex items-center gap-3.5 rounded-2xl p-4 sm:p-4.5",
              idx === 4 && "col-span-2 md:col-span-1"
            )}
          >
            <div
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-full",
                card.iconBg
              )}
            >
              <Icon className={cn("h-5 w-5 stroke-[2.25]", card.iconColor)} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p className="truncate text-xs font-medium text-muted">
                  {card.label}
                </p>
                {card.badge && (
                  <span className="hidden rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300 2xl:inline">
                    {card.badge}
                  </span>
                )}
              </div>
              <p
                className={cn(
                  "mt-0.5 truncate text-xl font-extrabold tracking-tight text-foreground tabular-nums sm:text-[22px]",
                  card.negative && "text-rose-500"
                )}
              >
                {card.value}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-muted">
                {card.sub}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}

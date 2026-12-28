"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { evaluateBudgetStatus } from "@/lib/calculations/dashboard";
import { formatINR } from "@/lib/formatting/currency";
import type { BudgetItem } from "@/types/finance";
import { cn } from "@/lib/utils";

export function BudgetProgressCard({ budgets }: { budgets: BudgetItem[] }) {
  return (
    <div className="mev-card mev-card-chart animate-fade-up flex h-full flex-col rounded-2xl p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Budget vs Actual
          </h2>
          <p className="text-xs text-muted">
            Warning triggers at 80% utilization
          </p>
        </div>
        <Link
          href="/budgets"
          className="mev-btn text-xs font-semibold text-accent hover:underline"
        >
          Manage
        </Link>
      </div>

      {budgets.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center text-sm text-muted">
          <p>No category budgets set for this month yet.</p>
          <Link
            href="/budgets"
            className="mt-2 text-xs font-bold text-accent hover:underline"
          >
            Set your first budget
          </Link>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-4">
        {budgets.map((budget) => {
          const { percentage, remaining, status } = evaluateBudgetStatus(budget);
          const barWidth = Math.min(100, Math.max(2, percentage));

          const barColor =
            status === "over"
              ? "bg-rose-500"
              : status === "warning"
                ? "bg-amber-500"
                : "bg-emerald-500";

          const badgeColor =
            status === "over"
              ? "text-rose-500 bg-rose-500/10"
              : status === "warning"
                ? "text-amber-600 dark:text-amber-400 bg-amber-500/10"
                : "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10";

          return (
            <div key={budget.id} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-[13px]">
                <span className="truncate font-semibold text-foreground">
                  {budget.categoryName}:{" "}
                  <span className="font-bold tabular-nums">
                    {formatINR(budget.spentAmount)}
                  </span>{" "}
                  <span className="font-normal text-muted tabular-nums">
                    / {formatINR(budget.limitAmount)}
                  </span>
                </span>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                    badgeColor
                  )}
                >
                  {status === "over" ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : status === "safe" ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : null}
                  {percentage}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    barColor
                  )}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              <p className="text-[11px] text-muted tabular-nums">
                {remaining >= 0
                  ? `${formatINR(remaining)} remaining`
                  : `${formatINR(Math.abs(remaining))} over budget`}
              </p>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

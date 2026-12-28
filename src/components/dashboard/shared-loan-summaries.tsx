"use client";

import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  HandCoins,
  UsersRound,
} from "lucide-react";
import {
  calculateLoanTotals,
  calculateSharedNet,
} from "@/lib/calculations/dashboard";
import { formatINR } from "@/lib/formatting/currency";
import type {
  LoanSummaryData,
  SharedExpenseSummaryData,
} from "@/types/finance";
import { cn } from "@/lib/utils";

export function SharedAndLoanSummaries({
  shared,
  loans,
}: {
  shared: SharedExpenseSummaryData;
  loans: LoanSummaryData;
}) {
  const netShared = calculateSharedNet(shared);
  const { lentRemaining, borrowedRemaining } = calculateLoanTotals(loans);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Shared Expense Summary */}
      <div className="mev-card mev-card-chart animate-fade-up flex flex-col rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
              <UsersRound className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Shared Expense Summary
              </h2>
              <p className="text-xs text-muted">
                {shared.activeBills} active split bills
              </p>
            </div>
          </div>
          <Link
            href="/shared-expenses"
            className="mev-btn text-xs font-semibold text-accent hover:underline"
          >
            Settle Up
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-emerald-500/10 p-3">
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              Owed to You
            </p>
            <p className="mt-0.5 text-base font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums sm:text-lg">
              {formatINR(shared.youAreOwed)}
            </p>
          </div>
          <div className="rounded-xl bg-rose-500/10 p-3">
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-300">
              You Owe
            </p>
            <p className="mt-0.5 text-base font-extrabold text-rose-600 dark:text-rose-300 tabular-nums sm:text-lg">
              {formatINR(shared.youOwe)}
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted p-3">
            <p className="text-[11px] font-medium text-muted">Net Balance</p>
            <p
              className={cn(
                "mt-0.5 text-base font-extrabold tabular-nums sm:text-lg",
                netShared >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
              )}
            >
              {netShared >= 0 ? "+" : "-"}
              {formatINR(Math.abs(netShared))}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {shared.items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-muted/50 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
                  {item.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {item.name}{" "}
                    <span className="font-normal text-muted">
                      {item.handle ?? "• Contact"}
                    </span>
                  </p>
                  <p className="truncate text-[11px] text-muted">{item.title}</p>
                </div>
              </div>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-0.5 text-xs font-bold tabular-nums",
                  item.direction === "owed_to_you"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-500"
                )}
              >
                {item.direction === "owed_to_you" ? (
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                ) : (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                )}
                {formatINR(item.amount)}
              </span>
            </div>
          ))}
        </div>

        {shared.pendingConfirmations > 0 && (
          <div className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            <Clock className="h-3 w-3" />
            {shared.pendingConfirmations} payment awaiting confirmation
          </div>
        )}
      </div>

      {/* Loan Summary */}
      <div className="mev-card mev-card-chart animate-fade-up flex flex-col rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
              <HandCoins className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Loan Summary
              </h2>
              <p className="text-xs text-muted">
                Tracked separately from income & expenses
              </p>
            </div>
          </div>
          <Link
            href="/loans"
            className="mev-btn text-xs font-semibold text-accent hover:underline"
          >
            View All
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-surface-muted p-3">
            <p className="text-[11px] font-medium text-muted">
              Money Lent (Receivable)
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-foreground tabular-nums">
              {formatINR(lentRemaining)}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatINR(loans.lentRepaid)} repaid of {formatINR(loans.totalLent)}
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted p-3">
            <p className="text-[11px] font-medium text-muted">
              Money Borrowed (Payable)
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-foreground tabular-nums">
              {formatINR(borrowedRemaining)}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
              {formatINR(loans.borrowedRepaid)} repaid of{" "}
              {formatINR(loans.totalBorrowed)}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {loans.recentLoans.map((loan) => {
            const remaining = Math.max(0, loan.principal - loan.repaid);
            const pct =
              loan.principal > 0
                ? Math.round((loan.repaid / loan.principal) * 100)
                : 0;
            return (
              <div
                key={loan.id}
                className="rounded-xl border border-border/70 bg-surface-muted/50 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                        loan.type === "lent"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      )}
                    >
                      {loan.type === "lent" ? "Lent" : "Borrowed"}
                    </span>
                    <span className="text-xs font-bold text-foreground">
                      {loan.contactName}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    Rem. {formatINR(remaining)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border/60">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        loan.type === "lent" ? "bg-emerald-500" : "bg-amber-500"
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-muted tabular-nums">
                    {pct}% repaid
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

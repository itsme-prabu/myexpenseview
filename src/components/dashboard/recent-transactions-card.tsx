"use client";

import { useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import * as Dialog from "@radix-ui/react-dialog";
import { Pencil, Repeat, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { CategoryIcon } from "@/components/ui/category-icon";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { formatINR, formatSignedINR } from "@/lib/formatting/currency";
import type { TransactionRecord } from "@/types/finance";
import { cn } from "@/lib/utils";

function formatDisplayDate(iso: string): string {
  try {
    return format(parseISO(iso), "MMM dd, yyyy");
  } catch {
    return iso;
  }
}

export function RecentTransactionsCard({
  transactions,
}: {
  transactions: TransactionRecord[];
}) {
  const { openEditTransaction, deleteTransaction } = useDashboardState();
  const [confirmTarget, setConfirmTarget] = useState<TransactionRecord | null>(
    null
  );

  const sorted = [...transactions]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 7);

  const handleConfirmDelete = () => {
    if (!confirmTarget) return;
    const label = confirmTarget.description || confirmTarget.categoryName;
    deleteTransaction(confirmTarget.id);
    toast.success(`Deleted "${label}"`);
    setConfirmTarget(null);
  };

  return (
    <section className="mev-card mev-card-wide animate-fade-up rounded-2xl p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Recent Transactions
          </h2>
          <p className="text-xs text-muted">
            Latest income & expenses recorded this month
          </p>
        </div>
        <Link
          href="/transactions"
          className="mev-btn text-xs font-semibold text-accent hover:underline"
        >
          View All
        </Link>
      </div>

      {sorted.length === 0 ? (
        <div className="py-10 text-center text-sm text-muted">
          No transactions yet. Tap <span className="font-semibold text-foreground">+ Add Entry</span> to add your first one.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted">
                  <th className="pb-3 pl-1">Category</th>
                  <th className="pb-3">Description</th>
                  <th className="pb-3">Date</th>
                  <th className="pb-3">Method</th>
                  <th className="pb-3 text-right">Amount</th>
                  <th className="pb-3 text-center">Status</th>
                  <th className="pb-3 pr-1 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {sorted.map((tx) => (
                  <tr
                    key={tx.id}
                    className="group transition hover:bg-surface-muted/60"
                  >
                    <td className="py-3 pl-1">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-xs"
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
                    <td className="py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium text-foreground">
                          {tx.description || tx.categoryName}
                        </span>
                        {tx.isRecurring && (
                          <span
                            title="Recurring"
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-soft text-accent"
                          >
                            <Repeat className="h-3 w-3" />
                          </span>
                        )}
                        {tx.isShared && (
                          <span
                            title="Shared expense"
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400"
                          >
                            <Users className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 text-xs font-medium text-muted whitespace-nowrap">
                      {formatDisplayDate(tx.date)}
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
                            : "text-foreground"
                      )}
                    >
                      {formatSignedINR(tx.amount, tx.type)}
                    </td>
                    <td className="py-3 text-center">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          tx.type === "income"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : tx.type === "savings"
                              ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                              : "bg-teal-500/12 text-teal-700 dark:text-teal-300"
                        )}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 pr-1 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditTransaction(tx)}
                          aria-label={`Edit ${tx.description || tx.categoryName}`}
                          className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmTarget(tx)}
                          aria-label={`Delete ${tx.description || tx.categoryName}`}
                          className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-rose-500/15 hover:text-rose-500"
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

          {/* Mobile Readable Cards */}
          <div className="space-y-2.5 md:hidden">
            {sorted.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface-muted/45 p-3"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-xs"
                  style={{ backgroundColor: tx.categoryColor }}
                >
                  <CategoryIcon name={tx.categoryIcon} className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {tx.description || tx.categoryName}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {tx.categoryName} • {formatDisplayDate(tx.date)} •{" "}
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
                      aria-label="Edit transaction"
                      className="rounded-md p-1 text-muted hover:bg-accent-soft hover:text-accent"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTarget(tx)}
                      aria-label="Delete transaction"
                      className="rounded-md p-1 text-muted hover:bg-rose-500/15 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog.Root
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <Dialog.Title className="text-base font-bold text-foreground">
              Delete transaction?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-muted">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-foreground">
                {confirmTarget
                  ? confirmTarget.description || confirmTarget.categoryName
                  : ""}
              </span>{" "}
              ({confirmTarget ? formatINR(confirmTarget.amount) : ""})? Your
              dashboard totals will update immediately.
            </Dialog.Description>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="mev-btn h-10 rounded-xl border border-border px-4 text-sm font-semibold text-muted hover:bg-surface-muted hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="mev-btn h-10 rounded-xl bg-rose-500 px-4 text-sm font-semibold text-white hover:bg-rose-600"
              >
                Delete
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

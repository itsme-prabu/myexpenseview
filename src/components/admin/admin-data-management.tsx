"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { format, startOfMonth } from "date-fns";
import {
  AlertTriangle,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  AdminDataPreviewResponse,
  AdminUserRow,
} from "@/components/admin/admin-types";
import { useTheme } from "@/components/themes/theme-provider";
import { buildReportCsv, triggerCsvDownload } from "@/lib/exports/csv";
import {
  downloadExcelInBrowser,
  generateReportExcel,
} from "@/lib/exports/excel";
import { formatINR, formatSignedINR } from "@/lib/formatting/currency";
import { cn } from "@/lib/utils";

export function AdminDataManagement({
  users,
  onDataChanged,
}: {
  users: AdminUserRow[];
  onDataChanged: () => Promise<void>;
}) {
  const { theme } = useTheme();
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [userSearch, setUserSearch] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>(() =>
    format(startOfMonth(new Date()), "yyyy-MM-dd")
  );
  const [toDate, setToDate] = useState<string>(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AdminDataPreviewResponse | null>(null);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);

  // 3-step permanent deletion wizard state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<1 | 2 | 3>(1);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.username ?? "").toLowerCase().includes(q)
    );
  });

  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null;
  const requiredPhrase = preview
    ? `DELETE ${preview.recordCount} RECORDS`
    : "";

  const handlePreview = async () => {
    if (!selectedUserId) {
      setPreviewError("Please select a user first.");
      return;
    }
    if (!fromDate || !toDate || fromDate > toDate) {
      setPreviewError("Choose a valid date range (From <= To).");
      return;
    }

    setPreviewError(null);
    setLoadingPreview(true);
    try {
      const res = await fetch("/api/admin/data/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId,
          fromDate,
          toDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPreviewError(data.error ?? "Could not load matching transactions.");
        setPreview(null);
        return;
      }
      setPreview(data as AdminDataPreviewResponse);
    } catch {
      setPreviewError("Network error while previewing user records.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleExportCsv = () => {
    if (!preview || preview.transactions.length === 0) return;
    setExporting("csv");
    try {
      const label =
        preview.user?.display_name || preview.user?.email || "User";
      const csv = buildReportCsv({
        title: `Admin Export — ${label}`,
        fromDate: preview.fromDate,
        toDate: preview.toDate,
        includeSummary: true,
        includeCategories: false,
        includeTransactions: true,
        includeBudgets: false,
        includeShared: false,
        includeLoans: false,
        totalIncome: preview.totals.income,
        totalExpenses: preview.totals.expenses,
        recordedSavings: preview.totals.savings,
        netBalance: preview.totals.netBalance,
        savingsRate:
          preview.totals.income > 0
            ? Math.round(
                (preview.totals.netBalance / preview.totals.income) * 100
              )
            : 0,
        categories: [],
        transactions: preview.transactions,
        budgets: [],
        shared: {
          youOwe: 0,
          youAreOwed: 0,
          pendingConfirmations: 0,
          activeBills: 0,
          items: [],
        },
        loans: {
          totalLent: 0,
          totalBorrowed: 0,
          lentRepaid: 0,
          borrowedRepaid: 0,
          activeLoans: 0,
          recentLoans: [],
        },
      });
      const safeName = (preview.user?.username || "user").replace(
        /[^a-zA-Z0-9_-]/g,
        ""
      );
      triggerCsvDownload(
        `admin-export-${safeName}-${preview.fromDate}-to-${preview.toDate}.csv`,
        csv
      );
      toast.success("CSV exported.");
    } finally {
      setExporting(null);
    }
  };

  const handleExportExcel = async () => {
    if (!preview || preview.transactions.length === 0) return;
    setExporting("xlsx");
    try {
      const label =
        preview.user?.display_name || preview.user?.email || "User";
      const result = await generateReportExcel({
        title: `Admin Export — ${label}`,
        fromDate: preview.fromDate,
        toDate: preview.toDate,
        generatedLabel: format(new Date(), "MMM dd, yyyy"),
        accentHex: theme.preview.accent,
        sidebarHex: theme.preview.sidebar,
        includeSummary: true,
        includeCategories: false,
        includeTransactions: true,
        includeBudgets: false,
        includeShared: false,
        includeLoans: false,
        totalIncome: preview.totals.income,
        totalExpenses: preview.totals.expenses,
        recordedSavings: preview.totals.savings,
        netBalance: preview.totals.netBalance,
        savingsRate:
          preview.totals.income > 0
            ? Math.round(
                (preview.totals.netBalance / preview.totals.income) * 100
              )
            : 0,
        categories: [],
        transactions: preview.transactions,
        budgets: [],
        shared: {
          youOwe: 0,
          youAreOwed: 0,
          pendingConfirmations: 0,
          activeBills: 0,
          items: [],
        },
        loans: {
          totalLent: 0,
          totalBorrowed: 0,
          lentRepaid: 0,
          borrowedRepaid: 0,
          activeLoans: 0,
          recentLoans: [],
        },
      });
      downloadExcelInBrowser(result.blob, result.filename);
      toast.success("Excel workbook exported.");
    } catch {
      toast.error("Could not generate Excel file.");
    } finally {
      setExporting(null);
    }
  };

  const openDeleteWizard = () => {
    setDeleteStep(1);
    setAcknowledged(false);
    setConfirmPhrase("");
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!preview) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await fetch("/api/admin/data/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId,
          fromDate: preview.fromDate,
          toDate: preview.toDate,
          acknowledgedPermanent: acknowledged,
          confirmationPhrase: confirmPhrase,
          expectedCount: preview.recordCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error ?? "Deletion failed.");
        return;
      }

      toast.success(data.message ?? "Selected transactions permanently deleted.");
      setDeleteOpen(false);
      await handlePreview();
      await onDataChanged();
    } catch {
      setDeleteError("Network error while deleting transactions.");
    } finally {
      setDeleting(false);
    }
  };

  const hasLinkedRecords =
    preview &&
    (preview.linkedSummary.txLinkedToSharedCount > 0 ||
      preview.linkedSummary.sharedExpenseParticipationsCount > 0 ||
      preview.linkedSummary.settlementsCount > 0 ||
      preview.linkedSummary.loansCount > 0 ||
      preview.linkedSummary.budgetsCount > 0);

  return (
    <div className="space-y-5">
      {/* Selection Card */}
      <section className="mev-card mev-card-wide rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Database className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-foreground">
              User Data Export &amp; Management
            </h2>
            <p className="text-xs text-muted">
              Select a user and date range to preview, export CSV/Excel, or
              permanently delete matching transaction records with 3-step
              confirmation.
            </p>
          </div>
        </div>

        {previewError && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
            {previewError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5 space-y-2">
            <label className="block text-xs font-semibold text-foreground">
              Select User
            </label>
            <input
              type="text"
              placeholder="Filter users by name or email..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs text-foreground outline-none focus:border-accent"
            />
            <select
              value={selectedUserId}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                setPreview(null);
              }}
              className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent focus:bg-surface"
            >
              <option value="">Choose a user account...</option>
              {filteredUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName} — {u.email} ({u.accountStatus})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none focus:border-accent focus:bg-surface"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-foreground">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none focus:border-accent focus:bg-surface"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              onClick={() => void handlePreview()}
              disabled={loadingPreview || !selectedUserId}
              className="mev-cta inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold disabled:opacity-60"
            >
              {loadingPreview ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Preview Records
            </button>
          </div>
        </div>
      </section>

      {/* Preview Results */}
      {preview && (
        <div className="space-y-4">
          {/* Summary + Actions */}
          <section className="mev-card mev-card-wide rounded-3xl p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-foreground">
                  {preview.user?.display_name || selectedUser?.displayName} (
                  {preview.user?.email || selectedUser?.email})
                </h3>
                <p className="text-xs text-muted">
                  Date range:{" "}
                  <span className="font-semibold text-foreground">
                    {preview.fromDate}
                  </span>{" "}
                  to{" "}
                  <span className="font-semibold text-foreground">
                    {preview.toDate}
                  </span>{" "}
                  •{" "}
                  <span className="font-bold text-accent">
                    {preview.recordCount} matching transaction
                    {preview.recordCount === 1 ? "" : "s"}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={preview.recordCount === 0 || exporting !== null}
                  onClick={handleExportCsv}
                  className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-muted px-4 text-xs font-bold text-foreground hover:border-accent/40 hover:text-accent disabled:opacity-50"
                >
                  {exporting === "csv" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Export CSV
                </button>
                <button
                  type="button"
                  disabled={preview.recordCount === 0 || exporting !== null}
                  onClick={() => void handleExportExcel()}
                  className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-muted px-4 text-xs font-bold text-foreground hover:border-accent/40 hover:text-accent disabled:opacity-50"
                >
                  {exporting === "xlsx" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  )}
                  Export Excel
                </button>
                <button
                  type="button"
                  disabled={preview.recordCount === 0}
                  onClick={openDeleteWizard}
                  className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-bold text-rose-600 hover:bg-rose-500 hover:text-white disabled:opacity-45 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Permanently
                </button>
              </div>
            </div>

            {/* Totals grid */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-border bg-surface-muted/60 p-3">
                <p className="text-[11px] font-medium text-muted">Records</p>
                <p className="mt-1 text-lg font-extrabold text-foreground tabular-nums">
                  {preview.recordCount}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-muted/60 p-3">
                <p className="text-[11px] font-medium text-muted">Income</p>
                <p className="mt-1 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatINR(preview.totals.income, true)}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-muted/60 p-3">
                <p className="text-[11px] font-medium text-muted">Expenses</p>
                <p className="mt-1 text-lg font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatINR(preview.totals.expenses, true)}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-muted/60 p-3">
                <p className="text-[11px] font-medium text-muted">Savings</p>
                <p className="mt-1 text-lg font-extrabold text-violet-600 dark:text-violet-400 tabular-nums">
                  {formatINR(preview.totals.savings, true)}
                </p>
              </div>
            </div>

            {/* Linked records panel */}
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs">
              <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Linked Records Check (Preserved on Transaction Deletion)
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                <LinkedStat
                  label="Tx linked to Shared"
                  count={preview.linkedSummary.txLinkedToSharedCount}
                />
                <LinkedStat
                  label="Shared Expenses"
                  count={preview.linkedSummary.sharedExpensesCount}
                />
                <LinkedStat
                  label="Settlements"
                  count={preview.linkedSummary.settlementsCount}
                />
                <LinkedStat
                  label="Loans"
                  count={preview.linkedSummary.loansCount}
                />
                <LinkedStat
                  label="Budgets"
                  count={preview.linkedSummary.budgetsCount}
                />
              </div>
              <p className="mt-2 text-[11px] text-muted">
                {hasLinkedRecords
                  ? "Linked shared expenses, settlements, loans, and budgets were detected for this user/period. Permanent deletion removes ONLY matching personal transaction rows and preserves all unrelated or linked records."
                  : "No linked shared expenses, settlements, loans, or budgets were detected for this range."}
              </p>
            </div>
          </section>

          {/* Matching Transactions Preview */}
          <section className="mev-card mev-card-wide overflow-hidden rounded-3xl">
            <div className="border-b border-border px-5 py-3.5">
              <h4 className="text-sm font-bold text-foreground">
                Matching Transactions ({preview.recordCount})
              </h4>
            </div>

            {preview.transactions.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-muted">
                No transactions found for this user between {preview.fromDate}{" "}
                and {preview.toDate}.
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-muted/70 text-[11px] uppercase tracking-wider text-muted">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Date</th>
                        <th className="px-4 py-3 font-semibold">Type</th>
                        <th className="px-4 py-3 font-semibold">Category</th>
                        <th className="px-4 py-3 font-semibold">Description</th>
                        <th className="px-4 py-3 font-semibold">Method</th>
                        <th className="px-5 py-3 text-right font-semibold">
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {preview.transactions.slice(0, 100).map((tx) => (
                        <tr
                          key={tx.id}
                          className="hover:bg-surface-muted/40"
                        >
                          <td className="whitespace-nowrap px-5 py-3 font-medium text-muted">
                            {tx.date}
                          </td>
                          <td className="px-4 py-3 capitalize">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-bold",
                                tx.type === "income"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : tx.type === "savings"
                                    ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                                    : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              )}
                            >
                              {tx.type}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-foreground">
                            {tx.categoryName}
                            {tx.isShared && (
                              <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                Shared link
                              </span>
                            )}
                          </td>
                          <td className="max-w-[260px] truncate px-4 py-3 text-muted">
                            {tx.description || "—"}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {tx.paymentMethod}
                          </td>
                          <td
                            className={cn(
                              "whitespace-nowrap px-5 py-3 text-right font-bold tabular-nums",
                              tx.type === "income"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : tx.type === "savings"
                                  ? "text-violet-600 dark:text-violet-400"
                                  : "text-foreground"
                            )}
                          >
                            {formatSignedINR(tx.amount, tx.type)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="divide-y divide-border md:hidden">
                  {preview.transactions.slice(0, 100).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-foreground">
                          {tx.description || tx.categoryName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {tx.date} • {tx.categoryName} • {tx.paymentMethod}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 font-extrabold tabular-nums",
                          tx.type === "income"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : tx.type === "savings"
                              ? "text-violet-600 dark:text-violet-400"
                              : "text-foreground"
                        )}
                      >
                        {formatSignedINR(tx.amount, tx.type)}
                      </span>
                    </div>
                  ))}
                </div>

                {preview.transactions.length > 100 && (
                  <div className="border-t border-border bg-surface-muted/40 px-5 py-2.5 text-center text-[11px] text-muted">
                    Showing first 100 of {preview.recordCount} rows. CSV/Excel
                    exports include all {preview.recordCount} records.
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Three-Step Permanent Deletion Confirmation Dialog */}
      <Dialog.Root
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[100] max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-rose-500/40 bg-surface p-6 shadow-2xl outline-none">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <div>
                  <Dialog.Title className="text-base font-extrabold text-foreground">
                    Permanent Deletion — Step {deleteStep} of 3
                  </Dialog.Title>
                  <Dialog.Description className="text-xs text-muted">
                    Three confirmations are required before deleting data.
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={deleting}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            {/* Step progress dots */}
            <div className="mb-4 grid grid-cols-3 gap-2">
              {[1, 2, 3].map((step) => (
                <div
                  key={step}
                  className={cn(
                    "h-1.5 rounded-full transition",
                    step <= deleteStep ? "bg-rose-500" : "bg-border"
                  )}
                />
              ))}
            </div>

            {preview && (
              <div className="mb-4 rounded-2xl border border-border bg-surface-muted/60 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-muted">User</span>
                  <span className="truncate font-bold text-foreground">
                    {preview.user?.email || selectedUser?.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Date Range</span>
                  <span className="font-semibold text-foreground">
                    {preview.fromDate} to {preview.toDate}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Transactions to Delete</span>
                  <span className="font-extrabold text-rose-500">
                    {preview.recordCount} record
                    {preview.recordCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            )}

            {deleteError && (
              <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300">
                {deleteError}
              </div>
            )}

            {deleteStep === 1 && preview && (
              <div className="space-y-3 text-xs">
                <p className="leading-relaxed text-foreground">
                  <strong>Step 1 — Review impact &amp; linked records:</strong>{" "}
                  Deleting these{" "}
                  <strong>{preview.recordCount} transaction(s)</strong> is{" "}
                  <strong className="text-rose-500">permanent</strong> and
                  cannot be undone. Export CSV or Excel first if you need a
                  backup.
                </p>
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1 text-[11px] text-muted">
                  <p className="font-bold text-foreground">
                    Preserved linked records:
                  </p>
                  <p>
                    • Transactions with shared links:{" "}
                    <strong>{preview.linkedSummary.txLinkedToSharedCount}</strong>
                  </p>
                  <p>
                    • Shared expenses:{" "}
                    <strong>{preview.linkedSummary.sharedExpensesCount}</strong>{" "}
                    • Settlements:{" "}
                    <strong>{preview.linkedSummary.settlementsCount}</strong>
                  </p>
                  <p>
                    • Loans: <strong>{preview.linkedSummary.loansCount}</strong>{" "}
                    • Budgets:{" "}
                    <strong>{preview.linkedSummary.budgetsCount}</strong>
                  </p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(false)}
                    className="mev-btn h-10 rounded-xl border border-border bg-surface-muted px-4 font-semibold text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="mev-btn h-10 rounded-xl bg-rose-500 px-4 font-bold text-white hover:bg-rose-600"
                  >
                    Continue to Step 2
                  </button>
                </div>
              </div>
            )}

            {deleteStep === 2 && preview && (
              <div className="space-y-4 text-xs">
                <p className="leading-relaxed text-muted">
                  <strong className="text-foreground">
                    Step 2 — Acknowledge permanence:
                  </strong>{" "}
                  Confirm that you understand deleted transactions cannot be
                  recovered from MyExpenseView. Other users, other dates, shared
                  expenses, settlements, loans, and budgets remain intact.
                </p>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-rose-500"
                  />
                  <span className="font-semibold text-foreground">
                    I understand this permanently deletes {preview.recordCount}{" "}
                    transaction(s) for{" "}
                    {preview.user?.email || selectedUser?.email} from{" "}
                    {preview.fromDate} to {preview.toDate}.
                  </span>
                </label>
                <div className="flex justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    className="mev-btn h-10 rounded-xl border border-border bg-surface-muted px-4 font-semibold text-foreground"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!acknowledged}
                    onClick={() => setDeleteStep(3)}
                    className="mev-btn h-10 rounded-xl bg-rose-500 px-4 font-bold text-white hover:bg-rose-600 disabled:opacity-45"
                  >
                    Continue to Step 3
                  </button>
                </div>
              </div>
            )}

            {deleteStep === 3 && preview && (
              <div className="space-y-3 text-xs">
                <p className="leading-relaxed text-muted">
                  <strong className="text-foreground">
                    Step 3 — Final typed confirmation:
                  </strong>{" "}
                  Type{" "}
                  <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono font-bold text-rose-500">
                    {requiredPhrase}
                  </code>{" "}
                  below to enable permanent deletion.
                </p>
                <input
                  type="text"
                  value={confirmPhrase}
                  onChange={(e) => setConfirmPhrase(e.target.value)}
                  placeholder={requiredPhrase}
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 font-mono text-xs uppercase text-foreground outline-none focus:border-rose-500 focus:bg-surface"
                />
                <div className="flex justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setDeleteStep(2)}
                    className="mev-btn h-10 rounded-xl border border-border bg-surface-muted px-4 font-semibold text-foreground disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={
                      deleting ||
                      confirmPhrase.trim().toUpperCase() !== requiredPhrase
                    }
                    onClick={() => void handleConfirmDelete()}
                    className="mev-btn inline-flex h-10 items-center gap-2 rounded-xl bg-rose-600 px-5 font-bold text-white hover:bg-rose-700 disabled:opacity-45"
                  >
                    {deleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Permanently Delete
                  </button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function LinkedStat({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-xl border border-border/70 bg-surface px-2.5 py-2">
      <p className="text-[10px] font-medium text-muted">{label}</p>
      <p className="mt-0.5 text-sm font-extrabold text-foreground tabular-nums">
        {count}
      </p>
    </div>
  );
}

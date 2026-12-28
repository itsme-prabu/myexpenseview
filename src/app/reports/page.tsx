"use client";

import { useEffect, useMemo, useState } from "react";
import {
  endOfMonth,
  endOfYear,
  format,
  parseISO,
  startOfMonth,
  startOfYear,
} from "date-fns";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Download,
  FileDown,
  FileText,
  FolderDown,
  Loader2,
  Printer,
  Share2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { useSocialFinance } from "@/components/social/social-provider";
import { useTheme } from "@/components/themes/theme-provider";
import {
  filterTransactionsByRange,
  validateDateRange,
} from "@/lib/calculations/analytics";
import {
  calculateDashboardSummary,
  calculateExpenseBreakdown,
  calculateLoanTotals,
} from "@/lib/calculations/dashboard";
import { buildReportCsv, triggerCsvDownload } from "@/lib/exports/csv";
import {
  dispatchPdfToAndroid,
  downloadPdfInBrowser,
  generateReportPdf,
  isAndroidNativePdfSupported,
} from "@/lib/exports/pdf";
import { formatINR, formatSignedINR } from "@/lib/formatting/currency";
import { cn } from "@/lib/utils";

type ReportType = "monthly" | "yearly" | "custom";

export default function ReportsPage() {
  const { allTransactions, activeMonthKey, activeDataset, budgetsForMonth } =
    useDashboardState();
  const { sharedSummary, loanSummary } = useSocialFinance();
  const { theme } = useTheme();

  const [reportType, setReportType] = useState<ReportType>("monthly");
  const [fromDate, setFromDate] = useState("2024-10-01");
  const [toDate, setToDate] = useState("2024-10-31");
  const [generatedDateLabel, setGeneratedDateLabel] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string>("");
  const [isAndroidPdf, setIsAndroidPdf] = useState(false);
  const [androidPdfModalOpen, setAndroidPdfModalOpen] = useState(false);

  useEffect(() => {
    setGeneratedDateLabel(format(new Date(), "MMM dd, yyyy"));
    setIsAndroidPdf(isAndroidNativePdfSupported());
  }, []);

  const [includeSummary, setIncludeSummary] = useState(true);
  const [includeCategories, setIncludeCategories] = useState(true);
  const [includeTransactions, setIncludeTransactions] = useState(true);
  const [includeBudgets, setIncludeBudgets] = useState(false);
  const [includeShared, setIncludeShared] = useState(false);
  const [includeLoans, setIncludeLoans] = useState(false);

  useEffect(() => {
    const dt = parseISO(`${activeMonthKey}-01`);
    if (reportType === "monthly") {
      setFromDate(format(startOfMonth(dt), "yyyy-MM-dd"));
      setToDate(format(endOfMonth(dt), "yyyy-MM-dd"));
    } else if (reportType === "yearly") {
      setFromDate(format(startOfYear(dt), "yyyy-MM-dd"));
      setToDate(format(endOfYear(dt), "yyyy-MM-dd"));
    }
  }, [reportType, activeMonthKey]);

  const matchingTx = useMemo(
    () =>
      filterTransactionsByRange(allTransactions, fromDate, toDate).sort((a, b) =>
        a.date < b.date ? 1 : -1
      ),
    [allTransactions, fromDate, toDate]
  );

  const summary = useMemo(
    () =>
      calculateDashboardSummary(
        matchingTx,
        activeDataset.overallBudgetLimit
      ),
    [matchingTx, activeDataset.overallBudgetLimit]
  );

  const categories = useMemo(
    () => calculateExpenseBreakdown(matchingTx, theme.charts.series),
    [matchingTx, theme.charts.series]
  );

  const loanTotals = useMemo(
    () => calculateLoanTotals(loanSummary),
    [loanSummary]
  );

  const reportTitle =
    reportType === "monthly"
      ? `Monthly Report (${activeDataset.label})`
      : reportType === "yearly"
        ? `Yearly Report (${fromDate.slice(0, 4)})`
        : `Custom Report (${fromDate} to ${toDate})`;

  const handleDownloadCsv = () => {
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }
    const csv = buildReportCsv({
      title: reportTitle,
      fromDate,
      toDate,
      includeSummary,
      includeCategories,
      includeTransactions,
      includeBudgets,
      includeShared,
      includeLoans,
      totalIncome: summary.totalIncome,
      totalExpenses: summary.totalExpenses,
      recordedSavings: summary.recordedSavings,
      netBalance: summary.currentBalance,
      savingsRate: summary.savingsRate,
      categories,
      transactions: matchingTx,
      budgets: budgetsForMonth,
      shared: sharedSummary,
      loans: loanSummary,
    });

    triggerCsvDownload(
      `myexpenseview-report-${fromDate}-to-${toDate}.csv`,
      csv
    );
    toast.success("CSV report downloaded");
  };

  const runPdfExport = async (mode: "browser" | "save" | "share") => {
    if (pdfBusy) return;
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }

    if (
      !includeSummary &&
      !includeCategories &&
      !includeTransactions &&
      !includeBudgets &&
      !includeShared &&
      !includeLoans
    ) {
      toast.error("Select at least one section to include in the PDF.");
      return;
    }

    setPdfBusy(true);
    setPdfStatus("Generating PDF...");
    try {
      const result = await generateReportPdf(
        {
          title: reportTitle,
          fromDate,
          toDate,
          generatedLabel: generatedDateLabel || format(new Date(), "MMM dd, yyyy"),
          accentHex: theme.preview.accent,
          sidebarHex: theme.preview.sidebar,
          includeSummary,
          includeCategories,
          includeTransactions,
          includeBudgets,
          includeShared,
          includeLoans,
          totalIncome: summary.totalIncome,
          totalExpenses: summary.totalExpenses,
          recordedSavings: summary.recordedSavings,
          netBalance: summary.currentBalance,
          savingsRate: summary.savingsRate,
          categories,
          transactions: matchingTx,
          budgets: budgetsForMonth,
          shared: sharedSummary,
          loans: loanSummary,
        },
        (msg) => setPdfStatus(msg)
      );

      if (mode === "browser") {
        downloadPdfInBrowser(result.blob, result.filename);
        toast.success(
          `PDF downloaded (${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"})`
        );
      } else {
        setAndroidPdfModalOpen(false);
        setPdfStatus(
          mode === "save" ? "Opening file picker..." : "Opening share sheet..."
        );
        const outcome = await dispatchPdfToAndroid(
          mode,
          result.base64,
          result.filename
        );
        if (outcome.status === "saved") {
          toast.success("PDF saved to your device!");
        } else if (outcome.status === "shared") {
          toast.success("Share sheet opened.");
        } else if (outcome.status === "cancelled") {
          toast.message("PDF save cancelled.");
        } else {
          toast.error(outcome.message || "Could not export PDF.");
        }
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Failed to generate PDF: ${err.message}`
          : "Failed to generate PDF. Please try again."
      );
    } finally {
      setPdfBusy(false);
      setPdfStatus("");
    }
  };

  const handleDownloadPdfClick = () => {
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }
    if (isAndroidPdf) {
      setAndroidPdfModalOpen(true);
    } else {
      void runPdfExport("browser");
    }
  };

  return (
    <AppShell
      title="Reports"
      subtitle="Download real PDFs, export CSV spreadsheets, or print summaries"
    >
      <div className="space-y-5">
        {/* Controls (hidden when printing) */}
        <section className="mev-card mev-card-wide no-print rounded-2xl p-5 space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Report Type & Dates */}
            <div className="space-y-4 lg:col-span-6">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                  Report Type
                </p>
                <div className="inline-flex rounded-xl border border-border bg-surface-muted p-1">
                  {(["monthly", "yearly", "custom"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setReportType(type)}
                      className={cn(
                        "rounded-lg px-4 py-1.5 text-xs font-bold capitalize transition",
                        reportType === type
                          ? "bg-accent text-white shadow-xs"
                          : "text-muted hover:text-foreground"
                      )}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setReportType("custom");
                    }}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setReportType("custom");
                    }}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            {/* Include Sections */}
            <div className="lg:col-span-6">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                Include Sections
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  {
                    label: "Summary",
                    checked: includeSummary,
                    toggle: () => setIncludeSummary((v) => !v),
                  },
                  {
                    label: "Categories",
                    checked: includeCategories,
                    toggle: () => setIncludeCategories((v) => !v),
                  },
                  {
                    label: "Transactions",
                    checked: includeTransactions,
                    toggle: () => setIncludeTransactions((v) => !v),
                  },
                  {
                    label: "Budgets",
                    checked: includeBudgets,
                    toggle: () => setIncludeBudgets((v) => !v),
                  },
                  {
                    label: "Shared Bills",
                    checked: includeShared,
                    toggle: () => setIncludeShared((v) => !v),
                  },
                  {
                    label: "Loans",
                    checked: includeLoans,
                    toggle: () => setIncludeLoans((v) => !v),
                  },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition",
                      opt.checked
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border bg-surface-muted text-muted"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={opt.toggle}
                      className="accent-[var(--accent-primary)]"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-muted">
              Matching records:{" "}
              <strong className="text-foreground">{matchingTx.length}</strong>{" "}
              transactions
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={pdfBusy}
                className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-bold text-foreground shadow-xs hover:border-accent/40 hover:bg-accent-soft disabled:opacity-55 sm:px-5"
              >
                <Download className="h-4 w-4 text-accent" />
                Download CSV
              </button>
              <button
                type="button"
                onClick={handleDownloadPdfClick}
                disabled={pdfBusy}
                className="mev-cta inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-bold disabled:opacity-65 sm:px-5"
              >
                {pdfBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span>{pdfBusy ? pdfStatus || "Generating PDF..." : "Download PDF"}</span>
              </button>
              {!isAndroidPdf && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={pdfBusy}
                  className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-bold text-foreground shadow-xs hover:border-accent/40 hover:bg-accent-soft disabled:opacity-55"
                >
                  <Printer className="h-4 w-4 text-muted" />
                  Print
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Printable Report Preview */}
        <article className="mev-card mev-card-wide rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent">
                <FileText className="h-4 w-4" />
                MyExpenseView Statement
              </div>
              <h2 className="mt-1 text-xl font-extrabold text-foreground sm:text-2xl">
                {reportTitle}
              </h2>
              <p className="text-xs text-muted">
                Period: {fromDate} to {toDate}
              </p>
            </div>
            <p className="text-xs text-muted">
              {generatedDateLabel ? `Generated ${generatedDateLabel}` : "Statement preview"}
            </p>
          </div>

          {includeSummary && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                Financial Summary
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl bg-surface-muted p-3.5">
                  <p className="text-[11px] text-muted">Total Income</p>
                  <p className="mt-1 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR(summary.totalIncome)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3.5">
                  <p className="text-[11px] text-muted">Total Expenses</p>
                  <p className="mt-1 text-lg font-extrabold text-rose-500 tabular-nums">
                    {formatINR(summary.totalExpenses)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3.5">
                  <p className="text-[11px] text-muted">Net Balance</p>
                  <p className="mt-1 text-lg font-extrabold text-foreground tabular-nums">
                    {formatINR(summary.currentBalance)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3.5">
                  <p className="text-[11px] text-muted">Recorded Savings</p>
                  <p className="mt-1 text-lg font-extrabold text-violet-600 dark:text-violet-400 tabular-nums">
                    {formatINR(summary.recordedSavings)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3.5">
                  <p className="text-[11px] text-muted">Surplus Rate</p>
                  <p className="mt-1 text-lg font-extrabold text-violet-600 dark:text-violet-400 tabular-nums">
                    {summary.savingsRate}%
                  </p>
                </div>
              </div>
            </section>
          )}

          {includeCategories && categories.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                Category Breakdown
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-bold uppercase text-muted">
                      <th className="py-2">Category</th>
                      <th className="py-2 text-center">Entries</th>
                      <th className="py-2 text-right">Amount</th>
                      <th className="py-2 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {categories.map((cat) => (
                      <tr key={cat.name}>
                        <td className="py-2 font-semibold text-foreground">
                          <span
                            className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: cat.color }}
                          />
                          {cat.name}
                        </td>
                        <td className="py-2 text-center text-muted">
                          {cat.count}
                        </td>
                        <td className="py-2 text-right font-bold tabular-nums">
                          {formatINR(cat.amount)}
                        </td>
                        <td className="py-2 text-right text-muted tabular-nums">
                          {cat.percentage}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {includeBudgets && budgetsForMonth.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                Budget Comparison
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-bold uppercase text-muted">
                      <th className="py-2">Category</th>
                      <th className="py-2 text-right">Limit</th>
                      <th className="py-2 text-right">Spent</th>
                      <th className="py-2 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {budgetsForMonth.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 font-semibold text-foreground">
                          {b.categoryName}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {formatINR(b.limitAmount)}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {formatINR(b.spentAmount)}
                        </td>
                        <td className="py-2 text-right font-bold tabular-nums">
                          {formatINR(b.limitAmount - b.spentAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {includeTransactions && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                Transactions ({matchingTx.length})
              </h3>
              {matchingTx.length === 0 ? (
                <p className="text-xs text-muted">
                  No transactions in this date range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-[11px] font-bold uppercase text-muted">
                        <th className="py-2">Date</th>
                        <th className="py-2">Category</th>
                        <th className="py-2">Description</th>
                        <th className="py-2">Method</th>
                        <th className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {matchingTx.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2 whitespace-nowrap text-muted">
                            {tx.date}
                          </td>
                          <td className="py-2 font-semibold text-foreground">
                            {tx.categoryName}
                          </td>
                          <td className="py-2 text-foreground">
                            {tx.description || tx.categoryName}
                          </td>
                          <td className="py-2 text-muted">
                            {tx.paymentMethod}
                          </td>
                          <td
                            className={cn(
                              "py-2 text-right font-bold tabular-nums whitespace-nowrap",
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
              )}
            </section>
          )}

          {includeShared && (
            <section className="space-y-2 border-t border-border pt-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                Shared Expense Balances
              </h3>
              <div className="flex flex-wrap gap-6 text-sm">
                <span>
                  Owed to You:{" "}
                  <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR(sharedSummary.youAreOwed)}
                  </strong>
                </span>
                <span>
                  You Owe:{" "}
                  <strong className="text-rose-500 tabular-nums">
                    {formatINR(sharedSummary.youOwe)}
                  </strong>
                </span>
              </div>
            </section>
          )}

          {includeLoans && (
            <section className="space-y-2 border-t border-border pt-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                Loan Summary (Separate from Income &amp; Expenses)
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-xl bg-surface-muted p-3">
                  <p className="text-muted">Total Lent</p>
                  <p className="mt-0.5 text-sm font-extrabold text-foreground tabular-nums">
                    {formatINR(loanSummary.totalLent)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3">
                  <p className="text-muted">Lent Remaining</p>
                  <p className="mt-0.5 text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR(loanTotals.lentRemaining)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3">
                  <p className="text-muted">Total Borrowed</p>
                  <p className="mt-0.5 text-sm font-extrabold text-foreground tabular-nums">
                    {formatINR(loanSummary.totalBorrowed)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3">
                  <p className="text-muted">Borrowed Remaining</p>
                  <p className="mt-0.5 text-sm font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                    {formatINR(loanTotals.borrowedRemaining)}
                  </p>
                </div>
              </div>
            </section>
          )}
        </article>
      </div>

      {/* Android PDF Save / Share Action Dialog */}
      <Dialog.Root
        open={androidPdfModalOpen}
        onOpenChange={(open) => {
          if (!pdfBusy) setAndroidPdfModalOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <Dialog.Title className="text-base font-extrabold text-foreground">
                  Export PDF Report
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-muted">
                  Choose how you want to save or share this PDF on Android.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={pdfBusy}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void runPdfExport("save")}
                className="mev-btn flex w-full items-center gap-3 rounded-2xl border border-border bg-surface-muted p-3.5 text-left hover:border-accent/40 hover:bg-accent-soft disabled:opacity-60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-white">
                  <FolderDown className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-foreground">
                    Save to Device
                  </p>
                  <p className="text-[11px] text-muted">
                    Choose a folder with the Android system file picker
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void runPdfExport("share")}
                className="mev-btn flex w-full items-center gap-3 rounded-2xl border border-border bg-surface-muted p-3.5 text-left hover:border-accent/40 hover:bg-accent-soft disabled:opacity-60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white">
                  <Share2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-foreground">
                    Share PDF
                  </p>
                  <p className="text-[11px] text-muted">
                    Send via WhatsApp, Email, Drive, or other apps
                  </p>
                </div>
              </button>
            </div>

            {pdfBusy && (
              <div className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-accent">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{pdfStatus || "Generating PDF..."}</span>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

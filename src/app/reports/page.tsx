"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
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
  AlertTriangle,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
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
  downloadExcelInBrowser,
  generateReportExcel,
  XLSX_MIME_TYPE,
} from "@/lib/exports/excel";
import {
  collectNativeDownloadDiagnostics,
  dispatchFileToAndroid,
  getAndroidAppVersion,
  isAndroidAppRuntime,
  isAndroidNativeFileSupported,
  queryNativeDownloadDiagnosticsAsync,
  stringToBase64Utf8,
  subscribeToNativeBridgeReady,
  type NativeDownloadDiagnostics,
  type NativeFileResultPayload,
} from "@/lib/exports/native-download";
import {
  dispatchPdfToAndroid,
  downloadPdfInBrowser,
  generateReportPdf,
} from "@/lib/exports/pdf";
import { formatINR, formatSignedINR } from "@/lib/formatting/currency";
import { cn } from "@/lib/utils";

type ReportType = "monthly" | "yearly" | "custom";
type ExportFormat = "pdf" | "csv" | "xlsx";
type BridgeCheckState =
  | "checking"
  | "web"
  | "android-ready"
  | "android-outdated";

const CSV_MIME_TYPE = "text/csv";
const FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: "PDF",
  csv: "CSV",
  xlsx: "Excel",
};

export default function ReportsPage() {
  const { allTransactions, activeMonthKey, activeDataset, budgetsForMonth } =
    useDashboardState();
  const { sharedSummary, loanSummary } = useSocialFinance();
  const { theme } = useTheme();

  const [reportType, setReportType] = useState<ReportType>("monthly");
  const [fromDate, setFromDate] = useState("2024-10-01");
  const [toDate, setToDate] = useState("2024-10-31");
  const [generatedDateLabel, setGeneratedDateLabel] = useState("");
  const pathname = usePathname();
  const [exportBusy, setExportBusy] = useState<ExportFormat | null>(null);
  const [exportStatus, setExportStatus] = useState<string>("");
  const [bridgeState, setBridgeState] = useState<BridgeCheckState>("checking");
  const [installedApkVersion, setInstalledApkVersion] = useState<string | null>(
    null
  );
  const [diagnostics, setDiagnostics] =
    useState<NativeDownloadDiagnostics | null>(null);
  const [apkUpdateDialogFormat, setApkUpdateDialogFormat] =
    useState<ExportFormat | null>(null);

  const evaluateNativeBridge = useCallback(
    (allowOutdatedResult: boolean): BridgeCheckState => {
      const diag = collectNativeDownloadDiagnostics();
      setDiagnostics(diag);

      if (!diag.isAndroidRuntime) {
        setInstalledApkVersion(null);
        setBridgeState("web");
        return "web";
      }

      if (diag.appVersion) setInstalledApkVersion(diag.appVersion);

      if (diag.hasSaveFileWithPicker) {
        setBridgeState("android-ready");
        void queryNativeDownloadDiagnosticsAsync().then((enriched) => {
          setDiagnostics(enriched);
          if (enriched.appVersion) setInstalledApkVersion(enriched.appVersion);
        });
        return "android-ready";
      }

      if (allowOutdatedResult) {
        setBridgeState("android-outdated");
        return "android-outdated";
      }

      setBridgeState((prev) =>
        prev === "android-ready" ? "android-ready" : "checking"
      );
      return "checking";
    },
    []
  );

  useEffect(() => {
    setGeneratedDateLabel(format(new Date(), "MMM dd, yyyy"));
  }, []);

  // Re-check native bridge availability on mount, route navigation, native ready event,
  // and window focus — waiting briefly before ever declaring an older APK so initialization
  // races never flash a false "Update required" warning.
  useEffect(() => {
    const timers: number[] = [];
    const initial = evaluateNativeBridge(false);

    if (initial === "checking") {
      const retryDelays = [150, 450, 950];
      retryDelays.forEach((delay, idx) => {
        const isLast = idx === retryDelays.length - 1;
        timers.push(
          window.setTimeout(() => {
            const state = evaluateNativeBridge(isLast);
            if (state === "android-ready" || state === "web") {
              timers.forEach((id) => window.clearTimeout(id));
            }
          }, delay)
        );
      });
    }

    const unsubscribeReady = subscribeToNativeBridgeReady(() => {
      evaluateNativeBridge(false);
    });

    const handleFocus = () => {
      evaluateNativeBridge(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        evaluateNativeBridge(true);
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      unsubscribeReady();
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [pathname, evaluateNativeBridge]);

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

  const anySectionSelected =
    includeSummary ||
    includeCategories ||
    includeTransactions ||
    includeBudgets ||
    includeShared ||
    includeLoans;

  const isBusy = exportBusy !== null;

  const buildCsvPayload = () => {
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
    const filename = `myexpenseview-report-${fromDate}-to-${toDate}.csv`;
    return { csv, filename };
  };

  const handleNativeSaveOutcome = (
    formatLabel: string,
    outcome: NativeFileResultPayload
  ) => {
    if (outcome.status === "saved") {
      if (
        outcome.notificationStatus === "denied" ||
        outcome.notificationStatus === "disabled"
      ) {
        toast.warning(
          `${formatLabel} saved as ${outcome.filename}. Notifications are disabled — enable notifications in Android settings for download alerts.`,
          { duration: 7000 }
        );
      } else {
        toast.success(`${formatLabel} saved as ${outcome.filename}`);
      }
      return;
    }

    if (outcome.status === "cancelled") {
      toast.message(`${formatLabel} save cancelled.`);
      return;
    }

    if (outcome.status === "shared") {
      toast.success("Share sheet opened.");
      return;
    }

    toast.error(outcome.message || `Could not save ${formatLabel}.`);
  };

  const runCsvExport = async (mode: "browser" | "save") => {
    if (isBusy) return;
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }
    if (!anySectionSelected) {
      toast.error("Select at least one section to include in the CSV.");
      return;
    }

    setExportBusy("csv");
    setExportStatus("Preparing CSV...");
    try {
      const { csv, filename } = buildCsvPayload();
      if (mode === "browser") {
        triggerCsvDownload(filename, csv);
        toast.success(`CSV downloaded: ${filename}`);
      } else {
        setExportStatus("Opening Save As picker...");
        const outcome = await dispatchFileToAndroid(
          "save",
          stringToBase64Utf8(csv),
          filename,
          CSV_MIME_TYPE
        );
        handleNativeSaveOutcome("CSV", outcome);
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Failed to export CSV: ${err.message}`
          : "Failed to export CSV. Please try again."
      );
    } finally {
      setExportBusy(null);
      setExportStatus("");
    }
  };

  const runExcelExport = async (mode: "browser" | "save") => {
    if (isBusy) return;
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }
    if (!anySectionSelected) {
      toast.error("Select at least one section to include in Excel.");
      return;
    }

    setExportBusy("xlsx");
    setExportStatus("Generating Excel...");
    try {
      const result = await generateReportExcel({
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
      });

      if (mode === "browser") {
        downloadExcelInBrowser(result.blob, result.filename);
        toast.success(
          `Excel downloaded (${result.sheetCount} ${result.sheetCount === 1 ? "sheet" : "sheets"})`
        );
      } else {
        setExportStatus("Opening Save As picker...");
        const outcome = await dispatchFileToAndroid(
          "save",
          result.base64,
          result.filename,
          XLSX_MIME_TYPE
        );
        handleNativeSaveOutcome("Excel", outcome);
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Failed to generate Excel: ${err.message}`
          : "Failed to generate Excel file. Please try again."
      );
    } finally {
      setExportBusy(null);
      setExportStatus("");
    }
  };

  const runPdfExport = async (mode: "browser" | "save") => {
    if (isBusy) return;
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }

    if (!anySectionSelected) {
      toast.error("Select at least one section to include in the PDF.");
      return;
    }

    setExportBusy("pdf");
    setExportStatus("Generating PDF...");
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
        (msg) => setExportStatus(msg)
      );

      if (mode === "browser") {
        downloadPdfInBrowser(result.blob, result.filename);
        toast.success(
          `PDF downloaded (${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"})`
        );
      } else {
        setExportStatus("Opening Save As picker...");
        const outcome = await dispatchPdfToAndroid(
          "save",
          result.base64,
          result.filename
        );
        handleNativeSaveOutcome("PDF", outcome);
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Failed to generate PDF: ${err.message}`
          : "Failed to generate PDF. Please try again."
      );
    } finally {
      setExportBusy(null);
      setExportStatus("");
    }
  };

  const handleDownloadClick = (formatType: ExportFormat) => {
    const rangeErr = validateDateRange(fromDate, toDate);
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }
    if (!anySectionSelected) {
      toast.error(
        `Select at least one section to include in the ${FORMAT_LABELS[formatType]}.`
      );
      return;
    }

    // Inside the Android app, always re-check live bridge support at click time.
    const inAndroidApp = isAndroidAppRuntime();
    const nativeSaveReady = isAndroidNativeFileSupported();
    const liveVersion = getAndroidAppVersion();
    if (liveVersion) setInstalledApkVersion(liveVersion);

    if (inAndroidApp && nativeSaveReady) {
      setBridgeState("android-ready");
      if (formatType === "csv") void runCsvExport("save");
      else if (formatType === "xlsx") void runExcelExport("save");
      else void runPdfExport("save");
      return;
    }

    if (inAndroidApp && !nativeSaveReady) {
      // Never fall back to silent WebView blob downloads that claim fake success.
      const diag = collectNativeDownloadDiagnostics();
      setDiagnostics(diag);
      setBridgeState("android-outdated");
      setApkUpdateDialogFormat(formatType);
      return;
    }

    setBridgeState("web");
    if (formatType === "csv") void runCsvExport("browser");
    else if (formatType === "xlsx") void runExcelExport("browser");
    else void runPdfExport("browser");
  };

  return (
    <AppShell
      title="Reports"
      subtitle="Download PDF, Excel (.xlsx), or CSV reports, or print summaries"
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
                onClick={() => handleDownloadClick("csv")}
                disabled={isBusy}
                className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-bold text-foreground shadow-xs hover:border-accent/40 hover:bg-accent-soft disabled:opacity-55 sm:px-5"
              >
                {exportBusy === "csv" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                ) : (
                  <Download className="h-4 w-4 text-accent" />
                )}
                <span>
                  {exportBusy === "csv" ? exportStatus || "Exporting..." : "Download CSV"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadClick("xlsx")}
                disabled={isBusy}
                className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-4 text-xs font-bold text-emerald-700 shadow-xs hover:border-emerald-500/60 hover:bg-emerald-500/15 disabled:opacity-55 dark:text-emerald-300 sm:px-5"
              >
                {exportBusy === "xlsx" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}
                <span>
                  {exportBusy === "xlsx"
                    ? exportStatus || "Generating Excel..."
                    : "Download Excel"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadClick("pdf")}
                disabled={isBusy}
                className="mev-cta inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-bold disabled:opacity-65 sm:px-5"
              >
                {exportBusy === "pdf" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span>
                  {exportBusy === "pdf"
                    ? exportStatus || "Generating PDF..."
                    : "Download PDF"}
                </span>
              </button>
              {bridgeState === "web" && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={isBusy}
                  className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-bold text-foreground shadow-xs hover:border-accent/40 hover:bg-accent-soft disabled:opacity-55"
                >
                  <Printer className="h-4 w-4 text-muted" />
                  Print
                </button>
              )}
            </div>
          </div>
          {bridgeState === "android-ready" && diagnostics && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-[11px] text-foreground">
              <span>
                <strong>Android Save As ready</strong>
                {installedApkVersion ? ` · App v${installedApkVersion}` : ""}
                {diagnostics.activeTransport === "plugin"
                  ? " · Plugin bridge"
                  : " · JS bridge"}
                {diagnostics.notificationsEnabled === false
                  ? " · Notifications disabled"
                  : diagnostics.notificationsEnabled === true
                    ? " · Notifications enabled"
                    : ""}
              </span>
            </div>
          )}
          {bridgeState === "android-outdated" && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1 leading-relaxed">
                <p>
                  <strong>Update required for Android downloads:</strong> Please
                  install the latest MyExpenseView APK (v1.2.0, build 3 or
                  newer) to save PDF, CSV, and Excel reports directly to your
                  chosen folder with system download notifications.
                </p>
                <p className="text-[11px] text-muted">
                  App version:{" "}
                  <strong className="text-foreground">
                    {installedApkVersion ?? "Not exposed (older APK)"}
                  </strong>{" "}
                  · ReportDownload plugin:{" "}
                  <strong className="text-foreground">
                    {diagnostics?.hasReportDownloadPlugin ? "Ready" : "Missing"}
                  </strong>{" "}
                  · JS bridge:{" "}
                  <strong className="text-foreground">
                    {diagnostics?.hasJsBridge ? "Present" : "Missing"}
                  </strong>
                  {diagnostics?.hasLegacyPdfPicker
                    ? " (legacy PDF-only)"
                    : ""}
                </p>
              </div>
            </div>
          )}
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
              <div className="overflow-x-auto rounded-xl border border-border/70">
                <table className="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/70 text-[11px] font-bold uppercase tracking-wide text-muted">
                      <th className="px-3 py-2.5">Category</th>
                      <th className="w-[88px] px-3 py-2.5 text-center">Entries</th>
                      <th className="w-[128px] px-3 py-2.5 text-right">Amount</th>
                      <th className="w-[84px] px-3 py-2.5 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {categories.map((cat) => (
                      <tr key={cat.name} className="hover:bg-surface-muted/35">
                        <td className="px-3 py-2.5 font-semibold text-foreground break-words">
                          <span
                            className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                            style={{ backgroundColor: cat.color }}
                          />
                          {cat.name}
                        </td>
                        <td className="px-3 py-2.5 text-center text-muted tabular-nums">
                          {cat.count}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums whitespace-nowrap">
                          {formatINR(cat.amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-muted tabular-nums whitespace-nowrap">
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
              <div className="overflow-x-auto rounded-xl border border-border/70">
                <table className="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/70 text-[11px] font-bold uppercase tracking-wide text-muted">
                      <th className="px-3 py-2.5">Category</th>
                      <th className="w-[116px] px-3 py-2.5 text-right">Limit</th>
                      <th className="w-[116px] px-3 py-2.5 text-right">Spent</th>
                      <th className="w-[120px] px-3 py-2.5 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {budgetsForMonth.map((b) => (
                      <tr key={b.id} className="hover:bg-surface-muted/35">
                        <td className="px-3 py-2.5 font-semibold text-foreground break-words">
                          {b.categoryName}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                          {formatINR(b.limitAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                          {formatINR(b.spentAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums whitespace-nowrap">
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
                <>
                  {/* Mobile responsive card layout */}
                  <div className="space-y-2.5 sm:hidden print:hidden">
                    {matchingTx.map((tx) => (
                      <div
                        key={tx.id}
                        className="rounded-xl border border-border/80 bg-surface-muted/45 p-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-foreground break-words">
                              {tx.categoryName}
                            </p>
                            {tx.description &&
                              tx.description !== tx.categoryName && (
                                <p className="mt-0.5 text-xs leading-relaxed text-muted break-words">
                                  {tx.description}
                                </p>
                              )}
                          </div>
                          <span
                            className={cn(
                              "shrink-0 text-right text-xs font-extrabold tabular-nums whitespace-nowrap",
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
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted">
                          <span className="tabular-nums">{tx.date}</span>
                          <span className="rounded-full border border-border/80 bg-surface px-2 py-0.5 font-semibold text-foreground/80">
                            {tx.paymentMethod}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop & Print aligned fixed-column table */}
                  <div className="hidden overflow-x-auto rounded-xl border border-border/70 sm:block print:block">
                    <table className="w-full min-w-[660px] table-fixed border-collapse text-left text-xs">
                      <colgroup>
                        <col className="w-[108px]" />
                        <col className="w-[152px]" />
                        <col />
                        <col className="w-[132px]" />
                        <col className="w-[126px]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-border bg-surface-muted/70 text-[11px] font-bold uppercase tracking-wide text-muted">
                          <th className="px-3.5 py-3">Date</th>
                          <th className="px-3.5 py-3">Category</th>
                          <th className="px-3.5 py-3">Description</th>
                          <th className="px-3.5 py-3">Payment Method</th>
                          <th className="px-3.5 py-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {matchingTx.map((tx) => (
                          <tr
                            key={tx.id}
                            className="transition-colors hover:bg-surface-muted/35"
                          >
                            <td className="px-3.5 py-3 align-top text-muted tabular-nums whitespace-nowrap">
                              {tx.date}
                            </td>
                            <td className="px-3.5 py-3 align-top font-semibold text-foreground break-words">
                              {tx.categoryName}
                            </td>
                            <td className="px-3.5 py-3 align-top leading-relaxed text-foreground break-words whitespace-normal">
                              {tx.description || tx.categoryName}
                            </td>
                            <td className="px-3.5 py-3 align-top text-muted whitespace-nowrap">
                              {tx.paymentMethod}
                            </td>
                            <td
                              className={cn(
                                "px-3.5 py-3 align-top text-right font-bold tabular-nums whitespace-nowrap",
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
                </>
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

      {/* Older Android APK Update Required Dialog */}
      <Dialog.Root
        open={apkUpdateDialogFormat !== null}
        onOpenChange={(open) => {
          if (!open) setApkUpdateDialogFormat(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div>
                  <Dialog.Title className="text-base font-extrabold text-foreground">
                    APK Update Required
                  </Dialog.Title>
                  <Dialog.Description className="mt-1 text-xs leading-relaxed text-muted">
                    This installed version of the MyExpenseView Android app does
                    not support saving{" "}
                    {apkUpdateDialogFormat
                      ? FORMAT_LABELS[apkUpdateDialogFormat]
                      : "report"}{" "}
                    files directly to device storage with the Save As picker and
                    download notifications.
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-3 space-y-2.5 rounded-xl border border-border bg-surface-muted p-3 text-xs leading-relaxed text-foreground">
              <p>
                Please build and install the latest MyExpenseView APK (v1.2.0,
                build 3 or newer) to choose a save folder, rename files, and
                receive download completion notifications.
              </p>
              {diagnostics && (
                <div className="rounded-lg border border-border/80 bg-surface p-2.5 text-[11px] font-mono leading-relaxed text-muted">
                  <div>
                    App version:{" "}
                    <span className="font-semibold text-foreground">
                      {installedApkVersion ?? "Not exposed (older APK)"}
                    </span>
                  </div>
                  <div>
                    Capacitor:{" "}
                    <span className="font-semibold text-foreground">
                      {diagnostics.capacitorPlatform ?? "none"}
                      {diagnostics.isNativePlatform ? " (native)" : ""}
                    </span>
                  </div>
                  <div>
                    ReportDownload plugin:{" "}
                    <span className="font-semibold text-foreground">
                      {diagnostics.hasReportDownloadPlugin
                        ? "Available"
                        : "Missing"}
                    </span>
                  </div>
                  <div>
                    MyExpenseViewNative:{" "}
                    <span className="font-semibold text-foreground">
                      {diagnostics.hasJsBridge
                        ? `Present (v${diagnostics.bridgeVersion ?? "legacy"}, saveAs=${diagnostics.hasSaveFileWithPicker ? "yes" : "no"}, legacyPdf=${diagnostics.hasLegacyPdfPicker ? "yes" : "no"})`
                        : "Missing"}
                    </span>
                  </div>
                  <div>
                    System bars bridge:{" "}
                    <span className="font-semibold text-foreground">
                      {diagnostics.hasSetSystemBars ? "Available" : "Missing"}
                    </span>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-muted">
                If you just rebuilt the APK, verify in Android{" "}
                <strong>Settings → Apps → MyExpenseView</strong> that version
                shows <strong>1.2.0</strong> (build 3).
              </p>
            </div>
            <div className="mt-4 flex justify-end">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="mev-cta h-10 rounded-full px-5 text-xs font-bold"
                >
                  Got it
                </button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

import type {
  BudgetItem,
  LoanSummaryData,
  SharedExpenseSummaryData,
  TransactionRecord,
} from "@/types/finance";
import type { CategoryBreakdownItem } from "@/lib/calculations/dashboard";
import {
  calculateLoanTotals,
  evaluateBudgetStatus,
} from "@/lib/calculations/dashboard";
import {
  bytesToBase64,
  downloadBlobInBrowser,
} from "@/lib/exports/native-download";

export const XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const INR_CURRENCY_FMT = "[$₹-4009]#,##0.00";
const INT_FMT = "#,##0";
const PERCENT_FMT = "0.0%";

export interface ExcelExportOptions {
  title: string;
  fromDate: string;
  toDate: string;
  generatedLabel: string;
  accentHex?: string;
  sidebarHex?: string;
  includeSummary: boolean;
  includeCategories: boolean;
  includeTransactions: boolean;
  includeBudgets: boolean;
  includeShared: boolean;
  includeLoans: boolean;
  totalIncome: number;
  totalExpenses: number;
  recordedSavings: number;
  netBalance: number;
  savingsRate: number;
  categories: CategoryBreakdownItem[];
  transactions: TransactionRecord[];
  budgets: BudgetItem[];
  shared: SharedExpenseSummaryData;
  loans: LoanSummaryData;
}

export interface GeneratedExcelResult {
  blob: Blob;
  base64: string;
  filename: string;
  sheetCount: number;
  sheetNames: string[];
}

function toArgb(hex: string | undefined, fallback: string): string {
  const clean =
    hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : fallback;
  return `FF${clean.toUpperCase()}`;
}

function sanitizeExcelFilename(fromDate: string, toDate: string): string {
  const cleanFrom = (fromDate || "start").replace(/[^0-9-]/g, "");
  const cleanTo = (toDate || "end").replace(/[^0-9-]/g, "");
  return `myexpenseview-report-${cleanFrom}-to-${cleanTo}.xlsx`;
}

function roundMoney(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe * 100) / 100;
}

function formatTxTypeLabel(type: TransactionRecord["type"]): string {
  if (type === "income") return "Income";
  if (type === "savings") return "Savings";
  return "Expense";
}

function autoFitColumns(
  widths: number[],
  minWidths: number[],
  maxWidths: number[]
): { width: number }[] {
  return widths.map((w, idx) => ({
    width: Math.min(
      maxWidths[idx] ?? 48,
      Math.max(minWidths[idx] ?? 12, w + 3)
    ),
  }));
}

export async function generateReportExcel(
  options: ExcelExportOptions
): Promise<GeneratedExcelResult> {
  const ExcelJS = await import("exceljs");
  const WorkbookCtor =
    ExcelJS.Workbook ??
    (ExcelJS as unknown as { default?: { Workbook: typeof ExcelJS.Workbook } })
      .default?.Workbook;
  if (!WorkbookCtor) {
    throw new Error("Excel workbook generator could not be loaded.");
  }

  const workbook = new WorkbookCtor();
  workbook.creator = "MyExpenseView";
  workbook.created = new Date();
  workbook.subject = options.title;
  workbook.title = options.title;

  const sidebarArgb = toArgb(options.sidebarHex, "132660");
  const accentArgb = toArgb(options.accentHex, "5B6BE8");
  const lightBandArgb = "FFF5F7FD";
  const borderArgb = "FFE2E8F0";
  const totalBgArgb = "FFEAEEFA";

  const thinBorder = {
    top: { style: "thin" as const, color: { argb: borderArgb } },
    left: { style: "thin" as const, color: { argb: borderArgb } },
    bottom: { style: "thin" as const, color: { argb: borderArgb } },
    right: { style: "thin" as const, color: { argb: borderArgb } },
  };

  const applyHeaderStyle = (
    row: import("exceljs").Row,
    colCount: number,
    bgArgb: string,
    alignments: ("left" | "center" | "right")[]
  ) => {
    row.height = 24;
    for (let c = 1; c <= colCount; c += 1) {
      const cell = row.getCell(c);
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10.5 };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: bgArgb },
      };
      cell.alignment = {
        horizontal: alignments[c - 1] ?? "left",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = thinBorder;
    }
  };

  const addSheetBanner = (
    ws: import("exceljs").Worksheet,
    sheetTitle: string,
    subtitle: string,
    colSpan: number
  ) => {
    ws.mergeCells(1, 1, 1, colSpan);
    const titleCell = ws.getCell(1, 1);
    titleCell.value = sheetTitle;
    titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
    titleCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: sidebarArgb },
    };
    titleCell.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, colSpan);
    const subCell = ws.getCell(2, 1);
    subCell.value = subtitle;
    subCell.font = { size: 9.5, color: { argb: "FF475569" }, italic: true };
    subCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: lightBandArgb },
    };
    subCell.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(2).height = 19;

    ws.getRow(3).height = 8;
  };

  const sheetNames: string[] = [];
  const hasSharedData =
    options.shared.youAreOwed > 0 ||
    options.shared.youOwe > 0 ||
    options.shared.pendingConfirmations > 0;
  const hasLoanData =
    options.loans.totalLent > 0 ||
    options.loans.lentRepaid > 0 ||
    options.loans.totalBorrowed > 0 ||
    options.loans.borrowedRepaid > 0;

  // Decide whether to include Shared / Loans when checked with all-zero values
  // (include if data exists OR if no other sheets would be produced).
  const hasPrimarySheet =
    options.includeSummary ||
    (options.includeCategories && options.categories.length > 0) ||
    (options.includeTransactions && options.transactions.length > 0) ||
    (options.includeBudgets && options.budgets.length > 0);

  // 1. Summary Sheet
  if (options.includeSummary) {
    const ws = workbook.addWorksheet("Summary", {
      properties: { tabColor: { argb: accentArgb } },
    });
    sheetNames.push("Summary");

    addSheetBanner(
      ws,
      `MyExpenseView — ${options.title}`,
      `Period: ${options.fromDate} to ${options.toDate}  |  Generated: ${options.generatedLabel}`,
      3
    );

    const headerRow = ws.getRow(4);
    headerRow.values = ["Metric", "Value", "Notes"];
    applyHeaderStyle(headerRow, 3, accentArgb, ["left", "right", "left"]);

    const summaryRows: {
      metric: string;
      value: number | { formula: string; result: number };
      numFmt: string;
      colorArgb: string;
      note: string;
      bold?: boolean;
    }[] = [
      {
        metric: "Total Income",
        value: roundMoney(options.totalIncome),
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FF047857",
        note: "All income entries in selected date range",
        bold: true,
      },
      {
        metric: "Total Expenses",
        value: roundMoney(options.totalExpenses),
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FFE11D48",
        note: "Excludes Recorded Savings (no double counting)",
        bold: true,
      },
      {
        metric: "Net Balance (Income - Expenses)",
        value: { formula: "B5-B6", result: roundMoney(options.netBalance) },
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FF0F172A",
        note: "Calculated balance for selected date range",
        bold: true,
      },
      {
        metric: "Recorded Savings (Separate)",
        value: roundMoney(options.recordedSavings),
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FF6D28D9",
        note: "Tracked separately from expenses and net balance",
        bold: true,
      },
      {
        metric: "Surplus Rate",
        value: {
          formula: "IF(B5>0,B7/B5,0)",
          result:
            options.totalIncome > 0
              ? options.netBalance / options.totalIncome
              : 0,
        },
        numFmt: PERCENT_FMT,
        colorArgb: "FF4338CA",
        note: "Net Balance divided by Total Income",
      },
      {
        metric: "Transactions Included",
        value: options.transactions.length,
        numFmt: INT_FMT,
        colorArgb: "FF334155",
        note: `Entries from ${options.fromDate} to ${options.toDate}`,
      },
    ];

    summaryRows.forEach((item, idx) => {
      const row = ws.getRow(5 + idx);
      row.values = [item.metric, item.value, item.note];
      row.height = 22;
      const bg = idx % 2 === 1 ? lightBandArgb : "FFFFFFFF";
      for (let c = 1; c <= 3; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: c === 2 || item.metric.startsWith("Net Balance") ? (item.metric.startsWith("Net Balance") ? totalBgArgb : bg) : bg },
        };
        cell.alignment = {
          horizontal: c === 2 ? "right" : "left",
          vertical: "middle",
          wrapText: c === 3,
        };
      }
      row.getCell(1).font = {
        bold: Boolean(item.bold),
        size: 10.5,
        color: { argb: "FF1E293B" },
      };
      row.getCell(2).font = {
        bold: true,
        size: 10.5,
        color: { argb: item.colorArgb },
      };
      row.getCell(2).numFmt = item.numFmt;
      row.getCell(3).font = { size: 9.5, color: { argb: "FF64748B" } };
    });

    ws.columns = [{ width: 32 }, { width: 22 }, { width: 48 }];
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + summaryRows.length, column: 3 },
    };
  }

  // 2. Categories Sheet (Expense breakdown — matches Reports preview)
  if (options.includeCategories && options.categories.length > 0) {
    const ws = workbook.addWorksheet("Categories", {
      properties: { tabColor: { argb: "FF0D9488" } },
    });
    sheetNames.push("Categories");

    addSheetBanner(
      ws,
      "Category Breakdown (Expenses)",
      `Period: ${options.fromDate} to ${options.toDate}  |  Excludes Savings & Income`,
      4
    );

    const headerRow = ws.getRow(4);
    headerRow.values = ["Category", "Entries", "Amount (INR)", "Share"];
    applyHeaderStyle(headerRow, 4, accentArgb, [
      "left",
      "center",
      "right",
      "right",
    ]);

    const widths = [12, 10, 15, 10];
    const startRow = 5;
    options.categories.forEach((cat, idx) => {
      const rIdx = startRow + idx;
      const row = ws.getRow(rIdx);
      const amt = roundMoney(cat.amount);
      row.values = [
        cat.name,
        cat.count,
        amt,
        {
          formula: `IF($C$${startRow + options.categories.length}>0,C${rIdx}/$C$${startRow + options.categories.length},0)`,
          result:
            options.totalExpenses > 0 ? amt / options.totalExpenses : 0,
        },
      ];
      row.height = 20;
      widths[0] = Math.max(widths[0], cat.name.length);
      const bg = idx % 2 === 1 ? lightBandArgb : "FFFFFFFF";
      for (let c = 1; c <= 4; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: bg },
        };
        cell.alignment = {
          horizontal: c === 1 ? "left" : c === 2 ? "center" : "right",
          vertical: "middle",
        };
      }
      row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF1E293B" } };
      row.getCell(2).numFmt = INT_FMT;
      row.getCell(3).numFmt = INR_CURRENCY_FMT;
      row.getCell(3).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
      row.getCell(4).numFmt = PERCENT_FMT;
    });

    const totalRowIdx = startRow + options.categories.length;
    const totalRow = ws.getRow(totalRowIdx);
    const totalEntries = options.categories.reduce((acc, c) => acc + c.count, 0);
    const totalCatAmount = roundMoney(
      options.categories.reduce((acc, c) => acc + c.amount, 0)
    );
    totalRow.values = [
      "Total Expenses",
      {
        formula: `SUM(B${startRow}:B${totalRowIdx - 1})`,
        result: totalEntries,
      },
      {
        formula: `SUM(C${startRow}:C${totalRowIdx - 1})`,
        result: totalCatAmount,
      },
      {
        formula: `IF(C${totalRowIdx}>0,SUM(D${startRow}:D${totalRowIdx - 1}),0)`,
        result: totalCatAmount > 0 ? 1 : 0,
      },
    ];
    totalRow.height = 22;
    for (let c = 1; c <= 4; c += 1) {
      const cell = totalRow.getCell(c);
      cell.border = thinBorder;
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: totalBgArgb },
      };
      cell.font = { bold: true, size: 10.5, color: { argb: "FF0F172A" } };
      cell.alignment = {
        horizontal: c === 1 ? "left" : c === 2 ? "center" : "right",
        vertical: "middle",
      };
    }
    totalRow.getCell(2).numFmt = INT_FMT;
    totalRow.getCell(3).numFmt = INR_CURRENCY_FMT;
    totalRow.getCell(4).numFmt = PERCENT_FMT;

    ws.columns = autoFitColumns(
      widths,
      [20, 12, 18, 12],
      [42, 14, 24, 14]
    );
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: totalRowIdx - 1, column: 4 },
    };
  }

  // 3. Transactions Sheet
  if (options.includeTransactions && options.transactions.length > 0) {
    const ws = workbook.addWorksheet("Transactions", {
      properties: { tabColor: { argb: sidebarArgb } },
    });
    sheetNames.push("Transactions");

    addSheetBanner(
      ws,
      `Transactions (${options.transactions.length})`,
      `Period: ${options.fromDate} to ${options.toDate}  |  Amounts are numeric INR values; Savings are totaled separately below`,
      6
    );

    const headerRow = ws.getRow(4);
    headerRow.values = [
      "Date",
      "Type",
      "Category",
      "Description",
      "Payment Method",
      "Amount (INR)",
    ];
    applyHeaderStyle(headerRow, 6, sidebarArgb, [
      "left",
      "center",
      "left",
      "left",
      "left",
      "right",
    ]);

    const widths = [12, 10, 14, 22, 16, 16];
    const startRow = 5;
    options.transactions.forEach((tx, idx) => {
      const rIdx = startRow + idx;
      const typeLabel = formatTxTypeLabel(tx.type);
      const desc = tx.description || tx.categoryName;
      const amt = roundMoney(Math.abs(tx.amount));

      const row = ws.getRow(rIdx);
      row.values = [
        tx.date,
        typeLabel,
        tx.categoryName,
        desc,
        tx.paymentMethod,
        amt,
      ];
      row.height = desc.length > 48 ? 30 : 20;

      widths[0] = Math.max(widths[0], tx.date.length);
      widths[1] = Math.max(widths[1], typeLabel.length);
      widths[2] = Math.max(widths[2], tx.categoryName.length);
      widths[3] = Math.max(widths[3], Math.min(desc.length, 46));
      widths[4] = Math.max(widths[4], tx.paymentMethod.length);
      widths[5] = Math.max(widths[5], String(amt).length + 5);

      const bg = idx % 2 === 1 ? lightBandArgb : "FFFFFFFF";
      for (let c = 1; c <= 6; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: bg },
        };
        cell.alignment = {
          horizontal: c === 2 ? "center" : c === 6 ? "right" : "left",
          vertical: "middle",
          wrapText: c === 4,
        };
      }

      row.getCell(1).font = { size: 9.5, color: { argb: "FF475569" } };
      row.getCell(2).font = {
        bold: true,
        size: 9.5,
        color: {
          argb:
            tx.type === "income"
              ? "FF047857"
              : tx.type === "savings"
                ? "FF6D28D9"
                : "FFBE123C",
        },
      };
      row.getCell(3).font = { bold: true, size: 10, color: { argb: "FF1E293B" } };
      row.getCell(4).font = { size: 10, color: { argb: "FF1E293B" } };
      row.getCell(5).font = { size: 9.5, color: { argb: "FF475569" } };
      row.getCell(6).numFmt = INR_CURRENCY_FMT;
      row.getCell(6).font = {
        bold: true,
        size: 10,
        color: {
          argb:
            tx.type === "income"
              ? "FF047857"
              : tx.type === "savings"
                ? "FF6D28D9"
                : "FF0F172A",
        },
      };
    });

    const lastTxRow = startRow + options.transactions.length - 1;

    // Separate totals block (blank row keeps AutoFilter isolated to transaction rows)
    const totalsStart = lastTxRow + 2;
    const txTotals: {
      label: string;
      formula: string;
      result: number;
      colorArgb: string;
    }[] = [
      {
        label: "Total Income",
        formula: `SUMIF(B${startRow}:B${lastTxRow},"Income",F${startRow}:F${lastTxRow})`,
        result: roundMoney(options.totalIncome),
        colorArgb: "FF047857",
      },
      {
        label: "Total Expenses",
        formula: `SUMIF(B${startRow}:B${lastTxRow},"Expense",F${startRow}:F${lastTxRow})`,
        result: roundMoney(options.totalExpenses),
        colorArgb: "FFE11D48",
      },
      {
        label: "Net Balance (Income - Expenses)",
        formula: `F${totalsStart}-F${totalsStart + 1}`,
        result: roundMoney(options.netBalance),
        colorArgb: "FF0F172A",
      },
      {
        label: "Recorded Savings (Separate)",
        formula: `SUMIF(B${startRow}:B${lastTxRow},"Savings",F${startRow}:F${lastTxRow})`,
        result: roundMoney(options.recordedSavings),
        colorArgb: "FF6D28D9",
      },
    ];

    txTotals.forEach((t, idx) => {
      const rIdx = totalsStart + idx;
      const row = ws.getRow(rIdx);
      ws.mergeCells(rIdx, 1, rIdx, 5);
      const labelCell = row.getCell(1);
      labelCell.value = t.label;
      labelCell.font = { bold: true, size: 10, color: { argb: "FF1E293B" } };
      labelCell.alignment = { horizontal: "right", vertical: "middle" };

      const valCell = row.getCell(6);
      valCell.value = { formula: t.formula, result: t.result };
      valCell.numFmt = INR_CURRENCY_FMT;
      valCell.font = { bold: true, size: 10, color: { argb: t.colorArgb } };
      valCell.alignment = { horizontal: "right", vertical: "middle" };

      for (let c = 1; c <= 6; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: idx === 2 ? totalBgArgb : lightBandArgb },
        };
      }
      row.height = 21;
    });

    ws.columns = autoFitColumns(
      widths,
      [13, 11, 18, 28, 17, 19],
      [16, 13, 30, 50, 24, 24]
    );
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: lastTxRow, column: 6 },
    };
  }

  // 4. Budgets Sheet
  if (options.includeBudgets && options.budgets.length > 0) {
    const ws = workbook.addWorksheet("Budgets", {
      properties: { tabColor: { argb: "FFF59E0B" } },
    });
    sheetNames.push("Budgets");

    addSheetBanner(
      ws,
      "Budget Comparison",
      `Period: ${options.fromDate} to ${options.toDate}`,
      6
    );

    const headerRow = ws.getRow(4);
    headerRow.values = [
      "Category",
      "Limit (INR)",
      "Spent (INR)",
      "Remaining (INR)",
      "Used (%)",
      "Status",
    ];
    applyHeaderStyle(headerRow, 6, sidebarArgb, [
      "left",
      "right",
      "right",
      "right",
      "right",
      "center",
    ]);

    const widths = [18, 15, 15, 16, 11, 13];
    const startRow = 5;
    options.budgets.forEach((b, idx) => {
      const rIdx = startRow + idx;
      const limit = roundMoney(b.limitAmount);
      const spent = roundMoney(b.spentAmount);
      const evalStatus = evaluateBudgetStatus(b);
      const statusLabel =
        evalStatus.status === "over"
          ? "Over Budget"
          : evalStatus.status === "warning"
            ? "Near Limit"
            : "On Track";

      const row = ws.getRow(rIdx);
      row.values = [
        b.categoryName,
        limit,
        spent,
        { formula: `B${rIdx}-C${rIdx}`, result: roundMoney(limit - spent) },
        {
          formula: `IF(B${rIdx}>0,C${rIdx}/B${rIdx},0)`,
          result: limit > 0 ? spent / limit : 0,
        },
        statusLabel,
      ];
      row.height = 20;
      widths[0] = Math.max(widths[0], b.categoryName.length);

      const bg = idx % 2 === 1 ? lightBandArgb : "FFFFFFFF";
      for (let c = 1; c <= 6; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: bg },
        };
        cell.alignment = {
          horizontal: c === 1 ? "left" : c === 6 ? "center" : "right",
          vertical: "middle",
        };
      }
      row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF1E293B" } };
      row.getCell(2).numFmt = INR_CURRENCY_FMT;
      row.getCell(3).numFmt = INR_CURRENCY_FMT;
      row.getCell(4).numFmt = INR_CURRENCY_FMT;
      row.getCell(4).font = {
        bold: true,
        size: 10,
        color: { argb: limit - spent < 0 ? "FFE11D48" : "FF047857" },
      };
      row.getCell(5).numFmt = PERCENT_FMT;
      row.getCell(6).font = {
        bold: true,
        size: 9.5,
        color: {
          argb:
            evalStatus.status === "over"
              ? "FFE11D48"
              : evalStatus.status === "warning"
                ? "FFD97706"
                : "FF047857",
        },
      };
    });

    const totalRowIdx = startRow + options.budgets.length;
    const totalLimit = roundMoney(
      options.budgets.reduce((s, b) => s + b.limitAmount, 0)
    );
    const totalSpent = roundMoney(
      options.budgets.reduce((s, b) => s + b.spentAmount, 0)
    );
    const totalRow = ws.getRow(totalRowIdx);
    totalRow.values = [
      "Total",
      { formula: `SUM(B${startRow}:B${totalRowIdx - 1})`, result: totalLimit },
      { formula: `SUM(C${startRow}:C${totalRowIdx - 1})`, result: totalSpent },
      {
        formula: `B${totalRowIdx}-C${totalRowIdx}`,
        result: roundMoney(totalLimit - totalSpent),
      },
      {
        formula: `IF(B${totalRowIdx}>0,C${totalRowIdx}/B${totalRowIdx},0)`,
        result: totalLimit > 0 ? totalSpent / totalLimit : 0,
      },
      "",
    ];
    totalRow.height = 22;
    for (let c = 1; c <= 6; c += 1) {
      const cell = totalRow.getCell(c);
      cell.border = thinBorder;
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: totalBgArgb },
      };
      cell.font = { bold: true, size: 10.5, color: { argb: "FF0F172A" } };
      cell.alignment = {
        horizontal: c === 1 ? "left" : c === 6 ? "center" : "right",
        vertical: "middle",
      };
    }
    totalRow.getCell(2).numFmt = INR_CURRENCY_FMT;
    totalRow.getCell(3).numFmt = INR_CURRENCY_FMT;
    totalRow.getCell(4).numFmt = INR_CURRENCY_FMT;
    totalRow.getCell(5).numFmt = PERCENT_FMT;

    ws.columns = autoFitColumns(
      widths,
      [20, 17, 17, 18, 12, 14],
      [38, 22, 22, 24, 15, 16]
    );
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: totalRowIdx - 1, column: 6 },
    };
  }

  // 5. Shared Expenses Sheet
  if (
    options.includeShared &&
    (hasSharedData || (!hasPrimarySheet && !options.includeLoans))
  ) {
    const ws = workbook.addWorksheet("Shared Expenses", {
      properties: { tabColor: { argb: "FF6366F1" } },
    });
    sheetNames.push("Shared Expenses");

    addSheetBanner(
      ws,
      "Shared Expense Balances",
      `As of ${options.generatedLabel}  |  Separate from personal Income & Expenses`,
      3
    );

    const headerRow = ws.getRow(4);
    headerRow.values = ["Metric", "Value", "Notes"];
    applyHeaderStyle(headerRow, 3, accentArgb, ["left", "right", "left"]);

    const rows: {
      label: string;
      val: number | { formula: string; result: number };
      numFmt: string;
      colorArgb: string;
      note: string;
      highlight?: boolean;
    }[] = [
      {
        label: "Owed to You",
        val: roundMoney(options.shared.youAreOwed),
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FF047857",
        note: "Confirmed pending amounts others owe you",
      },
      {
        label: "You Owe",
        val: roundMoney(options.shared.youOwe),
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FFE11D48",
        note: "Confirmed pending amounts you owe others",
      },
      {
        label: "Net Shared Balance",
        val: {
          formula: "B5-B6",
          result: roundMoney(
            options.shared.youAreOwed - options.shared.youOwe
          ),
        },
        numFmt: INR_CURRENCY_FMT,
        colorArgb: "FF0F172A",
        note: "Positive means net owed to you",
        highlight: true,
      },
      {
        label: "Pending Confirmations",
        val: options.shared.pendingConfirmations,
        numFmt: INT_FMT,
        colorArgb: "FFD97706",
        note: "Settlements awaiting confirmation",
      },
    ];

    rows.forEach((item, idx) => {
      const row = ws.getRow(5 + idx);
      row.values = [item.label, item.val, item.note];
      row.height = 22;
      const bg = item.highlight
        ? totalBgArgb
        : idx % 2 === 1
          ? lightBandArgb
          : "FFFFFFFF";
      for (let c = 1; c <= 3; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: bg },
        };
        cell.alignment = {
          horizontal: c === 2 ? "right" : "left",
          vertical: "middle",
        };
      }
      row.getCell(1).font = { bold: true, size: 10.5, color: { argb: "FF1E293B" } };
      row.getCell(2).font = {
        bold: true,
        size: 10.5,
        color: { argb: item.colorArgb },
      };
      row.getCell(2).numFmt = item.numFmt;
      row.getCell(3).font = { size: 9.5, color: { argb: "FF64748B" } };
    });

    ws.columns = [{ width: 26 }, { width: 20 }, { width: 42 }];
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + rows.length, column: 3 },
    };
  }

  // 6. Loans Sheet
  if (options.includeLoans && (hasLoanData || !hasPrimarySheet)) {
    const ws = workbook.addWorksheet("Loans", {
      properties: { tabColor: { argb: "FF7C3AED" } },
    });
    sheetNames.push("Loans");

    const loanTotals = calculateLoanTotals(options.loans);

    addSheetBanner(
      ws,
      "Loan Summary",
      `As of ${options.generatedLabel}  |  Tracked separately from Income & Expenses`,
      3
    );

    const headerRow = ws.getRow(4);
    headerRow.values = ["Metric", "Amount (INR)", "Notes"];
    applyHeaderStyle(headerRow, 3, sidebarArgb, ["left", "right", "left"]);

    const rows: {
      label: string;
      val: number | { formula: string; result: number };
      colorArgb: string;
      note: string;
      highlight?: boolean;
    }[] = [
      {
        label: "Total Lent",
        val: roundMoney(options.loans.totalLent),
        colorArgb: "FF1E293B",
        note: "Total money lent to others",
      },
      {
        label: "Lent Repaid",
        val: roundMoney(options.loans.lentRepaid),
        colorArgb: "FF475569",
        note: "Repayments received",
      },
      {
        label: "Lent Remaining",
        val: {
          formula: "MAX(0,B5-B6)",
          result: roundMoney(loanTotals.lentRemaining),
        },
        colorArgb: "FF047857",
        note: "Outstanding amount owed to you",
        highlight: true,
      },
      {
        label: "Total Borrowed",
        val: roundMoney(options.loans.totalBorrowed),
        colorArgb: "FF1E293B",
        note: "Total money borrowed",
      },
      {
        label: "Borrowed Repaid",
        val: roundMoney(options.loans.borrowedRepaid),
        colorArgb: "FF475569",
        note: "Repayments made",
      },
      {
        label: "Borrowed Remaining",
        val: {
          formula: "MAX(0,B8-B9)",
          result: roundMoney(loanTotals.borrowedRemaining),
        },
        colorArgb: "FFD97706",
        note: "Outstanding amount you owe",
        highlight: true,
      },
      {
        label: "Net Loan Position",
        val: {
          formula: "B7-B10",
          result: roundMoney(loanTotals.netLoanPosition),
        },
        colorArgb: "FF0F172A",
        note: "Lent Remaining minus Borrowed Remaining",
        highlight: true,
      },
    ];

    rows.forEach((item, idx) => {
      const row = ws.getRow(5 + idx);
      row.values = [item.label, item.val, item.note];
      row.height = 22;
      const bg = item.highlight
        ? totalBgArgb
        : idx % 2 === 1
          ? lightBandArgb
          : "FFFFFFFF";
      for (let c = 1; c <= 3; c += 1) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: bg },
        };
        cell.alignment = {
          horizontal: c === 2 ? "right" : "left",
          vertical: "middle",
        };
      }
      row.getCell(1).font = { bold: true, size: 10.5, color: { argb: "FF1E293B" } };
      row.getCell(2).font = {
        bold: true,
        size: 10.5,
        color: { argb: item.colorArgb },
      };
      row.getCell(2).numFmt = INR_CURRENCY_FMT;
      row.getCell(3).font = { size: 9.5, color: { argb: "FF64748B" } };
    });

    ws.columns = [{ width: 24 }, { width: 20 }, { width: 42 }];
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + rows.length, column: 3 },
    };
  }

  if (sheetNames.length === 0) {
    throw new Error("No data available for the selected report sections.");
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const bytes =
    buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer as ArrayBuffer);
  const blob = new Blob([bytes.slice()], { type: XLSX_MIME_TYPE });
  const base64 = bytesToBase64(bytes);
  const filename = sanitizeExcelFilename(options.fromDate, options.toDate);

  return {
    blob,
    base64,
    filename,
    sheetCount: sheetNames.length,
    sheetNames,
  };
}

export function downloadExcelInBrowser(blob: Blob, filename: string): void {
  downloadBlobInBrowser(blob, filename);
}

import type {
  BudgetItem,
  LoanSummaryData,
  SharedExpenseSummaryData,
  TransactionRecord,
} from "@/types/finance";
import type { CategoryBreakdownItem } from "@/lib/calculations/dashboard";
import { calculateLoanTotals } from "@/lib/calculations/dashboard";

export interface PdfExportOptions {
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

export interface GeneratedPdfResult {
  blob: Blob;
  base64: string;
  filename: string;
  pageCount: number;
  usedRupeeFont: boolean;
}

interface NativePdfBridge {
  savePdfWithPicker?: (base64Data: string, filename: string) => void;
  sharePdf?: (base64Data: string, filename: string) => void;
}

export interface NativePdfResultPayload {
  status: "saved" | "shared" | "cancelled" | "error";
  message: string;
  filename: string;
}

let cachedRegularBase64: string | null = null;
let cachedBoldBase64: string | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function fetchFontBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch font: ${res.status}`);
  }
  const buffer = await res.arrayBuffer();
  return arrayBufferToBase64(buffer);
}

async function ensureUnicodeFonts(): Promise<{
  regular: string;
  bold: string;
} | null> {
  try {
    if (!cachedRegularBase64) {
      cachedRegularBase64 = await fetchFontBase64("/fonts/NotoSans-Regular.ttf");
    }
    if (!cachedBoldBase64) {
      cachedBoldBase64 = await fetchFontBase64("/fonts/NotoSans-Bold.ttf");
    }
    return { regular: cachedRegularBase64, bold: cachedBoldBase64 };
  } catch {
    return null;
  }
}

function hexToRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

const indianWhole = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});
const indianDecimal = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function fmtPdfINR(amount: number, useSymbol: boolean, decimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const formatted = decimals
    ? indianDecimal.format(abs)
    : indianWhole.format(Math.round(abs));
  const prefix = useSymbol ? "₹" : "Rs. ";
  return `${neg ? "-" : ""}${prefix}${formatted}`;
}

function fmtPdfSignedINR(
  amount: number,
  type: "income" | "expense" | "savings",
  useSymbol: boolean
): string {
  const abs = Math.abs(Number.isFinite(amount) ? amount : 0);
  const showDecimals = !Number.isInteger(abs);
  const base = fmtPdfINR(abs, useSymbol, showDecimals);
  if (type === "income") return `+${base}`;
  if (type === "savings") return base;
  return `-${base}`;
}

function sanitizeFilename(fromDate: string, toDate: string): string {
  const cleanFrom = (fromDate || "start").replace(/[^0-9-]/g, "");
  const cleanTo = (toDate || "end").replace(/[^0-9-]/g, "");
  return `myexpenseview-report-${cleanFrom}-to-${cleanTo}.pdf`;
}

export async function generateReportPdf(
  options: PdfExportOptions,
  onProgress?: (label: string) => void
): Promise<GeneratedPdfResult> {
  onProgress?.("Preparing PDF layout...");
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  onProgress?.("Loading Indian Rupee font...");
  const unicodeFonts = await ensureUnicodeFonts();
  let fontFamily = "helvetica";
  let useRupeeSymbol = false;

  if (unicodeFonts) {
    doc.addFileToVFS("NotoSans-Regular.ttf", unicodeFonts.regular);
    doc.addFileToVFS("NotoSans-Bold.ttf", unicodeFonts.bold);
    doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
    doc.addFont("NotoSans-Bold.ttf", "NotoSans", "bold");
    fontFamily = "NotoSans";
    useRupeeSymbol = true;
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const accentRgb = hexToRgb(options.accentHex, [91, 107, 232]);
  const sidebarRgb = hexToRgb(options.sidebarHex, [19, 38, 96]);

  const ensureSpace = (neededMm: number, currentY: number): number => {
    if (currentY + neededMm > pageHeight - 18) {
      doc.addPage();
      return 18;
    }
    return currentY;
  };

  onProgress?.("Rendering report sections...");

  // Branded Header Banner
  doc.setFillColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
  doc.roundedRect(marginX, 12, contentWidth, 28, 4, 4, "F");

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(9);
  doc.setTextColor(210, 222, 255);
  doc.text("MYEXPENSEVIEW STATEMENT", marginX + 7, 20.5);

  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(options.title, marginX + 7, 28.5, { maxWidth: contentWidth - 65 });

  doc.setFont(fontFamily, "normal");
  doc.setFontSize(9);
  doc.setTextColor(220, 228, 250);
  doc.text(`Period: ${options.fromDate} to ${options.toDate}`, marginX + 7, 35);

  doc.text(`Generated: ${options.generatedLabel}`, pageWidth - marginX - 7, 35, {
    align: "right",
  });

  let y = 48;

  // Section 1: Financial Summary
  if (options.includeSummary) {
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(11);
    doc.setTextColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
    doc.text("Financial Summary", marginX, y);
    y += 4;

    const cards: { label: string; value: string; color: [number, number, number] }[] = [
      {
        label: "Total Income",
        value: fmtPdfINR(options.totalIncome, useRupeeSymbol),
        color: [16, 148, 108],
      },
      {
        label: "Total Expenses",
        value: fmtPdfINR(options.totalExpenses, useRupeeSymbol),
        color: [225, 67, 72],
      },
      {
        label: "Net Balance",
        value: fmtPdfINR(options.netBalance, useRupeeSymbol),
        color: [20, 34, 84],
      },
      {
        label: "Recorded Savings",
        value: fmtPdfINR(options.recordedSavings, useRupeeSymbol),
        color: [109, 74, 219],
      },
      {
        label: "Surplus Rate",
        value: `${options.savingsRate}%`,
        color: accentRgb,
      },
    ];

    const gap = 3;
    const cardW = (contentWidth - gap * (cards.length - 1)) / cards.length;
    const cardH = 19;

    cards.forEach((card, idx) => {
      const cx = marginX + idx * (cardW + gap);
      doc.setFillColor(245, 247, 253);
      doc.setDrawColor(224, 230, 245);
      doc.roundedRect(cx, y, cardW, cardH, 2.5, 2.5, "FD");

      doc.setFont(fontFamily, "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(95, 110, 148);
      doc.text(card.label, cx + 3, y + 6.5);

      doc.setFont(fontFamily, "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(card.color[0], card.color[1], card.color[2]);
      doc.text(card.value, cx + 3, y + 14.2, { maxWidth: cardW - 5 });
    });

    y += cardH + 9;
  }

  // Helper to read last AutoTable Y position cleanly
  const getLastTableY = (fallback: number): number => {
    const docWithTable = doc as typeof doc & { lastAutoTable?: { finalY?: number } };
    return docWithTable.lastAutoTable?.finalY ?? fallback;
  };

  // Section 2: Category Breakdown
  if (options.includeCategories && options.categories.length > 0) {
    y = ensureSpace(28, y);
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(11);
    doc.setTextColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
    doc.text("Category Breakdown", marginX, y);
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [["Category", "Entries", "Amount (INR)", "Share"]],
      body: options.categories.map((cat) => [
        cat.name,
        String(cat.count),
        fmtPdfINR(cat.amount, useRupeeSymbol),
        `${cat.percentage}%`,
      ]),
      styles: {
        font: fontFamily,
        fontSize: 8.8,
        cellPadding: 2.8,
        textColor: [30, 41, 59],
        lineColor: [229, 234, 245],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: accentRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 254],
      },
      columnStyles: {
        1: { halign: "center", cellWidth: 22 },
        2: { halign: "right", cellWidth: 38, fontStyle: "bold" },
        3: { halign: "right", cellWidth: 22 },
      },
    });

    y = getLastTableY(y) + 9;
  }

  // Section 3: Budget Comparison
  if (options.includeBudgets && options.budgets.length > 0) {
    y = ensureSpace(28, y);
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(11);
    doc.setTextColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
    doc.text("Budget Comparison", marginX, y);
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [["Category", "Limit", "Spent", "Remaining"]],
      body: options.budgets.map((b) => [
        b.categoryName,
        fmtPdfINR(b.limitAmount, useRupeeSymbol),
        fmtPdfINR(b.spentAmount, useRupeeSymbol),
        fmtPdfINR(b.limitAmount - b.spentAmount, useRupeeSymbol),
      ]),
      styles: {
        font: fontFamily,
        fontSize: 8.8,
        cellPadding: 2.8,
        textColor: [30, 41, 59],
        lineColor: [229, 234, 245],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: sidebarRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 254],
      },
      columnStyles: {
        1: { halign: "right", cellWidth: 34 },
        2: { halign: "right", cellWidth: 34 },
        3: { halign: "right", cellWidth: 34, fontStyle: "bold" },
      },
    });

    y = getLastTableY(y) + 9;
  }

  // Section 4: Transactions (multi-page supported with repeating header)
  if (options.includeTransactions) {
    y = ensureSpace(28, y);
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(11);
    doc.setTextColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
    doc.text(`Transactions (${options.transactions.length})`, marginX, y);
    y += 3.5;

    if (options.transactions.length === 0) {
      doc.setFont(fontFamily, "normal");
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text("No transactions recorded in this date range.", marginX, y + 4);
      y += 12;
    } else {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX, bottom: 18 },
        showHead: "everyPage",
        head: [["Date", "Category", "Description", "Method", "Amount"]],
        body: options.transactions.map((tx) => [
          tx.date,
          tx.categoryName,
          tx.description || tx.categoryName,
          tx.paymentMethod,
          fmtPdfSignedINR(tx.amount, tx.type, useRupeeSymbol),
        ]),
        styles: {
          font: fontFamily,
          fontSize: 8.1,
          cellPadding: 2.5,
          textColor: [30, 41, 59],
          lineColor: [229, 234, 245],
          lineWidth: 0.2,
          overflow: "linebreak",
        },
        headStyles: {
          fillColor: sidebarRgb,
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 8.1,
        },
        alternateRowStyles: {
          fillColor: [248, 250, 254],
        },
        columnStyles: {
          0: { cellWidth: 23 },
          1: { cellWidth: 32, fontStyle: "bold" },
          2: { cellWidth: "auto" },
          3: { cellWidth: 26 },
          4: { halign: "right", cellWidth: 30, fontStyle: "bold" },
        },
        didParseCell: (hookData) => {
          if (hookData.section === "body" && hookData.column.index === 4) {
            const tx = options.transactions[hookData.row.index];
            if (!tx) return;
            if (tx.type === "income") {
              hookData.cell.styles.textColor = [16, 148, 108];
            } else if (tx.type === "savings") {
              hookData.cell.styles.textColor = [109, 74, 219];
            } else {
              hookData.cell.styles.textColor = [30, 41, 59];
            }
          }
        },
      });

      y = getLastTableY(y) + 9;
    }
  }

  // Section 5: Shared Expenses
  if (options.includeShared) {
    y = ensureSpace(24, y);
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(11);
    doc.setTextColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
    doc.text("Shared Expense Balances", marginX, y);
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [["Balance Type", "Amount (INR)"]],
      body: [
        ["Owed to You", fmtPdfINR(options.shared.youAreOwed, useRupeeSymbol)],
        ["You Owe", fmtPdfINR(options.shared.youOwe, useRupeeSymbol)],
      ],
      styles: {
        font: fontFamily,
        fontSize: 8.8,
        cellPadding: 2.8,
        textColor: [30, 41, 59],
        lineColor: [229, 234, 245],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: accentRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        1: { halign: "right", cellWidth: 42, fontStyle: "bold" },
      },
    });

    y = getLastTableY(y) + 9;
  }

  // Section 6: Loan Summary
  if (options.includeLoans) {
    y = ensureSpace(28, y);
    const loanTotals = calculateLoanTotals(options.loans);
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(11);
    doc.setTextColor(sidebarRgb[0], sidebarRgb[1], sidebarRgb[2]);
    doc.text("Loan Summary (Separate from Income & Expenses)", marginX, y);
    y += 3.5;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [["Metric", "Amount (INR)"]],
      body: [
        ["Total Lent", fmtPdfINR(options.loans.totalLent, useRupeeSymbol)],
        ["Lent Remaining", fmtPdfINR(loanTotals.lentRemaining, useRupeeSymbol)],
        ["Total Borrowed", fmtPdfINR(options.loans.totalBorrowed, useRupeeSymbol)],
        [
          "Borrowed Remaining",
          fmtPdfINR(loanTotals.borrowedRemaining, useRupeeSymbol),
        ],
      ],
      styles: {
        font: fontFamily,
        fontSize: 8.8,
        cellPadding: 2.8,
        textColor: [30, 41, 59],
        lineColor: [229, 234, 245],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: sidebarRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        1: { halign: "right", cellWidth: 42, fontStyle: "bold" },
      },
    });
  }

  // Page Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont(fontFamily, "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "MyExpenseView — Personal Finance Report",
      marginX,
      pageHeight - 8.5
    );
    doc.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 8.5,
      { align: "right" }
    );
  }

  onProgress?.("Finalizing PDF file...");
  const filename = sanitizeFilename(options.fromDate, options.toDate);
  const blob = doc.output("blob");
  const dataUri = doc.output("datauristring");
  const base64 = dataUri.includes(",") ? dataUri.split(",")[1] : dataUri;

  return {
    blob,
    base64,
    filename,
    pageCount: totalPages,
    usedRupeeFont: useRupeeSymbol,
  };
}

function getNativeBridge(): NativePdfBridge | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { MyExpenseViewNative?: NativePdfBridge };
  return win.MyExpenseViewNative ?? null;
}

export function isAndroidNativePdfSupported(): boolean {
  const bridge = getNativeBridge();
  return typeof bridge?.savePdfWithPicker === "function";
}

export function downloadPdfInBrowser(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function dispatchPdfToAndroid(
  mode: "save" | "share",
  base64: string,
  filename: string
): Promise<NativePdfResultPayload> {
  const bridge = getNativeBridge();
  if (!bridge) {
    return Promise.resolve({
      status: "error",
      message: "Android native bridge is unavailable.",
      filename,
    });
  }

  return new Promise((resolve) => {
    const win = window as Window & {
      __mevPdfResult?: (payload: NativePdfResultPayload) => void;
    };

    const timeout = window.setTimeout(() => {
      win.__mevPdfResult = undefined;
      resolve({
        status: mode === "share" ? "shared" : "saved",
        message:
          mode === "share"
            ? "Share sheet opened."
            : "PDF save flow started.",
        filename,
      });
    }, 60_000);

    win.__mevPdfResult = (payload: NativePdfResultPayload) => {
      window.clearTimeout(timeout);
      win.__mevPdfResult = undefined;
      resolve(payload);
    };

    try {
      if (mode === "save" && typeof bridge.savePdfWithPicker === "function") {
        bridge.savePdfWithPicker(base64, filename);
      } else if (mode === "share" && typeof bridge.sharePdf === "function") {
        bridge.sharePdf(base64, filename);
      } else {
        window.clearTimeout(timeout);
        win.__mevPdfResult = undefined;
        resolve({
          status: "error",
          message: "This Android app version does not support PDF actions yet.",
          filename,
        });
      }
    } catch (err) {
      window.clearTimeout(timeout);
      win.__mevPdfResult = undefined;
      resolve({
        status: "error",
        message: err instanceof Error ? err.message : "Failed to launch PDF action.",
        filename,
      });
    }
  });
}

import type {
  BudgetItem,
  LoanSummaryData,
  SharedExpenseSummaryData,
  TransactionRecord,
} from "@/types/finance";
import type { CategoryBreakdownItem } from "@/lib/calculations/dashboard";

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface CsvExportOptions {
  title: string;
  fromDate: string;
  toDate: string;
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

export function buildReportCsv(options: CsvExportOptions): string {
  const rows: string[] = [];
  const pushRow = (cells: (string | number | null | undefined)[]) =>
    rows.push(cells.map(escapeCsvCell).join(","));

  pushRow(["MyExpenseView Report", options.title]);
  pushRow(["Date Range", `${options.fromDate} to ${options.toDate}`]);
  pushRow([]);

  if (options.includeSummary) {
    pushRow(["SUMMARY"]);
    pushRow(["Metric", "Amount (INR)"]);
    pushRow(["Total Income", options.totalIncome.toFixed(2)]);
    pushRow(["Total Expenses", options.totalExpenses.toFixed(2)]);
    pushRow(["Net Balance (Income - Expenses)", options.netBalance.toFixed(2)]);
    pushRow(["Recorded Savings (Separate)", options.recordedSavings.toFixed(2)]);
    pushRow(["Surplus Rate (%)", options.savingsRate]);
    pushRow([]);
  }

  if (options.includeCategories && options.categories.length > 0) {
    pushRow(["CATEGORY BREAKDOWN"]);
    pushRow(["Category", "Transactions", "Amount (INR)", "Share (%)"]);
    for (const cat of options.categories) {
      pushRow([cat.name, cat.count, cat.amount.toFixed(2), cat.percentage]);
    }
    pushRow([]);
  }

  if (options.includeBudgets && options.budgets.length > 0) {
    pushRow(["BUDGET COMPARISON"]);
    pushRow(["Category", "Limit (INR)", "Spent (INR)", "Remaining (INR)"]);
    for (const b of options.budgets) {
      pushRow([
        b.categoryName,
        b.limitAmount.toFixed(2),
        b.spentAmount.toFixed(2),
        (b.limitAmount - b.spentAmount).toFixed(2),
      ]);
    }
    pushRow([]);
  }

  if (options.includeTransactions && options.transactions.length > 0) {
    pushRow(["TRANSACTIONS"]);
    pushRow([
      "Date",
      "Type",
      "Category",
      "Description",
      "Payment Method",
      "Amount (INR)",
    ]);
    for (const tx of options.transactions) {
      pushRow([
        tx.date,
        tx.type,
        tx.categoryName,
        tx.description || tx.categoryName,
        tx.paymentMethod,
        tx.amount.toFixed(2),
      ]);
    }
    pushRow([]);
  }

  if (options.includeShared) {
    pushRow(["SHARED EXPENSES"]);
    pushRow(["Owed to You (INR)", options.shared.youAreOwed.toFixed(2)]);
    pushRow(["You Owe (INR)", options.shared.youOwe.toFixed(2)]);
    pushRow([]);
  }

  if (options.includeLoans) {
    pushRow(["LOAN SUMMARY"]);
    pushRow(["Total Lent (INR)", options.loans.totalLent.toFixed(2)]);
    pushRow(["Lent Repaid (INR)", options.loans.lentRepaid.toFixed(2)]);
    pushRow(["Total Borrowed (INR)", options.loans.totalBorrowed.toFixed(2)]);
    pushRow(["Borrowed Repaid (INR)", options.loans.borrowedRepaid.toFixed(2)]);
  }

  return rows.join("\n");
}

export function triggerCsvDownload(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

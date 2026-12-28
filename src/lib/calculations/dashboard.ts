import {
  addDays,
  addMonths,
  addWeeks,
  format,
  parseISO,
  subMonths,
} from "date-fns";
import type {
  BudgetItem,
  DailySpendPoint,
  LoanSummaryData,
  MonthlyCashflowPoint,
  RecurrenceFrequency,
  SharedExpenseSummaryData,
  TransactionRecord,
} from "@/types/finance";

export interface DashboardSummaryMetrics {
  totalIncome: number;
  totalExpenses: number;
  recordedSavings: number;
  currentBalance: number;
  calculatedSurplus: number;
  savingsAmount: number;
  savingsRate: number; // calculated surplus rate: (income - expenses) / income * 100
  overallBudgetLimit: number;
  budgetRemaining: number;
  budgetUsedPercent: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  amount: number;
  percentage: number;
  color: string;
  icon: string;
  count: number;
}

export interface BudgetStatusResult {
  percentage: number;
  remaining: number;
  status: "safe" | "warning" | "over";
}

export function calculateDashboardSummary(
  transactions: TransactionRecord[],
  overallBudgetLimit: number
): DashboardSummaryMetrics {
  let totalIncome = 0;
  let totalExpenses = 0;
  let recordedSavings = 0;

  for (const tx of transactions) {
    if (tx.type === "income") {
      totalIncome += tx.amount;
    } else if (tx.type === "expense") {
      totalExpenses += tx.amount;
    } else if (tx.type === "savings") {
      recordedSavings += tx.amount;
    }
  }

  const currentBalance = totalIncome - totalExpenses;
  const calculatedSurplus = Math.max(0, currentBalance);
  const savingsRate =
    totalIncome > 0 ? Math.round((currentBalance / totalIncome) * 100) : 0;
  const budgetRemaining = overallBudgetLimit - totalExpenses;
  const budgetUsedPercent =
    overallBudgetLimit > 0
      ? Math.round((totalExpenses / overallBudgetLimit) * 100)
      : 0;

  return {
    totalIncome,
    totalExpenses,
    recordedSavings,
    currentBalance,
    calculatedSurplus,
    savingsAmount: recordedSavings,
    savingsRate,
    overallBudgetLimit,
    budgetRemaining,
    budgetUsedPercent,
  };
}

export function calculateExpenseBreakdown(
  transactions: TransactionRecord[],
  paletteColors: string[]
): CategoryBreakdownItem[] {
  const expenses = transactions.filter((t) => t.type === "expense");
  const total = expenses.reduce((acc, t) => acc + t.amount, 0);

  const grouped = new Map<
    string,
    { categoryId: string; name: string; amount: number; icon: string; color: string; count: number }
  >();

  for (const tx of expenses) {
    const existing = grouped.get(tx.categoryName);
    if (existing) {
      existing.amount += tx.amount;
      existing.count += 1;
    } else {
      grouped.set(tx.categoryName, {
        categoryId: tx.categoryId,
        name: tx.categoryName,
        amount: tx.amount,
        icon: tx.categoryIcon,
        color: tx.categoryColor,
        count: 1,
      });
    }
  }

  return Array.from(grouped.values())
    .sort((a, b) => b.amount - a.amount)
    .map((item, idx) => ({
      ...item,
      color: paletteColors[idx % paletteColors.length] ?? item.color,
      percentage: total > 0 ? Math.round((item.amount / total) * 100) : 0,
    }));
}

export function evaluateBudgetStatus(budget: BudgetItem): BudgetStatusResult {
  const remaining = budget.limitAmount - budget.spentAmount;
  const percentage =
    budget.limitAmount > 0
      ? Math.round((budget.spentAmount / budget.limitAmount) * 100)
      : 0;

  let status: "safe" | "warning" | "over" = "safe";
  if (budget.spentAmount > budget.limitAmount) {
    status = "over";
  } else if (percentage >= budget.warningThreshold) {
    status = "warning";
  }

  return { percentage, remaining, status };
}

export function calculateSharedNet(shared: SharedExpenseSummaryData): number {
  return shared.youAreOwed - shared.youOwe;
}

export function calculateLoanTotals(loans: LoanSummaryData) {
  const lentRemaining = Math.max(0, loans.totalLent - loans.lentRepaid);
  const borrowedRemaining = Math.max(0, loans.totalBorrowed - loans.borrowedRepaid);
  return {
    lentRemaining,
    borrowedRemaining,
    netLoanPosition: lentRemaining - borrowedRemaining,
  };
}

export function buildDailySpendingTrend(
  transactions: TransactionRecord[]
): DailySpendPoint[] {
  const dailyMap = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    dailyMap.set(tx.date, (dailyMap.get(tx.date) ?? 0) + tx.amount);
  }
  return Array.from(dailyMap.entries())
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, amount]) => {
      let label = date;
      try {
        label = format(parseISO(date), "MMM d");
      } catch {
        // keep raw iso string
      }
      return { label, date, amount };
    });
}

export function buildMonthlyComparison(
  allTransactions: TransactionRecord[],
  activeMonthKey: string,
  monthCount = 6
): MonthlyCashflowPoint[] {
  const [yearStr, monthStr] = activeMonthKey.split("-");
  const anchor = new Date(Number(yearStr), Number(monthStr) - 1, 1);

  const buckets: { key: string; label: string; income: number; expenses: number }[] = [];
  for (let i = monthCount - 1; i >= 0; i -= 1) {
    const dt = subMonths(anchor, i);
    buckets.push({
      key: format(dt, "yyyy-MM"),
      label: format(dt, "MMM"),
      income: 0,
      expenses: 0,
    });
  }

  const bucketMap = new Map(buckets.map((b) => [b.key, b]));
  for (const tx of allTransactions) {
    const monthKey = tx.date.slice(0, 7);
    const bucket = bucketMap.get(monthKey);
    if (!bucket) continue;
    if (tx.type === "income") {
      bucket.income += tx.amount;
    } else if (tx.type === "expense") {
      bucket.expenses += tx.amount;
    }
  }

  return buckets.map((b) => ({
    month: b.label,
    income: b.income,
    expenses: b.expenses,
  }));
}

export function getNextOccurrenceDate(
  isoDate: string,
  frequency: RecurrenceFrequency
): string {
  const base = parseISO(isoDate);
  const next =
    frequency === "daily"
      ? addDays(base, 1)
      : frequency === "weekly"
        ? addWeeks(base, 1)
        : addMonths(base, 1);
  return format(next, "yyyy-MM-dd");
}

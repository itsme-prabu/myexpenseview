import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from "date-fns";
import type { PaymentMethod, TransactionRecord } from "@/types/finance";
import { calculateDashboardSummary } from "@/lib/calculations/dashboard";
import { formatINR } from "@/lib/formatting/currency";

export type SpendingGranularity = "daily" | "weekly" | "monthly";
export type AnalyticsPeriodMode = "daily" | "weekly" | "monthly" | "custom";

export interface DateRange {
  fromDate: string;
  toDate: string;
}

export interface ComparisonPoint {
  label: string;
  income: number;
  expenses: number;
}

export interface PeriodPoint {
  label: string;
  amount: number;
}

export interface PaymentMethodStat {
  method: PaymentMethod;
  amount: number;
  count: number;
  percentage: number;
}

export interface AnalyticsSummary {
  totalIncome: number;
  totalExpenses: number;
  recordedSavings: number;
  netBalance: number;
  savingsRate: number;
  avgDailyExpense: number;
  daysInRange: number;
  highestCategory: { name: string; amount: number; color: string } | null;
  prevPeriodExpense: number;
  prevPeriodLabel: string;
  expenseChangePercent: number | null;
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return isValid(parseISO(value));
}

export function validateDateRange(
  fromDate: string,
  toDate: string
): string | null {
  if (!fromDate || !toDate) {
    return "Please select both a start date and an end date.";
  }
  if (!isValidDateString(fromDate) || !isValidDateString(toDate)) {
    return "Please enter valid dates in YYYY-MM-DD format.";
  }
  if (fromDate > toDate) {
    return "Start date cannot be after the end date.";
  }
  return null;
}

export function filterTransactionsByRange(
  transactions: TransactionRecord[],
  fromDate: string,
  toDate: string
): TransactionRecord[] {
  if (fromDate && toDate && fromDate > toDate) return [];
  return transactions.filter((tx) => {
    const txDate = tx.date.slice(0, 10);
    if (fromDate && txDate < fromDate) return false;
    if (toDate && txDate > toDate) return false;
    return true;
  });
}

export function getPreviousPeriodRange(
  fromDate: string,
  toDate: string,
  mode: AnalyticsPeriodMode = "custom"
): DateRange | null {
  if (!isValidDateString(fromDate) || !isValidDateString(toDate)) return null;
  const start = parseISO(fromDate);
  const end = parseISO(toDate);
  if (start > end) return null;

  if (mode === "daily") {
    const prev = format(subDays(start, 1), "yyyy-MM-dd");
    return { fromDate: prev, toDate: prev };
  }

  if (mode === "weekly") {
    return {
      fromDate: format(subDays(start, 7), "yyyy-MM-dd"),
      toDate: format(subDays(end, 7), "yyyy-MM-dd"),
    };
  }

  if (mode === "monthly") {
    const prevMonth = subMonths(start, 1);
    return {
      fromDate: format(startOfMonth(prevMonth), "yyyy-MM-dd"),
      toDate: format(endOfMonth(prevMonth), "yyyy-MM-dd"),
    };
  }

  const daysInRange = Math.max(1, differenceInCalendarDays(end, start) + 1);
  return {
    fromDate: format(subDays(start, daysInRange), "yyyy-MM-dd"),
    toDate: format(subDays(start, 1), "yyyy-MM-dd"),
  };
}

export function formatShortRangeLabel(fromDate: string, toDate: string): string {
  if (!isValidDateString(fromDate) || !isValidDateString(toDate)) return "";
  const start = parseISO(fromDate);
  const end = parseISO(toDate);
  if (fromDate === toDate) return format(start, "MMM d, yyyy");
  if (start.getFullYear() === end.getFullYear()) {
    if (start.getMonth() === end.getMonth()) {
      return `${format(start, "MMM d")} – ${format(end, "d, yyyy")}`;
    }
    return `${format(start, "MMM d")} – ${format(end, "MMM d, yyyy")}`;
  }
  return `${format(start, "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`;
}

export function computeAnalyticsSummary(
  allTransactions: TransactionRecord[],
  fromDate: string,
  toDate: string,
  periodMode: AnalyticsPeriodMode = "custom"
): AnalyticsSummary {
  const inRange = filterTransactionsByRange(allTransactions, fromDate, toDate);
  // Reuse Dashboard's summary helper so calculations stay identical across pages.
  const baseSummary = calculateDashboardSummary(inRange, 0);

  const catTotals = new Map<string, { name: string; amount: number; color: string }>();
  for (const tx of inRange) {
    if (tx.type !== "expense") continue;
    const existing = catTotals.get(tx.categoryName);
    if (existing) {
      existing.amount += tx.amount;
    } else {
      catTotals.set(tx.categoryName, {
        name: tx.categoryName,
        amount: tx.amount,
        color: tx.categoryColor,
      });
    }
  }

  let daysInRange = 1;
  if (isValidDateString(fromDate) && isValidDateString(toDate) && fromDate <= toDate) {
    daysInRange = Math.max(
      1,
      differenceInCalendarDays(parseISO(toDate), parseISO(fromDate)) + 1
    );
  }

  const avgDailyExpense = baseSummary.totalExpenses / daysInRange;
  const highestCategory =
    Array.from(catTotals.values()).sort((a, b) => b.amount - a.amount)[0] ??
    null;

  // Previous period comparison tailored to the active filter mode
  let prevPeriodExpense = 0;
  let prevPeriodLabel = "No prior data";
  let expenseChangePercent: number | null = null;
  const prevRange = getPreviousPeriodRange(fromDate, toDate, periodMode);
  if (prevRange) {
    prevPeriodLabel = formatShortRangeLabel(prevRange.fromDate, prevRange.toDate);
    const prevTx = filterTransactionsByRange(
      allTransactions,
      prevRange.fromDate,
      prevRange.toDate
    );
    prevPeriodExpense = prevTx
      .filter((t) => t.type === "expense")
      .reduce((acc, t) => acc + t.amount, 0);

    if (prevPeriodExpense > 0) {
      expenseChangePercent = Math.round(
        ((baseSummary.totalExpenses - prevPeriodExpense) / prevPeriodExpense) *
          100
      );
    }
  }

  return {
    totalIncome: baseSummary.totalIncome,
    totalExpenses: baseSummary.totalExpenses,
    recordedSavings: baseSummary.recordedSavings,
    netBalance: baseSummary.currentBalance,
    savingsRate: baseSummary.savingsRate,
    avgDailyExpense,
    daysInRange,
    highestCategory,
    prevPeriodExpense,
    prevPeriodLabel,
    expenseChangePercent,
  };
}

export function buildIncomeExpenseComparison(
  allTransactions: TransactionRecord[],
  fromDate: string,
  toDate: string,
  periodMode: AnalyticsPeriodMode
): { title: string; subtitle: string; points: ComparisonPoint[] } {
  if (!isValidDateString(fromDate) || !isValidDateString(toDate) || fromDate > toDate) {
    return {
      title: "Income vs Expenses",
      subtitle: "Select a valid range to compare cashflow",
      points: [],
    };
  }

  const start = parseISO(fromDate);
  const end = parseISO(toDate);

  if (periodMode === "daily") {
    const windowStart = subDays(start, 6);
    const buckets: { key: string; label: string; income: number; expenses: number }[] = [];
    for (let i = 0; i < 7; i += 1) {
      const dt = addDays(windowStart, i);
      buckets.push({
        key: format(dt, "yyyy-MM-dd"),
        label: format(dt, "MMM d"),
        income: 0,
        expenses: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const tx of allTransactions) {
      const bucket = map.get(tx.date.slice(0, 10));
      if (!bucket) continue;
      if (tx.type === "income") bucket.income += tx.amount;
      else if (tx.type === "expense") bucket.expenses += tx.amount;
    }
    return {
      title: "Income vs Expenses (7 Days)",
      subtitle: `Daily cashflow ending ${format(start, "MMM d, yyyy")}`,
      points: buckets.map(({ label, income, expenses }) => ({
        label,
        income,
        expenses,
      })),
    };
  }

  if (periodMode === "weekly") {
    const buckets: { key: string; label: string; income: number; expenses: number }[] = [];
    for (let dt = start; dt <= end; dt = addDays(dt, 1)) {
      buckets.push({
        key: format(dt, "yyyy-MM-dd"),
        label: format(dt, "EEE d"),
        income: 0,
        expenses: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const tx of allTransactions) {
      const bucket = map.get(tx.date.slice(0, 10));
      if (!bucket) continue;
      if (tx.type === "income") bucket.income += tx.amount;
      else if (tx.type === "expense") bucket.expenses += tx.amount;
    }
    return {
      title: "Income vs Expenses (Weekly)",
      subtitle: formatShortRangeLabel(fromDate, toDate),
      points: buckets.map(({ label, income, expenses }) => ({
        label,
        income,
        expenses,
      })),
    };
  }

  if (periodMode === "monthly") {
    const buckets: { key: string; label: string; income: number; expenses: number }[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const dt = subMonths(start, i);
      buckets.push({
        key: format(dt, "yyyy-MM"),
        label: format(dt, "MMM yy"),
        income: 0,
        expenses: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const tx of allTransactions) {
      const bucket = map.get(tx.date.slice(0, 7));
      if (!bucket) continue;
      if (tx.type === "income") bucket.income += tx.amount;
      else if (tx.type === "expense") bucket.expenses += tx.amount;
    }
    return {
      title: "Income vs Expenses (6 Months)",
      subtitle: `Monthly trajectory through ${format(start, "MMMM yyyy")}`,
      points: buckets.map(({ label, income, expenses }) => ({
        label,
        income,
        expenses,
      })),
    };
  }

  // Custom date range: pick appropriate bucket granularity automatically
  const spanDays = Math.max(1, differenceInCalendarDays(end, start) + 1);
  const inRange = filterTransactionsByRange(allTransactions, fromDate, toDate);
  const buckets = new Map<string, { sortKey: string; label: string; income: number; expenses: number }>();

  for (const tx of inRange) {
    if (tx.type !== "income" && tx.type !== "expense") continue;
    const txDate = tx.date.slice(0, 10);
    if (!isValidDateString(txDate)) continue;
    const dt = parseISO(txDate);
    let sortKey = txDate;
    let label = format(dt, "MMM d");
    if (spanDays > 92) {
      sortKey = format(dt, "yyyy-MM");
      label = format(dt, "MMM yy");
    } else if (spanDays > 14) {
      const wk = startOfWeek(dt, { weekStartsOn: 1 });
      sortKey = format(wk, "yyyy-MM-dd");
      label = `Wk ${format(wk, "MMM d")}`;
    }
    const existing = buckets.get(sortKey);
    if (existing) {
      if (tx.type === "income") existing.income += tx.amount;
      else existing.expenses += tx.amount;
    } else {
      buckets.set(sortKey, {
        sortKey,
        label,
        income: tx.type === "income" ? tx.amount : 0,
        expenses: tx.type === "expense" ? tx.amount : 0,
      });
    }
  }

  return {
    title: "Income vs Expenses (Custom Range)",
    subtitle: formatShortRangeLabel(fromDate, toDate),
    points: Array.from(buckets.values())
      .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
      .map(({ label, income, expenses }) => ({ label, income, expenses })),
  };
}

export function buildSpendingSeries(
  transactions: TransactionRecord[],
  granularity: SpendingGranularity
): PeriodPoint[] {
  const buckets = new Map<string, { sortKey: string; label: string; amount: number }>();

  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    let sortKey = tx.date;
    let label = tx.date;
    try {
      const dt = parseISO(tx.date);
      if (granularity === "daily") {
        sortKey = tx.date;
        label = format(dt, "MMM d");
      } else if (granularity === "weekly") {
        const weekStart = startOfWeek(dt, { weekStartsOn: 1 });
        sortKey = format(weekStart, "yyyy-MM-dd");
        label = `Wk ${format(weekStart, "MMM d")}`;
      } else {
        sortKey = format(dt, "yyyy-MM");
        label = format(dt, "MMM yyyy");
      }
    } catch {
      // leave raw
    }
    const existing = buckets.get(sortKey);
    if (existing) {
      existing.amount += tx.amount;
    } else {
      buckets.set(sortKey, { sortKey, label, amount: tx.amount });
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
    .map(({ label, amount }) => ({ label, amount }));
}

export function computePaymentMethodBreakdown(
  transactions: TransactionRecord[]
): PaymentMethodStat[] {
  const expenses = transactions.filter((t) => t.type === "expense");
  const total = expenses.reduce((acc, t) => acc + t.amount, 0);
  const grouped = new Map<PaymentMethod, { amount: number; count: number }>();

  for (const tx of expenses) {
    const existing = grouped.get(tx.paymentMethod);
    if (existing) {
      existing.amount += tx.amount;
      existing.count += 1;
    } else {
      grouped.set(tx.paymentMethod, { amount: tx.amount, count: 1 });
    }
  }

  return Array.from(grouped.entries())
    .map(([method, stats]) => ({
      method,
      amount: stats.amount,
      count: stats.count,
      percentage: total > 0 ? Math.round((stats.amount / total) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function generateFactualObservations(
  inRange: TransactionRecord[],
  allTransactions: TransactionRecord[],
  fromDate: string,
  toDate: string,
  periodMode: AnalyticsPeriodMode = "custom"
): string[] {
  const observations: string[] = [];
  const expenses = inRange.filter((t) => t.type === "expense");
  const income = inRange.filter((t) => t.type === "income");
  const savings = inRange.filter((t) => t.type === "savings");

  if (expenses.length === 0 && income.length === 0 && savings.length === 0) {
    return observations;
  }

  const totalExp = expenses.reduce((a, b) => a + b.amount, 0);
  const totalInc = income.reduce((a, b) => a + b.amount, 0);
  const totalSaved = savings.reduce((a, b) => a + b.amount, 0);

  if (totalSaved > 0) {
    observations.push(
      `You explicitly set aside ${formatINR(totalSaved)} in recorded savings across ${savings.length} ${savings.length === 1 ? "entry" : "entries"} (kept separate from expenses).`
    );
  }

  if (totalInc > 0) {
    const rate = Math.round(((totalInc - totalExp) / totalInc) * 100);
    observations.push(
      rate >= 0
        ? `Income minus expenses left a net surplus of ${formatINR(totalInc - totalExp)} (${rate}% surplus rate) during this period.`
        : `Expenses exceeded income by ${formatINR(totalExp - totalInc)} during this period.`
    );
  }

  // Payment method observation
  const methods = computePaymentMethodBreakdown(inRange);
  if (methods.length > 0) {
    const topMethod = methods[0];
    observations.push(
      `${topMethod.method} was your most used payment method, accounting for ${formatINR(topMethod.amount)} (${topMethod.percentage}% of expenses across ${topMethod.count} ${topMethod.count === 1 ? "entry" : "entries"}).`
    );
  }

  // Previous period category shift matching the active period mode
  const prevRange = getPreviousPeriodRange(fromDate, toDate, periodMode);
  if (prevRange) {
    const prevExpenses = filterTransactionsByRange(
      allTransactions,
      prevRange.fromDate,
      prevRange.toDate
    ).filter((t) => t.type === "expense");

    if (prevExpenses.length > 0) {
      const currentByCat = new Map<string, number>();
      const prevByCat = new Map<string, number>();
      for (const tx of expenses) {
        currentByCat.set(
          tx.categoryName,
          (currentByCat.get(tx.categoryName) ?? 0) + tx.amount
        );
      }
      for (const tx of prevExpenses) {
        prevByCat.set(
          tx.categoryName,
          (prevByCat.get(tx.categoryName) ?? 0) + tx.amount
        );
      }

      let biggestShift: { name: string; diff: number; pct: number } | null =
        null;
      for (const [name, currAmt] of currentByCat.entries()) {
        const prevAmt = prevByCat.get(name) ?? 0;
        if (prevAmt === 0) continue;
        const diff = currAmt - prevAmt;
        const pct = Math.round((diff / prevAmt) * 100);
        if (
          !biggestShift ||
          Math.abs(diff) > Math.abs(biggestShift.diff)
        ) {
          biggestShift = { name, diff, pct };
        }
      }

      if (biggestShift && biggestShift.diff !== 0) {
        const direction = biggestShift.diff > 0 ? "increased" : "decreased";
        observations.push(
          `${biggestShift.name} spending ${direction} by ${formatINR(Math.abs(biggestShift.diff))} (${biggestShift.pct > 0 ? "+" : ""}${biggestShift.pct}%) compared with ${formatShortRangeLabel(prevRange.fromDate, prevRange.toDate)}.`
        );
      }
    }
  }

  return observations;
}

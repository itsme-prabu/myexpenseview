import {
  differenceInCalendarDays,
  format,
  parseISO,
  startOfWeek,
  subDays,
} from "date-fns";
import type { PaymentMethod, TransactionRecord } from "@/types/finance";
import { formatINR } from "@/lib/formatting/currency";

export type SpendingGranularity = "daily" | "weekly" | "monthly";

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
  expenseChangePercent: number | null;
}

export function filterTransactionsByRange(
  transactions: TransactionRecord[],
  fromDate: string,
  toDate: string
): TransactionRecord[] {
  return transactions.filter((tx) => {
    if (fromDate && tx.date < fromDate) return false;
    if (toDate && tx.date > toDate) return false;
    return true;
  });
}

export function computeAnalyticsSummary(
  allTransactions: TransactionRecord[],
  fromDate: string,
  toDate: string
): AnalyticsSummary {
  const inRange = filterTransactionsByRange(allTransactions, fromDate, toDate);
  let totalIncome = 0;
  let totalExpenses = 0;
  let recordedSavings = 0;
  const catTotals = new Map<string, { name: string; amount: number; color: string }>();

  for (const tx of inRange) {
    if (tx.type === "income") {
      totalIncome += tx.amount;
    } else if (tx.type === "expense") {
      totalExpenses += tx.amount;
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
    } else if (tx.type === "savings") {
      recordedSavings += tx.amount;
    }
  }

  const netBalance = totalIncome - totalExpenses;
  const savingsRate =
    totalIncome > 0 ? Math.round((netBalance / totalIncome) * 100) : 0;

  let daysInRange = 30;
  if (fromDate && toDate) {
    try {
      daysInRange = Math.max(
        1,
        differenceInCalendarDays(parseISO(toDate), parseISO(fromDate)) + 1
      );
    } catch {
      daysInRange = 30;
    }
  }

  const avgDailyExpense = totalExpenses / daysInRange;
  const highestCategory =
    Array.from(catTotals.values()).sort((a, b) => b.amount - a.amount)[0] ??
    null;

  // Equal-length previous period comparison
  let prevPeriodExpense = 0;
  let expenseChangePercent: number | null = null;
  if (fromDate && toDate) {
    try {
      const prevEnd = format(subDays(parseISO(fromDate), 1), "yyyy-MM-dd");
      const prevStart = format(
        subDays(parseISO(fromDate), daysInRange),
        "yyyy-MM-dd"
      );
      const prevTx = filterTransactionsByRange(
        allTransactions,
        prevStart,
        prevEnd
      );
      prevPeriodExpense = prevTx
        .filter((t) => t.type === "expense")
        .reduce((acc, t) => acc + t.amount, 0);

      if (prevPeriodExpense > 0) {
        expenseChangePercent = Math.round(
          ((totalExpenses - prevPeriodExpense) / prevPeriodExpense) * 100
        );
      }
    } catch {
      expenseChangePercent = null;
    }
  }

  return {
    totalIncome,
    totalExpenses,
    recordedSavings,
    netBalance,
    savingsRate,
    avgDailyExpense,
    daysInRange,
    highestCategory,
    prevPeriodExpense,
    expenseChangePercent,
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
  toDate: string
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

  // Previous equal-length period category shift
  if (fromDate && toDate) {
    try {
      const days = Math.max(
        1,
        differenceInCalendarDays(parseISO(toDate), parseISO(fromDate)) + 1
      );
      const prevEnd = format(subDays(parseISO(fromDate), 1), "yyyy-MM-dd");
      const prevStart = format(subDays(parseISO(fromDate), days), "yyyy-MM-dd");
      const prevExpenses = filterTransactionsByRange(
        allTransactions,
        prevStart,
        prevEnd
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
            `${biggestShift.name} spending ${direction} by ${formatINR(Math.abs(biggestShift.diff))} (${biggestShift.pct > 0 ? "+" : ""}${biggestShift.pct}%) compared with the previous period.`
          );
        }
      }
    } catch {
      // skip comparison if dates invalid
    }
  }

  return observations;
}

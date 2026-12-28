export type ThemeId =
  | "lavender-blue"
  | "ocean-blue"
  | "mint-fresh"
  | "sunset"
  | "midnight"
  | "rose-gold";

export interface ThemePalette {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  preview: {
    sidebar: string;
    background: string;
    card: string;
    accent: string;
    cta: string;
  };
  charts: {
    income: string;
    expense: string;
    balance: string;
    savings: string;
    budget: string;
    series: string[];
  };
}

export type TransactionType = "income" | "expense" | "savings";

export type PaymentMethod =
  | "Cash"
  | "UPI"
  | "Debit Card"
  | "Credit Card"
  | "Bank Transfer"
  | "Other";

export type IncomeSource =
  | "Salary"
  | "Freelance"
  | "Business"
  | "Gift"
  | "Refund"
  | "Other";

export type RecurrenceFrequency = "daily" | "weekly" | "monthly";

export interface CategoryMeta {
  id: string;
  name: string;
  group: string;
  icon: string;
  color: string;
  type: TransactionType;
  parentId?: string | null;
  sortOrder?: number;
}

export interface RecurringRuleRecord {
  id: string;
  frequency: RecurrenceFrequency;
  nextDate: string;
  lastGeneratedDate?: string | null;
  active: boolean;
  template: {
    type: TransactionType;
    amount: number;
    categoryId: string;
    categoryName: string;
    description: string;
    paymentMethod: PaymentMethod;
  };
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  amount: number; // integer or 2-decimal INR
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  subcategory?: string;
  description: string;
  date: string; // ISO YYYY-MM-DD
  paymentMethod: PaymentMethod;
  status: "Completed" | "Received" | "Saved" | "Pending";
  isRecurring?: boolean;
  recurrenceFrequency?: RecurrenceFrequency;
  isShared?: boolean;
  receiptName?: string;
}

export interface BudgetItem {
  id: string;
  categoryId: string;
  categoryName: string;
  limitAmount: number;
  spentAmount: number;
  warningThreshold: number; // default 80
  month: number; // 1-12
  year: number;
}

export interface MonthlyCashflowPoint {
  month: string;
  income: number;
  expenses: number;
}

export interface DailySpendPoint {
  label: string;
  date: string;
  amount: number;
}

export interface SharedExpenseSummaryData {
  youOwe: number;
  youAreOwed: number;
  pendingConfirmations: number;
  activeBills: number;
  items: {
    id: string;
    name: string;
    contactType: "registered" | "manual";
    handle?: string;
    direction: "owed_to_you" | "you_owe";
    amount: number;
    title: string;
  }[];
}

export interface LoanSummaryData {
  totalLent: number;
  totalBorrowed: number;
  lentRepaid: number;
  borrowedRepaid: number;
  activeLoans: number;
  recentLoans: {
    id: string;
    contactName: string;
    type: "lent" | "borrowed";
    principal: number;
    repaid: number;
    status: "Open" | "Partially Repaid" | "Settled";
  }[];
}

export interface DashboardMonthDataset {
  monthKey: string; // YYYY-MM
  label: string; // e.g., October 2024
  overallBudgetLimit: number;
  transactions: TransactionRecord[];
  budgets: BudgetItem[];
  monthlyComparison: MonthlyCashflowPoint[];
  spendingTrend: DailySpendPoint[];
  sharedSummary: SharedExpenseSummaryData;
  loanSummary: LoanSummaryData;
}

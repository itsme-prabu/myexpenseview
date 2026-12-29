import type { AccountStatus, PasswordResetStatus, UserRole } from "@/types/database";

export interface AdminOverviewData {
  migrationReady: boolean;
  metrics: {
    totalUsers: number;
    totalTransactions: number;
    pendingApprovals: number;
    pendingPasswordResets: number;
  };
  databaseUsage: {
    database_size_bytes: number;
    database_size_pretty: string;
    table_counts: Record<string, number>;
  } | null;
  recentActivity: {
    id: string;
    action: string;
    summary: string;
    created_at: string;
  }[];
}

export interface AdminUserRow {
  id: string;
  displayName: string;
  username: string | null;
  email: string;
  phoneCountryCode: string | null;
  phoneNumber: string | null;
  phoneVisible: boolean;
  role: UserRole;
  accountStatus: AccountStatus;
  approvalNote: string | null;
  approvedAt: string | null;
  mustChangePassword: boolean;
  currency: string;
  createdAt: string;
  lastSignInAt: string | null;
}

export interface AdminPasswordResetRow {
  id: string;
  user_id: string | null;
  email: string;
  request_code: string;
  reason: string | null;
  status: PasswordResetStatus;
  ownership_verified: boolean;
  admin_note: string | null;
  reset_token_expires_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminDataPreviewResponse {
  user: {
    id: string;
    display_name: string | null;
    email: string | null;
    username: string | null;
  } | null;
  fromDate: string;
  toDate: string;
  recordCount: number;
  totals: {
    income: number;
    expenses: number;
    savings: number;
    netBalance: number;
  };
  linkedSummary: {
    txLinkedToSharedCount: number;
    sharedExpensesCount: number;
    sharedExpenseParticipationsCount: number;
    settlementsCount: number;
    loansCount: number;
    budgetsCount: number;
  };
  transactions: {
    id: string;
    type: "income" | "expense" | "savings";
    amount: number;
    categoryId: string;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
    description: string;
    date: string;
    paymentMethod:
      | "Cash"
      | "UPI"
      | "Debit Card"
      | "Credit Card"
      | "Bank Transfer"
      | "Other";
    status: "Completed" | "Received" | "Saved" | "Pending";
    isShared?: boolean;
    sharedExpenseId?: string | null;
  }[];
}

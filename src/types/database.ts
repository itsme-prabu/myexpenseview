export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP";

export type UserRole = "user" | "admin";

export type AccountStatus = "pending" | "approved" | "rejected";

export type PasswordResetStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export type NotificationCategory =
  | "friend_request"
  | "friend_accepted"
  | "shared_expense"
  | "settlement"
  | "account_approval"
  | "password_reset"
  | "admin_new_account"
  | "admin_pending_approval"
  | "admin_password_reset"
  | "system";

export interface ProfileRecord {
  id: string;
  email?: string | null;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  currency: string;
  theme:
    | "lavender-blue"
    | "ocean-blue"
    | "mint-fresh"
    | "sunset"
    | "midnight"
    | "rose-gold";
  role?: UserRole;
  account_status?: AccountStatus;
  approval_note?: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  must_change_password?: boolean;
  phone_country_code?: string | null;
  phone_number?: string | null;
  phone_visible?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbNotification {
  id: string;
  user_id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  href: string | null;
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface DbPasswordResetRequest {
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

export interface DbAccountActivityLog {
  id: string;
  actor_id: string | null;
  target_user_id: string | null;
  action: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DbCategory {
  id: string;
  user_id: string;
  name: string;
  type: "expense" | "income" | "savings";
  parent_id: string | null;
  color: string;
  icon: string;
  group_name: string;
  sort_order: number;
  created_at: string;
}

export interface DbTransaction {
  id: string;
  user_id: string;
  type: "income" | "expense" | "savings";
  amount: number;
  category_id: string | null;
  subcategory: string | null;
  transaction_date: string;
  transaction_time: string | null;
  payment_method:
    | "Cash"
    | "UPI"
    | "Debit Card"
    | "Credit Card"
    | "Bank Transfer"
    | "Other";
  description: string;
  receipt_path: string | null;
  shared_expense_id: string | null;
  created_at: string;
  updated_at: string;
}

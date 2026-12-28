export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP";

export interface ProfileRecord {
  id: string;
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
  created_at: string;
  updated_at: string;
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

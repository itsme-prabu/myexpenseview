import {
  BarChart3,
  Bell,
  FileText,
  HandCoins,
  LayoutDashboard,
  PieChart,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  shortLabel?: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  mobilePrimary?: boolean;
  adminOnly?: boolean;
  stage: number;
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    shortLabel: "Home",
    href: "/dashboard",
    icon: LayoutDashboard,
    mobilePrimary: true,
    stage: 1,
  },
  {
    label: "Transactions",
    shortLabel: "Entries",
    href: "/transactions",
    icon: ReceiptText,
    mobilePrimary: true,
    stage: 3,
  },
  {
    label: "Budgets",
    href: "/budgets",
    icon: PieChart,
    stage: 3,
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    mobilePrimary: true,
    stage: 4,
  },
  {
    label: "Shared Expenses",
    shortLabel: "Shared",
    href: "/shared-expenses",
    icon: UsersRound,
    stage: 5,
  },
  {
    label: "Friends",
    href: "/friends",
    icon: Users,
    stage: 5,
  },
  {
    label: "Loans",
    href: "/loans",
    icon: HandCoins,
    stage: 6,
  },
  {
    label: "Reports",
    href: "/reports",
    icon: FileText,
    stage: 4,
  },
  {
    label: "Notifications",
    shortLabel: "Alerts",
    href: "/notifications",
    icon: Bell,
    stage: 2,
  },
  {
    label: "Admin",
    shortLabel: "Admin",
    href: "/admin",
    icon: ShieldCheck,
    adminOnly: true,
    stage: 2,
  },
  {
    label: "Profile",
    href: "/profile",
    icon: UserCircle,
    stage: 2,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    stage: 1,
  },
];

export interface RouteHeaderMeta {
  title: string;
  subtitle?: string;
}

export const ROUTE_HEADERS: Record<string, RouteHeaderMeta> = {
  "/": { title: "Dashboard" },
  "/dashboard": { title: "Dashboard" },
  "/transactions": {
    title: "Transactions",
    subtitle: "Search, filter, sort, and manage all income & expenses",
  },
  "/budgets": {
    title: "Budgets",
  },
  "/analytics": {
    title: "Analytics",
    subtitle: "Spending breakdowns, comparisons & factual trends",
  },
  "/shared-expenses": {
    title: "Shared Expenses",
    subtitle: "Split bills equally or custom, track partial payments & settle up",
  },
  "/friends": {
    title: "Friends & Contacts",
    subtitle: "Registered friends and private manual contacts (no account required)",
  },
  "/loans": {
    title: "Loans",
    subtitle: "Track money lent & borrowed separately from earned income and expenses",
  },
  "/reports": {
    title: "Reports",
    subtitle: "Download real PDFs, export CSV spreadsheets, or print summaries",
  },
  "/notifications": {
    title: "Notifications",
    subtitle: "In-app alerts and activity history — no emails or SMS messages",
  },
  "/admin": {
    title: "Admin Dashboard",
    subtitle: "Account management, approvals, password recovery & safe data exports",
  },
  "/profile": {
    title: "Profile",
    subtitle: "Manage your display name, unique @username, phone number, security & preferences",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Customize your theme, currency, categories, payment methods & account",
  },
};

export const PREFETCH_ROUTES = [
  "/dashboard",
  "/transactions",
  "/analytics",
  "/budgets",
  "/reports",
  "/settings",
] as const;

export function getRouteHeader(pathname: string): RouteHeaderMeta | null {
  const clean = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  return ROUTE_HEADERS[clean] ?? null;
}

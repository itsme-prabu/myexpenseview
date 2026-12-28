import {
  BarChart3,
  FileText,
  HandCoins,
  LayoutDashboard,
  PieChart,
  ReceiptText,
  Settings,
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

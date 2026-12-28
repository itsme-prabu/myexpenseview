"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Bell,
  CreditCard,
  FileText,
  LogIn,
  LogOut,
  Palette,
  UserCircle,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { ThemePreviewGrid } from "@/components/themes/theme-picker";
import { CategoryManager } from "@/components/settings/category-manager";
import { useAuth } from "@/components/auth/auth-provider";
import { useSocialFinance } from "@/components/social/social-provider";
import { PAYMENT_METHODS } from "@/lib/data/demo-data";

export default function SettingsPage() {
  const router = useRouter();
  const { user, profile, signOut } = useAuth();
  const { friendRequests, sharedSummary } = useSocialFinance();

  const incomingCount = friendRequests.filter(
    (r) => r.direction === "incoming"
  ).length;
  const pendingSettlements = sharedSummary.pendingConfirmations;

  return (
    <AppShell
      title="Settings"
      subtitle="Customize your theme, currency, categories, payment methods & account"
    >
      <div className="space-y-6">
        {/* Theme Selector */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-accent" />
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Theme Selector
              </h2>
              <p className="text-xs text-muted">
                Preview and switch between all 6 themes. Lavender Blue is the
                default. Saved locally and synced to your Supabase profile when
                signed in.
              </p>
            </div>
          </div>
          <ThemePreviewGrid />
        </section>

        {/* Category Management */}
        <CategoryManager />

        {/* Preferences & Shortcuts */}
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Currency Preference */}
          <div className="mev-card mev-card-interactive rounded-2xl p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Wallet className="h-5 w-5" />
              </span>
              <div className="flex-1">
                <h3 className="text-sm font-bold text-foreground">
                  Currency Preference
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  Indian Rupee (₹) with Indian number formatting (₹1,25,000) is
                  used by default. Change currency inside your Profile.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-surface-muted px-3 py-1 text-xs font-bold text-foreground">
                    {profile?.currency ?? "INR"} — Default
                  </span>
                  <Link
                    href="/profile"
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Edit in Profile
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Payment Methods */}
          <div className="mev-card mev-card-interactive rounded-2xl p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
                <CreditCard className="h-5 w-5" />
              </span>
              <div className="flex-1">
                <h3 className="text-sm font-bold text-foreground">
                  Payment Methods
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  Available on every income and expense entry — no bank account
                  sync required.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {PAYMENT_METHODS.map((method) => (
                    <span
                      key={method}
                      className="rounded-full border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-semibold text-foreground"
                    >
                      {method}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* In-app Indicators */}
          <div className="mev-card mev-card-interactive rounded-2xl p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Bell className="h-5 w-5" />
              </span>
              <div className="flex-1">
                <h3 className="text-sm font-bold text-foreground">
                  In-App Indicators
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  Quiet badge indicators appear in the navigation bar for pending
                  friend requests and settlement confirmations.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <Link
                    href="/friends"
                    className="rounded-full bg-surface-muted px-3 py-1 font-semibold text-foreground hover:bg-accent-soft hover:text-accent"
                  >
                    {incomingCount} friend request{incomingCount === 1 ? "" : "s"}
                  </Link>
                  <Link
                    href="/shared-expenses"
                    className="rounded-full bg-surface-muted px-3 py-1 font-semibold text-foreground hover:bg-accent-soft hover:text-accent"
                  >
                    {pendingSettlements} confirmation
                    {pendingSettlements === 1 ? "" : "s"}
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Reports Export Shortcut */}
          <Link
            href="/reports"
            className="mev-card mev-card-interactive flex items-center gap-3 rounded-2xl p-5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Reports &amp; CSV Export
              </h3>
              <p className="text-xs text-muted">
                Generate monthly, yearly, or custom date range CSV and printable
                PDF statements.
              </p>
            </div>
          </Link>

          {/* Profile Shortcut */}
          <Link
            href="/profile"
            className="mev-card mev-card-interactive flex items-center gap-3 rounded-2xl p-5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
              <UserCircle className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Profile &amp; Account
              </h3>
              <p className="text-xs text-muted">
                Update display name, unique @username, profile picture, and
                currency.
              </p>
            </div>
          </Link>

          {/* Account Session Action */}
          <div className="mev-card mev-card-interactive flex items-center justify-between gap-3 rounded-2xl p-5">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">
                {user ? "Signed In" : "Session"}
              </h3>
              <p className="truncate text-xs text-muted">
                {user ? user.email : "Preview mode — sign in for cloud sync."}
              </p>
            </div>
            {user ? (
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  toast.success("Logged out");
                  router.push("/login");
                }}
                className="mev-btn inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-rose-500/30 px-4 text-xs font-bold text-rose-500 hover:bg-rose-500/10"
              >
                <LogOut className="h-4 w-4" />
                Log out
              </button>
            ) : (
              <Link
                href="/login"
                className="mev-cta inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
              >
                <LogIn className="h-4 w-4" />
                Sign in
              </Link>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

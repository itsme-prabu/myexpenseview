"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Calendar,
  ChevronDown,
  LogIn,
  LogOut,
  MoreHorizontal,
  Palette,
  Plus,
  Settings,
  UserCircle,
  UserPlus,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { NAV_ITEMS } from "@/components/layout/nav-config";
import { HeaderThemeSwitcher } from "@/components/themes/theme-picker";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useSocialFinance } from "@/components/social/social-provider";
import { QuickAddModal } from "@/components/forms/quick-add-modal";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { months, activeMonthKey, setActiveMonthKey, activeDataset, openQuickAdd } =
    useDashboardState();
  const { user, profile, loading, configured, signOut } = useAuth();
  const { friendRequests, sharedSummary } = useSocialFinance();

  useEffect(() => {
    setMounted(true);
  }, []);

  const incomingFriendRequests = friendRequests.filter(
    (r) => r.direction === "incoming"
  ).length;
  const pendingSettlements = sharedSummary.pendingConfirmations;
  const totalMoreAlerts = incomingFriendRequests + pendingSettlements;

  const badgeForHref = (href: string): number => {
    if (href === "/friends") return incomingFriendRequests;
    if (href === "/shared-expenses") return pendingSettlements;
    return 0;
  };

  const metadataDisplayName =
    typeof user?.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "";
  const displayName =
    profile?.display_name?.trim() ||
    metadataDisplayName ||
    user?.email?.split("@")[0] ||
    "John";
  const displayHandle = profile?.username
    ? `@${profile.username}`
    : user
      ? user.email ?? "Signed in"
      : "Preview Mode";
  const initials = displayName.slice(0, 2).toUpperCase();
  const authReady = mounted && !loading;

  const isRouteActive = (href: string) =>
    pathname === href || (href === "/dashboard" && pathname === "/");

  const mobileOverflowItems = NAV_ITEMS.filter((i) => !i.mobilePrimary);

  return (
    <div className="min-h-screen w-full bg-background text-foreground lg:h-screen lg:overflow-hidden">
      <div className="flex min-h-screen w-full lg:h-screen">
        {/* Fixed Desktop Sidebar (only main content scrolls on desktop) */}
        <aside className="mev-sidebar hidden h-screen w-[252px] shrink-0 flex-col overflow-hidden px-4 py-5 lg:flex">
          <Link href="/dashboard" className="mb-6 shrink-0 px-2 focus:outline-none">
            <BrandLogo />
          </Link>

          <nav
            aria-label="Main navigation"
            className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden px-1 py-0.5"
          >
            {NAV_ITEMS.map((item) => {
              const active = isRouteActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group relative flex origin-left transform-gpu items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-[transform,background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none motion-reduce:hover:scale-100",
                    active
                      ? "mev-nav-active font-semibold hover:scale-[1.02]"
                      : "text-sidebar-muted hover:scale-[1.03] hover:bg-[var(--sidebar-hover)] hover:text-white"
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
                  <span className="truncate">{item.label}</span>
                  {badgeForHref(item.href) > 0 && (
                    <span
                      className={cn(
                        "ml-auto inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                        active
                          ? "bg-white/25 text-white"
                          : "bg-amber-400 text-slate-950"
                      )}
                    >
                      {badgeForHref(item.href)}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Compact user footer */}
          <div className="mt-4 shrink-0 rounded-2xl border border-white/10 bg-white/5 p-3">
            <Link href="/profile" className="flex items-center gap-2.5">
              {loading && configured ? (
                <>
                  <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-white/15" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-3 w-20 animate-pulse rounded bg-white/15" />
                    <div className="h-2.5 w-24 animate-pulse rounded bg-white/10" />
                  </div>
                </>
              ) : (
                <>
                  {profile?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatar_url}
                      alt={displayName}
                      className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white/25"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white">
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {displayName}
                    </p>
                    <p className="truncate text-[11px] text-sidebar-muted">
                      {user ? displayHandle : configured ? "Sign in to sync" : "Demo Mode"}
                    </p>
                  </div>
                </>
              )}
            </Link>
          </div>
        </aside>

        {/* Main Content Wrapper (independently scrollable on desktop) */}
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(6rem+var(--mev-safe-bottom))] lg:h-screen lg:overflow-y-auto lg:pb-8">
          {/* Top Header */}
          <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 pt-[var(--mev-safe-top)] backdrop-blur-md">
            <div className="flex h-[68px] items-center justify-between gap-2.5 pl-[max(1rem,var(--mev-safe-left))] pr-[max(1rem,var(--mev-safe-right))] sm:px-6 lg:px-8">
              {/* Mobile Logo / Desktop Page Title */}
              <div className="flex min-w-0 items-center gap-3">
                <Link
                  href="/dashboard"
                  className="mev-sidebar flex h-9 w-9 items-center justify-center rounded-xl lg:hidden"
                  aria-label="MyExpenseView Home"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect x="3" y="13" width="4" height="8" rx="1.2" fill="#34d399" />
                    <rect x="9.5" y="9" width="4" height="12" rx="1.2" fill="#fbbf24" />
                    <rect x="16" y="4" width="4" height="17" rx="1.2" fill="#f25f62" />
                    <path
                      d="M3.5 9.5L10 5L14.5 7.5L20 2.5"
                      stroke="#fff"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </Link>
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-extrabold tracking-tight text-foreground sm:text-2xl">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="hidden truncate text-xs text-muted sm:block">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              {/* Right Controls */}
              <div className="flex items-center gap-2 sm:gap-2.5">
                {/* Month Selector (desktop inline) */}
                {mounted ? (
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        type="button"
                        className="mev-btn hidden h-10 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-semibold text-foreground shadow-sm hover:border-accent/40 sm:inline-flex"
                      >
                        <Calendar className="h-4 w-4 text-muted" />
                        <span>{activeDataset.label}</span>
                        <ChevronDown className="h-4 w-4 text-muted" />
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        sideOffset={8}
                        className="z-50 min-w-[180px] rounded-2xl border border-border bg-surface p-1.5 shadow-xl"
                      >
                        {months.map((m) => (
                          <DropdownMenu.Item
                            key={m.monthKey}
                            onSelect={() => setActiveMonthKey(m.monthKey)}
                            className={cn(
                              "flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium outline-none transition",
                              m.monthKey === activeMonthKey
                                ? "bg-accent-soft font-semibold text-accent"
                                : "text-foreground hover:bg-surface-muted"
                            )}
                          >
                            {m.label}
                          </DropdownMenu.Item>
                        ))}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                ) : (
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={false}
                    className="hidden h-10 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-semibold text-foreground shadow-sm transition hover:border-accent/40 sm:inline-flex"
                  >
                    <Calendar className="h-4 w-4 text-muted" />
                    <span>{activeDataset.label}</span>
                    <ChevronDown className="h-4 w-4 text-muted" />
                  </button>
                )}

                {/* Theme Switcher */}
                <HeaderThemeSwitcher />

                {/* Quick Add Button */}
                <button
                  type="button"
                  onClick={() => openQuickAdd("expense")}
                  className="mev-cta hidden h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold sm:inline-flex"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                  <span>Add Entry</span>
                </button>

                {/* Auth Controls: Skeleton while loading -> Login/Sign Up when logged out -> Profile Menu when logged in */}
                {!authReady ? (
                  <div
                    aria-hidden="true"
                    className="h-10 w-10 shrink-0 animate-pulse rounded-full border border-border/60 bg-surface-muted sm:w-28"
                  />
                ) : user ? (
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        type="button"
                        aria-label="Profile menu"
                        className="mev-btn flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-accent-soft text-xs font-extrabold text-accent shadow-sm hover:ring-2 hover:ring-accent/30"
                      >
                        {profile?.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={profile.avatar_url}
                            alt={displayName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          initials
                        )}
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        sideOffset={8}
                        className="z-50 w-52 rounded-2xl border border-border bg-surface p-1.5 shadow-xl"
                      >
                        <div className="border-b border-border px-3 py-2">
                          <p className="truncate text-sm font-bold text-foreground">
                            {displayName}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {displayHandle}
                          </p>
                        </div>
                        <DropdownMenu.Item asChild>
                          <Link
                            href="/profile"
                            className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-surface-muted"
                          >
                            <UserCircle className="h-4 w-4 text-muted" />
                            Profile
                          </Link>
                        </DropdownMenu.Item>
                        <DropdownMenu.Item asChild>
                          <Link
                            href="/settings"
                            className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-surface-muted"
                          >
                            <Palette className="h-4 w-4 text-muted" />
                            Themes & Settings
                          </Link>
                        </DropdownMenu.Item>
                        <DropdownMenu.Item asChild>
                          <Link
                            href="/settings"
                            className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-surface-muted"
                          >
                            <Settings className="h-4 w-4 text-muted" />
                            Preferences
                          </Link>
                        </DropdownMenu.Item>
                        <DropdownMenu.Separator className="my-1 h-px bg-border" />
                        <DropdownMenu.Item
                          onSelect={async () => {
                            await signOut();
                            toast.success("Logged out");
                            router.push("/login");
                          }}
                          className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-rose-500 outline-none hover:bg-rose-500/10"
                        >
                          <LogOut className="h-4 w-4" />
                          Log out
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                ) : (
                  <div className="hidden items-center gap-2 sm:flex">
                    <Link
                      href="/login"
                      className="mev-btn inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-xs hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                    >
                      <LogIn className="h-4 w-4" />
                      Login
                    </Link>
                    <Link
                      href="/signup"
                      className="mev-btn inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-white shadow-xs hover:opacity-95"
                    >
                      <UserPlus className="h-4 w-4" />
                      Sign Up
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile Login / Sign Up header action row (only when logged out & session check finished) */}
            {!authReady ? (
              <div className="px-4 pb-2.5 sm:hidden">
                <div className="h-10 w-full animate-pulse rounded-full bg-surface-muted/80" />
              </div>
            ) : !user ? (
              <div className="grid grid-cols-2 gap-2.5 pb-2.5 pl-[max(1rem,var(--mev-safe-left))] pr-[max(1rem,var(--mev-safe-right))] sm:hidden">
                <Link
                  href="/login"
                  className="mev-btn inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-bold text-foreground shadow-xs active:bg-surface-muted"
                >
                  <LogIn className="h-4 w-4 text-accent" />
                  Login
                </Link>
                <Link
                  href="/signup"
                  className="mev-btn inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-sm font-bold text-white shadow-xs active:opacity-90"
                >
                  <UserPlus className="h-4 w-4" />
                  Sign Up
                </Link>
              </div>
            ) : null}

            {/* Mobile month selector row */}
            <div className="flex items-center justify-between gap-2 pb-3 pl-[max(1rem,var(--mev-safe-left))] pr-[max(1rem,var(--mev-safe-right))] sm:hidden">
              <p className="text-xs font-medium text-muted truncate">
                {subtitle ?? "Personal Finance Overview"}
              </p>
              {mounted ? (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button
                      type="button"
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground shadow-xs"
                    >
                      <Calendar className="h-3.5 w-3.5 text-muted" />
                      <span>{activeDataset.label}</span>
                      <ChevronDown className="h-3 w-3 text-muted" />
                    </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content
                      align="end"
                      sideOffset={6}
                      className="z-50 min-w-[165px] rounded-2xl border border-border bg-surface p-1.5 shadow-xl"
                    >
                      {months.map((m) => (
                        <DropdownMenu.Item
                          key={m.monthKey}
                          onSelect={() => setActiveMonthKey(m.monthKey)}
                          className={cn(
                            "cursor-pointer rounded-xl px-3 py-2 text-xs font-medium outline-none",
                            m.monthKey === activeMonthKey
                              ? "bg-accent-soft font-semibold text-accent"
                              : "text-foreground hover:bg-surface-muted"
                          )}
                        >
                          {m.label}
                        </DropdownMenu.Item>
                      ))}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              ) : (
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={false}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground shadow-xs"
                >
                  <Calendar className="h-3.5 w-3.5 text-muted" />
                  <span>{activeDataset.label}</span>
                  <ChevronDown className="h-3 w-3 text-muted" />
                </button>
              )}
            </div>
          </header>

          {/* Page Content */}
          <main className="mx-auto w-full max-w-[1400px] flex-1 py-5 pl-[max(1rem,var(--mev-safe-left))] pr-[max(1rem,var(--mev-safe-right))] sm:px-6 lg:px-9 xl:px-10">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[var(--mev-safe-bottom)] pl-[max(0.5rem,var(--mev-safe-left))] pr-[max(0.5rem,var(--mev-safe-right))] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {/* Home */}
          <MobileNavLink
            href="/dashboard"
            label="Home"
            active={isRouteActive("/dashboard")}
            icon={NAV_ITEMS[0].icon}
          />
          {/* Entries */}
          <MobileNavLink
            href="/transactions"
            label="Entries"
            active={isRouteActive("/transactions")}
            icon={NAV_ITEMS[1].icon}
          />
          {/* Prominent center Add button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => openQuickAdd("expense")}
              aria-label="Add Expense or Income"
              className="mev-cta -mt-5 flex h-13 w-13 items-center justify-center rounded-full ring-4 ring-background"
            >
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </button>
          </div>
          {/* Analytics */}
          <MobileNavLink
            href="/analytics"
            label="Analytics"
            active={isRouteActive("/analytics")}
            icon={NAV_ITEMS[3].icon}
          />
          {/* More */}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="relative flex flex-col items-center justify-center gap-0.5 py-1 text-muted transition hover:text-foreground"
          >
            <span className="relative">
              <MoreHorizontal className="h-5 w-5" />
              {totalMoreAlerts > 0 && (
                <span className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-surface" />
              )}
            </span>
            <span className="text-[10px] font-semibold">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Bottom Sheet */}
      <Dialog.Root open={moreOpen} onOpenChange={setMoreOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] lg:hidden" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl lg:hidden">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border" />
            <div className="mb-4 flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-foreground">
                More Pages
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close menu"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {mobileOverflowItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                const badgeCount = badgeForHref(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "mev-pressable relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center",
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border bg-surface-muted/60 text-foreground hover:bg-surface-muted"
                    )}
                  >
                    {badgeCount > 0 && (
                      <span className="absolute right-2 top-2 inline-flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950 tabular-nums">
                        {badgeCount}
                      </span>
                    )}
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-semibold leading-tight">
                      {item.shortLabel ?? item.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Global Quick Add / Edit Modal */}
      <QuickAddModal />
    </div>
  );
}

function MobileNavLink({
  href,
  label,
  active,
  icon: Icon,
}: {
  href: string;
  label: string;
  active: boolean;
  icon: typeof Plus;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "mev-pressable flex flex-col items-center justify-center gap-0.5 py-1",
        active ? "text-accent" : "text-muted hover:text-foreground"
      )}
    >
      <Icon className={cn("h-5 w-5", active && "stroke-[2.4]")} />
      <span className="text-[10px] font-semibold">{label}</span>
    </Link>
  );
}

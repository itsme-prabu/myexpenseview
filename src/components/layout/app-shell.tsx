"use client";

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Calendar,
  ChevronDown,
  KeyRound,
  LogIn,
  LogOut,
  MoreHorizontal,
  Palette,
  Plus,
  Settings,
  ShieldCheck,
  UserCircle,
  UserPlus,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import {
  getRouteHeader,
  NAV_ITEMS,
  PREFETCH_ROUTES,
} from "@/components/layout/nav-config";
import { HeaderThemeSwitcher } from "@/components/themes/theme-picker";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useSocialFinance } from "@/components/social/social-provider";
import { cn } from "@/lib/utils";
import type { ProfileRecord } from "@/types/database";

// Lazy-load QuickAddModal (pulls in react-hook-form, zod, CategoryManager & CategoryFormDialog)
// so individual pages stay light and fast on Android WebView.
const QuickAddModal = dynamic(
  () =>
    import("@/components/forms/quick-add-modal").then((m) => m.QuickAddModal),
  { ssr: false }
);

const InsidePersistentShellContext = createContext(false);

/**
 * Compatibility wrapper kept on pages. When rendered inside PersistentAppShell
 * (the normal app runtime), it renders children directly so navigation never
 * unmounts the sidebar, header, or bottom navigation bar.
 */
export function AppShell({
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const insidePersistent = useContext(InsidePersistentShellContext);
  if (insidePersistent) {
    return <>{children}</>;
  }
  return <>{children}</>;
}

export function PersistentAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const isExplicitPreview =
    pathname === "/dashboard" && searchParams.get("preview") === "1";
  const router = useRouter();
  const routeHeader = getRouteHeader(pathname);
  const showShell = routeHeader !== null;

  const [mounted, setMounted] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [quickAddMounted, setQuickAddMounted] = useState(false);
  const [pwBannerDismissed, setPwBannerDismissed] = useState(false);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);

  const {
    months,
    activeMonthKey,
    setActiveMonthKey,
    activeDataset,
    quickAdd,
    openQuickAdd,
    loadingData: dashboardDataLoading,
    refreshData,
  } = useDashboardState();
  const {
    user,
    profile,
    isAdmin,
    accountStatus,
    mustChangePassword,
    loading,
    configured,
    requestSignOut,
  } = useAuth();
  const {
    friendRequests,
    sharedSummary,
    loadingData: socialDataLoading,
    refreshSocial,
  } = useSocialFinance();
  const { unreadCount } = useNotifications();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Redirect pending or rejected non-admin accounts to the approval waiting screen
  useEffect(() => {
    if (!showShell || !configured || loading || !user || isAdmin) return;
    if (accountStatus === "pending" || accountStatus === "rejected") {
      router.replace("/pending-approval");
    }
  }, [showShell, configured, loading, user, isAdmin, accountStatus, router]);

  useEffect(() => {
    if (!showShell || loading || user || isExplicitPreview) return;
    const next = pathname === "/" ? "/dashboard" : pathname;
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [showShell, loading, user, pathname, router, isExplicitPreview]);

  // Mount the lazy QuickAddModal chunk the first time the user opens it,
  // then keep it mounted so subsequent opens are instantaneous.
  useEffect(() => {
    if (quickAdd.open && !quickAddMounted) {
      setQuickAddMounted(true);
    }
  }, [quickAdd.open, quickAddMounted]);

  // Clear pending nav indicator and reset scroll container once route finishes changing
  useEffect(() => {
    setPendingHref(null);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  // Clear stalled pending indicator after a short fallback timeout (e.g. cancelled nav)
  useEffect(() => {
    if (!pendingHref) return;
    const timer = window.setTimeout(() => setPendingHref(null), 5000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  // Warm the Next.js router cache for core tabs after initial render settles
  useEffect(() => {
    if (!showShell || !mounted) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prefetchAll = () => {
      for (const route of PREFETCH_ROUTES) {
        if (route !== pathname) {
          router.prefetch(route);
        }
      }
    };

    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(prefetchAll, { timeout: 2000 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetchAll, 900);
    return () => window.clearTimeout(timer);
    // Run once after shell mounts to avoid redundant prefetch work on every route switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showShell, mounted]);

  const handleNavigate = useCallback(
    (href: string) => {
      const cleanCurrent = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
      const isSame =
        cleanCurrent === href || (href === "/dashboard" && cleanCurrent === "/");
      if (!isSame) {
        setPendingHref(href);
      }
    },
    [pathname]
  );

  const handleQuickAddOpen = useCallback(() => {
    setQuickAddMounted(true);
    openQuickAdd("expense");
  }, [openQuickAdd]);

  if (!showShell) {
    return (
      <InsidePersistentShellContext.Provider value={false}>
        {children}
      </InsidePersistentShellContext.Provider>
    );
  }

  const title = routeHeader.title;
  const subtitle =
    pathname === "/" || pathname === "/dashboard"
      ? `${activeDataset.label} financial overview`
      : pathname === "/budgets"
        ? `Monthly spending limits & alerts for ${activeDataset.label}`
        : routeHeader.subtitle;

  const incomingFriendRequests = friendRequests.filter(
    (r) => r.direction === "incoming"
  ).length;
  const pendingSettlements = sharedSummary.pendingConfirmations;
  const totalMoreAlerts =
    incomingFriendRequests + pendingSettlements + unreadCount;

  const metadataDisplayName =
    typeof user?.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "";
  const displayName =
    profile?.display_name?.trim() ||
    metadataDisplayName ||
    user?.email?.split("@")[0] ||
    "Preview";
  const displayHandle = profile?.username
    ? `@${profile.username}`
    : user
      ? user.email ?? "Signed in"
      : "Preview Mode";
  const initials = displayName.slice(0, 2).toUpperCase();
  const authReady = mounted && !loading;

  const activePath = pendingHref ?? pathname;
  const isRouteActive = (href: string) =>
    activePath === href || (href === "/dashboard" && activePath === "/");

  const isNavigating = Boolean(pendingHref);
  const redirectingToLogin =
    showShell && !configured && !isExplicitPreview;
  const waitingForSession =
    (configured && !isExplicitPreview && (loading || !user)) ||
    redirectingToLogin;
  const waitingForUserData =
    configured &&
    Boolean(user) &&
    (dashboardDataLoading || socialDataLoading);

  if (waitingForSession || waitingForUserData) {
    return (
      <div className="min-h-screen bg-background px-5 py-6 text-foreground sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <div className="flex h-12 items-center">
            <BrandLogo />
          </div>
          <main
            aria-busy="true"
            aria-live="polite"
            className="mt-8 space-y-5"
          >
            <div className="space-y-2">
              <div className="h-7 w-48 animate-pulse rounded-xl bg-surface-muted" />
              <div className="h-3.5 w-64 animate-pulse rounded-lg bg-surface-muted" />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="mev-card h-24 animate-pulse rounded-2xl bg-surface-muted/60"
                />
              ))}
            </div>
            <div className="mev-card h-56 animate-pulse rounded-2xl bg-surface-muted/60" />
            <p className="text-center text-xs text-muted">
              {redirectingToLogin
                ? "Opening sign in…"
                : loading || !user
                ? "Restoring your saved session… This may take a moment on a slow connection."
                : "Loading your saved financial data…"}
            </p>
            {!loading && user && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    void Promise.all([refreshData(), refreshSocial()]);
                  }}
                  className="mev-btn rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-muted"
                >
                  Retry loading
                </button>
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }

  return (
    <InsidePersistentShellContext.Provider value={true}>
      <div className="min-h-screen w-full bg-background text-foreground lg:h-screen lg:overflow-hidden">
        <div className="flex min-h-screen w-full lg:h-screen">
          {/* Persistent Desktop Sidebar */}
          <DesktopSidebar
            activePath={activePath}
            incomingFriendRequests={incomingFriendRequests}
            pendingSettlements={pendingSettlements}
            unreadNotifications={unreadCount}
            isAdmin={isAdmin}
            displayName={displayName}
            displayHandle={displayHandle}
            initials={initials}
            profile={profile}
            hasUser={Boolean(user)}
            loading={loading}
            configured={configured}
            onNavigate={handleNavigate}
          />

          {/* Main Content Wrapper (independently scrollable on desktop) */}
          <div
            ref={mainScrollRef}
            className="flex min-w-0 flex-1 flex-col pb-[calc(6rem+var(--mev-safe-bottom))] lg:h-screen lg:overflow-y-auto lg:pb-8"
          >
            {/* Persistent Top Header */}
            <header className="sticky top-0 z-30 border-b border-border/70 bg-background/95 pt-[var(--mev-safe-top)] lg:bg-background/85 lg:backdrop-blur-md">
              {/* Lightweight top navigation progress indicator */}
              {isNavigating && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-accent-soft"
                >
                  <div className="mev-nav-progress h-full w-2/5 rounded-full bg-accent" />
                </div>
              )}

              <div className="flex h-[68px] items-center justify-between gap-2.5 pl-[max(1rem,var(--mev-safe-left))] pr-[max(1rem,var(--mev-safe-right))] sm:px-6 lg:px-8">
                {/* Mobile Logo / Page Title */}
                <div className="flex min-w-0 items-center gap-3">
                  <Link
                    href="/dashboard"
                    prefetch={true}
                    onClick={() => handleNavigate("/dashboard")}
                    className="mev-sidebar flex h-9 w-9 shrink-0 items-center justify-center rounded-xl lg:hidden"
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

                  {/* In-App Notification Bell (Desktop & Mobile) */}
                  <NotificationBell onNavigate={handleNavigate} />

                  {/* Theme Switcher */}
                  <HeaderThemeSwitcher />

                  {/* Quick Add Button */}
                  <button
                    type="button"
                    onClick={handleQuickAddOpen}
                    className="mev-cta hidden h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold sm:inline-flex"
                  >
                    <Plus className="h-4 w-4 stroke-[2.5]" />
                    <span>Add Entry</span>
                  </button>

                  {/* Auth Controls */}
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
                          {isAdmin && (
                            <DropdownMenu.Item asChild>
                              <Link
                                href="/admin"
                                prefetch={true}
                                onClick={() => handleNavigate("/admin")}
                                className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-accent outline-none hover:bg-accent-soft"
                              >
                                <ShieldCheck className="h-4 w-4" />
                                Admin Dashboard
                              </Link>
                            </DropdownMenu.Item>
                          )}
                          <DropdownMenu.Item asChild>
                            <Link
                              href="/profile"
                              prefetch={true}
                              onClick={() => handleNavigate("/profile")}
                              className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-surface-muted"
                            >
                              <UserCircle className="h-4 w-4 text-muted" />
                              Profile
                            </Link>
                          </DropdownMenu.Item>
                          <DropdownMenu.Item asChild>
                            <Link
                              href="/settings"
                              prefetch={true}
                              onClick={() => handleNavigate("/settings")}
                              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-surface-muted"
                            >
                              <Palette className="h-4 w-4 text-muted" />
                              Themes & Settings
                            </Link>
                          </DropdownMenu.Item>
                          <DropdownMenu.Item asChild>
                            <Link
                              href="/settings"
                              prefetch={true}
                              onClick={() => handleNavigate("/settings")}
                              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-surface-muted"
                            >
                              <Settings className="h-4 w-4 text-muted" />
                              Preferences
                            </Link>
                          </DropdownMenu.Item>
                          <DropdownMenu.Separator className="my-1 h-px bg-border" />
                          <DropdownMenu.Item
                            onSelect={(e) => {
                              e.preventDefault();
                              requestSignOut();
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

              {/* Mobile Login / Sign Up header action row */}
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
                <p className="truncate text-xs font-medium text-muted">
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
              {user &&
                mustChangePassword &&
                !pwBannerDismissed &&
                pathname !== "/profile" && (
                  <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                      <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                      <p className="text-foreground">
                        <strong>First-login option:</strong> Your account was
                        created by an administrator. You can change your initial
                        password anytime.
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        href="/profile#security"
                        onClick={() => handleNavigate("/profile")}
                        className="mev-cta inline-flex h-8 items-center justify-center rounded-full px-3.5 text-[11px] font-bold"
                      >
                        Change Password
                      </Link>
                      <button
                        type="button"
                        onClick={() => setPwBannerDismissed(true)}
                        aria-label="Dismiss password change reminder"
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-muted hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              {children}
            </main>
          </div>
        </div>

        {/* Persistent Mobile Bottom Navigation (solid high-opacity surface avoids expensive WebView backdrop-blur) */}
        <MobileBottomNav
          activePath={activePath}
          totalMoreAlerts={totalMoreAlerts}
          onNavigate={handleNavigate}
          onQuickAdd={handleQuickAddOpen}
          onOpenMore={() => setMoreOpen(true)}
        />

        {/* Mobile More Bottom Sheet */}
        <MobileMoreSheet
          open={moreOpen}
          onOpenChange={setMoreOpen}
          incomingFriendRequests={incomingFriendRequests}
          pendingSettlements={pendingSettlements}
          unreadNotifications={unreadCount}
          isAdmin={isAdmin}
          isRouteActive={isRouteActive}
          onNavigate={handleNavigate}
        />

        {/* Lazily mounted Quick Add / Edit Modal */}
        {quickAddMounted && <QuickAddModal />}
      </div>
    </InsidePersistentShellContext.Provider>
  );
}

const DesktopSidebar = memo(function DesktopSidebar({
  activePath,
  incomingFriendRequests,
  pendingSettlements,
  unreadNotifications,
  isAdmin,
  displayName,
  displayHandle,
  initials,
  profile,
  hasUser,
  loading,
  configured,
  onNavigate,
}: {
  activePath: string;
  incomingFriendRequests: number;
  pendingSettlements: number;
  unreadNotifications: number;
  isAdmin: boolean;
  displayName: string;
  displayHandle: string;
  initials: string;
  profile: ProfileRecord | null;
  hasUser: boolean;
  loading: boolean;
  configured: boolean;
  onNavigate: (href: string) => void;
}) {
  const isRouteActive = (href: string) =>
    activePath === href || (href === "/dashboard" && activePath === "/");
  const badgeForHref = (href: string): number => {
    if (href === "/friends") return incomingFriendRequests;
    if (href === "/shared-expenses") return pendingSettlements;
    if (href === "/notifications") return unreadNotifications;
    return 0;
  };
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  return (
    <aside className="mev-sidebar hidden h-screen w-[252px] shrink-0 flex-col overflow-hidden px-4 py-5 lg:flex">
      <Link
        href="/dashboard"
        prefetch={true}
        onClick={() => onNavigate("/dashboard")}
        className="mb-6 shrink-0 px-2 focus:outline-none"
      >
        <BrandLogo />
      </Link>

      <nav
        aria-label="Main navigation"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden px-1 py-0.5"
      >
        {visibleItems.map((item) => {
          const active = isRouteActive(item.href);
          const Icon = item.icon;
          const badge = badgeForHref(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => onNavigate(item.href)}
              className={cn(
                "group relative flex origin-left transform-gpu items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-[transform,background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none motion-reduce:hover:scale-100",
                active
                  ? "mev-nav-active font-semibold hover:scale-[1.02]"
                  : "text-sidebar-muted hover:scale-[1.03] hover:bg-[var(--sidebar-hover)] hover:text-white"
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
              <span className="truncate">{item.label}</span>
              {badge > 0 && (
                <span
                  className={cn(
                    "ml-auto inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                    active
                      ? "bg-white/25 text-white"
                      : "bg-amber-400 text-slate-950"
                  )}
                >
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Compact user footer */}
      <div className="mt-4 shrink-0 rounded-2xl border border-white/10 bg-white/5 p-3">
        <Link
          href="/profile"
          prefetch={true}
          onClick={() => onNavigate("/profile")}
          className="flex items-center gap-2.5"
        >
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
                  {hasUser
                    ? displayHandle
                    : configured
                      ? "Sign in to sync"
                      : "Demo Mode"}
                </p>
              </div>
            </>
          )}
        </Link>
      </div>
    </aside>
  );
});

const MobileBottomNav = memo(function MobileBottomNav({
  activePath,
  totalMoreAlerts,
  onNavigate,
  onQuickAdd,
  onOpenMore,
}: {
  activePath: string;
  totalMoreAlerts: number;
  onNavigate: (href: string) => void;
  onQuickAdd: () => void;
  onOpenMore: () => void;
}) {
  const isRouteActive = (href: string) =>
    activePath === href || (href === "/dashboard" && activePath === "/");

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/98 pb-[var(--mev-safe-bottom)] pl-[max(0.5rem,var(--mev-safe-left))] pr-[max(0.5rem,var(--mev-safe-right))] lg:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
        <MobileNavLink
          href="/dashboard"
          label="Home"
          active={isRouteActive("/dashboard")}
          icon={NAV_ITEMS[0].icon}
          onNavigate={onNavigate}
        />
        <MobileNavLink
          href="/transactions"
          label="Entries"
          active={isRouteActive("/transactions")}
          icon={NAV_ITEMS[1].icon}
          onNavigate={onNavigate}
        />
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onQuickAdd}
            aria-label="Add Expense or Income"
            className="mev-cta -mt-5 flex h-13 w-13 items-center justify-center rounded-full ring-4 ring-background"
          >
            <Plus className="h-6 w-6 stroke-[2.5]" />
          </button>
        </div>
        <MobileNavLink
          href="/analytics"
          label="Analytics"
          active={isRouteActive("/analytics")}
          icon={NAV_ITEMS[3].icon}
          onNavigate={onNavigate}
        />
        <button
          type="button"
          onClick={onOpenMore}
          className="relative flex flex-col items-center justify-center gap-0.5 py-1 text-muted transition active:scale-95"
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
  );
});

const MobileMoreSheet = memo(function MobileMoreSheet({
  open,
  onOpenChange,
  incomingFriendRequests,
  pendingSettlements,
  unreadNotifications,
  isAdmin,
  isRouteActive,
  onNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incomingFriendRequests: number;
  pendingSettlements: number;
  unreadNotifications: number;
  isAdmin: boolean;
  isRouteActive: (href: string) => boolean;
  onNavigate: (href: string) => void;
}) {
  const mobileOverflowItems = NAV_ITEMS.filter(
    (i) => !i.mobilePrimary && (!i.adminOnly || isAdmin)
  );
  const badgeForHref = (href: string): number => {
    if (href === "/friends") return incomingFriendRequests;
    if (href === "/shared-expenses") return pendingSettlements;
    if (href === "/notifications") return unreadNotifications;
    return 0;
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 lg:hidden" />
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
                  prefetch={true}
                  onClick={() => {
                    onNavigate(item.href);
                    onOpenChange(false);
                  }}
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
  );
});

const MobileNavLink = memo(function MobileNavLink({
  href,
  label,
  active,
  icon: Icon,
  onNavigate,
}: {
  href: string;
  label: string;
  active: boolean;
  icon: typeof Plus;
  onNavigate: (href: string) => void;
}) {
  return (
    <Link
      href={href}
      prefetch={true}
      onClick={() => onNavigate(href)}
      className={cn(
        "mev-pressable flex flex-col items-center justify-center gap-0.5 py-1",
        active ? "text-accent" : "text-muted"
      )}
    >
      <Icon className={cn("h-5 w-5", active && "stroke-[2.4]")} />
      <span className="text-[10px] font-semibold">{label}</span>
    </Link>
  );
});

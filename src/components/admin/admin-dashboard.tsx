"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { formatDistanceToNow } from "date-fns";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/auth/auth-provider";
import { CreateUserDialog } from "@/components/admin/create-user-dialog";
import { AdminDataManagement } from "@/components/admin/admin-data-management";
import type {
  AdminOverviewData,
  AdminPasswordResetRow,
  AdminUserRow,
} from "@/components/admin/admin-types";
import { formatPhoneDisplay } from "@/lib/constants/country-codes";
import { cn } from "@/lib/utils";

type AdminTab = "overview" | "users" | "approvals" | "resets" | "data";

const VALID_TABS: AdminTab[] = [
  "overview",
  "users",
  "approvals",
  "resets",
  "data",
];

function StatusBadge({ status }: { status: string }) {
  const styles =
    status === "approved" || status === "completed"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : status === "rejected"
        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
        : "bg-amber-500/15 text-amber-700 dark:text-amber-300";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize",
        styles
      )}
    >
      {status}
    </span>
  );
}

export function AdminDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAdmin, loading: authLoading, configured } = useAuth();

  const initialTab = searchParams.get("tab") as AdminTab | null;
  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialTab && VALID_TABS.includes(initialTab) ? initialTab : "overview"
  );

  useEffect(() => {
    const t = searchParams.get("tab") as AdminTab | null;
    if (t && VALID_TABS.includes(t) && t !== activeTab) {
      setActiveTab(t);
    }
  }, [searchParams, activeTab]);

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    router.replace(tab === "overview" ? "/admin" : `/admin?tab=${tab}`, {
      scroll: false,
    });
  };

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [resetRequests, setResetRequests] = useState<AdminPasswordResetRow[]>(
    []
  );
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Filters
  const [userSearch, setUserSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");

  // Create User dialog
  const [createOpen, setCreateOpen] = useState(false);

  // Approval review dialog
  const [reviewUser, setReviewUser] = useState<{
    row: AdminUserRow;
    action: "approve" | "reject";
  } | null>(null);
  const [approvalNote, setApprovalNote] = useState("");
  const [approvalBusy, setApprovalBusy] = useState(false);

  // Password reset review dialog
  const [reviewReset, setReviewReset] = useState<AdminPasswordResetRow | null>(
    null
  );
  const [resetNote, setResetNote] = useState("");
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [issuedRecoveryToken, setIssuedRecoveryToken] = useState<{
    token: string;
    requestCode: string;
    email: string;
    expiresAt: string;
  } | null>(null);

  const loadAdminData = useCallback(async () => {
    if (!configured || !user || !isAdmin) return;
    setLoading(true);
    setApiError(null);
    try {
      const [ovRes, usRes, prRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/password-resets", { cache: "no-store" }),
      ]);

      if (!ovRes.ok) {
        const err = await ovRes.json().catch(() => ({}));
        setApiError(
          err.error ??
            "Could not load admin dashboard. Check Supabase server configuration."
        );
        return;
      }

      const [ovData, usData, prData] = await Promise.all([
        ovRes.json(),
        usRes.ok ? usRes.json() : { users: [] },
        prRes.ok ? prRes.json() : { requests: [] },
      ]);

      setOverview(ovData as AdminOverviewData);
      setUsers((usData.users ?? []) as AdminUserRow[]);
      setResetRequests((prData.requests ?? []) as AdminPasswordResetRow[]);
    } catch {
      setApiError("Network error loading admin data.");
    } finally {
      setLoading(false);
    }
  }, [configured, user, isAdmin]);

  useEffect(() => {
    if (!authLoading && isAdmin) {
      void loadAdminData();
    }
  }, [authLoading, isAdmin, loadAdminData]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (statusFilter !== "all" && u.accountStatus !== statusFilter) {
        return false;
      }
      if (roleFilter !== "all" && u.role !== roleFilter) {
        return false;
      }
      const q = userSearch.trim().toLowerCase();
      if (!q) return true;
      const phone = `${u.phoneCountryCode ?? ""}${u.phoneNumber ?? ""}`;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.username ?? "").toLowerCase().includes(q) ||
        phone.includes(q.replace(/\s+/g, ""))
      );
    });
  }, [users, userSearch, statusFilter, roleFilter]);

  const pendingUsers = useMemo(
    () => users.filter((u) => u.accountStatus === "pending"),
    [users]
  );

  const pendingResetsCount = useMemo(
    () => resetRequests.filter((r) => r.status === "pending").length,
    [resetRequests]
  );

  const handleApprovalAction = async () => {
    if (!reviewUser) return;
    setApprovalBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users/${reviewUser.row.id}/approval`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: reviewUser.action,
            note: approvalNote,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not update user status.");
        return;
      }
      toast.success(
        reviewUser.action === "approve"
          ? `${reviewUser.row.displayName} approved!`
          : `${reviewUser.row.displayName} rejected.`
      );
      setReviewUser(null);
      setApprovalNote("");
      await loadAdminData();
    } catch {
      toast.error("Network error updating approval.");
    } finally {
      setApprovalBusy(false);
    }
  };

  const handleResetReview = async (
    action: "approve" | "reject" | "keep_pending"
  ) => {
    if (!reviewReset) return;
    setResetBusy(true);
    try {
      const res = await fetch(`/api/admin/password-resets/${reviewReset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ownershipConfirmed,
          adminNote: resetNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not update reset request.");
        return;
      }

      if (action === "approve" && data.recoveryToken) {
        setIssuedRecoveryToken({
          token: data.recoveryToken,
          requestCode: reviewReset.request_code,
          email: reviewReset.email,
          expiresAt: data.expiresAt,
        });
        toast.success(
          "Reset approved! Share the one-time recovery token directly with the verified owner."
        );
      } else {
        toast.success(
          action === "reject"
            ? "Reset request rejected."
            : "Request kept pending for ownership review."
        );
        setReviewReset(null);
      }

      setResetNote("");
      setOwnershipConfirmed(false);
      await loadAdminData();
    } catch {
      toast.error("Network error reviewing reset request.");
    } finally {
      setResetBusy(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Could not copy")
    );
  };

  // Auth / Access Guard States
  if (!configured) {
    return (
      <AppShell
        title="Admin Dashboard"
        subtitle="Manage users, approvals, password recovery, and exports"
      >
        <div className="mev-card mx-auto max-w-2xl rounded-3xl p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h2 className="mt-3 text-lg font-extrabold text-foreground">
            Supabase is not connected yet
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Configure <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{" "}
            <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>, and{" "}
            <code className="font-mono">ADMIN_EMAILS</code> to enable the live
            Admin Dashboard.
          </p>
        </div>
      </AppShell>
    );
  }

  if (authLoading) {
    return (
      <AppShell
        title="Admin Dashboard"
        subtitle="Verifying administrator access..."
      >
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="h-7 w-7 animate-spin text-accent" />
          <p className="mt-3 text-sm font-medium text-muted">
            Checking permissions...
          </p>
        </div>
      </AppShell>
    );
  }

  if (!user || !isAdmin) {
    return (
      <AppShell
        title="Admin Dashboard"
        subtitle="Restricted to designated administrator"
      >
        <div className="mev-card mx-auto max-w-lg rounded-3xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/15 text-rose-500">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-foreground">
            Administrator Access Required
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            This area is restricted to the designated MyExpenseView
            administrator. Regular users cannot access admin pages or other
            users&apos; financial records.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link
              href={user ? "/dashboard" : "/login?next=/admin"}
              className="mev-cta inline-flex h-10 items-center justify-center rounded-full px-6 text-xs font-bold"
            >
              {user ? "Go to My Dashboard" : "Sign In as Admin"}
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const tabs: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "users", label: "Users", icon: Users },
    {
      id: "approvals",
      label: "Pending Approvals",
      icon: UserCheck,
      badge: pendingUsers.length,
    },
    {
      id: "resets",
      label: "Password Resets",
      icon: KeyRound,
      badge: pendingResetsCount,
    },
    { id: "data", label: "Data Management", icon: Database },
  ];

  return (
    <AppShell
      title="Admin Dashboard"
      subtitle="Account management, approvals, password recovery & safe data exports"
    >
      <div className="space-y-5">
        {/* Top Admin Action Bar & Tabs */}
        <section className="mev-card mev-card-wide flex flex-col gap-3 rounded-2xl p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  className={cn(
                    "mev-btn inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition",
                    active
                      ? "bg-accent text-white shadow-sm"
                      : "bg-surface-muted/70 text-muted hover:bg-surface-muted hover:text-foreground"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge && tab.badge > 0 ? (
                    <span
                      className={cn(
                        "inline-flex h-4.5 min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold tabular-nums",
                        active
                          ? "bg-white/25 text-white"
                          : "bg-amber-400 text-slate-950"
                      )}
                    >
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAdminData()}
              disabled={loading}
              className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3.5 text-xs font-semibold text-foreground hover:border-accent/40"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", loading && "animate-spin")}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mev-cta inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create User
            </button>
          </div>
        </section>

        {/* Server Setup / Migration Notice */}
        {apiError && (
          <div className="mev-card rounded-2xl border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200">
            <p className="font-bold">Admin API Setup Needed</p>
            <p className="mt-1 leading-relaxed">{apiError}</p>
          </div>
        )}

        {overview && !overview.migrationReady && (
          <div className="mev-card rounded-2xl border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
            <p className="font-bold">Supabase Migration 0003 Recommended</p>
            <p className="mt-1 leading-relaxed">
              Run{" "}
              <code className="font-mono font-semibold">
                supabase/migrations/0003_admin_notifications_phone_approvals.sql
              </code>{" "}
              in Supabase SQL Editor to enable full phone numbers, approval
              tracking, password reset requests, in-app notifications, activity
              logs, and database usage metrics. All existing data is preserved.
            </p>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-5">
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <AdminKpiCard
                label="Total Users"
                value={String(overview?.metrics.totalUsers ?? users.length)}
                icon={Users}
                accent="bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                onClick={() => switchTab("users")}
              />
              <AdminKpiCard
                label="Total Transactions"
                value={String(overview?.metrics.totalTransactions ?? 0)}
                icon={ReceiptText}
                accent="bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                onClick={() => switchTab("data")}
              />
              <AdminKpiCard
                label="Pending Approvals"
                value={String(
                  overview?.metrics.pendingApprovals ?? pendingUsers.length
                )}
                icon={UserCheck}
                accent="bg-amber-500/15 text-amber-600 dark:text-amber-300"
                onClick={() => switchTab("approvals")}
              />
              <AdminKpiCard
                label="Pending Reset Requests"
                value={String(
                  overview?.metrics.pendingPasswordResets ?? pendingResetsCount
                )}
                icon={KeyRound}
                accent="bg-rose-500/15 text-rose-600 dark:text-rose-300"
                onClick={() => switchTab("resets")}
              />
            </section>

            <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              {/* Database Usage */}
              <div className="mev-card mev-card-wide rounded-3xl p-5 xl:col-span-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <HardDrive className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-extrabold text-foreground">
                      Database Usage
                    </h3>
                    <p className="text-[11px] text-muted">
                      Read-only snapshot from PostgreSQL
                    </p>
                  </div>
                </div>

                {overview?.databaseUsage ? (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-border bg-surface-muted/60 p-4">
                      <p className="text-[11px] font-medium text-muted">
                        Total Database Size
                      </p>
                      <p className="mt-1 text-2xl font-black text-foreground tabular-nums">
                        {overview.databaseUsage.database_size_pretty}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.entries(
                        overview.databaseUsage.table_counts ?? {}
                      ).map(([table, count]) => (
                        <div
                          key={table}
                          className="flex items-center justify-between rounded-xl border border-border/70 bg-surface-muted/40 px-3 py-2 text-xs"
                        >
                          <span className="truncate capitalize text-muted">
                            {table.replace(/_/g, " ")}
                          </span>
                          <span className="font-bold text-foreground tabular-nums">
                            {count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-border bg-surface-muted/50 p-5 text-xs text-muted">
                    Database size metrics will appear after running migration{" "}
                    <code className="font-mono">0003</code> in Supabase SQL
                    Editor (provides the read-only{" "}
                    <code className="font-mono">admin_get_database_stats</code>{" "}
                    RPC).
                  </div>
                )}
              </div>

              {/* Recent Account Activity */}
              <div className="mev-card mev-card-wide rounded-3xl p-5 xl:col-span-7">
                <div className="mb-3 flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <Activity className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-extrabold text-foreground">
                      Recent Account Activity
                    </h3>
                    <p className="text-[11px] text-muted">
                      Passwords and recovery tokens are never logged
                    </p>
                  </div>
                </div>

                {loading && !overview ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-5 w-5 animate-spin text-accent" />
                  </div>
                ) : (overview?.recentActivity?.length ?? 0) === 0 ? (
                  <div className="rounded-2xl border border-border bg-surface-muted/50 p-6 text-center text-xs text-muted">
                    No account activity recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {overview?.recentActivity.slice(0, 12).map((act) => {
                      let rel = "";
                      try {
                        rel = formatDistanceToNow(new Date(act.created_at), {
                          addSuffix: true,
                        });
                      } catch {
                        rel = "";
                      }
                      return (
                        <div
                          key={act.id}
                          className="flex items-start justify-between gap-3 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-foreground">
                              {act.summary}
                            </p>
                            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                              {act.action.replace(/_/g, " ")}
                            </p>
                          </div>
                          {rel && (
                            <span className="shrink-0 text-[11px] text-muted">
                              {rel}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: USERS */}
        {activeTab === "users" && (
          <section className="mev-card mev-card-wide overflow-hidden rounded-3xl">
            <div className="flex flex-col gap-3 border-b border-border p-4 sm:p-5 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, email, @username, or phone..."
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted pl-9 pr-3 text-xs text-foreground outline-none focus:border-accent focus:bg-surface"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
                >
                  <option value="all">All Statuses</option>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>
                <select
                  aria-label="Filter by role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="h-10 rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
                >
                  <option value="all">All Roles</option>
                  <option value="user">Users</option>
                  <option value="admin">Admins</option>
                </select>
              </div>
            </div>

            {loading && users.length === 0 ? (
              <div className="flex items-center justify-center py-14">
                <Loader2 className="h-6 w-6 animate-spin text-accent" />
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="px-6 py-14 text-center text-xs text-muted">
                No users match your current search or filter.
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-muted/70 text-[11px] uppercase tracking-wider text-muted">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Name</th>
                        <th className="px-4 py-3 font-semibold">Email</th>
                        <th className="px-4 py-3 font-semibold">Phone</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Role</th>
                        <th className="px-5 py-3 text-right font-semibold">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredUsers.map((row) => {
                        const phone = formatPhoneDisplay(
                          row.phoneCountryCode,
                          row.phoneNumber
                        );
                        return (
                          <tr
                            key={row.id}
                            className="hover:bg-surface-muted/40"
                          >
                            <td className="px-5 py-3">
                              <p className="font-bold text-foreground">
                                {row.displayName}
                              </p>
                              <p className="text-[11px] text-muted">
                                {row.username ? `@${row.username}` : "—"}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-foreground">
                              {row.email || "—"}
                            </td>
                            <td className="px-4 py-3 text-muted">
                              {phone ? (
                                <span>
                                  {phone}{" "}
                                  <span className="text-[10px]">
                                    ({row.phoneVisible ? "friends" : "private"})
                                  </span>
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={row.accountStatus} />
                            </td>
                            <td className="px-4 py-3">
                              <span className="capitalize font-semibold text-foreground">
                                {row.role}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right">
                              {row.role !== "admin" && (
                                <div className="inline-flex items-center gap-1.5">
                                  {row.accountStatus !== "approved" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setApprovalNote("");
                                        setReviewUser({
                                          row,
                                          action: "approve",
                                        });
                                      }}
                                      className="mev-btn rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-500 hover:text-white dark:text-emerald-300"
                                    >
                                      Approve
                                    </button>
                                  )}
                                  {row.accountStatus !== "rejected" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setApprovalNote("");
                                        setReviewUser({
                                          row,
                                          action: "reject",
                                        });
                                      }}
                                      className="mev-btn rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-500 hover:text-white dark:text-rose-300"
                                    >
                                      Reject
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="divide-y divide-border md:hidden">
                  {filteredUsers.map((row) => {
                    const phone = formatPhoneDisplay(
                      row.phoneCountryCode,
                      row.phoneNumber
                    );
                    return (
                      <div key={row.id} className="space-y-2 p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">
                              {row.displayName}
                            </p>
                            <p className="truncate text-[11px] text-muted">
                              {row.email}
                            </p>
                            {phone && (
                              <p className="text-[11px] text-muted">
                                {phone} •{" "}
                                {row.phoneVisible ? "Friends" : "Private"}
                              </p>
                            )}
                          </div>
                          <StatusBadge status={row.accountStatus} />
                        </div>
                        {row.role !== "admin" && (
                          <div className="flex gap-2">
                            {row.accountStatus !== "approved" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setApprovalNote("");
                                  setReviewUser({ row, action: "approve" });
                                }}
                                className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                              >
                                Approve
                              </button>
                            )}
                            {row.accountStatus !== "rejected" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setApprovalNote("");
                                  setReviewUser({ row, action: "reject" });
                                }}
                                className="rounded-lg bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 3: PENDING APPROVALS */}
        {activeTab === "approvals" && (
          <section className="mev-card mev-card-wide overflow-hidden rounded-3xl">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-extrabold text-foreground">
                Pending Account Approval Requests ({pendingUsers.length})
              </h2>
              <p className="text-xs text-muted">
                Review requests submitted without email verification. Approving
                grants dashboard access immediately and sends an in-app
                notification.
              </p>
            </div>

            {pendingUsers.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <CheckCircle2 className="mx-auto mb-2.5 h-10 w-10 text-emerald-500/70" />
                <p className="text-sm font-bold text-foreground">
                  No pending approval requests
                </p>
                <p className="mt-1 text-xs text-muted">
                  New account requests will appear here and trigger an in-app
                  notification.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {pendingUsers.map((row) => {
                  const phone = formatPhoneDisplay(
                    row.phoneCountryCode,
                    row.phoneNumber
                  );
                  return (
                    <div
                      key={row.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-foreground">
                            {row.displayName}
                          </p>
                          <StatusBadge status="pending" />
                        </div>
                        <p className="text-muted">
                          {row.email}
                          {row.username ? ` • @${row.username}` : ""}
                          {phone ? ` • ${phone} (private)` : ""}
                        </p>
                        {row.createdAt && (
                          <p className="text-[11px] text-muted/80">
                            Requested{" "}
                            {formatDistanceToNow(new Date(row.createdAt), {
                              addSuffix: true,
                            })}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setApprovalNote("");
                            setReviewUser({ row, action: "approve" });
                          }}
                          className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setApprovalNote("");
                            setReviewUser({ row, action: "reject" });
                          }}
                          className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-bold text-rose-600 hover:bg-rose-500 hover:text-white dark:text-rose-300"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: PASSWORD RESETS */}
        {activeTab === "resets" && (
          <section className="mev-card mev-card-wide overflow-hidden rounded-3xl">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-extrabold text-foreground">
                Password Reset Requests ({resetRequests.length})
              </h2>
              <p className="text-xs text-muted">
                Existing passwords are never shown. Confirm account ownership
                before approving — keep Pending if ownership cannot be verified.
                No email or OTP is sent.
              </p>
            </div>

            {resetRequests.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <KeyRound className="mx-auto mb-2.5 h-10 w-10 text-muted/60" />
                <p className="text-sm font-bold text-foreground">
                  No password reset requests
                </p>
                <p className="mt-1 text-xs text-muted">
                  Requests submitted via Forgot Password will appear here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {resetRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-foreground">
                          {req.request_code}
                        </span>
                        <StatusBadge status={req.status} />
                        {req.ownership_verified && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent">
                            <ShieldCheck className="h-3 w-3" />
                            Ownership confirmed
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-foreground">
                        {req.email}
                      </p>
                      {req.reason && (
                        <p className="text-muted">Note: {req.reason}</p>
                      )}
                      {req.admin_note && (
                        <p className="text-[11px] text-accent">
                          Admin review: {req.admin_note}
                        </p>
                      )}
                      <p className="text-[11px] text-muted/80">
                        Submitted{" "}
                        {formatDistanceToNow(new Date(req.created_at), {
                          addSuffix: true,
                        })}
                      </p>
                    </div>
                    {req.status !== "completed" && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewReset(req);
                          setResetNote(req.admin_note ?? "");
                          setOwnershipConfirmed(false);
                          setIssuedRecoveryToken(null);
                        }}
                        className="mev-cta inline-flex h-9 shrink-0 items-center justify-center rounded-xl px-4 text-xs font-bold"
                      >
                        Review Request
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 5: DATA MANAGEMENT */}
        {activeTab === "data" && (
          <AdminDataManagement users={users} onDataChanged={loadAdminData} />
        )}
      </div>

      {/* Create User Modal */}
      <CreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={loadAdminData}
      />

      {/* Approve / Reject Account Dialog */}
      <Dialog.Root
        open={Boolean(reviewUser)}
        onOpenChange={(open) => {
          if (!open && !approvalBusy) setReviewUser(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[95] bg-slate-950/55 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[95] w-[calc(100vw-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl outline-none">
            <Dialog.Title className="text-base font-extrabold text-foreground">
              {reviewUser?.action === "approve"
                ? "Approve Account Request"
                : "Reject Account Request"}
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-xs text-muted">
              {reviewUser?.row.displayName} ({reviewUser?.row.email}). The
              result is shown inside the app via notifications — no email is
              sent.
            </Dialog.Description>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Optional Review Note (shown to user)
                </label>
                <textarea
                  rows={3}
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                  placeholder={
                    reviewUser?.action === "approve"
                      ? "Welcome to MyExpenseView!"
                      : "Explain why the request could not be approved"
                  }
                  className="w-full rounded-xl border border-border bg-surface-muted p-3 text-xs text-foreground outline-none focus:border-accent focus:bg-surface"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={approvalBusy}
                  onClick={() => setReviewUser(null)}
                  className="mev-btn h-10 rounded-xl border border-border bg-surface-muted px-4 text-xs font-semibold text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={approvalBusy}
                  onClick={() => void handleApprovalAction()}
                  className={cn(
                    "mev-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-5 text-xs font-bold text-white disabled:opacity-60",
                    reviewUser?.action === "approve"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-rose-600 hover:bg-rose-700"
                  )}
                >
                  {approvalBusy && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {reviewUser?.action === "approve" ? "Approve" : "Reject"}
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Password Reset Review Dialog */}
      <Dialog.Root
        open={Boolean(reviewReset)}
        onOpenChange={(open) => {
          if (!open && !resetBusy) {
            setReviewReset(null);
            setIssuedRecoveryToken(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[95] bg-slate-950/55 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[95] max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl outline-none">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <Dialog.Title className="text-base font-extrabold text-foreground">
                  {issuedRecoveryToken
                    ? "Recovery Token Ready"
                    : "Review Password Reset"}
                </Dialog.Title>
                <Dialog.Description className="text-xs text-muted">
                  {reviewReset?.request_code} • {reviewReset?.email}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            {issuedRecoveryToken ? (
              <div className="space-y-4 text-xs">
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <p className="font-bold text-emerald-700 dark:text-emerald-300">
                    Approved — Ownership Confirmed
                  </p>
                  <p className="mt-1 text-muted">
                    This one-time recovery token is displayed ONCE (only a
                    SHA-256 hash is stored in the database). Share it directly
                    with the verified owner so they can choose a new password on
                    the Forgot Password page. No email or OTP was sent.
                  </p>
                </div>
                <div className="space-y-2 rounded-2xl border border-border bg-surface-muted/60 p-4">
                  <div className="flex justify-between">
                    <span className="text-muted">Request Code</span>
                    <span className="font-mono font-bold text-foreground">
                      {issuedRecoveryToken.requestCode}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Email</span>
                    <span className="truncate font-semibold text-foreground">
                      {issuedRecoveryToken.email}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="text-muted">Recovery Token</span>
                    <span className="rounded bg-surface px-2 py-1 font-mono font-extrabold text-accent">
                      {issuedRecoveryToken.token}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        `MyExpenseView Password Recovery\nEmail: ${issuedRecoveryToken.email}\nRequest Code: ${issuedRecoveryToken.requestCode}\nOne-time Recovery Token: ${issuedRecoveryToken.token}\n(Valid for 24 hours. Enter this on the Forgot Password -> Check Status / Set Password tab.)`,
                        "Recovery details"
                      )
                    }
                    className="mev-cta inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 font-bold"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy to Share Directly
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIssuedRecoveryToken(null);
                      setReviewReset(null);
                    }}
                    className="mev-btn h-10 rounded-xl border border-border bg-surface-muted px-4 font-semibold text-foreground"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5 text-xs">
                <div className="rounded-xl border border-border bg-surface-muted/60 p-3 text-muted">
                  <p className="font-semibold text-foreground">
                    Security rule: Existing password is never visible.
                  </p>
                  <p className="mt-1">
                    If you cannot confirm the requester owns this account, keep
                    the request <strong>Pending</strong> and explain that
                    recovery needs review.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-foreground">
                    Review Note
                  </label>
                  <textarea
                    rows={2}
                    value={resetNote}
                    onChange={(e) => setResetNote(e.target.value)}
                    placeholder="e.g., Ownership confirmed via phone call / Recovery needs review"
                    className="w-full rounded-xl border border-border bg-surface-muted p-3 text-xs text-foreground outline-none focus:border-accent focus:bg-surface"
                  />
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-muted/40 p-3">
                  <input
                    type="checkbox"
                    checked={ownershipConfirmed}
                    onChange={(e) => setOwnershipConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-accent"
                  />
                  <span className="font-semibold text-foreground">
                    I have confirmed that this requester is the account owner.
                  </span>
                </label>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void handleResetReview("keep_pending")}
                    className="mev-btn inline-flex h-9 items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 font-bold text-amber-700 dark:text-amber-300"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Keep Pending
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void handleResetReview("reject")}
                    className="mev-btn inline-flex h-9 items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 font-bold text-rose-600 dark:text-rose-300"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy || !ownershipConfirmed}
                    onClick={() => void handleResetReview("approve")}
                    className="mev-btn inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-600 px-4 font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
                  >
                    {resetBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Approve &amp; Issue Token
                  </button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

function AdminKpiCard({
  label,
  value,
  icon: Icon,
  accent,
  onClick,
}: {
  label: string;
  value: string;
  icon: typeof Users;
  accent: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mev-card mev-card-interactive flex items-center justify-between gap-3 rounded-2xl p-5 text-left"
    >
      <div>
        <p className="text-xs font-semibold text-muted">{label}</p>
        <p className="mt-1.5 text-3xl font-black text-foreground tabular-nums">
          {value}
        </p>
      </div>
      <span
        className={cn(
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
          accent
        )}
      >
        <Icon className="h-5.5 w-5.5" />
      </span>
    </button>
  );
}

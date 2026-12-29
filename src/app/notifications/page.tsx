"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/auth/auth-provider";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { getNotificationIcon } from "@/components/notifications/notification-bell";
import { cn } from "@/lib/utils";

type FilterTab = "all" | "unread" | "admin";

export default function NotificationsPage() {
  const { isAdmin } = useAuth();
  const {
    notifications,
    unreadCount,
    loading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();
  const [filter, setFilter] = useState<FilterTab>("all");

  const filtered = useMemo(() => {
    if (filter === "unread") return notifications.filter((n) => !n.isRead);
    if (filter === "admin") {
      return notifications.filter((n) => n.category.startsWith("admin_"));
    }
    return notifications;
  }, [notifications, filter]);

  const adminCount = useMemo(
    () => notifications.filter((n) => n.category.startsWith("admin_")).length,
    [notifications]
  );

  return (
    <AppShell
      title="Notifications"
      subtitle="In-app alerts and activity history — no emails or SMS messages"
    >
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Controls bar */}
        <section className="mev-card mev-card-wide flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                filter === "all"
                  ? "bg-accent text-white"
                  : "bg-surface-muted text-muted hover:text-foreground"
              )}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                filter === "unread"
                  ? "bg-accent text-white"
                  : "bg-surface-muted text-muted hover:text-foreground"
              )}
            >
              Unread ({unreadCount})
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setFilter("admin")}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                  filter === "admin"
                    ? "bg-accent text-white"
                    : "bg-surface-muted text-muted hover:text-foreground"
                )}
              >
                Admin Requests ({adminCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshNotifications()}
              className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3.5 text-xs font-semibold text-foreground hover:border-accent/40"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", loading && "animate-spin")}
              />
              Refresh
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await markAllAsRead();
                  toast.success("All notifications marked as read.");
                }}
                className="mev-cta inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </section>

        {/* List */}
        <section className="mev-card mev-card-wide overflow-hidden rounded-3xl">
          {loading && notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-accent" />
              <p className="mt-3 text-sm font-medium text-muted">
                Loading notifications...
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-surface-muted text-muted">
                <Bell className="h-6 w-6" />
              </div>
              <h2 className="text-base font-extrabold text-foreground">
                {filter === "unread"
                  ? "You are all caught up!"
                  : filter === "admin"
                    ? "No admin request notifications"
                    : "No notifications yet"}
              </h2>
              <p className="mt-1 max-w-sm text-xs text-muted">
                All friend requests, shared expense updates, settlements,
                account approvals, and password reset updates appear right here
                inside MyExpenseView.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((item) => {
                const { icon: Icon, color } = getNotificationIcon(
                  item.category
                );
                let relativeTime = "";
                let exactTime = "";
                try {
                  const dt = new Date(item.createdAt);
                  relativeTime = formatDistanceToNow(dt, { addSuffix: true });
                  exactTime = dt.toLocaleString();
                } catch {
                  // ignore
                }

                return (
                  <div
                    key={item.id}
                    className={cn(
                      "flex flex-col gap-3 p-4 transition sm:flex-row sm:items-start sm:justify-between sm:p-5",
                      !item.isRead ? "bg-accent-soft/40" : "hover:bg-surface-muted/40"
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <span
                        className={cn(
                          "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl",
                          color
                        )}
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {!item.isRead && (
                            <span className="h-2 w-2 rounded-full bg-accent" />
                          )}
                          <h3 className="text-sm font-bold text-foreground">
                            {item.title}
                          </h3>
                          {!item.isRead && (
                            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent">
                              Unread
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          {item.body}
                        </p>
                        {relativeTime && (
                          <p
                            className="mt-1.5 text-[11px] font-medium text-muted/80"
                            title={exactTime}
                          >
                            {relativeTime} • {exactTime}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pl-13 sm:pl-0">
                      {item.href && (
                        <Link
                          href={item.href}
                          onClick={() => {
                            if (!item.isRead) void markAsRead(item.id);
                          }}
                          className="mev-btn inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-foreground hover:border-accent/40 hover:text-accent"
                        >
                          Open
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void markAsRead(item.id)}
                          className="mev-btn inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-foreground hover:border-accent/40 hover:text-accent"
                        >
                          <Check className="h-3 w-3" />
                          Read
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete notification"
                        onClick={() => void deleteNotification(item.id)}
                        className="mev-btn flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-muted hover:border-rose-500/40 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

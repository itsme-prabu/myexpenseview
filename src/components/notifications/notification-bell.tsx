"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import { formatDistanceToNow } from "date-fns";
import {
  Bell,
  Check,
  CheckCheck,
  HandCoins,
  KeyRound,
  ShieldAlert,
  UserCheck,
  UserPlus,
  UsersRound,
} from "lucide-react";
import {
  useNotifications,
  type AppNotificationItem,
} from "@/components/notifications/notifications-provider";
import { cn } from "@/lib/utils";

export function getNotificationIcon(category: AppNotificationItem["category"]) {
  switch (category) {
    case "friend_request":
      return {
        icon: UserPlus,
        color: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
      };
    case "friend_accepted":
      return {
        icon: UserCheck,
        color: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
      };
    case "shared_expense":
      return {
        icon: UsersRound,
        color: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
      };
    case "settlement":
      return {
        icon: HandCoins,
        color: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
      };
    case "account_approval":
    case "admin_new_account":
    case "admin_pending_approval":
      return {
        icon: ShieldAlert,
        color: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
      };
    case "password_reset":
    case "admin_password_reset":
      return {
        icon: KeyRound,
        color: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300",
      };
    default:
      return {
        icon: Bell,
        color: "bg-accent-soft text-accent",
      };
  }
}

export function NotificationBell({
  onNavigate,
}: {
  onNavigate?: (href: string) => void;
}) {
  const router = useRouter();
  const { notifications, unreadCount, markAsRead, markAllAsRead } =
    useNotifications();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const previewItems = notifications.slice(0, 6);

  const handleOpenItem = async (item: AppNotificationItem) => {
    if (!item.isRead) {
      await markAsRead(item.id);
    }
    setOpen(false);
    if (item.href) {
      onNavigate?.(item.href);
      router.push(item.href);
    }
  };

  const bellButton = (
    <button
      type="button"
      aria-label={
        unreadCount > 0
          ? `Notifications (${unreadCount} unread)`
          : "Notifications"
      }
      className="mev-btn relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-foreground shadow-sm hover:border-accent/40 hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Bell className="h-[18px] w-[18px]" />
      {unreadCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white shadow-sm ring-2 ring-surface tabular-nums">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </button>
  );

  if (!mounted) {
    return bellButton;
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{bellButton}</Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 w-[min(calc(100vw-1.5rem),22rem)] overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold text-foreground">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {/* Items */}
          <div className="max-h-[340px] divide-y divide-border overflow-y-auto">
            {previewItems.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-surface-muted text-muted">
                  <Bell className="h-5 w-5" />
                </div>
                <p className="text-xs font-bold text-foreground">
                  No notifications yet
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  In-app alerts for friends, shared expenses, approvals, and
                  resets appear here.
                </p>
              </div>
            ) : (
              previewItems.map((item) => {
                const { icon: Icon, color } = getNotificationIcon(
                  item.category
                );
                let timeLabel = "";
                try {
                  timeLabel = formatDistanceToNow(new Date(item.createdAt), {
                    addSuffix: true,
                  });
                } catch {
                  timeLabel = "";
                }

                return (
                  <div
                    key={item.id}
                    className={cn(
                      "flex items-start gap-3 px-4 py-3 transition",
                      !item.isRead
                        ? "bg-accent-soft/45 hover:bg-accent-soft/70"
                        : "hover:bg-surface-muted/60"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                          color
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {!item.isRead && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                          )}
                          <p className="truncate text-xs font-bold text-foreground">
                            {item.title}
                          </p>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">
                          {item.body}
                        </p>
                        {timeLabel && (
                          <p
                            className="mt-1 text-[10px] font-medium text-muted/80"
                            title={new Date(item.createdAt).toLocaleString()}
                          >
                            {timeLabel}
                          </p>
                        )}
                      </div>
                    </button>

                    {!item.isRead && (
                      <button
                        type="button"
                        aria-label="Mark as read"
                        title="Mark as read"
                        onClick={() => void markAsRead(item.id)}
                        className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted hover:border-accent/40 hover:text-accent"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-border bg-surface-muted/50 px-4 py-2.5 text-center">
            <Link
              href="/notifications"
              onClick={() => {
                setOpen(false);
                onNavigate?.("/notifications");
              }}
              className="text-xs font-bold text-accent hover:underline"
            >
              View full notification history
            </Link>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

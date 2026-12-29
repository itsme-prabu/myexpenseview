"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useSocialFinance } from "@/components/social/social-provider";
import { createClient } from "@/lib/supabase/client";
import type { DbNotification, NotificationCategory } from "@/types/database";

export interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAt: string;
  source: "db" | "synthesized";
}

interface NotificationsContextValue {
  notifications: AppNotificationItem[];
  unreadCount: number;
  loading: boolean;
  tableReady: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(
  null
);

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, configured } = useAuth();
  const { friendRequests, sharedSummary } = useSocialFinance();
  const [dbNotifications, setDbNotifications] = useState<DbNotification[]>([]);
  const [dismissedSynthIds, setDismissedSynthIds] = useState<Set<string>>(
    () => new Set()
  );
  const [readSynthIds, setReadSynthIds] = useState<Set<string>>(
    () => new Set()
  );
  const [loading, setLoading] = useState(false);
  const [tableReady, setTableReady] = useState(true);

  const userId = user?.id ?? null;

  const fetchNotifications = useCallback(async () => {
    if (!configured || !userId) {
      setDbNotifications([]);
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) {
        // Gracefully handle pre-migration state without spamming error toasts
        setTableReady(false);
        setDbNotifications([]);
      } else {
        setTableReady(true);
        setDbNotifications((data ?? []) as DbNotification[]);
      }
    } finally {
      setLoading(false);
    }
  }, [configured, userId]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  // Light background refresh on tab focus / periodic poll for live in-app updates
  useEffect(() => {
    if (!configured || !userId) return;

    const handleFocus = () => {
      void fetchNotifications();
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    }, 45_000);

    window.addEventListener("focus", handleFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [configured, userId, fetchNotifications]);

  // Synthesize live social alerts when in demo mode or before migration 0003 is applied
  const synthesizedItems = useMemo<AppNotificationItem[]>(() => {
    if (configured && userId && tableReady) return [];

    const items: AppNotificationItem[] = [];
    const incoming = friendRequests.filter((r) => r.direction === "incoming");
    for (const req of incoming) {
      const synthId = `synth-fr-${req.id}`;
      if (dismissedSynthIds.has(synthId)) continue;
      items.push({
        id: synthId,
        category: "friend_request",
        title: "Incoming Friend Request",
        body: `${req.otherUser.displayName} (@${req.otherUser.username}) sent you a friend request.`,
        href: "/friends",
        isRead: readSynthIds.has(synthId),
        createdAt: req.createdAt,
        source: "synthesized",
      });
    }

    if (sharedSummary.pendingConfirmations > 0) {
      const synthId = `synth-settlement-${sharedSummary.pendingConfirmations}`;
      if (!dismissedSynthIds.has(synthId)) {
        items.push({
          id: synthId,
          category: "settlement",
          title: "Settlement Confirmation Needed",
          body: `${sharedSummary.pendingConfirmations} shared expense settlement${
            sharedSummary.pendingConfirmations === 1 ? "" : "s"
          } waiting for your confirmation.`,
          href: "/shared-expenses",
          isRead: readSynthIds.has(synthId),
          createdAt: new Date().toISOString(),
          source: "synthesized",
        });
      }
    }

    return items;
  }, [
    configured,
    userId,
    tableReady,
    friendRequests,
    sharedSummary.pendingConfirmations,
    dismissedSynthIds,
    readSynthIds,
  ]);

  const notifications = useMemo<AppNotificationItem[]>(() => {
    if (configured && userId && tableReady) {
      return dbNotifications.map((n) => ({
        id: n.id,
        category: n.category,
        title: n.title,
        body: n.body,
        href: n.href,
        isRead: n.is_read,
        createdAt: n.created_at,
        source: "db",
      }));
    }
    return synthesizedItems;
  }, [configured, userId, tableReady, dbNotifications, synthesizedItems]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const markAsRead = useCallback(
    async (id: string) => {
      if (id.startsWith("synth-")) {
        setReadSynthIds((prev) => new Set(prev).add(id));
        return;
      }

      const supabase = createClient();
      if (!supabase || !userId) return;

      const nowIso = new Date().toISOString();
      setDbNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, is_read: true, read_at: nowIso } : n
        )
      );

      await supabase
        .from("notifications")
        .update({ is_read: true, read_at: nowIso })
        .eq("id", id)
        .eq("user_id", userId);
    },
    [userId]
  );

  const markAllAsRead = useCallback(async () => {
    if (!configured || !userId || !tableReady) {
      setReadSynthIds((prev) => {
        const next = new Set(prev);
        for (const n of synthesizedItems) next.add(n.id);
        return next;
      });
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    const nowIso = new Date().toISOString();
    setDbNotifications((prev) =>
      prev.map((n) =>
        n.is_read ? n : { ...n, is_read: true, read_at: nowIso }
      )
    );

    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: nowIso })
      .eq("user_id", userId)
      .eq("is_read", false);
  }, [configured, userId, tableReady, synthesizedItems]);

  const deleteNotification = useCallback(
    async (id: string) => {
      if (id.startsWith("synth-")) {
        setDismissedSynthIds((prev) => new Set(prev).add(id));
        return;
      }

      const supabase = createClient();
      if (!supabase || !userId) return;

      setDbNotifications((prev) => prev.filter((n) => n.id !== id));

      await supabase
        .from("notifications")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
    },
    [userId]
  );

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      loading,
      tableReady,
      refreshNotifications: fetchNotifications,
      markAsRead,
      markAllAsRead,
      deleteNotification,
    }),
    [
      notifications,
      unreadCount,
      loading,
      tableReady,
      fetchNotifications,
      markAsRead,
      markAllAsRead,
      deleteNotification,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error(
      "useNotifications must be used inside NotificationsProvider"
    );
  }
  return ctx;
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useTheme } from "@/components/themes/theme-provider";
import type { AccountStatus, ProfileRecord } from "@/types/database";
import type { ThemeId } from "@/types/finance";

interface AuthContextValue {
  user: User | null;
  profile: ProfileRecord | null;
  isAdmin: boolean;
  accountStatus: AccountStatus;
  approvalNote: string | null;
  mustChangePassword: boolean;
  serviceRoleConfigured: boolean;
  loading: boolean;
  configured: boolean;
  refreshProfile: () => Promise<void>;
  refreshAuthMeta: () => Promise<void>;
  requestSignOut: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [accountStatus, setAccountStatus] = useState<AccountStatus>("approved");
  const [approvalNote, setApprovalNote] = useState<string | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [serviceRoleConfigured, setServiceRoleConfigured] =
    useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(configured);
  const [logoutOpen, setLogoutOpen] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);
  const lastProfileUserIdRef = useRef<string | null>(null);
  const profileInFlightRef = useRef<Promise<void> | null>(null);

  const fetchAuthMeta = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me-role", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setIsAdmin(Boolean(data.isAdmin));
      setAccountStatus(
        data.accountStatus === "pending" || data.accountStatus === "rejected"
          ? data.accountStatus
          : "approved"
      );
      setApprovalNote(
        typeof data.approvalNote === "string" ? data.approvalNote : null
      );
      setMustChangePassword(Boolean(data.mustChangePassword));
      setServiceRoleConfigured(Boolean(data.serviceRoleConfigured));
    } catch {
      // Keep profile-derived fallbacks if endpoint is unreachable
    }
  }, []);

  const fetchProfile = useCallback(
    async (userId: string, options?: { force?: boolean }) => {
      if (!options?.force && lastProfileUserIdRef.current === userId) {
        return;
      }
      if (profileInFlightRef.current && !options?.force) {
        return profileInFlightRef.current;
      }

      const supabase = createClient();
      if (!supabase) return;

      const task = (async () => {
        const [{ data, error }] = await Promise.all([
          supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
          fetchAuthMeta(),
        ]);

        if (!error && data) {
          lastProfileUserIdRef.current = userId;
          const record = data as ProfileRecord;
          setProfile(record);
          if (record.role === "admin") {
            setIsAdmin(true);
            setAccountStatus("approved");
          } else if (
            record.account_status === "pending" ||
            record.account_status === "rejected"
          ) {
            setAccountStatus(record.account_status);
          }
          if (record.approval_note !== undefined) {
            setApprovalNote(record.approval_note ?? null);
          }
          if (typeof record.must_change_password === "boolean") {
            setMustChangePassword(record.must_change_password);
          }
          if (record.theme) {
            setTheme(record.theme as ThemeId, { silent: true });
          }
        }
      })().finally(() => {
        profileInFlightRef.current = null;
      });

      profileInFlightRef.current = task;
      return task;
    },
    [setTheme, fetchAuthMeta]
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await fetchProfile(user.id, { force: true });
  }, [user, fetchProfile]);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    const applySessionUser = async (nextUser: User | null) => {
      if (!active) return;
      setUser((prev) => {
        if (!prev && !nextUser) return prev;
        if (
          prev &&
          nextUser &&
          prev.id === nextUser.id &&
          prev.email === nextUser.email &&
          prev.updated_at === nextUser.updated_at
        ) {
          return prev;
        }
        return nextUser;
      });
      if (nextUser) {
        await fetchProfile(nextUser.id);
      } else {
        lastProfileUserIdRef.current = null;
        setProfile(null);
        setIsAdmin(false);
        setAccountStatus("approved");
        setApprovalNote(null);
        setMustChangePassword(false);
      }
      if (active) setLoading(false);
    };

    supabase.auth
      .getSession()
      .then(({ data }) => applySessionUser(data.session?.user ?? null))
      .catch(() => {
        if (active) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        void applySessionUser(session?.user ?? null);
      }
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [configured, fetchProfile]);

  // Sync user theme changes to Supabase profiles table when signed in
  useEffect(() => {
    if (!configured || !user) return;

    const handleThemeChanged = async (event: Event) => {
      const detail = (event as CustomEvent<{ themeId: ThemeId }>).detail;
      if (!detail?.themeId) return;
      const supabase = createClient();
      if (!supabase) return;
      await supabase
        .from("profiles")
        .update({ theme: detail.themeId })
        .eq("id", user.id);
      setProfile((prev) =>
        prev ? { ...prev, theme: detail.themeId } : prev
      );
    };

    window.addEventListener("mev-theme-changed", handleThemeChanged);
    return () => {
      window.removeEventListener("mev-theme-changed", handleThemeChanged);
    };
  }, [configured, user]);

  const signOut = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    lastProfileUserIdRef.current = null;
    setUser(null);
    setProfile(null);
    setIsAdmin(false);
    setAccountStatus("approved");
    setApprovalNote(null);
    setMustChangePassword(false);
  }, []);

  const requestSignOut = useCallback(() => {
    setLogoutOpen(true);
  }, []);

  const handleConfirmLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await signOut();
      setLogoutOpen(false);
      toast.success("Logged out");
      router.push("/login");
    } catch {
      toast.error("Could not log out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }, [loggingOut, signOut, router]);

  const value = useMemo(
    () => ({
      user,
      profile,
      isAdmin,
      accountStatus,
      approvalNote,
      mustChangePassword,
      serviceRoleConfigured,
      loading,
      configured,
      refreshProfile,
      refreshAuthMeta: fetchAuthMeta,
      requestSignOut,
      signOut,
    }),
    [
      user,
      profile,
      isAdmin,
      accountStatus,
      approvalNote,
      mustChangePassword,
      serviceRoleConfigured,
      loading,
      configured,
      refreshProfile,
      fetchAuthMeta,
      requestSignOut,
      signOut,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}

      {/* Shared Logout Confirmation Dialog */}
      <Dialog.Root
        open={logoutOpen}
        onOpenChange={(open) => {
          if (!loggingOut) setLogoutOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-slate-950/55 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[100] w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl outline-none">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
              <LogOut className="h-5 w-5" />
            </div>
            <Dialog.Title className="text-lg font-extrabold text-foreground">
              Confirm Log Out
            </Dialog.Title>
            <Dialog.Description className="mt-1.5 text-sm leading-relaxed text-muted">
              Are you sure you want to log out?
            </Dialog.Description>
            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutOpen(false)}
                className="mev-btn inline-flex h-11 items-center justify-center rounded-xl border border-border bg-surface-muted px-5 text-sm font-semibold text-foreground hover:bg-border/50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleConfirmLogout}
                className="mev-btn inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-rose-500 px-5 text-sm font-bold text-white shadow-sm hover:bg-rose-600 disabled:opacity-60"
              >
                {loggingOut && <Loader2 className="h-4 w-4 animate-spin" />}
                Log Out
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

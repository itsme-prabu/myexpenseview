"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useTheme } from "@/components/themes/theme-provider";
import type { ProfileRecord } from "@/types/database";
import type { ThemeId } from "@/types/finance";

interface AuthContextValue {
  user: User | null;
  profile: ProfileRecord | null;
  loading: boolean;
  configured: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(configured);

  const fetchProfile = useCallback(
    async (userId: string) => {
      const supabase = createClient();
      if (!supabase) return;
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (!error && data) {
        const record = data as ProfileRecord;
        setProfile(record);
        if (record.theme) {
          setTheme(record.theme as ThemeId, { silent: true });
        }
      }
    },
    [setTheme]
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await fetchProfile(user.id);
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

    supabase.auth
      .getUser()
      .then(async ({ data }) => {
        if (!active) return;
        const currentUser = data.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          await fetchProfile(currentUser.id);
        } else {
          setProfile(null);
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (!active) return;
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        if (nextUser) {
          await fetchProfile(nextUser.id);
        } else {
          setProfile(null);
        }
        setLoading(false);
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
    setUser(null);
    setProfile(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      profile,
      loading,
      configured,
      refreshProfile,
      signOut,
    }),
    [user, profile, loading, configured, refreshProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

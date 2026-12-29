"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { useAuth } from "@/components/auth/auth-provider";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loginSchema, type LoginValues } from "@/lib/validation/auth";

function getSafeNextPath(rawNext: string | null): string | null {
  if (rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")) {
    return rawNext;
  }
  return null;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshAuthMeta } = useAuth();
  const rawNext = searchParams.get("next");
  const safeNext = getSafeNextPath(rawNext);
  const signupHref =
    safeNext && safeNext !== "/dashboard"
      ? `/signup?next=${encodeURIComponent(safeNext)}`
      : "/signup";
  const configured = isSupabaseConfigured();
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginValues) => {
    setFormError(null);
    const supabase = createClient();
    if (!supabase) {
      setFormError("Connect Supabase in .env.local first to sign in.");
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: values.email.trim().toLowerCase(),
      password: values.password,
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    // Resolve role & account approval status before routing
    let isAdmin = false;
    let accountStatus = "approved";
    try {
      const res = await fetch("/api/auth/me-role", { cache: "no-store" });
      if (res.ok) {
        const meta = await res.json();
        isAdmin = Boolean(meta.isAdmin);
        accountStatus =
          meta.accountStatus === "pending" || meta.accountStatus === "rejected"
            ? meta.accountStatus
            : "approved";
      }
      await refreshAuthMeta();
    } catch {
      // Fall back to regular dashboard if meta check temporarily fails
    }

    if (!isAdmin && (accountStatus === "pending" || accountStatus === "rejected")) {
      toast.info(
        accountStatus === "pending"
          ? "Your account is waiting for administrator approval."
          : "Your account request was rejected."
      );
      router.push("/pending-approval");
      router.refresh();
      return;
    }

    if (isAdmin) {
      const target =
        safeNext && safeNext.startsWith("/admin") ? safeNext : "/admin";
      toast.success("Welcome back, Administrator!");
      router.push(target);
      router.refresh();
      return;
    }

    const target =
      safeNext && !safeNext.startsWith("/admin") ? safeNext : "/dashboard";
    toast.success("Welcome back to MyExpenseView!");
    router.push(target);
    router.refresh();
  };

  return (
    <AuthCardShell
      title="Welcome back"
      subtitle="Sign in with your email and password to access your account."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {formError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
            {formError}
          </div>
        )}

        <div>
          <label
            htmlFor="login-email"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...register("email")}
            className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
          />
          {errors.email && (
            <p className="mt-1 text-xs font-medium text-rose-500">
              {errors.email.message}
            </p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="text-xs font-semibold text-foreground"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              {...register("password")}
              className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-3.5 pr-10 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs font-medium text-rose-500">
              {errors.password.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !configured}
          className="mev-cta flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in
        </button>

        <p className="text-center text-xs text-muted">
          New to MyExpenseView?{" "}
          <Link
            href={signupHref}
            className="font-bold text-accent hover:underline"
          >
            Request an account
          </Link>
        </p>

        <p className="text-center text-[11px] text-muted">
          One email belongs to one account. No OTP or verification emails are sent.
        </p>
      </form>
    </AuthCardShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <AuthCardShell
          title="Welcome back"
          subtitle="Sign in with your email and password to access your account."
        >
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-accent" />
          </div>
        </AuthCardShell>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

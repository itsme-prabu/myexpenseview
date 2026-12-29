"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { useAuth } from "@/components/auth/auth-provider";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  resetPasswordSchema,
  type ResetPasswordValues,
} from "@/lib/validation/auth";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { user, loading, refreshAuthMeta, isAdmin } = useAuth();
  const configured = isSupabaseConfigured();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: ResetPasswordValues) => {
    setFormError(null);
    const supabase = createClient();
    if (!supabase) {
      setFormError("Connect Supabase in .env.local first to update password.");
      return;
    }

    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    try {
      await fetch("/api/auth/password-changed", { method: "POST" });
      await refreshAuthMeta();
    } catch {
      // non-blocking
    }

    toast.success("Password updated successfully!");
    router.push(isAdmin ? "/admin" : "/dashboard");
  };

  if (configured && loading) {
    return (
      <AuthCardShell
        title="Set a new password"
        subtitle="Checking your account session..."
      >
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-accent" />
        </div>
      </AuthCardShell>
    );
  }

  if (configured && !user) {
    return (
      <AuthCardShell
        title="Admin-approved password reset"
        subtitle="No email reset links are used in MyExpenseView."
      >
        <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/60 p-5 text-xs leading-relaxed text-muted">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <KeyRound className="h-4.5 w-4.5 text-accent" />
            Use your reset request code &amp; recovery token
          </div>
          <p>
            If you forgot your password, submit a reset request for administrator
            review. Once ownership is confirmed and approved, enter your request
            code and one-time recovery token on the recovery page to choose a new
            password.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/forgot-password"
              className="mev-cta inline-flex h-10 items-center justify-center rounded-xl px-5 text-xs font-bold"
            >
              Open Password Recovery
            </Link>
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-surface px-5 text-xs font-semibold text-foreground"
            >
              Back to Login
            </Link>
          </div>
        </div>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Set a new password"
      subtitle="Choose a strong password for your MyExpenseView account. No email or OTP is sent."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {formError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
            {formError}
          </div>
        )}

        <div>
          <label
            htmlFor="reset-password"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            New Password
          </label>
          <input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            placeholder="Min 6 characters"
            {...register("password")}
            className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
          />
          {errors.password && (
            <p className="mt-1 text-xs font-medium text-rose-500">
              {errors.password.message}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="reset-confirm"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Confirm New Password
          </label>
          <input
            id="reset-confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter password"
            {...register("confirmPassword")}
            className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
          />
          {errors.confirmPassword && (
            <p className="mt-1 text-xs font-medium text-rose-500">
              {errors.confirmPassword.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !configured}
          className="mev-cta flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Update Password
        </button>
      </form>
    </AuthCardShell>
  );
}

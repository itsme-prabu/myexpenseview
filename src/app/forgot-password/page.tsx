"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  forgotPasswordSchema,
  type ForgotPasswordValues,
} from "@/lib/validation/auth";

export default function ForgotPasswordPage() {
  const configured = isSupabaseConfigured();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotPasswordValues) => {
    setFormError(null);
    const supabase = createClient();
    if (!supabase) {
      setFormError("Connect Supabase in .env.local first to reset passwords.");
      return;
    }

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    setSent(true);
    toast.success("Password reset link sent.");
  };

  return (
    <AuthCardShell
      title="Forgot your password?"
      subtitle="Enter your email and we’ll send a secure link to reset it."
    >
      {sent ? (
        <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
          <div className="flex items-center gap-2 font-bold text-emerald-600 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Reset email sent
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Check your inbox for a password reset link. It will bring you back
            here to set a new password.
          </p>
          <Link
            href="/login"
            className="mev-cta inline-flex h-10 items-center justify-center rounded-xl px-5 text-xs font-bold"
          >
            Back to Login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor="forgot-email"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Email address
            </label>
            <input
              id="forgot-email"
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

          <button
            type="submit"
            disabled={isSubmitting || !configured}
            className="mev-cta flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Send Reset Link
          </button>

          <p className="text-center text-xs text-muted">
            Remembered your password?{" "}
            <Link
              href="/login"
              className="font-bold text-accent hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthCardShell>
  );
}

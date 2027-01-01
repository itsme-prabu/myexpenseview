"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Clock, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { COUNTRY_CODES } from "@/lib/constants/country-codes";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signupSchema, type SignupValues } from "@/lib/validation/auth";

function getSafeNextPath(rawNext: string | null): string {
  if (rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")) {
    return rawNext;
  }
  return "/dashboard";
}

function SignupForm() {
  const searchParams = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"));
  const loginHref =
    nextPath !== "/dashboard"
      ? `/login?next=${encodeURIComponent(nextPath)}`
      : "/login";
  const configured = isSupabaseConfigured();
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      displayName: "",
      username: "",
      email: "",
      phoneCountryCode: "+91",
      phoneNumber: "",
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = async (values: SignupValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setFormError(null);
    try {
      if (!configured) {
        setFormError("Connect Supabase in .env.local first to request an account.");
        return;
      }

      const res = await fetch("/api/auth/request-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();

      if (!res.ok) {
        setFormError(data.error ?? "Could not submit your account request.");
        return;
      }

      setSubmittedEmail(values.email);
      toast.success("Account request submitted — waiting for admin approval.");
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      submitLockRef.current = false;
    }
  };

  if (submittedEmail) {
    return (
      <AuthCardShell
        title="Waiting for approval"
        subtitle="Your account request is now with the administrator."
      >
        <div className="space-y-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-foreground">
          <div className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-300">
            <Clock className="h-5 w-5" />
            Status: Pending Administrator Review
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Your request for <strong className="text-foreground">{submittedEmail}</strong>{" "}
            has been submitted and an in-app notification was sent to the administrator.
            No confirmation email or OTP code was sent.
          </p>
          <p className="text-xs leading-relaxed text-muted">
            You can sign in anytime to check your approval status on the waiting screen.
            Once approved, you will immediately get access to your personal dashboard.
          </p>
          <Link
            href={loginHref}
            className="mev-cta inline-flex h-10 items-center justify-center rounded-xl px-5 text-xs font-bold"
          >
            Go to Login
          </Link>
        </div>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Request an account"
      subtitle="Submit your details for administrator approval. No emails or OTPs are sent."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
        {formError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="signup-name"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Full / Display Name
            </label>
            <input
              id="signup-name"
              type="text"
              placeholder="e.g., Arun Kumar"
              {...register("displayName")}
              className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
            />
            {errors.displayName && (
              <p className="mt-1 text-xs font-medium text-rose-500">
                {errors.displayName.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-username"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Unique Username
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted">
                @
              </span>
              <input
                id="signup-username"
                type="text"
                placeholder="arun23"
                {...register("username")}
                className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-8 pr-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
              />
            </div>
            {errors.username && (
              <p className="mt-1 text-xs font-medium text-rose-500">
                {errors.username.message}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="signup-email"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Email address <span className="font-normal text-muted"></span>
          </label>
          <input
            id="signup-email"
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
          <label
            htmlFor="signup-phone"
            className="mb-1.5 block text-xs font-semibold text-foreground"
          >
            Phone number{" "}
            <span className="font-normal text-muted">
            </span>
          </label>
          <div className="flex gap-2">
            <select
              aria-label="Country code"
              {...register("phoneCountryCode")}
              className="h-11 w-28 shrink-0 rounded-xl border border-border bg-surface-muted px-2.5 text-xs font-semibold text-foreground outline-none transition focus:border-accent focus:bg-surface"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.dialCode}>
                  {c.flag} {c.dialCode}
                </option>
              ))}
            </select>
            <input
              id="signup-phone"
              type="tel"
              inputMode="numeric"
              placeholder="Optional phone digits"
              {...register("phoneNumber")}
              className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
            />
          </div>
          {errors.phoneNumber && (
            <p className="mt-1 text-xs font-medium text-rose-500">
              {errors.phoneNumber.message}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="signup-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Min 6 characters"
                {...register("password")}
                className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-3.5 pr-10 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="Toggle password visibility"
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

          <div>
            <label
              htmlFor="signup-confirm"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Confirm Password
            </label>
            <input
              id="signup-confirm"
              type={showPassword ? "text" : "password"}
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
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-muted/70 px-3 py-2 text-[11px] text-muted">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
          <span>
            New requests start as <strong>Pending</strong> and notify the administrator
            inside the app. No verification email or SMS OTP is sent.
          </span>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !configured}
          className="mev-cta mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSubmitting ? "Saving…" : "Submit Account Request"}
        </button>

        <p className="text-center text-xs text-muted">
          Already have an account?{" "}
          <Link href={loginHref} className="font-bold text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthCardShell>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <AuthCardShell
          title="Request an account"
          subtitle="Submit your details for administrator approval."
        >
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-accent" />
          </div>
        </AuthCardShell>
      }
    >
      <SignupForm />
    </Suspense>
  );
}

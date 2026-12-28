"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signupSchema, type SignupValues } from "@/lib/validation/auth";

function getSafeNextPath(rawNext: string | null): string {
  if (rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")) {
    return rawNext;
  }
  return "/dashboard";
}

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"));
  const loginHref =
    nextPath !== "/dashboard"
      ? `/login?next=${encodeURIComponent(nextPath)}`
      : "/login";
  const configured = isSupabaseConfigured();
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);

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
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = async (values: SignupValues) => {
    setFormError(null);
    const supabase = createClient();
    if (!supabase) {
      setFormError("Connect Supabase in .env.local first to create an account.");
      return;
    }

    // Check username availability before signup
    const { data: existingUsername } = await supabase
      .from("profiles")
      .select("id")
      .eq("username", values.username)
      .maybeSingle();

    if (existingUsername) {
      setFormError(`@${values.username} is already taken. Try another username.`);
      return;
    }

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        data: {
          display_name: values.displayName,
          username: values.username,
        },
      },
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    if (data.session) {
      toast.success("Account created! Welcome to MyExpenseView.");
      router.push(nextPath);
      router.refresh();
    } else {
      setEmailSent(true);
      toast.success("Check your email to verify your account.");
    }
  };

  if (emailSent) {
    return (
      <AuthCardShell
        title="Verify your email"
        subtitle="We sent a confirmation link to your inbox."
      >
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-sm text-foreground space-y-3">
          <div className="flex items-center gap-2 font-bold text-emerald-600 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Almost there!
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Click the verification link in your email to activate your account,
            then sign in to access your personal MyExpenseView dashboard.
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
      title="Create your account"
      subtitle="Set up your personal finance workspace with a unique @username."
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
              Display Name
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
            Email address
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

        <button
          type="submit"
          disabled={isSubmitting || !configured}
          className="mev-cta mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Create Account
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
          title="Create your account"
          subtitle="Set up your personal finance workspace with a unique @username."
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

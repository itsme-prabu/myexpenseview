"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  completeResetPasswordSchema,
  forgotPasswordSchema,
  type CompleteResetPasswordValues,
  type ForgotPasswordValues,
} from "@/lib/validation/auth";
import { cn } from "@/lib/utils";

type Mode = "request" | "status";

interface StatusResult {
  requestCode: string;
  email: string;
  status: "pending" | "approved" | "rejected" | "completed";
  ownershipVerified: boolean;
  adminNote: string | null;
  expired: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<Mode>("request");
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

  // Status checker state
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupCode, setLookupCode] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [statusResult, setStatusResult] = useState<StatusResult | null>(null);
  const [resetDone, setResetDone] = useState(false);

  const requestForm = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "", reason: "" },
  });

  const completeForm = useForm<CompleteResetPasswordValues>({
    resolver: zodResolver(completeResetPasswordSchema),
    defaultValues: {
      email: "",
      requestCode: "",
      recoveryToken: "",
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmitRequest = async (values: ForgotPasswordValues) => {
    setFormError(null);
    if (!configured) {
      setFormError("Connect Supabase in .env.local first to submit a request.");
      return;
    }

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Could not submit reset request.");
        return;
      }

      setSubmittedCode(data.requestCode);
      setSubmittedEmail(values.email);
      setLookupEmail(values.email);
      setLookupCode(data.requestCode);
      completeForm.setValue("email", values.email);
      completeForm.setValue("requestCode", data.requestCode);
      toast.success("Password reset request sent to administrator.");
    } catch {
      setFormError("Network error. Please try again.");
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setStatusResult(null);
    if (!lookupEmail.trim() || !lookupCode.trim()) {
      setLookupError("Enter both your email address and request code.");
      return;
    }
    setLookupLoading(true);
    try {
      const params = new URLSearchParams({
        email: lookupEmail.trim().toLowerCase(),
        requestCode: lookupCode.trim().toUpperCase(),
      });
      const res = await fetch(`/api/auth/reset-status?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error ?? "Could not find that reset request.");
        return;
      }
      setStatusResult(data.request);
      completeForm.setValue("email", data.request.email);
      completeForm.setValue("requestCode", data.request.requestCode);
    } catch {
      setLookupError("Network error checking status.");
    } finally {
      setLookupLoading(false);
    }
  };

  const onCompleteReset = async (values: CompleteResetPasswordValues) => {
    setLookupError(null);
    try {
      const res = await fetch("/api/auth/complete-password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error ?? "Could not reset password.");
        return;
      }
      setResetDone(true);
      toast.success("Password updated! Sign in with your new password.");
    } catch {
      setLookupError("Network error updating password.");
    }
  };

  const copyCode = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success("Request code copied"),
      () => {}
    );
  };

  return (
    <AuthCardShell
      title="Password Recovery"
      subtitle="Submit a reset request for administrator review. No emails, reset links, or OTPs are sent."
    >
      {/* Mode Switcher */}
      <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface-muted p-1">
        <button
          type="button"
          onClick={() => setMode("request")}
          className={cn(
            "rounded-xl py-2 text-xs font-bold transition",
            mode === "request"
              ? "bg-surface text-foreground shadow-xs"
              : "text-muted hover:text-foreground"
          )}
        >
          Request Reset
        </button>
        <button
          type="button"
          onClick={() => setMode("status")}
          className={cn(
            "rounded-xl py-2 text-xs font-bold transition",
            mode === "status"
              ? "bg-surface text-foreground shadow-xs"
              : "text-muted hover:text-foreground"
          )}
        >
          Check Status / Set Password
        </button>
      </div>

      {mode === "request" ? (
        submittedCode ? (
          <div className="space-y-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
            <div className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-300">
              <Clock className="h-5 w-5" />
              Request Submitted — Pending Admin Review
            </div>
            <p className="text-xs leading-relaxed text-muted">
              No email, reset link, or OTP was sent. Your request for{" "}
              <strong className="text-foreground">{submittedEmail}</strong>{" "}
              now appears in the administrator&apos;s notification panel.
            </p>
            <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3.5 py-2.5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Your Request Code
                </p>
                <p className="font-mono text-base font-extrabold text-foreground">
                  {submittedCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyCode(submittedCode)}
                className="mev-btn inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Save this request code. Once the administrator confirms you own this
              account and approves recovery, they will provide a one-time recovery
              token to let you choose a new password here.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMode("status")}
                className="mev-cta inline-flex h-10 items-center justify-center rounded-xl px-5 text-xs font-bold"
              >
                Check Status
              </button>
              <Link
                href="/login"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-surface px-5 text-xs font-semibold text-foreground"
              >
                Back to Login
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={requestForm.handleSubmit(onSubmitRequest)}
            className="space-y-4"
          >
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
                Account Email Identifier
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...requestForm.register("email")}
                className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
              />
              {requestForm.formState.errors.email && (
                <p className="mt-1 text-xs font-medium text-rose-500">
                  {requestForm.formState.errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="forgot-reason"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                Optional Note for Administrator
              </label>
              <textarea
                id="forgot-reason"
                rows={2}
                placeholder="e.g., Cannot remember password; can confirm ownership in person"
                {...requestForm.register("reason")}
                className="w-full rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
              />
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-muted/70 px-3 py-2 text-[11px] text-muted">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>
                The administrator can never see your existing password. Recovery
                remains <strong>Pending</strong> until account ownership is confirmed.
              </span>
            </div>

            <button
              type="submit"
              disabled={requestForm.formState.isSubmitting || !configured}
              className="mev-cta flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-60"
            >
              {requestForm.formState.isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Submit Reset Request
            </button>

            <p className="text-center text-xs text-muted">
              Remembered your password?{" "}
              <Link href="/login" className="font-bold text-accent hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        )
      ) : resetDone ? (
        <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
          <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Password Updated Successfully
          </div>
          <p className="text-xs text-muted">
            Your new password is active. No email or OTP was sent.
          </p>
          <button
            type="button"
            onClick={() => router.push("/login")}
            className="mev-cta inline-flex h-10 items-center justify-center rounded-xl px-5 text-xs font-bold"
          >
            Go to Login
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleCheckStatus} className="space-y-3">
            {lookupError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                {lookupError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="lookup-email"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Email address
                </label>
                <input
                  id="lookup-email"
                  type="email"
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs text-foreground outline-none focus:border-accent focus:bg-surface"
                />
              </div>
              <div>
                <label
                  htmlFor="lookup-code"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Request Code
                </label>
                <input
                  id="lookup-code"
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                  placeholder="RST-XXXXXX"
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 font-mono text-xs uppercase text-foreground outline-none focus:border-accent focus:bg-surface"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={lookupLoading}
              className="mev-btn inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-muted text-xs font-bold text-foreground hover:bg-accent-soft hover:text-accent disabled:opacity-60"
            >
              {lookupLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Check Request Status
            </button>
          </form>

          {statusResult && (
            <div
              className={cn(
                "rounded-2xl border p-4 text-xs space-y-2",
                statusResult.status === "approved" && !statusResult.expired
                  ? "border-emerald-500/30 bg-emerald-500/10"
                  : statusResult.status === "rejected" || statusResult.expired
                    ? "border-rose-500/30 bg-rose-500/10"
                    : "border-amber-500/30 bg-amber-500/10"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold capitalize text-foreground">
                  {statusResult.status === "approved" ? (
                    <KeyRound className="h-4 w-4 text-emerald-500" />
                  ) : statusResult.status === "rejected" ? (
                    <XCircle className="h-4 w-4 text-rose-500" />
                  ) : statusResult.status === "completed" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Clock className="h-4 w-4 text-amber-500" />
                  )}
                  Status: {statusResult.expired ? "Expired" : statusResult.status}
                </span>
                <span className="font-mono text-[11px] text-muted">
                  {statusResult.requestCode}
                </span>
              </div>

              {statusResult.status === "pending" && (
                <p className="text-muted leading-relaxed">
                  Recovery needs administrator review. Your request stays pending
                  until account ownership is confirmed.
                </p>
              )}

              {statusResult.status === "rejected" && (
                <p className="text-muted leading-relaxed">
                  This request was rejected by the administrator.
                </p>
              )}

              {statusResult.status === "completed" && (
                <p className="text-muted leading-relaxed">
                  This reset request has already been completed. Sign in with your
                  new password.
                </p>
              )}

              {statusResult.adminNote && (
                <p className="rounded-lg bg-surface/70 px-2.5 py-1.5 text-[11px] text-foreground">
                  <strong>Admin note:</strong> {statusResult.adminNote}
                </p>
              )}
            </div>
          )}

          {statusResult?.status === "approved" && !statusResult.expired && (
            <form
              onSubmit={completeForm.handleSubmit(onCompleteReset)}
              className="space-y-3 rounded-2xl border border-border bg-surface-muted/40 p-4"
            >
              <h3 className="text-xs font-bold text-foreground">
                Set Your New Password
              </h3>
              <div>
                <label
                  htmlFor="recovery-token"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  One-time Recovery Token (from administrator)
                </label>
                <input
                  id="recovery-token"
                  type="text"
                  placeholder="Enter token shared by administrator"
                  {...completeForm.register("recoveryToken")}
                  className="h-10 w-full rounded-xl border border-border bg-surface px-3 font-mono text-xs uppercase text-foreground outline-none focus:border-accent"
                />
                {completeForm.formState.errors.recoveryToken && (
                  <p className="mt-1 text-[11px] font-medium text-rose-500">
                    {completeForm.formState.errors.recoveryToken.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-pw"
                    className="mb-1 block text-xs font-semibold text-foreground"
                  >
                    New Password
                  </label>
                  <input
                    id="new-pw"
                    type="password"
                    placeholder="Min 6 characters"
                    {...completeForm.register("password")}
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
                  />
                  {completeForm.formState.errors.password && (
                    <p className="mt-1 text-[11px] font-medium text-rose-500">
                      {completeForm.formState.errors.password.message}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="confirm-pw"
                    className="mb-1 block text-xs font-semibold text-foreground"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="confirm-pw"
                    type="password"
                    placeholder="Re-enter password"
                    {...completeForm.register("confirmPassword")}
                    className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
                  />
                  {completeForm.formState.errors.confirmPassword && (
                    <p className="mt-1 text-[11px] font-medium text-rose-500">
                      {completeForm.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={completeForm.formState.isSubmitting}
                className="mev-cta flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-60"
              >
                {completeForm.formState.isSubmitting && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Update Password
              </button>
            </form>
          )}
        </div>
      )}
    </AuthCardShell>
  );
}

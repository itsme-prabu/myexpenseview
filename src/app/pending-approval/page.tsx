"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { useAuth } from "@/components/auth/auth-provider";

export default function PendingApprovalPage() {
  const router = useRouter();
  const {
    user,
    profile,
    isAdmin,
    accountStatus,
    approvalNote,
    loading,
    configured,
    refreshProfile,
    signOut,
  } = useAuth();
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!configured || loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (isAdmin) {
      router.replace("/admin");
      return;
    }
    if (accountStatus === "approved") {
      router.replace("/dashboard");
    }
  }, [configured, loading, user, isAdmin, accountStatus, router]);

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await refreshProfile();
      toast.info("Approval status refreshed.");
    } finally {
      setChecking(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    router.push("/login");
  };

  if (loading || !user) {
    return (
      <AuthCardShell
        title="Checking account status"
        subtitle="Please wait a moment."
      >
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-accent" />
        </div>
      </AuthCardShell>
    );
  }

  const isRejected = accountStatus === "rejected";
  const isApproved = accountStatus === "approved";

  return (
    <AuthCardShell
      title={
        isRejected
          ? "Account Request Rejected"
          : isApproved
            ? "Account Approved"
            : "Waiting for Approval"
      }
      subtitle={
        isRejected
          ? "Your account request was reviewed by the administrator."
          : isApproved
            ? "You can now access your personal dashboard."
            : "Your MyExpenseView account is pending administrator review."
      }
    >
      <div className="space-y-4">
        <div
          className={
            isRejected
              ? "rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5"
              : isApproved
                ? "rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5"
                : "rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5"
          }
        >
          <div className="flex items-center gap-2.5">
            {isRejected ? (
              <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
            ) : isApproved ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
            ) : (
              <Clock className="h-5 w-5 shrink-0 text-amber-500" />
            )}
            <p className="text-sm font-bold text-foreground">
              {isRejected
                ? "Status: Rejected"
                : isApproved
                  ? "Status: Approved"
                  : "Status: Pending Approval"}
            </p>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-muted">
            Signed in as{" "}
            <strong className="text-foreground">
              {profile?.display_name || user.email}
            </strong>{" "}
            ({user.email}).
          </p>

          <p className="mt-2 text-xs leading-relaxed text-muted">
            {isRejected
              ? "Your access to the personal dashboard is currently disabled. Please contact the administrator directly if you believe this is a mistake."
              : isApproved
                ? "Welcome aboard! Your personal financial dashboard is ready."
                : "The administrator has been notified inside MyExpenseView. No emails or OTP codes are sent. Check back here after review — once approved, you will get immediate access to your personal dashboard."}
          </p>

          {approvalNote && (
            <div className="mt-3 rounded-xl border border-border bg-surface/80 px-3.5 py-2.5 text-xs text-foreground">
              <span className="font-semibold">Administrator note: </span>
              {approvalNote}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          {isApproved ? (
            <Link
              href="/dashboard"
              className="mev-cta inline-flex h-10 flex-1 items-center justify-center rounded-xl px-5 text-xs font-bold"
            >
              Open Personal Dashboard
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={checking}
              className="mev-cta inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
            >
              {checking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Check Status Again
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="mev-btn inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-muted px-4 text-xs font-semibold text-foreground hover:bg-rose-500/10 hover:text-rose-500"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
      </div>
    </AuthCardShell>
  );
}

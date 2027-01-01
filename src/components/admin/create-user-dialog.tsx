"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { COUNTRY_CODES } from "@/lib/constants/country-codes";
import {
  adminCreateUserSchema,
  type AdminCreateUserValues,
} from "@/lib/validation/auth";

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  const arr = new Uint8Array(12);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

interface CreatedDetails {
  displayName: string;
  email: string;
  username: string;
  phone: string | null;
  accountStatus: string;
  tempPassword: string;
}

export function CreateUserDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void>;
}) {
  const [showPw, setShowPw] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdDetails, setCreatedDetails] = useState<CreatedDetails | null>(
    null
  );

  const form = useForm<AdminCreateUserValues>({
    resolver: zodResolver(adminCreateUserSchema),
    defaultValues: {
      displayName: "",
      email: "",
      username: "",
      phoneCountryCode: "+91",
      phoneNumber: "",
      password: "",
      accountStatus: "approved",
      mustChangePassword: true,
    },
  });

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      // Clear temporary password from memory as soon as dialog closes
      setCreatedDetails(null);
      setErrorMsg(null);
      form.reset({
        displayName: "",
        email: "",
        username: "",
        phoneCountryCode: "+91",
        phoneNumber: "",
        password: "",
        accountStatus: "approved",
        mustChangePassword: true,
      });
    }
    onOpenChange(nextOpen);
  };

  const onSubmit = async (values: AdminCreateUserValues) => {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/users/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Could not create user.");
        return;
      }

      const phoneStr = values.phoneNumber
        ? `${values.phoneCountryCode || "+91"} ${values.phoneNumber}`
        : null;

      // Held in transient React state only so admin can share details directly once.
      setCreatedDetails({
        displayName: data.user.displayName,
        email: data.user.email,
        username: data.user.username,
        phone: phoneStr,
        accountStatus: data.user.accountStatus,
        tempPassword: values.password,
      });
      toast.success("Account created! No email or OTP was sent.");
      await onCreated();
    } catch {
      setErrorMsg("Network error creating account.");
    }
  };

  const copySummary = () => {
    if (!createdDetails) return;
    const text = [
      `MyExpenseView Account Details`,
      `Name: ${createdDetails.displayName}`,
      `Email: ${createdDetails.email}`,
      `Username: @${createdDetails.username}`,
      `Status: ${createdDetails.accountStatus}`,
      `Initial Password: ${createdDetails.tempPassword}`,
      `(You can change your password after signing in under Profile -> Change Password.)`,
    ].join("\n");
    navigator.clipboard?.writeText(text).then(
      () => toast.success("Account details copied to share directly."),
      () => toast.error("Could not copy to clipboard.")
    );
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[90] max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl outline-none">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <UserPlus className="h-5 w-5" />
              </span>
              <div>
                <Dialog.Title className="text-lg font-extrabold text-foreground">
                  {createdDetails ? "Account Created" : "Create User Account"}
                </Dialog.Title>
                <Dialog.Description className="text-xs text-muted">
                  No email or OTP is sent. Share credentials directly with the
                  user.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          {createdDetails ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
                <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4.5 w-4.5" />
                  Account ready in user list
                </div>
                <p className="mt-1 text-muted">
                  This initial password is shown only once and is NOT stored in
                  readable form. Copy it now to give directly to the user.
                </p>
              </div>

              <div className="space-y-2 rounded-2xl border border-border bg-surface-muted/60 p-4 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Name</span>
                  <span className="font-bold text-foreground">
                    {createdDetails.displayName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Email</span>
                  <span className="font-bold text-foreground">
                    {createdDetails.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Username</span>
                  <span className="font-mono font-semibold text-foreground">
                    @{createdDetails.username}
                  </span>
                </div>
                {createdDetails.phone && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Phone (private)</span>
                    <span className="font-medium text-foreground">
                      {createdDetails.phone}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Status</span>
                  <span className="font-bold capitalize text-accent">
                    {createdDetails.accountStatus}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                  <span className="text-muted">Initial Password (once)</span>
                  <span className="rounded-lg bg-surface px-2 py-1 font-mono font-bold text-foreground">
                    {createdDetails.tempPassword}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copySummary}
                  className="mev-cta inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Details to Share
                </button>
                <button
                  type="button"
                  onClick={() => handleClose(false)}
                  className="mev-btn inline-flex h-10 items-center justify-center rounded-xl border border-border bg-surface-muted px-5 text-xs font-semibold text-foreground"
                >
                  Done &amp; Clear
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3.5">
              {errorMsg && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Full Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Priya Sharma"
                    {...form.register("displayName")}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm text-foreground outline-none focus:border-accent focus:bg-surface"
                  />
                  {form.formState.errors.displayName && (
                    <p className="mt-1 text-[11px] text-rose-500">
                      {form.formState.errors.displayName.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Username <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="auto-generated if blank"
                    {...form.register("username")}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm text-foreground outline-none focus:border-accent focus:bg-surface"
                  />
                  {form.formState.errors.username && (
                    <p className="mt-1 text-[11px] text-rose-500">
                      {form.formState.errors.username.message}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Email Address <span className="font-normal text-muted">(unique account ID)</span>
                </label>
                <input
                  type="email"
                  placeholder="user@example.com"
                  {...form.register("email")}
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm text-foreground outline-none focus:border-accent focus:bg-surface"
                />
                {form.formState.errors.email && (
                  <p className="mt-1 text-[11px] text-rose-500">
                    {form.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Phone Number <span className="font-normal text-muted">(optional • private • no OTP)</span>
                </label>
                <div className="flex gap-2">
                  <select
                    {...form.register("phoneCountryCode")}
                    className="h-10 w-28 shrink-0 rounded-xl border border-border bg-surface-muted px-2 text-xs font-semibold text-foreground outline-none focus:border-accent"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.dialCode}>
                        {c.flag} {c.dialCode}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="Optional digits"
                    {...form.register("phoneNumber")}
                    className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-surface-muted px-3 text-sm text-foreground outline-none focus:border-accent focus:bg-surface"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground">
                    Initial Password
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      form.setValue("password", generateTempPassword(), {
                        shouldValidate: true,
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Generate strong
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    placeholder="Min 6 characters"
                    {...form.register("password")}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted pl-3 pr-10 font-mono text-sm text-foreground outline-none focus:border-accent focus:bg-surface"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
                  >
                    {showPw ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {form.formState.errors.password && (
                  <p className="mt-1 text-[11px] text-rose-500">
                    {form.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Initial Account Status
                  </label>
                  <select
                    {...form.register("accountStatus")}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground outline-none focus:border-accent"
                  >
                    <option value="approved">Approved (immediate access)</option>
                    <option value="pending">Pending approval</option>
                  </select>
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-xs font-medium text-foreground sm:mt-5">
                  <input
                    type="checkbox"
                    {...form.register("mustChangePassword")}
                    className="h-4 w-4 rounded accent-accent"
                  />
                  <span>Suggest password change on first login</span>
                </label>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[11px] text-muted">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <span>
                  Passwords are hashed by Supabase Auth and never stored readable.
                  No email or OTP is sent when creating this account.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleClose(false)}
                  className="mev-btn inline-flex h-10 items-center justify-center rounded-xl border border-border bg-surface-muted px-4 text-xs font-semibold text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={form.formState.isSubmitting}
                  className="mev-cta inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
                >
                  {form.formState.isSubmitting && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {form.formState.isSubmitting ? "Saving…" : "Create Account"}
                </button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

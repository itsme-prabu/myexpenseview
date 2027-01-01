"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Palette,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/auth/auth-provider";
import { useTheme } from "@/components/themes/theme-provider";
import { createClient } from "@/lib/supabase/client";
import {
  COUNTRY_CODES,
  formatPhoneDisplay,
} from "@/lib/constants/country-codes";
import {
  changePasswordSchema,
  profileUpdateSchema,
  type ChangePasswordValues,
  type ProfileUpdateValues,
} from "@/lib/validation/auth";
import { THEMES } from "@/lib/themes";
import { cn } from "@/lib/utils";

export default function ProfilePage() {
  const {
    user,
    profile,
    isAdmin,
    mustChangePassword,
    loading,
    configured,
    refreshProfile,
    refreshAuthMeta,
    requestSignOut,
  } = useAuth();
  const { themeId, setTheme } = useTheme();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const [showNewPw, setShowNewPw] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProfileUpdateValues>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: {
      displayName: "",
      username: "",
      currency: "INR",
      phoneCountryCode: "+91",
      phoneNumber: "",
      phoneVisible: false,
    },
  });

  const pwForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const phoneVisibleValue = watch("phoneVisible");

  useEffect(() => {
    if (profile) {
      reset({
        displayName: profile.display_name || "",
        username: profile.username || "",
        currency: (profile.currency as "INR" | "USD" | "EUR" | "GBP") || "INR",
        phoneCountryCode: profile.phone_country_code || "+91",
        phoneNumber: profile.phone_number || "",
        phoneVisible: Boolean(profile.phone_visible),
      });
    }
  }, [profile, reset]);

  const savedPhoneFormatted = formatPhoneDisplay(
    profile?.phone_country_code,
    profile?.phone_number
  );

  const handleSaveProfile = async (values: ProfileUpdateValues) => {
    if (!user) return;
    setFormError(null);
    const supabase = createClient();
    if (!supabase) return;

    // Check username uniqueness (use safe RPC when available, fallback to direct select)
    let usernameAvailable = true;
    const { data: rpcAvail, error: rpcErr } = await supabase.rpc(
      "is_username_available",
      { p_username: values.username, p_exclude_id: user.id }
    );
    if (!rpcErr && typeof rpcAvail === "boolean") {
      usernameAvailable = rpcAvail;
    } else {
      const { data: existing } = await supabase
        .from("profiles")
        .select("id")
        .eq("username", values.username)
        .neq("id", user.id)
        .maybeSingle();
      if (existing) usernameAvailable = false;
    }

    if (!usernameAvailable) {
      setFormError(`@${values.username} is already taken. Try another one.`);
      return;
    }

    const cleanPhone = (values.phoneNumber ?? "").replace(/\D/g, "");
    const hasPhone = cleanPhone.length >= 4;

    const basePayload: Record<string, unknown> = {
      display_name: values.displayName,
      username: values.username,
      currency: values.currency,
      theme: themeId,
    };

    const fullPayload: Record<string, unknown> = {
      ...basePayload,
      phone_country_code: hasPhone ? values.phoneCountryCode || "+91" : null,
      phone_number: hasPhone ? cleanPhone : null,
      phone_visible: hasPhone ? Boolean(values.phoneVisible) : false,
    };

    let { error } = await supabase
      .from("profiles")
      .update(fullPayload)
      .eq("id", user.id);

    // Helpful message if migration 0003 phone columns haven't been added yet
    if (error && error.message.toLowerCase().includes("phone_")) {
      const fallback = await supabase
        .from("profiles")
        .update(basePayload)
        .eq("id", user.id);
      error = fallback.error;
      if (!error) {
        await refreshProfile();
        toast.warning(
          "Profile updated, but phone columns require running migration 0003 in Supabase."
        );
        return;
      }
    }

    if (error) {
      setFormError(error.message);
      return;
    }

    await refreshProfile();
    toast.success("Profile saved & synced to cloud!");
  };

  const handleRemovePhone = async () => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;

    const { error } = await supabase
      .from("profiles")
      .update({
        phone_country_code: null,
        phone_number: null,
        phone_visible: false,
      })
      .eq("id", user.id);

    if (error) {
      toast.error(error.message);
      return;
    }
    setValue("phoneNumber", "");
    setValue("phoneVisible", false);
    await refreshProfile();
    toast.success("Phone number removed.");
  };

  const handleChangePassword = async (values: ChangePasswordValues) => {
    if (!user) return;
    setPwError(null);
    const supabase = createClient();
    if (!supabase) return;

    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });

    if (error) {
      setPwError(error.message);
      return;
    }

    try {
      await fetch("/api/auth/password-changed", { method: "POST" });
      await refreshAuthMeta();
      await refreshProfile();
    } catch {
      // non-blocking
    }

    pwForm.reset();
    toast.success("Password updated! No email or OTP was sent.");
  };

  const handleAvatarUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Please choose an image smaller than 2 MB.");
      return;
    }

    setUploadingAvatar(true);
    try {
      const supabase = createClient();
      if (!supabase) return;
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
      const filePath = `${user.id}/avatar-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        toast.error(uploadError.message);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from("avatars")
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrlData.publicUrl })
        .eq("id", user.id);

      if (updateError) {
        toast.error(updateError.message);
        return;
      }

      await refreshProfile();
      toast.success("Profile picture updated!");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: null })
      .eq("id", user.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await refreshProfile();
    toast.success("Profile picture removed.");
  };

  const initials = (profile?.display_name || user?.email || "Preview")
    .slice(0, 2)
    .toUpperCase();

  return (
    <AppShell
      title="Profile"
      subtitle="Manage your display name, unique @username, phone number, security & preferences"
    >
      <div className="mx-auto max-w-3xl space-y-5">
        {!configured && (
          <div className="mev-card rounded-2xl border-amber-500/30 bg-amber-500/10 p-5 text-sm">
            <p className="font-bold text-foreground">
              Supabase not connected yet — showing preview state
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Add <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
              <code className="font-mono">.env.local</code> and apply the Supabase
              migrations to enable live profiles, optional private phone numbers,
              password changes, and cross-device theme sync.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href="/login?next=/profile"
                className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold"
              >
                <LogIn className="h-3.5 w-3.5" />
                Login
              </Link>
              <Link
                href="/signup?next=/profile"
                className="inline-flex h-10 items-center rounded-full border border-border bg-surface px-5 text-xs font-semibold text-foreground hover:bg-surface-muted"
              >
                Request Account
              </Link>
            </div>
          </div>
        )}

        {configured && loading && (
          <div className="mev-card rounded-3xl p-8 text-center">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
            <p className="mt-3 text-sm font-medium text-muted">
              Checking your account session…
            </p>
          </div>
        )}

        {configured && !loading && !user && (
          <div className="mev-card rounded-3xl p-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
              <LogIn className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-extrabold text-foreground">
              Please log in to access your profile
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Log in to view and edit your profile details, unique @username,
              optional private phone number, avatar, currency, and password.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/login?next=/profile"
                className="mev-cta inline-flex h-11 min-w-[132px] items-center justify-center gap-2 rounded-full px-6 text-sm font-bold"
              >
                <LogIn className="h-4 w-4" />
                Login
              </Link>
              <Link
                href="/signup?next=/profile"
                className="mev-btn inline-flex h-11 min-w-[132px] items-center justify-center rounded-full border border-border bg-surface px-6 text-sm font-semibold text-foreground hover:bg-surface-muted"
              >
                Request Account
              </Link>
            </div>
          </div>
        )}

        {(user || !configured) && (
          <>
            {user && mustChangePassword && (
              <div className="mev-card flex flex-col gap-3 rounded-2xl border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      Optional: Change your initial password
                    </p>
                    <p className="text-xs text-muted">
                      Your account was created by an administrator. For best
                      security, choose your own password in the Security section
                      below.
                    </p>
                  </div>
                </div>
                <a
                  href="#security"
                  className="mev-cta inline-flex h-9 shrink-0 items-center justify-center rounded-full px-4 text-xs font-bold"
                >
                  Change Password
                </a>
              </div>
            )}

            {/* Avatar & Account Header */}
            <section className="mev-card mev-card-wide rounded-3xl p-6">
              <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                <div className="relative">
                  {profile?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatar_url}
                      alt={profile.display_name || "Avatar"}
                      className="h-20 w-20 rounded-full object-cover ring-4 ring-accent-soft"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-accent-soft text-2xl font-extrabold text-accent ring-4 ring-accent/15">
                      {initials}
                    </div>
                  )}

                  {user && (
                    <label
                      aria-label="Upload profile photo"
                      className="absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-accent text-white shadow-md transition hover:scale-105"
                    >
                      {uploadingAvatar ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Camera className="h-4 w-4" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingAvatar}
                        onChange={handleAvatarUpload}
                      />
                    </label>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-extrabold text-foreground">
                      {profile?.display_name || "John (Preview)"}
                    </h2>
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-accent">
                        Administrator
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      Private records
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    @{profile?.username || "john"} •{" "}
                    {user?.email || "Connect Supabase to link your email"}
                  </p>
                  {savedPhoneFormatted && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                      <Phone className="h-3.5 w-3.5 text-accent" />
                      <span>{savedPhoneFormatted}</span>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold">
                        {profile?.phone_visible
                          ? "Visible to friends"
                          : "Private"}
                      </span>
                    </p>
                  )}
                  {user && profile?.avatar_url && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="mt-2 block text-xs font-semibold text-rose-500 hover:underline"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove photo
                      </span>
                    </button>
                  )}
                </div>

                {user && (
                  <button
                    type="button"
                    onClick={requestSignOut}
                    className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-rose-500/30 px-4 text-xs font-bold text-rose-500 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-4 w-4" />
                    Log out
                  </button>
                )}
              </div>
            </section>

            {/* Editable Profile Form */}
            <section className="mev-card mev-card-wide rounded-3xl p-6">
              <h3 className="text-base font-bold text-foreground">
                Profile Details
              </h3>
              <p className="text-xs text-muted">
                Only your display name, @username, and avatar are searchable by
                friends. Financial records remain strictly private.
              </p>

              <form
                onSubmit={handleSubmit(handleSaveProfile)}
                className="mt-5 space-y-4"
              >
                {formError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Display Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      placeholder="Your name"
                      disabled={!user}
                      {...register("displayName")}
                      className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface disabled:opacity-65"
                    />
                    {errors.displayName && (
                      <p className="mt-1 text-xs font-medium text-rose-500">
                        {errors.displayName.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="profile-username"
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Unique Username (for Friend Search)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted">
                        @
                      </span>
                      <input
                        id="profile-username"
                        type="text"
                        placeholder="arun23"
                        disabled={!user}
                        {...register("username")}
                        className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-8 pr-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface disabled:opacity-65"
                      />
                    </div>
                    {errors.username && (
                      <p className="mt-1 text-xs font-medium text-rose-500">
                        {errors.username.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-email"
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Email (unique account identifier)
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      disabled
                      value={user?.email ?? "preview@myexpenseview.app"}
                      className="h-11 w-full rounded-xl border border-border bg-surface-muted/60 px-3.5 text-sm text-muted"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-currency"
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Preferred Currency
                    </label>
                    <select
                      id="profile-currency"
                      disabled={!user}
                      {...register("currency")}
                      className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-medium text-foreground outline-none transition focus:border-accent focus:bg-surface disabled:opacity-65"
                    >
                      <option value="INR">INR — Indian Rupee (₹)</option>
                      <option value="USD">USD — US Dollar ($)</option>
                      <option value="EUR">EUR — Euro (€)</option>
                      <option value="GBP">GBP — British Pound (£)</option>
                    </select>
                  </div>
                </div>

                {/* Optional Phone Number (Private by Default, No OTP) */}
                <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/45 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                        <Phone className="h-3.5 w-3.5 text-accent" />
                        Phone Number (Optional)
                      </h4>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Stored without SMS OTP or verification messages. Private
                        by default unless you choose to share it with accepted
                        friends.
                      </p>
                    </div>
                    {user && savedPhoneFormatted && (
                      <button
                        type="button"
                        onClick={() => void handleRemovePhone()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove number
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Country code"
                      disabled={!user}
                      {...register("phoneCountryCode")}
                      className="h-11 w-full shrink-0 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground outline-none transition focus:border-accent disabled:opacity-65 sm:w-40"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.dialCode}>
                          {c.flag} {c.dialCode} ({c.label})
                        </option>
                      ))}
                    </select>
                    <input
                      id="profile-phone"
                      type="tel"
                      inputMode="numeric"
                      disabled={!user}
                      placeholder="Optional phone digits (e.g. 9876543210)"
                      {...register("phoneNumber")}
                      className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none transition focus:border-accent disabled:opacity-65"
                    />
                  </div>
                  {errors.phoneNumber && (
                    <p className="text-xs font-medium text-rose-500">
                      {errors.phoneNumber.message}
                    </p>
                  )}

                  <label className="flex cursor-pointer items-center gap-2.5 text-xs text-foreground">
                    <input
                      type="checkbox"
                      disabled={!user}
                      {...register("phoneVisible")}
                      className="h-4 w-4 rounded border-border accent-accent"
                    />
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Lock className="h-3.5 w-3.5 text-muted" />
                      {phoneVisibleValue
                        ? "Shared with accepted friends (toggle off to keep private)"
                        : "Keep phone number private (only you and admin can see it)"}
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={!user || isSubmitting}
                    className="mev-cta inline-flex h-10 items-center gap-2 rounded-full px-6 text-sm font-bold disabled:opacity-55"
                  >
                    {isSubmitting && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    Save Changes
                  </button>
                </div>
              </form>
            </section>

            {/* Security / Change Password Section */}
            <section
              id="security"
              className="mev-card mev-card-wide rounded-3xl p-6"
            >
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <KeyRound className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Change Password
                  </h3>
                  <p className="text-xs text-muted">
                    Update your password anytime (including after your first
                    login). No emails or OTPs are sent, and passwords are never
                    stored in readable form.
                  </p>
                </div>
              </div>

              <form
                onSubmit={pwForm.handleSubmit(handleChangePassword)}
                className="mt-4 space-y-4"
              >
                {pwError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                    {pwError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-new-password"
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="profile-new-password"
                        type={showNewPw ? "text" : "password"}
                        autoComplete="new-password"
                        disabled={!user}
                        placeholder="Min 6 characters"
                        {...pwForm.register("password")}
                        className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-3.5 pr-10 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface disabled:opacity-65"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label="Toggle password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
                      >
                        {showNewPw ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {pwForm.formState.errors.password && (
                      <p className="mt-1 text-xs font-medium text-rose-500">
                        {pwForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="profile-confirm-password"
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="profile-confirm-password"
                      type={showNewPw ? "text" : "password"}
                      autoComplete="new-password"
                      disabled={!user}
                      placeholder="Re-enter new password"
                      {...pwForm.register("confirmPassword")}
                      className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface disabled:opacity-65"
                    />
                    {pwForm.formState.errors.confirmPassword && (
                      <p className="mt-1 text-xs font-medium text-rose-500">
                        {pwForm.formState.errors.confirmPassword.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!user || pwForm.formState.isSubmitting}
                    className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface-muted px-5 text-xs font-bold text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent disabled:opacity-55"
                  >
                    {pwForm.formState.isSubmitting && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Update Password
                  </button>
                </div>
              </form>
            </section>

            {/* Quick Theme Preference */}
            <section className="mev-card mev-card-wide rounded-3xl p-6">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Palette className="h-4.5 w-4.5 text-accent" />
                  <h3 className="text-base font-bold text-foreground">
                    Theme Preference
                  </h3>
                </div>
                <Link
                  href="/settings"
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Full preview gallery
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {THEMES.map((item) => {
                  const active = item.id === themeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTheme(item.id);
                        toast.success(
                          user
                            ? `${item.name} saved to your cloud profile`
                            : `${item.name} applied locally`
                        );
                      }}
                      className={cn(
                        "mev-btn flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left",
                        active
                          ? "border-accent bg-accent-soft ring-1 ring-accent/30"
                          : "border-border bg-surface-muted/50 hover:border-accent/40"
                      )}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-white/60 shadow-xs"
                        style={{ backgroundColor: item.preview.accent }}
                      />
                      <span className="truncate text-xs font-semibold text-foreground">
                        {item.name}
                      </span>
                      {active && (
                        <CheckCircle2 className="ml-auto h-3.5 w-3.5 shrink-0 text-accent" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  createAdminSupabaseClient,
  isDesignatedAdminEmail,
  isServiceRoleConfigured,
} from "@/lib/supabase/admin";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({
      authenticated: false,
      isAdmin: false,
      accountStatus: "approved",
      mustChangePassword: false,
      serviceRoleConfigured: false,
    });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      isAdmin: false,
      accountStatus: "approved",
      mustChangePassword: false,
      serviceRoleConfigured: isServiceRoleConfigured(),
    });
  }

  const adminClient = createAdminSupabaseClient();
  const isEnvAdmin = isDesignatedAdminEmail(user.email);

  const reader = adminClient ?? supabase;
  const { data: profile } = await reader
    .from("profiles")
    .select("role, account_status, approval_note, must_change_password, email")
    .eq("id", user.id)
    .maybeSingle();

  const isAdmin = isEnvAdmin || profile?.role === "admin";
  // Existing users without account_status column (pre-migration) default safely to approved.
  const accountStatus = isAdmin
    ? "approved"
    : ((profile?.account_status as string | undefined) ?? "approved");

  // Keep designated admin email synced to profiles.role = 'admin' so DB triggers & RLS recognize admin too.
  if (isEnvAdmin && adminClient && profile && profile.role !== "admin") {
    try {
      await adminClient
        .from("profiles")
        .update({
          role: "admin",
          account_status: "approved",
          email: user.email?.toLowerCase() ?? null,
        })
        .eq("id", user.id);
    } catch {
      // ignore if migration 0003 hasn't been applied yet
    }
  }

  return NextResponse.json({
    authenticated: true,
    isAdmin,
    accountStatus,
    approvalNote: (profile?.approval_note as string | null) ?? null,
    mustChangePassword: Boolean(profile?.must_change_password),
    serviceRoleConfigured: isServiceRoleConfigured(),
  });
}

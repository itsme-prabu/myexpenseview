import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  insertNotificationSafe,
  logActivitySafe,
} from "@/lib/auth/admin-guard";

export async function POST() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminSupabaseClient();
  const writer = adminClient ?? supabase;

  try {
    await writer
      .from("profiles")
      .update({ must_change_password: false })
      .eq("id", user.id);
  } catch {
    // ignore if column not migrated yet
  }

  if (adminClient) {
    await insertNotificationSafe(adminClient, {
      user_id: user.id,
      category: "system",
      title: "Password Changed",
      body: "Your account password was changed successfully. No email or SMS was sent.",
      href: "/profile",
    });

    await logActivitySafe(adminClient, {
      actor_id: user.id,
      target_user_id: user.id,
      action: "password_changed",
      summary: `User ${user.email ?? user.id} changed their password.`,
    });
  }

  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  generateRequestCode,
  insertNotificationSafe,
  logActivitySafe,
  notifyAdminsSafe,
} from "@/lib/auth/admin-guard";
import { forgotPasswordSchema } from "@/lib/validation/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = forgotPasswordSchema.safeParse({
      ...body,
      reason: body?.reason ?? "",
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter a valid email." },
        { status: 400 }
      );
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      return NextResponse.json(
        {
          error:
            "Password reset requests require SUPABASE_SERVICE_ROLE_KEY on the server. Contact your administrator directly to recover access.",
        },
        { status: 503 }
      );
    }

    const { email, reason } = parsed.data;
    const requestCode = generateRequestCode();

    // Locate user profile by email (without disclosing existence to client)
    let matchedUserId: string | null = null;
    let matchedName = email;

    const { data: prof } = await adminClient
      .from("profiles")
      .select("id, display_name, email")
      .eq("email", email)
      .maybeSingle();

    if (prof?.id) {
      matchedUserId = prof.id as string;
      matchedName = (prof.display_name as string) || email;
    } else {
      // Fallback lookup in auth.users for accounts created before migration 0003 backfill
      const { data: listData } = await adminClient.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const found = listData?.users?.find(
        (u) => u.email?.toLowerCase() === email
      );
      if (found) {
        matchedUserId = found.id;
        matchedName =
          (typeof found.user_metadata?.display_name === "string"
            ? found.user_metadata.display_name
            : null) || email;
      }
    }

    const { error: insertError } = await adminClient
      .from("password_reset_requests")
      .insert({
        user_id: matchedUserId,
        email,
        request_code: requestCode,
        reason: reason || null,
        status: "pending",
        ownership_verified: false,
      });

    if (insertError) {
      return NextResponse.json(
        { error: insertError.message },
        { status: 500 }
      );
    }

    await notifyAdminsSafe(adminClient, {
      category: "admin_password_reset",
      title: "Password Reset Request",
      body: `${matchedName} (${email}) requested a password reset (${requestCode}). Confirm account ownership before approving.`,
      href: "/admin?tab=resets",
      metadata: {
        email,
        request_code: requestCode,
        user_id: matchedUserId,
      },
    });

    if (matchedUserId) {
      await insertNotificationSafe(adminClient, {
        user_id: matchedUserId,
        category: "password_reset",
        title: "Password Reset Request Submitted",
        body: `Your reset request (${requestCode}) is pending administrator review and ownership confirmation. No email or OTP was sent.`,
        href: "/forgot-password",
        metadata: { request_code: requestCode, status: "pending" },
      });
    }

    await logActivitySafe(adminClient, {
      actor_id: matchedUserId,
      target_user_id: matchedUserId,
      action: "password_reset_requested",
      summary: `Password reset request ${requestCode} submitted for ${email} (awaiting ownership review).`,
      metadata: { email, request_code: requestCode },
    });

    return NextResponse.json({
      ok: true,
      requestCode,
      status: "pending",
      message:
        "If an account matches that email, your password reset request is now waiting for administrator review and ownership confirmation. No email, reset link, or OTP was sent.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not submit password reset request.",
      },
      { status: 500 }
    );
  }
}

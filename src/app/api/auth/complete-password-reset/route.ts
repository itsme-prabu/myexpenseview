import crypto from "crypto";
import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  hashSecretToken,
  insertNotificationSafe,
  logActivitySafe,
} from "@/lib/auth/admin-guard";
import { completeResetPasswordSchema } from "@/lib/validation/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = completeResetPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Check your reset form details.",
        },
        { status: 400 }
      );
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      return NextResponse.json(
        {
          error:
            "Server admin key (SUPABASE_SERVICE_ROLE_KEY) is not configured yet.",
        },
        { status: 503 }
      );
    }

    const { email, requestCode, recoveryToken, password } = parsed.data;
    const normalizedCode = requestCode.trim().toUpperCase();

    const { data: reqRow, error: fetchError } = await adminClient
      .from("password_reset_requests")
      .select("*")
      .eq("email", email)
      .eq("request_code", normalizedCode)
      .maybeSingle();

    if (fetchError || !reqRow) {
      return NextResponse.json(
        { error: "No matching password reset request was found." },
        { status: 404 }
      );
    }

    if (reqRow.status === "pending") {
      return NextResponse.json(
        {
          error:
            "This recovery request is still pending administrator review and ownership confirmation.",
        },
        { status: 403 }
      );
    }

    if (reqRow.status === "rejected") {
      return NextResponse.json(
        {
          error:
            "This password reset request was rejected by the administrator.",
        },
        { status: 403 }
      );
    }

    if (reqRow.status === "completed") {
      return NextResponse.json(
        {
          error:
            "This password reset request has already been used. Submit a new request if needed.",
        },
        { status: 409 }
      );
    }

    if (!reqRow.ownership_verified || !reqRow.reset_token_hash || !reqRow.user_id) {
      return NextResponse.json(
        {
          error:
            "Account ownership has not been confirmed yet. Recovery needs administrator review.",
        },
        { status: 403 }
      );
    }

    if (
      reqRow.reset_token_expires_at &&
      new Date(reqRow.reset_token_expires_at as string).getTime() < Date.now()
    ) {
      return NextResponse.json(
        {
          error:
            "This recovery token has expired. Please submit a new reset request.",
        },
        { status: 410 }
      );
    }

    const expectedHash = Buffer.from(reqRow.reset_token_hash as string, "hex");
    const providedHash = Buffer.from(
      hashSecretToken(recoveryToken.toUpperCase()),
      "hex"
    );

    if (
      expectedHash.length !== providedHash.length ||
      !crypto.timingSafeEqual(expectedHash, providedHash)
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid recovery token. Confirm the code directly with the administrator.",
        },
        { status: 403 }
      );
    }

    const { error: updatePwError } =
      await adminClient.auth.admin.updateUserById(reqRow.user_id as string, {
        password,
      });

    if (updatePwError) {
      return NextResponse.json(
        { error: updatePwError.message },
        { status: 500 }
      );
    }

    await adminClient
      .from("password_reset_requests")
      .update({
        status: "completed",
        reset_token_hash: null,
        completed_at: new Date().toISOString(),
      })
      .eq("id", reqRow.id);

    await adminClient
      .from("profiles")
      .update({ must_change_password: false })
      .eq("id", reqRow.user_id as string);

    await insertNotificationSafe(adminClient, {
      user_id: reqRow.user_id as string,
      category: "password_reset",
      title: "Password Updated",
      body: `Your password was updated via approved recovery request ${normalizedCode}. No email or OTP was sent.`,
      href: "/profile",
      metadata: { request_code: normalizedCode, status: "completed" },
    });

    await logActivitySafe(adminClient, {
      actor_id: reqRow.user_id as string,
      target_user_id: reqRow.user_id as string,
      action: "password_reset_completed",
      summary: `Password updated for ${email} via approved request ${normalizedCode}.`,
      metadata: { email, request_code: normalizedCode },
    });

    return NextResponse.json({
      ok: true,
      message:
        "Your password has been updated. You can now sign in with your new password.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not update password.",
      },
      { status: 500 }
    );
  }
}

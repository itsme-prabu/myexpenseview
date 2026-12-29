import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  logActivitySafe,
  notifyAdminsSafe,
} from "@/lib/auth/admin-guard";
import { signupSchema } from "@/lib/validation/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = signupSchema.safeParse({
      ...body,
      phoneCountryCode: body?.phoneCountryCode ?? "+91",
      phoneNumber: body?.phoneNumber ?? "",
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Please check your form details.",
        },
        { status: 400 }
      );
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
      return NextResponse.json(
        {
          error:
            "Account requests require SUPABASE_SERVICE_ROLE_KEY on the server so no automatic verification email is sent. Contact the administrator or configure the server key.",
        },
        { status: 503 }
      );
    }

    const {
      displayName,
      username,
      email,
      password,
      phoneCountryCode,
      phoneNumber,
    } = parsed.data;

    // Enforce unique username
    const { data: existingUsername } = await adminClient
      .from("profiles")
      .select("id")
      .eq("username", username)
      .maybeSingle();

    if (existingUsername) {
      return NextResponse.json(
        { error: `@${username} is already taken. Try another username.` },
        { status: 409 }
      );
    }

    // Enforce unique email (one email = one account)
    const { data: existingEmailProfile } = await adminClient
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existingEmailProfile) {
      return NextResponse.json(
        {
          error:
            "An account with this email address already exists. Please sign in or submit a password reset request.",
        },
        { status: 409 }
      );
    }

    const cleanPhone = phoneNumber ? phoneNumber.replace(/\D/g, "") : "";
    const hasPhone = cleanPhone.length >= 4;

    // email_confirm: true prevents Supabase from sending any confirmation email or OTP.
    // Access stays blocked by account_status = 'pending' until the administrator approves.
    const { data: created, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          display_name: displayName,
          username,
          phone_country_code: hasPhone ? phoneCountryCode || "+91" : null,
          phone_number: hasPhone ? cleanPhone : null,
          account_status: "pending",
          must_change_password: false,
        },
      });

    if (createError || !created?.user) {
      const msg = createError?.message ?? "Could not submit account request.";
      const duplicate =
        msg.toLowerCase().includes("already") ||
        msg.toLowerCase().includes("exists");
      return NextResponse.json(
        {
          error: duplicate
            ? "An account with this email address already exists. Each email belongs to one account."
            : msg,
        },
        { status: duplicate ? 409 : 400 }
      );
    }

    // Ensure profile reflects pending status, email, and private phone even if trigger was older version
    await adminClient
      .from("profiles")
      .update({
        email,
        display_name: displayName,
        username,
        role: "user",
        account_status: "pending",
        approval_note: null,
        must_change_password: false,
        phone_country_code: hasPhone ? phoneCountryCode || "+91" : null,
        phone_number: hasPhone ? cleanPhone : null,
        phone_visible: false,
      })
      .eq("id", created.user.id);

    await notifyAdminsSafe(adminClient, {
      category: "admin_pending_approval",
      title: "New Account Pending Approval",
      body: `${displayName} (${email}) requested a MyExpenseView account and is waiting for review.`,
      href: "/admin?tab=approvals",
      metadata: {
        user_id: created.user.id,
        email,
        display_name: displayName,
      },
    });

    await logActivitySafe(adminClient, {
      actor_id: created.user.id,
      target_user_id: created.user.id,
      action: "signup_requested",
      summary: `New account request submitted by ${displayName} (${email}) — awaiting admin approval.`,
      metadata: { email, display_name: displayName },
    });

    return NextResponse.json({
      ok: true,
      status: "pending",
      message:
        "Your account request has been submitted and is waiting for administrator approval. No email or OTP was sent.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error submitting account request.",
      },
      { status: 500 }
    );
  }
}

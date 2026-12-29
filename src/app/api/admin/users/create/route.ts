import { NextResponse } from "next/server";
import {
  insertNotificationSafe,
  logActivitySafe,
  requireAdmin,
} from "@/lib/auth/admin-guard";
import { adminCreateUserSchema } from "@/lib/validation/auth";

function buildUsernameCandidate(email: string, rawUsername?: string): string {
  if (rawUsername && /^[a-z0-9_]{3,24}$/.test(rawUsername)) {
    return rawUsername;
  }
  const base = email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 18);
  const suffix = Math.floor(100 + Math.random() * 899);
  const candidate = base.length >= 3 ? `${base}${suffix}` : `user_${suffix}`;
  return candidate.slice(0, 24);
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { user: adminUser, adminClient } = auth.ctx;

  try {
    const body = await request.json();
    const parsed = adminCreateUserSchema.safeParse({
      ...body,
      username: body?.username ?? "",
      phoneCountryCode: body?.phoneCountryCode ?? "+91",
      phoneNumber: body?.phoneNumber ?? "",
      accountStatus: body?.accountStatus ?? "approved",
      mustChangePassword:
        typeof body?.mustChangePassword === "boolean"
          ? body.mustChangePassword
          : true,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Check the user details entered.",
        },
        { status: 400 }
      );
    }

    const {
      displayName,
      email,
      username: rawUsername,
      phoneCountryCode,
      phoneNumber,
      password,
      accountStatus,
      mustChangePassword,
    } = parsed.data;

    let username = buildUsernameCandidate(email, rawUsername);

    // Ensure unique username
    if (rawUsername) {
      const { data: existingUsername } = await adminClient
        .from("profiles")
        .select("id")
        .eq("username", rawUsername)
        .maybeSingle();
      if (existingUsername) {
        return NextResponse.json(
          { error: `@${rawUsername} is already taken.` },
          { status: 409 }
        );
      }
      username = rawUsername;
    } else {
      const { data: collision } = await adminClient
        .from("profiles")
        .select("id")
        .eq("username", username)
        .maybeSingle();
      if (collision) {
        username = `${username.slice(0, 18)}_${Math.floor(1000 + Math.random() * 8999)}`.slice(
          0,
          24
        );
      }
    }

    const cleanPhone = phoneNumber ? phoneNumber.replace(/\D/g, "") : "";
    const hasPhone = cleanPhone.length >= 4;

    // email_confirm: true prevents Supabase from sending any confirmation email or OTP.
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
          account_status: accountStatus,
          must_change_password: mustChangePassword,
        },
      });

    if (createError || !created?.user) {
      const msg = createError?.message ?? "Could not create user.";
      const duplicate =
        msg.toLowerCase().includes("already") ||
        msg.toLowerCase().includes("exists");
      return NextResponse.json(
        {
          error: duplicate
            ? "An account with this email already exists. Each email belongs to one account."
            : msg,
        },
        { status: duplicate ? 409 : 400 }
      );
    }

    const nowIso = new Date().toISOString();

    await adminClient
      .from("profiles")
      .update({
        email,
        display_name: displayName,
        username,
        role: "user",
        account_status: accountStatus,
        approved_at: accountStatus === "approved" ? nowIso : null,
        approved_by: accountStatus === "approved" ? adminUser.id : null,
        must_change_password: mustChangePassword,
        phone_country_code: hasPhone ? phoneCountryCode || "+91" : null,
        phone_number: hasPhone ? cleanPhone : null,
        phone_visible: false,
      })
      .eq("id", created.user.id);

    await insertNotificationSafe(adminClient, {
      user_id: created.user.id,
      category: "account_approval",
      title:
        accountStatus === "approved"
          ? "Welcome to MyExpenseView"
          : "Account Pending Approval",
      body:
        accountStatus === "approved"
          ? "Your account has been created by the administrator. You can change your password anytime from Profile -> Change Password."
          : "Your account was created and is currently pending administrator approval.",
      href: accountStatus === "approved" ? "/profile#security" : "/pending-approval",
    });

    await logActivitySafe(adminClient, {
      actor_id: adminUser.id,
      target_user_id: created.user.id,
      action: "user_created_by_admin",
      summary: `Admin created account for ${displayName} (${email}) with status "${accountStatus}".`,
      metadata: {
        email,
        display_name: displayName,
        account_status: accountStatus,
        must_change_password: mustChangePassword,
      },
    });

    // Note: Never return or persist plaintext password!
    return NextResponse.json({
      ok: true,
      user: {
        id: created.user.id,
        displayName,
        username,
        email,
        phoneCountryCode: hasPhone ? phoneCountryCode || "+91" : null,
        phoneNumber: hasPhone ? cleanPhone : null,
        accountStatus,
        mustChangePassword,
        createdAt: created.user.created_at,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Could not create user.",
      },
      { status: 500 }
    );
  }
}

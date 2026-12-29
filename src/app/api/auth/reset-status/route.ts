import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const email = (searchParams.get("email") ?? "").trim().toLowerCase();
    const requestCode = (searchParams.get("requestCode") ?? "")
      .trim()
      .toUpperCase();

    if (!email || !requestCode) {
      return NextResponse.json(
        { error: "Provide both your email address and request code." },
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

    const { data, error } = await adminClient
      .from("password_reset_requests")
      .select(
        "id, email, request_code, status, ownership_verified, admin_note, reset_token_expires_at, created_at, reviewed_at, completed_at"
      )
      .eq("email", email)
      .eq("request_code", requestCode)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { error: "No password reset request matched that email and code." },
        { status: 404 }
      );
    }

    const expired =
      data.status === "approved" &&
      data.reset_token_expires_at &&
      new Date(data.reset_token_expires_at as string).getTime() < Date.now();

    return NextResponse.json({
      request: {
        requestCode: data.request_code,
        email: data.email,
        status: data.status,
        ownershipVerified: Boolean(data.ownership_verified),
        adminNote: data.admin_note,
        expired: Boolean(expired),
        expiresAt: data.reset_token_expires_at,
        createdAt: data.created_at,
        reviewedAt: data.reviewed_at,
        completedAt: data.completed_at,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not check reset status.",
      },
      { status: 500 }
    );
  }
}

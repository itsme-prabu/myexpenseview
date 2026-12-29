import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin-guard";

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { adminClient } = auth.ctx;

  const { data, error } = await adminClient
    .from("password_reset_requests")
    .select(
      "id, user_id, email, request_code, reason, status, ownership_verified, admin_note, reset_token_expires_at, reviewed_by, reviewed_at, completed_at, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ requests: data ?? [] });
}

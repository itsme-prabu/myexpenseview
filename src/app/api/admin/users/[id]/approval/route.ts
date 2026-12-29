import { NextResponse } from "next/server";
import {
  insertNotificationSafe,
  logActivitySafe,
  requireAdmin,
} from "@/lib/auth/admin-guard";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { user: adminUser, adminClient } = auth.ctx;
  const { id } = await context.params;

  try {
    const body = await request.json();
    const action = body?.action as string;
    const note =
      typeof body?.note === "string" ? body.note.trim().slice(0, 400) : "";

    if (action !== "approve" && action !== "reject") {
      return NextResponse.json(
        { error: "Action must be 'approve' or 'reject'." },
        { status: 400 }
      );
    }

    const nextStatus = action === "approve" ? "approved" : "rejected";
    const nowIso = new Date().toISOString();

    const { data: targetProfile, error: fetchErr } = await adminClient
      .from("profiles")
      .select("id, display_name, email, role")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !targetProfile) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    if (targetProfile.role === "admin" && action === "reject") {
      return NextResponse.json(
        { error: "Cannot reject an administrator account." },
        { status: 400 }
      );
    }

    const { error: updateErr } = await adminClient
      .from("profiles")
      .update({
        account_status: nextStatus,
        approval_note: note || null,
        approved_at: action === "approve" ? nowIso : null,
        approved_by: adminUser.id,
      })
      .eq("id", id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await insertNotificationSafe(adminClient, {
      user_id: id,
      category: "account_approval",
      title:
        action === "approve"
          ? "Account Approved!"
          : "Account Request Rejected",
      body:
        action === "approve"
          ? note
            ? `Your account has been approved. Note: ${note}`
            : "Your MyExpenseView account has been approved. You can now access your personal dashboard."
          : note
            ? `Your account request was rejected. Note: ${note}`
            : "Your account request was rejected by the administrator.",
      href: action === "approve" ? "/dashboard" : "/pending-approval",
      metadata: { status: nextStatus, note: note || null },
    });

    await logActivitySafe(adminClient, {
      actor_id: adminUser.id,
      target_user_id: id,
      action: action === "approve" ? "user_approved" : "user_rejected",
      summary: `Admin ${action === "approve" ? "approved" : "rejected"} ${
        targetProfile.display_name || targetProfile.email || id
      }.`,
      metadata: { status: nextStatus, note: note || null },
    });

    return NextResponse.json({
      ok: true,
      accountStatus: nextStatus,
      approvalNote: note || null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not update approval status.",
      },
      { status: 500 }
    );
  }
}

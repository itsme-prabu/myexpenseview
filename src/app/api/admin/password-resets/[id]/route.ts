import { NextResponse } from "next/server";
import {
  generateRecoveryToken,
  hashSecretToken,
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
    const ownershipConfirmed = Boolean(body?.ownershipConfirmed);
    const adminNote =
      typeof body?.adminNote === "string"
        ? body.adminNote.trim().slice(0, 400)
        : "";

    if (!["approve", "reject", "keep_pending"].includes(action)) {
      return NextResponse.json(
        { error: "Invalid review action." },
        { status: 400 }
      );
    }

    const { data: reqRow, error: fetchErr } = await adminClient
      .from("password_reset_requests")
      .select("id, user_id, email, request_code, status")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !reqRow) {
      return NextResponse.json(
        { error: "Password reset request not found." },
        { status: 404 }
      );
    }

    if (reqRow.status === "completed") {
      return NextResponse.json(
        { error: "This request has already been completed." },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();

    if (action === "approve") {
      if (!ownershipConfirmed) {
        return NextResponse.json(
          {
            error:
              "Confirm that the requester is the verified account owner before approving recovery. Keep the request Pending if ownership cannot be confirmed.",
          },
          { status: 400 }
        );
      }

      if (!reqRow.user_id) {
        return NextResponse.json(
          {
            error:
              "No registered account matches this email address. Reject this request or verify the email first.",
          },
          { status: 400 }
        );
      }

      const recoveryToken = generateRecoveryToken();
      const tokenHash = hashSecretToken(recoveryToken);
      const expiresAt = new Date(
        Date.now() + 24 * 60 * 60 * 1000
      ).toISOString();

      const { error: updateErr } = await adminClient
        .from("password_reset_requests")
        .update({
          status: "approved",
          ownership_verified: true,
          admin_note:
            adminNote ||
            "Ownership confirmed. Provide the one-time recovery token directly to the account owner.",
          reset_token_hash: tokenHash,
          reset_token_expires_at: expiresAt,
          reviewed_by: adminUser.id,
          reviewed_at: nowIso,
        })
        .eq("id", id);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      await insertNotificationSafe(adminClient, {
        user_id: reqRow.user_id as string,
        category: "password_reset",
        title: "Password Reset Approved",
        body: `Your reset request (${reqRow.request_code}) was approved. Get your one-time recovery token directly from the administrator to choose a new password. No email or OTP was sent.`,
        href: "/forgot-password",
        metadata: {
          request_code: reqRow.request_code,
          status: "approved",
          expires_at: expiresAt,
        },
      });

      await logActivitySafe(adminClient, {
        actor_id: adminUser.id,
        target_user_id: reqRow.user_id as string,
        action: "password_reset_approved",
        summary: `Admin approved password reset ${reqRow.request_code} for ${reqRow.email} (ownership confirmed).`,
        metadata: {
          email: reqRow.email,
          request_code: reqRow.request_code,
        },
      });

      // One-time display only — only the SHA-256 hash is saved in the database.
      return NextResponse.json({
        ok: true,
        status: "approved",
        recoveryToken,
        expiresAt,
      });
    }

    if (action === "reject") {
      const { error: updateErr } = await adminClient
        .from("password_reset_requests")
        .update({
          status: "rejected",
          ownership_verified: false,
          admin_note: adminNote || "Request rejected after review.",
          reset_token_hash: null,
          reset_token_expires_at: null,
          reviewed_by: adminUser.id,
          reviewed_at: nowIso,
        })
        .eq("id", id);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      if (reqRow.user_id) {
        await insertNotificationSafe(adminClient, {
          user_id: reqRow.user_id as string,
          category: "password_reset",
          title: "Password Reset Rejected",
          body: adminNote
            ? `Your reset request (${reqRow.request_code}) was rejected. Note: ${adminNote}`
            : `Your reset request (${reqRow.request_code}) was rejected by the administrator.`,
          href: "/forgot-password",
          metadata: {
            request_code: reqRow.request_code,
            status: "rejected",
          },
        });
      }

      await logActivitySafe(adminClient, {
        actor_id: adminUser.id,
        target_user_id: (reqRow.user_id as string | null) ?? null,
        action: "password_reset_rejected",
        summary: `Admin rejected password reset ${reqRow.request_code} for ${reqRow.email}.`,
        metadata: {
          email: reqRow.email,
          request_code: reqRow.request_code,
        },
      });

      return NextResponse.json({ ok: true, status: "rejected" });
    }

    // keep_pending
    const { error: pendingErr } = await adminClient
      .from("password_reset_requests")
      .update({
        status: "pending",
        ownership_verified: false,
        admin_note:
          adminNote ||
          "Recovery needs review: account ownership has not been confirmed yet.",
        reviewed_by: adminUser.id,
        reviewed_at: nowIso,
      })
      .eq("id", id);

    if (pendingErr) {
      return NextResponse.json({ error: pendingErr.message }, { status: 500 });
    }

    if (reqRow.user_id) {
      await insertNotificationSafe(adminClient, {
        user_id: reqRow.user_id as string,
        category: "password_reset",
        title: "Password Reset Needs Review",
        body:
          adminNote ||
          `Recovery request (${reqRow.request_code}) remains pending until account ownership is confirmed.`,
        href: "/forgot-password",
        metadata: { request_code: reqRow.request_code, status: "pending" },
      });
    }

    return NextResponse.json({ ok: true, status: "pending" });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not review reset request.",
      },
      { status: 500 }
    );
  }
}

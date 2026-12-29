import { NextResponse } from "next/server";
import { logActivitySafe, requireAdmin } from "@/lib/auth/admin-guard";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { user: adminUser, adminClient } = auth.ctx;

  try {
    const body = await request.json();
    const userId = String(body?.userId ?? "").trim();
    const fromDate = String(body?.fromDate ?? "").trim();
    const toDate = String(body?.toDate ?? "").trim();
    const acknowledgedPermanent = Boolean(body?.acknowledgedPermanent);
    const confirmationPhrase = String(body?.confirmationPhrase ?? "").trim();
    const expectedCount = Number(body?.expectedCount);

    if (!userId || !fromDate || !toDate || fromDate > toDate) {
      return NextResponse.json(
        { error: "Invalid user or date range." },
        { status: 400 }
      );
    }

    if (!acknowledgedPermanent) {
      return NextResponse.json(
        {
          error:
            "Step 2 acknowledgement is required before permanently deleting records.",
        },
        { status: 400 }
      );
    }

    // Re-count server-side so the phrase and count match exact rows to be deleted.
    const { count: actualCount, error: countError } = await adminClient
      .from("transactions")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("transaction_date", fromDate)
      .lte("transaction_date", toDate);

    if (countError) {
      return NextResponse.json({ error: countError.message }, { status: 500 });
    }

    const exactCount = actualCount ?? 0;
    if (exactCount === 0) {
      return NextResponse.json(
        { error: "No matching transactions exist for that user and date range." },
        { status: 404 }
      );
    }

    if (expectedCount !== exactCount) {
      return NextResponse.json(
        {
          error: `Record count changed (${exactCount} matching now vs ${expectedCount} previewed). Re-preview before deleting.`,
        },
        { status: 409 }
      );
    }

    const requiredPhrase = `DELETE ${exactCount} RECORDS`;
    if (confirmationPhrase.toUpperCase() !== requiredPhrase) {
      return NextResponse.json(
        {
          error: `Type exactly "${requiredPhrase}" in step 3 to confirm permanent deletion.`,
        },
        { status: 400 }
      );
    }

    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("email, display_name")
      .eq("id", userId)
      .maybeSingle();

    // Permanently delete ONLY matching transactions.
    // Shared expenses, settlements, loans, budgets, other dates, and other users are strictly preserved.
    const { error: deleteErr } = await adminClient
      .from("transactions")
      .delete()
      .eq("user_id", userId)
      .gte("transaction_date", fromDate)
      .lte("transaction_date", toDate);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    await logActivitySafe(adminClient, {
      actor_id: adminUser.id,
      target_user_id: userId,
      action: "admin_data_deleted",
      summary: `Admin permanently deleted ${exactCount} transaction(s) for ${
        targetProfile?.email ?? userId
      } (${fromDate} to ${toDate}). Linked shared expenses, settlements, loans, and budgets were preserved.`,
      metadata: {
        user_id: userId,
        from_date: fromDate,
        to_date: toDate,
        deleted_count: exactCount,
      },
    });

    return NextResponse.json({
      ok: true,
      deletedCount: exactCount,
      message: `Permanently deleted ${exactCount} transaction(s). Unrelated records and linked shared expenses, settlements, loans, and budgets were preserved.`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not delete selected transactions.",
      },
      { status: 500 }
    );
  }
}

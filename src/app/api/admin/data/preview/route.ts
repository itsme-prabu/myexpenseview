import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin-guard";

function getMonthYearPairsInRange(fromDate: string, toDate: string) {
  const pairs: { year: number; month: number }[] = [];
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return pairs;

  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));

  while (cursor <= last && pairs.length < 120) {
    pairs.push({
      year: cursor.getUTCFullYear(),
      month: cursor.getUTCMonth() + 1,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return pairs;
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { adminClient } = auth.ctx;

  try {
    const body = await request.json();
    const userId = String(body?.userId ?? "").trim();
    const fromDate = String(body?.fromDate ?? "").trim();
    const toDate = String(body?.toDate ?? "").trim();

    if (!userId || !fromDate || !toDate) {
      return NextResponse.json(
        { error: "Select a user and both start/end dates." },
        { status: 400 }
      );
    }

    if (fromDate > toDate) {
      return NextResponse.json(
        { error: "Start date must be on or before end date." },
        { status: 400 }
      );
    }

    const [
      profileRes,
      catsRes,
      txRes,
      createdSeRes,
      partSeRes,
      settlementsRes,
      loansRes,
      budgetsRes,
    ] = await Promise.all([
      adminClient
        .from("profiles")
        .select("id, display_name, email, username")
        .eq("id", userId)
        .maybeSingle(),
      adminClient
        .from("categories")
        .select("id, name, icon, color")
        .eq("user_id", userId),
      adminClient
        .from("transactions")
        .select("*")
        .eq("user_id", userId)
        .gte("transaction_date", fromDate)
        .lte("transaction_date", toDate)
        .order("transaction_date", { ascending: false }),
      adminClient
        .from("shared_expenses")
        .select("id, title, total_amount, expense_date")
        .eq("creator_id", userId)
        .gte("expense_date", fromDate)
        .lte("expense_date", toDate),
      adminClient
        .from("shared_expense_participants")
        .select("shared_expense_id, share_amount")
        .eq("user_id", userId),
      adminClient
        .from("settlements")
        .select("id, amount, payment_date, status")
        .or(`recorded_by_id.eq.${userId},payer_user_id.eq.${userId},receiver_user_id.eq.${userId}`)
        .gte("payment_date", fromDate)
        .lte("payment_date", toDate),
      adminClient
        .from("loans")
        .select("id, contact_name, type, principal_amount, loan_date, status")
        .eq("owner_id", userId)
        .gte("loan_date", fromDate)
        .lte("loan_date", toDate),
      adminClient
        .from("budgets")
        .select("id, category_id, month, year, limit_amount")
        .eq("user_id", userId),
    ]);

    if (txRes.error) {
      return NextResponse.json({ error: txRes.error.message }, { status: 500 });
    }

    const catMap = new Map(
      (catsRes.data ?? []).map((c) => [
        c.id as string,
        {
          name: c.name as string,
          icon: (c.icon as string) || "receipt",
          color: (c.color as string) || "#5b6be8",
        },
      ])
    );

    let totalIncome = 0;
    let totalExpenses = 0;
    let recordedSavings = 0;
    let txLinkedToSharedCount = 0;

    const transactions = (txRes.data ?? []).map((row) => {
      const amount = Number(row.amount);
      if (row.type === "income") totalIncome += amount;
      else if (row.type === "savings") recordedSavings += amount;
      else totalExpenses += amount;

      if (row.shared_expense_id) txLinkedToSharedCount += 1;

      const isSavings = row.type === "savings";
      const cat = row.category_id ? catMap.get(row.category_id as string) : undefined;
      return {
        id: row.id as string,
        type: row.type as "income" | "expense" | "savings",
        amount,
        categoryId: isSavings ? "savings" : ((row.category_id as string) ?? ""),
        categoryName: isSavings ? "Savings" : (cat?.name ?? "Uncategorized"),
        categoryIcon: isSavings ? "piggy-bank" : (cat?.icon ?? "receipt"),
        categoryColor: isSavings ? "#7c63f5" : (cat?.color ?? "#64748b"),
        description: ((row.description as string | null) ?? "").trim(),
        date: row.transaction_date as string,
        paymentMethod: row.payment_method as
          | "Cash"
          | "UPI"
          | "Debit Card"
          | "Credit Card"
          | "Bank Transfer"
          | "Other",
        status:
          row.type === "income"
            ? ("Received" as const)
            : row.type === "savings"
              ? ("Saved" as const)
              : ("Completed" as const),
        isShared: Boolean(row.shared_expense_id),
        sharedExpenseId: (row.shared_expense_id as string | null) ?? null,
      };
    });

    // Identify budgets overlapping the date range
    const monthPairs = new Set(
      getMonthYearPairsInRange(fromDate, toDate).map(
        (p) => `${p.year}-${p.month}`
      )
    );
    const matchingBudgets = (budgetsRes.data ?? []).filter((b) =>
      monthPairs.has(`${b.year}-${b.month}`)
    );

    const sharedExpenseIds = new Set<string>(
      (createdSeRes.data ?? []).map((se) => se.id as string)
    );
    for (const p of partSeRes.data ?? []) {
      sharedExpenseIds.add(p.shared_expense_id as string);
    }

    return NextResponse.json({
      user: profileRes.data ?? null,
      fromDate,
      toDate,
      recordCount: transactions.length,
      totals: {
        income: Math.round(totalIncome * 100) / 100,
        expenses: Math.round(totalExpenses * 100) / 100,
        savings: Math.round(recordedSavings * 100) / 100,
        netBalance: Math.round((totalIncome - totalExpenses) * 100) / 100,
      },
      linkedSummary: {
        txLinkedToSharedCount,
        sharedExpensesCount: (createdSeRes.data ?? []).length,
        sharedExpenseParticipationsCount: sharedExpenseIds.size,
        settlementsCount: (settlementsRes.data ?? []).length,
        loansCount: (loansRes.data ?? []).length,
        budgetsCount: matchingBudgets.length,
      },
      transactions,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not preview user data.",
      },
      { status: 500 }
    );
  }
}

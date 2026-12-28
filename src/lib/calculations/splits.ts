import type {
  SharedExpenseParticipant,
  SharedExpenseRecord,
} from "@/types/social";

/**
 * Splits a bill equally using integer paise to guarantee exact sum with zero rounding drift.
 * Example: ₹1,000 split 3 ways => [333.34, 333.33, 333.33].
 */
export function calculateEqualShares(
  totalAmount: number,
  participantCount: number
): number[] {
  if (participantCount <= 0 || !Number.isFinite(totalAmount) || totalAmount <= 0) {
    return [];
  }
  const totalPaise = Math.round(totalAmount * 100);
  const basePaise = Math.floor(totalPaise / participantCount);
  const remainder = totalPaise - basePaise * participantCount;

  return Array.from({ length: participantCount }, (_, idx) => {
    const paise = basePaise + (idx < remainder ? 1 : 0);
    return paise / 100;
  });
}

export function validateCustomSplit(
  totalAmount: number,
  shares: number[]
): { sum: number; difference: number; isValid: boolean } {
  const totalPaise = Math.round(totalAmount * 100);
  const sumPaise = shares.reduce((acc, s) => acc + Math.round((Number(s) || 0) * 100), 0);
  const diffPaise = totalPaise - sumPaise;
  return {
    sum: sumPaise / 100,
    difference: diffPaise / 100,
    isValid: totalPaise > 0 && diffPaise === 0,
  };
}

export interface OutstandingDebtRow {
  id: string;
  sharedExpenseId: string;
  expenseTitle: string;
  expenseDate: string;
  direction: "owed_to_you" | "you_owe";
  personName: string;
  contactType: "registered" | "manual";
  payerUserId?: string | null;
  payerContactId?: string | null;
  receiverUserId?: string | null;
  receiverContactId?: string | null;
  originalAmount: number;
  confirmedPaid: number;
  pendingPaid: number;
  remainingAmount: number;
  status: "Unpaid" | "Partially Paid" | "Settled" | "Pending Confirmation";
}

function matchesParticipant(
  p: SharedExpenseParticipant,
  userId?: string | null,
  contactId?: string | null
): boolean {
  if (p.userId && userId && p.userId === userId) return true;
  if (p.contactId && contactId && p.contactId === contactId) return true;
  return false;
}

/**
 * Derives settlement rows from a list of shared expenses.
 * Only `confirmed` settlements reduce the remaining outstanding balance.
 */
export function calculateOutstandingDebts(
  expenses: SharedExpenseRecord[],
  currentUserId: string
): OutstandingDebtRow[] {
  const rows: OutstandingDebtRow[] = [];

  for (const exp of expenses) {
    const payerIsMe =
      exp.paidByIsMe ||
      (Boolean(exp.paidByUserId) && exp.paidByUserId === currentUserId);

    for (const part of exp.participants) {
      const partIsMe =
        Boolean(part.isCurrentUser) ||
        (Boolean(part.userId) && part.userId === currentUserId);

      // Skip the payer's own share
      if (payerIsMe && partIsMe) continue;
      if (
        !payerIsMe &&
        matchesParticipant(part, exp.paidByUserId, exp.paidByContactId)
      ) {
        continue;
      }

      // Only create rows involving the current user
      if (!payerIsMe && !partIsMe) continue;

      const direction: "owed_to_you" | "you_owe" = payerIsMe
        ? "owed_to_you"
        : "you_owe";

      const relevantSettlements = exp.settlements.filter((s) => {
        if (direction === "owed_to_you") {
          return (
            (part.userId && s.payerUserId === part.userId) ||
            (part.contactId && s.payerContactId === part.contactId)
          );
        }
        return (
          s.payerUserId === currentUserId &&
          ((exp.paidByUserId && s.receiverUserId === exp.paidByUserId) ||
            (exp.paidByContactId && s.receiverContactId === exp.paidByContactId))
        );
      });

      const confirmedPaid = relevantSettlements
        .filter((s) => s.status === "confirmed")
        .reduce((acc, s) => acc + s.amount, 0);

      const pendingPaid = relevantSettlements
        .filter((s) => s.status === "pending_confirmation")
        .reduce((acc, s) => acc + s.amount, 0);

      const remainingAmount = Math.max(
        0,
        Math.round((part.shareAmount - confirmedPaid) * 100) / 100
      );

      let status: OutstandingDebtRow["status"] = "Unpaid";
      if (remainingAmount <= 0) {
        status = "Settled";
      } else if (pendingPaid > 0) {
        status = "Pending Confirmation";
      } else if (confirmedPaid > 0) {
        status = "Partially Paid";
      }

      rows.push({
        id: `${exp.id}:${part.id}`,
        sharedExpenseId: exp.id,
        expenseTitle: exp.title,
        expenseDate: exp.expenseDate,
        direction,
        personName: direction === "owed_to_you" ? part.displayName : exp.paidByName,
        contactType:
          direction === "owed_to_you"
            ? part.userId
              ? "registered"
              : "manual"
            : exp.paidByUserId
              ? "registered"
              : "manual",
        payerUserId: direction === "owed_to_you" ? part.userId : currentUserId,
        payerContactId: direction === "owed_to_you" ? part.contactId : null,
        receiverUserId:
          direction === "owed_to_you" ? currentUserId : exp.paidByUserId,
        receiverContactId:
          direction === "owed_to_you" ? null : exp.paidByContactId,
        originalAmount: part.shareAmount,
        confirmedPaid,
        pendingPaid,
        remainingAmount,
        status,
      });
    }
  }

  return rows;
}

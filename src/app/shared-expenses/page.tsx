"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  Clock,
  Loader2,
  Plus,
  Trash2,
  UserPlus,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useSocialFinance } from "@/components/social/social-provider";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import {
  calculateEqualShares,
  validateCustomSplit,
  type OutstandingDebtRow,
} from "@/lib/calculations/splits";
import { formatINR } from "@/lib/formatting/currency";
import type { ParticipantRef, SharedExpenseRecord } from "@/types/social";
import { cn } from "@/lib/utils";
import {
  getSubmissionIdentity,
  type SubmissionIdentity,
} from "@/lib/data/submission-identity";

export default function SharedExpensesPage() {
  const {
    currentUserId,
    friends,
    manualContacts,
    sharedExpenses,
    outstandingDebts,
    sharedSummary,
    addManualContact,
    createSharedExpense,
    deleteSharedExpense,
    recordSettlement,
    confirmOrRejectSettlement,
  } = useSocialFinance();

  const { categories, saveTransaction } = useDashboardState();
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense"),
    [categories]
  );

  const [tab, setTab] = useState<"bills" | "settle" | "history">("bills");
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [title, setTitle] = useState("");
  const [totalInput, setTotalInput] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [splitType, setSplitType] = useState<"equal" | "custom">("equal");
  const [note, setNote] = useState("");
  const [recordMyShare, setRecordMyShare] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(["me"]);
  const [paidByKey, setPaidByKey] = useState("me");
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});

  // Quick manual contact inline
  const [quickName, setQuickName] = useState("");
  const [savingSharedExpense, setSavingSharedExpense] = useState(false);
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const savingSharedExpenseRef = useRef(false);
  const savingSettlementRef = useRef(false);
  const addingContactRef = useRef(false);
  const sharedExpenseSubmissionRef = useRef<SubmissionIdentity | null>(null);
  const settlementSubmissionRef = useRef<SubmissionIdentity | null>(null);
  const contactSubmissionRef = useRef<SubmissionIdentity | null>(null);

  // Settle modal state
  const [settleDebt, setSettleDebt] = useState<OutstandingDebtRow | null>(null);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleDate, setSettleDate] = useState("");

  useEffect(() => {
    const today = format(new Date(), "yyyy-MM-dd");
    setExpenseDate(today);
    setSettleDate(today);
  }, []);
  const [settleNote, setSettleNote] = useState("");

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<SharedExpenseRecord | null>(
    null
  );

  const allAvailablePeople = useMemo<ParticipantRef[]>(() => {
    const me: ParticipantRef = { key: "me", kind: "me", displayName: "Me" };
    const friendRefs: ParticipantRef[] = friends.map((f) => ({
      key: `user:${f.id}`,
      kind: "registered",
      userId: f.id,
      displayName: f.displayName,
      handle: `@${f.username}`,
    }));
    const contactRefs: ParticipantRef[] = manualContacts
      .filter((c) => !c.archivedAt)
      .map((c) => ({
        key: `contact:${c.id}`,
        kind: "manual",
        contactId: c.id,
        displayName: c.name,
      }));
    return [me, ...friendRefs, ...contactRefs];
  }, [friends, manualContacts]);

  const selectedParticipants = useMemo(
    () => allAvailablePeople.filter((p) => selectedKeys.includes(p.key)),
    [allAvailablePeople, selectedKeys]
  );

  const numericTotal = Number(totalInput) || 0;
  const equalShares = useMemo(
    () => calculateEqualShares(numericTotal, selectedParticipants.length),
    [numericTotal, selectedParticipants.length]
  );

  const computedShares = useMemo(() => {
    return selectedParticipants.map((p, idx) => ({
      participant: p,
      amount:
        splitType === "equal"
          ? (equalShares[idx] ?? 0)
          : Number(customAmounts[p.key]) || 0,
    }));
  }, [selectedParticipants, splitType, equalShares, customAmounts]);

  const customValidation = useMemo(
    () =>
      validateCustomSplit(
        numericTotal,
        computedShares.map((s) => s.amount)
      ),
    [numericTotal, computedShares]
  );

  const myShareAmount =
    computedShares.find((s) => s.participant.kind === "me")?.amount ?? 0;

  const toggleParticipant = (key: string) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        const next = prev.filter((k) => k !== key);
        if (paidByKey === key) setPaidByKey(next[0]);
        return next;
      }
      return [...prev, key];
    });
  };

  const openCreateModal = () => {
    setTitle("");
    setTotalInput("");
    setCategoryId(expenseCategories[0]?.id ?? "");
    setExpenseDate(format(new Date(), "yyyy-MM-dd"));
    setSplitType("equal");
    setNote("");
    setRecordMyShare(true);
    setSelectedKeys(["me"]);
    setPaidByKey("me");
    setCustomAmounts({});
    setQuickName("");
    setCreateOpen(true);
  };

  const handleQuickAddContact = async () => {
    if (!quickName.trim() || addingContactRef.current) return;
    addingContactRef.current = true;
    setAddingContact(true);
    try {
      const submission = getSubmissionIdentity(
        contactSubmissionRef,
        quickName.trim()
      );
      const created = await addManualContact(
        quickName,
        undefined,
        submission.id
      );
      if (created) {
        contactSubmissionRef.current = null;
        const nextKey = `contact:${created.id}`;
        setSelectedKeys((prev) => [...prev, nextKey]);
        setQuickName("");
        toast.success(`Added ${created.name}`);
      }
    } finally {
      addingContactRef.current = false;
      setAddingContact(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSharedExpenseRef.current) return;
    savingSharedExpenseRef.current = true;
    setSavingSharedExpense(true);
    try {
    if (!title.trim() || numericTotal <= 0) {
      toast.error("Enter a title and valid total amount.");
      return;
    }
    if (selectedParticipants.length < 2) {
      toast.error("Select at least 2 participants to split a bill.");
      return;
    }
    if (splitType === "custom" && !customValidation.isValid) {
      toast.error(
        `Custom shares must equal ${formatINR(numericTotal)} (diff: ${formatINR(customValidation.difference)}).`
      );
      return;
    }

    const paidBy =
      allAvailablePeople.find((p) => p.key === paidByKey) ??
      selectedParticipants[0];
    const cat = expenseCategories.find((c) => c.id === categoryId);

    const submission = getSubmissionIdentity(
      sharedExpenseSubmissionRef,
      JSON.stringify({
        title: title.trim(),
        numericTotal,
        categoryId,
        expenseDate,
        paidByKey,
        splitType,
        note: note.trim(),
        selectedKeys,
        computedShares,
        recordMyShare,
      }),
      computedShares.length + (recordMyShare && myShareAmount > 0 ? 1 : 0)
    );
    const ok = await createSharedExpense({
      idempotencyKey: submission.id,
      participantIds: submission.childIds.slice(0, computedShares.length),
      title: title.trim(),
      totalAmount: numericTotal,
      categoryId: cat?.id ?? null,
      categoryName: cat?.name ?? "Food",
      expenseDate,
      paidBy,
      splitType,
      note: note.trim() || undefined,
      shares: computedShares,
    });

    if (ok) {
      // Record ONLY my personal share in personal transactions to prevent double counting!
      if (recordMyShare && myShareAmount > 0) {
        if (!await saveTransaction(
          {
            id: submission.childIds[computedShares.length],
            type: "expense",
            amount: myShareAmount,
            categoryId: cat?.id ?? "",
            categoryName: cat?.name ?? "Food",
            categoryIcon: cat?.icon ?? "utensils",
            categoryColor: cat?.color ?? "#f25f62",
            description: `${title.trim()} (My share)`,
            date: expenseDate,
            paymentMethod: "UPI",
            status: "Completed",
            isShared: true,
          },
          false
        )) return;
      }

      sharedExpenseSubmissionRef.current = null;
      toast.success("Shared expense created!");
      setCreateOpen(false);
    }
    } finally {
      savingSharedExpenseRef.current = false;
      setSavingSharedExpense(false);
    }
  };

  const allSettlements = useMemo(
    () =>
      sharedExpenses.flatMap((exp) =>
        exp.settlements.map((s) => ({ ...s, expenseTitle: exp.title }))
      ),
    [sharedExpenses]
  );

  const netBalance = sharedSummary.youAreOwed - sharedSummary.youOwe;

  return (
    <AppShell
      title="Shared Expenses"
      subtitle="Split bills equally or custom, track partial payments & settle up"
    >
      <div className="space-y-5">
        {/* Summary KPIs */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="mev-card mev-card-interactive rounded-2xl p-4">
            <p className="text-xs text-muted">Owed to You</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatINR(sharedSummary.youAreOwed, true)}
            </p>
          </div>
          <div className="mev-card mev-card-interactive rounded-2xl p-4">
            <p className="text-xs text-muted">You Owe</p>
            <p className="mt-1 text-2xl font-extrabold text-rose-500 tabular-nums">
              {formatINR(sharedSummary.youOwe, true)}
            </p>
          </div>
          <div className="mev-card mev-card-interactive rounded-2xl p-4">
            <p className="text-xs text-muted">Net Balance</p>
            <p
              className={cn(
                "mt-1 text-2xl font-extrabold tabular-nums",
                netBalance >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-500"
              )}
            >
              {netBalance >= 0 ? "+" : "-"}
              {formatINR(Math.abs(netBalance), true)}
            </p>
          </div>
          <div className="mev-card mev-card-interactive rounded-2xl p-4">
            <p className="text-xs text-muted">Pending Confirmations</p>
            <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
              {sharedSummary.pendingConfirmations}
            </p>
          </div>
        </section>

        {/* Tabs + Create Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-border bg-surface p-1 shadow-xs">
            {(
              [
                ["bills", `Shared Bills (${sharedExpenses.length})`],
                [
                  "settle",
                  `Settle Up (${outstandingDebts.filter((d) => d.remainingAmount > 0).length})`,
                ],
                ["history", `History (${allSettlements.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-xl px-3.5 py-2 text-xs font-bold transition",
                  tab === key
                    ? "bg-accent text-white shadow-xs"
                    : "text-muted hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold sm:text-sm"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Split Bill
          </button>
        </div>

        {/* Shared Bills Tab */}
        {tab === "bills" && (
          <div className="space-y-3">
            {sharedExpenses.length === 0 ? (
              <div className="mev-card rounded-3xl p-10 text-center space-y-2">
                <UsersRound className="mx-auto h-8 w-8 text-muted" />
                <p className="text-sm font-bold text-foreground">
                  No shared bills yet
                </p>
                <p className="text-xs text-muted">
                  Create a split with registered friends or manual contacts.
                </p>
              </div>
            ) : (
              sharedExpenses.map((exp) => {
                const isCreator = exp.creatorId === currentUserId;
                return (
                  <div
                    key={exp.id}
                    className="mev-card mev-card-wide rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-foreground">
                            {exp.title}
                          </h3>
                          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[10px] font-bold uppercase text-accent">
                            {exp.splitType}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {exp.expenseDate} • Paid by{" "}
                          <strong className="text-foreground">
                            {exp.paidByName}
                          </strong>{" "}
                          {exp.note ? `• ${exp.note}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xl font-extrabold text-foreground tabular-nums">
                          {formatINR(exp.totalAmount)}
                        </span>
                        {isCreator && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(exp)}
                            aria-label={`Delete ${exp.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {exp.participants.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl border border-border/70 bg-surface-muted/50 px-3 py-2 text-xs"
                        >
                          <p className="truncate font-semibold text-foreground">
                            {p.displayName}
                          </p>
                          <p className="font-bold text-accent tabular-nums">
                            {formatINR(p.shareAmount, !Number.isInteger(p.shareAmount))}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Settle Up Tab */}
        {tab === "settle" && (
          <div className="space-y-3">
            {outstandingDebts.length === 0 ? (
              <div className="mev-card rounded-3xl p-10 text-center text-sm text-muted">
                All settled up!
              </div>
            ) : (
              outstandingDebts.map((debt) => (
                <div
                  key={debt.id}
                  className="mev-card mev-card-wide flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-foreground">
                        {debt.personName}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                          debt.direction === "owed_to_you"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                        )}
                      >
                        {debt.direction === "owed_to_you"
                          ? "Owes you"
                          : "You owe"}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          debt.status === "Settled"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : debt.status === "Pending Confirmation"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : debt.status === "Partially Paid"
                                ? "bg-blue-500/15 text-blue-600 dark:text-blue-300"
                                : "bg-surface-muted text-muted"
                        )}
                      >
                        {debt.status}
                      </span>
                    </div>
                    <p className="text-xs text-muted tabular-nums">
                      {debt.expenseTitle} • Original{" "}
                      {formatINR(debt.originalAmount, true)} • Paid{" "}
                      {formatINR(debt.confirmedPaid, true)}
                      {debt.pendingPaid > 0 &&
                        ` • Pending ${formatINR(debt.pendingPaid, true)}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-[11px] text-muted">Remaining</p>
                      <p className="text-lg font-extrabold text-foreground tabular-nums">
                        {formatINR(debt.remainingAmount, true)}
                      </p>
                    </div>
                    {debt.remainingAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettleDebt(debt);
                          setSettleAmount(String(debt.remainingAmount));
                          setSettleDate(format(new Date(), "yyyy-MM-dd"));
                          setSettleNote("");
                        }}
                        className="mev-cta inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Record Payment
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Settlement History Tab */}
        {tab === "history" && (
          <div className="mev-card mev-card-wide rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-foreground">
              Settlement History & Confirmations
            </h2>
            {allSettlements.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
                No settlement payments recorded yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {allSettlements.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        {s.payerName} → {s.receiverName}{" "}
                        <span className="text-accent tabular-nums">
                          {formatINR(s.amount, true)}
                        </span>
                      </p>
                      <p className="text-xs text-muted">
                        {s.expenseTitle} • {s.paymentDate}
                        {s.note ? ` • ${s.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {s.status === "pending_confirmation" ? (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            <Clock className="h-3 w-3" />
                            Pending
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirmOrRejectSettlement(
                                s.sharedExpenseId,
                                s.id,
                                true
                              );
                              if (ok)
                                toast.success(
                                  "Payment confirmed — balance updated!"
                                );
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-emerald-500 px-3 text-[11px] font-bold text-white hover:bg-emerald-600"
                          >
                            <Check className="h-3 w-3" />
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirmOrRejectSettlement(
                                s.sharedExpenseId,
                                s.id,
                                false
                              );
                              if (ok) toast.info("Payment rejected");
                            }}
                            className="inline-flex h-8 items-center rounded-full border border-border px-2.5 text-[11px] font-semibold text-muted hover:text-rose-500"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[11px] font-bold capitalize",
                            s.status === "confirmed"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-rose-500/15 text-rose-500"
                          )}
                        >
                          {s.status}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Shared Expense Modal */}
      <Dialog.Root open={createOpen} onOpenChange={setCreateOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92vh] overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-bold text-foreground">
                Create Shared Expense
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Dinner"
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Total Bill (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={totalInput}
                    onChange={(e) => setTotalInput(e.target.value)}
                    placeholder="1200"
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-bold outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Category
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium outline-none"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Date
                  </label>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium outline-none"
                  />
                </div>
              </div>

              {/* Participants Selector */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-foreground">
                  Participants ({selectedParticipants.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {allAvailablePeople.map((person) => {
                    const active = selectedKeys.includes(person.key);
                    return (
                      <button
                        key={person.key}
                        type="button"
                        onClick={() => toggleParticipant(person.key)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-semibold transition",
                          active
                            ? "border-accent bg-accent text-white"
                            : "border-border bg-surface-muted text-foreground hover:border-accent/40"
                        )}
                      >
                        {person.displayName}
                        {person.kind === "registered" ? " ✓" : ""}
                      </button>
                    );
                  })}
                </div>
                {/* Quick inline manual contact add */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="Quick add friend by name..."
                    className="h-9 flex-1 rounded-xl border border-border bg-surface-muted px-3 text-xs outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    disabled={addingContact}
                    onClick={handleQuickAddContact}
                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-accent hover:bg-accent-soft disabled:opacity-60"
                  >
                    {addingContact ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5" />
                    )}
                    {addingContact ? "Saving…" : "Add"}
                  </button>
                </div>
              </div>

              {/* Paid By + Split Method */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Paid By
                  </label>
                  <select
                    value={paidByKey}
                    onChange={(e) => setPaidByKey(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium outline-none"
                  >
                    {selectedParticipants.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Split Method
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1">
                    {(["equal", "custom"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSplitType(m)}
                        className={cn(
                          "rounded-lg py-1.5 text-xs font-bold capitalize transition",
                          splitType === m
                            ? "bg-surface text-foreground shadow-xs"
                            : "text-muted"
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Shares Breakdown */}
              <div className="space-y-2 rounded-2xl border border-border bg-surface-muted/50 p-3.5">
                {computedShares.map((item) => (
                  <div
                    key={item.participant.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-foreground">
                      {item.participant.displayName}
                    </span>
                    {splitType === "equal" ? (
                      <span className="font-bold text-foreground tabular-nums">
                        {formatINR(item.amount, !Number.isInteger(item.amount))}
                      </span>
                    ) : (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={customAmounts[item.participant.key] ?? ""}
                        onChange={(e) =>
                          setCustomAmounts((prev) => ({
                            ...prev,
                            [item.participant.key]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        className="h-8 w-24 rounded-lg border border-border bg-surface px-2 text-right text-xs font-bold outline-none focus:border-accent"
                      />
                    )}
                  </div>
                ))}

                <div className="flex items-center justify-between border-t border-border pt-2 text-xs font-bold">
                  <span>Total Shares</span>
                  <span
                    className={cn(
                      "tabular-nums",
                      splitType === "custom" && !customValidation.isValid
                        ? "text-rose-500"
                        : "text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {formatINR(
                      splitType === "equal"
                        ? numericTotal
                        : customValidation.sum,
                      true
                    )}
                    {splitType === "custom" &&
                      !customValidation.isValid &&
                      ` (diff ${formatINR(customValidation.difference, true)})`}
                  </span>
                </div>
              </div>

              {/* Accounting clarity */}
              {paidByKey === "me" && numericTotal > 0 && myShareAmount > 0 && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-accent/25 bg-accent-soft/60 p-3 text-xs">
                  <input
                    type="checkbox"
                    checked={recordMyShare}
                    onChange={(e) => setRecordMyShare(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    Record <strong>only my share ({formatINR(myShareAmount, true)})</strong>{" "}
                    as a personal expense to avoid double counting. Recoverable
                    from others:{" "}
                    <strong>
                      {formatINR(Math.max(0, numericTotal - myShareAmount), true)}
                    </strong>
                    .
                  </span>
                </label>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional bill note"
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs outline-none focus:border-accent"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSharedExpense}
                  className="mev-cta inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
                >
                  {savingSharedExpense ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    "Save Expense"
                  )}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Partial Settlement Modal */}
      <Dialog.Root
        open={Boolean(settleDebt)}
        onOpenChange={(open) => {
          if (!open) setSettleDebt(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <Dialog.Title className="text-base font-bold text-foreground">
              Record Settlement Payment
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-xs text-muted">
              {settleDebt?.personName} • {settleDebt?.expenseTitle} (Remaining{" "}
              {settleDebt ? formatINR(settleDebt.remainingAmount, true) : ""})
            </Dialog.Description>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (savingSettlementRef.current) return;
                savingSettlementRef.current = true;
                setSavingSettlement(true);
                try {
                if (!settleDebt) return;
                const amt = Number(settleAmount);
                const submission = getSubmissionIdentity(
                  settlementSubmissionRef,
                  JSON.stringify({
                    debtId: settleDebt.id,
                    amount: amt,
                    paymentDate: settleDate,
                    note: settleNote,
                  })
                );
                const ok = await recordSettlement({
                  debt: settleDebt,
                  amount: amt,
                  paymentDate: settleDate,
                  note: settleNote,
                  idempotencyKey: submission.id,
                });
                if (ok) {
                  settlementSubmissionRef.current = null;
                  toast.success(
                    settleDebt.contactType === "registered"
                      ? "Payment recorded (awaiting confirmation)"
                      : "Settlement confirmed!"
                  );
                  setSettleDebt(null);
                }
                } finally {
                  savingSettlementRef.current = false;
                  setSavingSettlement(false);
                }
              }}
              className="mt-4 space-y-3.5"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  min="0.01"
                  max={settleDebt?.remainingAmount}
                  step="0.01"
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-bold outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Date
                </label>
                <input
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g., UPI partial transfer"
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs outline-none"
                />
              </div>
              {settleDebt?.contactType === "registered" && (
                <p className="rounded-xl bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
                  Registered friend settlements stay{" "}
                  <strong>Pending Confirmation</strong> until confirmed.
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleDebt(null)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettlement}
                  className="mev-cta inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
                >
                  {savingSettlement ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    "Save Payment"
                  )}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete Confirm */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <Dialog.Title className="text-base font-bold text-foreground">
              Delete shared expense?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-xs text-muted">
              Remove <strong>{deleteTarget?.title}</strong> and its settlement
              records?
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!deleteTarget) return;
                  const ok = await deleteSharedExpense(deleteTarget.id);
                  if (ok) toast.success("Shared expense deleted");
                  setDeleteTarget(null);
                }}
                className="h-10 rounded-xl bg-rose-500 px-4 text-xs font-bold text-white"
              >
                Delete
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

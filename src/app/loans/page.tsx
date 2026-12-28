"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  HandCoins,
  History,
  Info,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useSocialFinance } from "@/components/social/social-provider";
import { formatINR } from "@/lib/formatting/currency";
import type { LoanRecord } from "@/types/social";
import { cn } from "@/lib/utils";

type LoanFilter = "all" | "lent" | "borrowed";

function statusLabel(status: LoanRecord["status"]) {
  if (status === "settled") return "Settled";
  if (status === "partially_repaid") return "Partially Repaid";
  return "Open";
}

function loanPaidAmount(loan: LoanRecord): number {
  return (
    Math.round(loan.repayments.reduce((acc, r) => acc + r.amount, 0) * 100) /
    100
  );
}

function loanRemainingAmount(loan: LoanRecord): number {
  return Math.max(
    0,
    Math.round((loan.principalAmount - loanPaidAmount(loan)) * 100) / 100
  );
}

export default function LoansPage() {
  const {
    friends,
    manualContacts,
    loans,
    addManualContact,
    createLoan,
    updateLoan,
    deleteLoan,
    recordLoanRepayment,
  } = useSocialFinance();

  const [filter, setFilter] = useState<LoanFilter>("all");

  // Add / Edit Loan modal state
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanRecord | null>(null);
  const [loanType, setLoanType] = useState<"lent" | "borrowed">("lent");
  const [selectedPersonKey, setSelectedPersonKey] = useState("");
  const [manualNameInput, setManualNameInput] = useState("");
  const [principalInput, setPrincipalInput] = useState("");
  const [loanDate, setLoanDate] = useState("");
  const [loanNote, setLoanNote] = useState("");

  // Repayment modal state
  const [repayLoan, setRepayLoan] = useState<LoanRecord | null>(null);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayDate, setRepayDate] = useState("");

  useEffect(() => {
    const today = format(new Date(), "yyyy-MM-dd");
    setLoanDate(today);
    setRepayDate(today);
  }, []);
  const [repayNote, setRepayNote] = useState("");

  // Details / History modal state
  const [detailLoanId, setDetailLoanId] = useState<string | null>(null);
  const detailLoan = useMemo(
    () => loans.find((l) => l.id === detailLoanId) ?? null,
    [loans, detailLoanId]
  );

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<LoanRecord | null>(null);

  const contactOptions = useMemo(() => {
    const activeManual = manualContacts
      .filter((c) => !c.archivedAt)
      .map((c) => ({
        key: `contact:${c.id}`,
        name: c.name,
        kind: "manual" as const,
        contactId: c.id,
        linkedUserId: null as string | null,
      }));
    const regFriends = friends.map((f) => ({
      key: `user:${f.id}`,
      name: `${f.displayName} (@${f.username})`,
      plainName: f.displayName,
      kind: "registered" as const,
      contactId: null as string | null,
      linkedUserId: f.id,
    }));
    return [...activeManual, ...regFriends];
  }, [friends, manualContacts]);

  const metrics = useMemo(() => {
    let lentPrincipal = 0;
    let lentRepaid = 0;
    let borrowedPrincipal = 0;
    let borrowedRepaid = 0;
    let openCount = 0;

    for (const loan of loans) {
      const repaid = loanPaidAmount(loan);
      if (loan.type === "lent") {
        lentPrincipal += loan.principalAmount;
        lentRepaid += repaid;
      } else {
        borrowedPrincipal += loan.principalAmount;
        borrowedRepaid += repaid;
      }
      if (loan.status !== "settled") openCount += 1;
    }

    const lentRemaining = Math.max(0, lentPrincipal - lentRepaid);
    const borrowedRemaining = Math.max(0, borrowedPrincipal - borrowedRepaid);
    const netCashOut = lentPrincipal - borrowedPrincipal;
    const netRepaymentIn = lentRepaid - borrowedRepaid;

    return {
      lentPrincipal,
      lentRepaid,
      lentRemaining,
      borrowedPrincipal,
      borrowedRepaid,
      borrowedRemaining,
      netOutstanding: lentRemaining - borrowedRemaining,
      openCount,
      cashOutflow: lentPrincipal + borrowedRepaid,
      cashInflow: borrowedPrincipal + lentRepaid,
      netCashMovement: borrowedPrincipal + lentRepaid - (lentPrincipal + borrowedRepaid),
      netCashOut,
      netRepaymentIn,
    };
  }, [loans]);

  const filteredLoans = useMemo(() => {
    if (filter === "all") return loans;
    return loans.filter((l) => l.type === filter);
  }, [loans, filter]);

  const openAddModal = (defaultType: "lent" | "borrowed" = "lent") => {
    setEditingLoan(null);
    setLoanType(defaultType);
    setSelectedPersonKey(contactOptions[0]?.key ?? "__new__");
    setManualNameInput("");
    setPrincipalInput("");
    setLoanDate(format(new Date(), "yyyy-MM-dd"));
    setLoanNote("");
    setLoanModalOpen(true);
  };

  const openEditModal = (loan: LoanRecord) => {
    setEditingLoan(loan);
    setLoanType(loan.type);
    const matchKey = loan.contactId
      ? `contact:${loan.contactId}`
      : loan.linkedUserId
        ? `user:${loan.linkedUserId}`
        : "__new__";
    setSelectedPersonKey(matchKey);
    setManualNameInput(loan.contactName);
    setPrincipalInput(String(loan.principalAmount));
    setLoanDate(loan.loanDate);
    setLoanNote(loan.note ?? "");
    setLoanModalOpen(true);
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(principalInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid loan amount greater than ₹0.");
      return;
    }

    if (editingLoan) {
      const alreadyRepaid = loanPaidAmount(editingLoan);
      if (amount < alreadyRepaid) {
        toast.error(
          `Principal cannot be less than already repaid amount (${formatINR(alreadyRepaid, true)}).`
        );
        return;
      }
      const nextName =
        manualNameInput.trim() || editingLoan.contactName;
      const ok = await updateLoan(editingLoan.id, {
        contactName: nextName,
        principalAmount: amount,
        loanDate,
        note: loanNote,
      });
      if (ok) {
        toast.success("Loan updated");
        setLoanModalOpen(false);
      }
      return;
    }

    let contactId: string | null = null;
    let linkedUserId: string | null = null;
    let contactName = "";

    if (selectedPersonKey === "__new__") {
      const cleanName = manualNameInput.trim();
      if (!cleanName) {
        toast.error("Enter a person name or select an existing contact.");
        return;
      }
      const created = await addManualContact(cleanName);
      if (!created) return;
      contactId = created.id;
      contactName = created.name;
    } else {
      const found = contactOptions.find((o) => o.key === selectedPersonKey);
      if (!found) {
        toast.error("Select a contact.");
        return;
      }
      contactId = found.contactId;
      linkedUserId = found.linkedUserId;
      contactName = "plainName" in found ? (found.plainName as string) : found.name;
    }

    const ok = await createLoan({
      contactId,
      linkedUserId,
      contactName,
      type: loanType,
      principalAmount: amount,
      loanDate,
      note: loanNote,
    });

    if (ok) {
      toast.success(
        loanType === "lent"
          ? `Recorded ${formatINR(amount)} lent to ${contactName}`
          : `Recorded ${formatINR(amount)} borrowed from ${contactName}`
      );
      setLoanModalOpen(false);
    }
  };

  const openRepayModal = (loan: LoanRecord) => {
    const remaining = loanRemainingAmount(loan);
    setRepayLoan(loan);
    setRepayAmount(remaining > 0 ? String(remaining) : "");
    setRepayDate(format(new Date(), "yyyy-MM-dd"));
    setRepayNote("");
  };

  const handleRecordRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayLoan) return;
    const amt = Number(repayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid repayment amount.");
      return;
    }
    const remaining = loanRemainingAmount(repayLoan);
    if (amt > remaining + 0.001) {
      toast.error(
        `Amount cannot exceed remaining balance (${formatINR(remaining, true)}).`
      );
      return;
    }

    const ok = await recordLoanRepayment(
      repayLoan.id,
      amt,
      repayDate,
      repayNote
    );
    if (ok) {
      const settledNow = amt >= remaining - 0.001;
      toast.success(
        settledNow
          ? `Loan with ${repayLoan.contactName} is now settled!`
          : `Recorded ${formatINR(amt, true)} repayment`
      );
      setRepayLoan(null);
    }
  };

  return (
    <AppShell
      title="Loans"
      subtitle="Track money lent & borrowed separately from earned income and expenses"
    >
      <div className="space-y-5">
        {/* Accounting separation note */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/20 bg-accent-soft/70 px-4 py-2.5 text-xs text-foreground">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-accent" />
            <span>
              Loans and repayments are tracked{" "}
              <strong>separately from your income &amp; expenses</strong> so
              monthly savings and analytics stay accurate.
            </span>
          </div>
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-accent shadow-xs tabular-nums">
            {metrics.openCount} active
          </span>
        </div>

        {/* Summary KPI Cards */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="mev-card mev-card-interactive rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">Money Lent Total</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-foreground tabular-nums">
              {formatINR(metrics.lentPrincipal)}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
              Receivable: {formatINR(metrics.lentRemaining)}
            </p>
          </div>

          <div className="mev-card mev-card-interactive rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">
                Money Borrowed Total
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-foreground tabular-nums">
              {formatINR(metrics.borrowedPrincipal)}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 tabular-nums">
              Payable: {formatINR(metrics.borrowedRemaining)}
            </p>
          </div>

          <div className="mev-card mev-card-interactive rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">Net Outstanding</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-400">
                <HandCoins className="h-4 w-4" />
              </span>
            </div>
            <p
              className={cn(
                "mt-1.5 text-2xl font-extrabold tabular-nums",
                metrics.netOutstanding >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-500"
              )}
            >
              {metrics.netOutstanding >= 0 ? "+" : "-"}
              {formatINR(Math.abs(metrics.netOutstanding))}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {metrics.netOutstanding >= 0
                ? "Net owed to you"
                : "Net you owe"}
            </p>
          </div>

          <div className="mev-card mev-card-interactive rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">
                Loan Cash Movement
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-foreground tabular-nums">
              {metrics.netCashMovement >= 0 ? "+" : "-"}
              {formatINR(Math.abs(metrics.netCashMovement))}
            </p>
            <p className="mt-0.5 text-[11px] text-muted tabular-nums">
              In {formatINR(metrics.cashInflow)} • Out{" "}
              {formatINR(metrics.cashOutflow)}
            </p>
          </div>
        </section>

        {/* Filter Tabs + Add Loan CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-border bg-surface p-1 shadow-xs">
            {(
              [
                ["all", `All (${loans.length})`],
                [
                  "lent",
                  `Money Lent (${loans.filter((l) => l.type === "lent").length})`,
                ],
                [
                  "borrowed",
                  `Money Borrowed (${loans.filter((l) => l.type === "borrowed").length})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-xl px-3.5 py-2 text-xs font-bold transition",
                  filter === key
                    ? "bg-accent text-white shadow-xs"
                    : "text-muted hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openAddModal("lent")}
              className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold sm:text-sm"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Add Loan
            </button>
          </div>
        </div>

        {/* Loan Cards List */}
        {filteredLoans.length === 0 ? (
          <div className="mev-card rounded-3xl p-12 text-center space-y-3">
            <HandCoins className="mx-auto h-9 w-9 text-muted" />
            <p className="text-base font-bold text-foreground">
              No loans recorded here yet
            </p>
            <p className="mx-auto max-w-sm text-xs text-muted">
              Record money you lent to or borrowed from any registered friend or
              private manual contact. Partial repayments update automatically.
            </p>
            <button
              type="button"
              onClick={() => openAddModal(filter === "borrowed" ? "borrowed" : "lent")}
              className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-bold"
            >
              <Plus className="h-4 w-4" />
              Record First Loan
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {filteredLoans.map((loan) => {
              const repaid = loanPaidAmount(loan);
              const remaining = loanRemainingAmount(loan);
              const pct =
                loan.principalAmount > 0
                  ? Math.min(
                      100,
                      Math.round((repaid / loan.principalAmount) * 100)
                    )
                  : 0;
              const isLent = loan.type === "lent";
              const isSettled = loan.status === "settled";

              return (
                <article
                  key={loan.id}
                  className="mev-card mev-card-interactive animate-fade-up flex flex-col justify-between gap-4 rounded-2xl p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={cn(
                            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-extrabold",
                            isLent
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          )}
                        >
                          {loan.contactName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-base font-bold text-foreground">
                              {loan.contactName}
                            </h3>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                                isLent
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              )}
                            >
                              {isLent ? "Lent" : "Borrowed"}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                isSettled
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : loan.status === "partially_repaid"
                                    ? "bg-blue-500/15 text-blue-600 dark:text-blue-300"
                                    : "bg-surface-muted text-muted"
                              )}
                            >
                              {isSettled && (
                                <CheckCircle2 className="h-3 w-3" />
                              )}
                              {statusLabel(loan.status)}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            {loan.loanDate}
                            {loan.note ? ` • ${loan.note}` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(loan)}
                          aria-label={`Edit loan with ${loan.contactName}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(loan)}
                          aria-label={`Delete loan with ${loan.contactName}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Amounts Grid */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-muted/70 p-3 text-xs">
                      <div>
                        <p className="text-[11px] text-muted">Original</p>
                        <p className="mt-0.5 font-extrabold text-foreground tabular-nums">
                          {formatINR(loan.principalAmount, true)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted">Repaid</p>
                        <p className="mt-0.5 font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {formatINR(repaid, true)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted">Remaining</p>
                        <p
                          className={cn(
                            "mt-0.5 font-extrabold tabular-nums",
                            remaining === 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : isLent
                                ? "text-foreground"
                                : "text-rose-500"
                          )}
                        >
                          {formatINR(remaining, true)}
                        </p>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-muted tabular-nums">
                        <span>
                          {loan.repayments.length}{" "}
                          {loan.repayments.length === 1
                            ? "repayment"
                            : "repayments"}
                        </span>
                        <span>{pct}% repaid</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-500",
                            isLent ? "bg-emerald-500" : "bg-amber-500"
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                    <button
                      type="button"
                      onClick={() => setDetailLoanId(loan.id)}
                      className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3.5 text-xs font-semibold text-foreground hover:border-accent/40 hover:bg-accent-soft"
                    >
                      <History className="h-3.5 w-3.5 text-muted" />
                      View Details
                    </button>

                    {!isSettled && (
                      <button
                        type="button"
                        onClick={() => openRepayModal(loan)}
                        className="mev-cta inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Record Repayment
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Loan Modal (NO due date field per spec) */}
      <Dialog.Root open={loanModalOpen} onOpenChange={setLoanModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92vh] overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-bold text-foreground">
                {editingLoan ? "Edit Loan" : "Add Loan"}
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

            <form onSubmit={handleSaveLoan} className="mt-4 space-y-4">
              {/* Loan Type Toggle */}
              {!editingLoan && (
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-surface-muted p-1">
                  <button
                    type="button"
                    onClick={() => setLoanType("lent")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition",
                      loanType === "lent"
                        ? "bg-emerald-500 text-white shadow-sm"
                        : "text-muted hover:text-foreground"
                    )}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    Money Lent
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoanType("borrowed")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition",
                      loanType === "borrowed"
                        ? "bg-amber-500 text-white shadow-sm"
                        : "text-muted hover:text-foreground"
                    )}
                  >
                    <ArrowDownLeft className="h-4 w-4" />
                    Money Borrowed
                  </button>
                </div>
              )}

              {/* Contact selection */}
              {editingLoan ? (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    Contact Name
                  </label>
                  <input
                    type="text"
                    required
                    value={manualNameInput}
                    onChange={(e) => setManualNameInput(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-medium outline-none focus:border-accent"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-foreground">
                    Person (Friend or Manual Contact)
                  </label>
                  <select
                    value={selectedPersonKey}
                    onChange={(e) => setSelectedPersonKey(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-medium outline-none focus:border-accent"
                  >
                    {contactOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.name}
                      </option>
                    ))}
                    <option value="__new__">+ Add new manual contact</option>
                  </select>

                  {selectedPersonKey === "__new__" && (
                    <div className="relative">
                      <UserPlus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                      <input
                        type="text"
                        required
                        value={manualNameInput}
                        onChange={(e) => setManualNameInput(e.target.value)}
                        placeholder="Enter contact name (e.g., Ravi)"
                        className="h-10 w-full rounded-xl border border-border bg-surface-muted pl-9 pr-3 text-sm outline-none focus:border-accent"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    inputMode="decimal"
                    value={principalInput}
                    onChange={(e) => setPrincipalInput(e.target.value)}
                    placeholder="2000"
                    className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-bold outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={loanDate}
                    onChange={(e) => setLoanDate(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={loanNote}
                  onChange={(e) => setLoanNote(e.target.value)}
                  placeholder="e.g., Emergency help, bike repair advance"
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm outline-none focus:border-accent"
                />
              </div>

              <p className="text-[11px] text-muted">
                This entry updates your Loans cash movement separately and will{" "}
                not distort income or consumption spending analytics.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLoanModalOpen(false)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="mev-cta h-10 rounded-xl px-5 text-xs font-bold"
                >
                  {editingLoan ? "Update Loan" : "Save Loan"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Record Partial Repayment Modal */}
      <Dialog.Root
        open={Boolean(repayLoan)}
        onOpenChange={(open) => {
          if (!open) setRepayLoan(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-foreground">
                Record Repayment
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
            <Dialog.Description className="mt-1 text-xs text-muted">
              {repayLoan?.contactName} (
              {repayLoan?.type === "lent" ? "Money Lent" : "Money Borrowed"}) •
              Remaining{" "}
              <strong className="text-foreground">
                {repayLoan
                  ? formatINR(loanRemainingAmount(repayLoan), true)
                  : ""}
              </strong>
            </Dialog.Description>

            <form onSubmit={handleRecordRepayment} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Repayment Amount (₹)
                </label>
                <input
                  type="number"
                  min="0.01"
                  max={repayLoan ? loanRemainingAmount(repayLoan) : undefined}
                  step="0.01"
                  required
                  inputMode="decimal"
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-bold outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Payment Date
                </label>
                <input
                  type="date"
                  required
                  value={repayDate}
                  onChange={(e) => setRepayDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={repayNote}
                  onChange={(e) => setRepayNote(e.target.value)}
                  placeholder="e.g., Partial UPI return"
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs outline-none focus:border-accent"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRepayLoan(null)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="mev-cta h-10 rounded-xl px-5 text-xs font-bold"
                >
                  Save Repayment
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Loan Details & Repayment History Modal */}
      <Dialog.Root
        open={Boolean(detailLoan)}
        onOpenChange={(open) => {
          if (!open) setDetailLoanId(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[88vh] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <Dialog.Title className="text-base font-bold text-foreground">
                  {detailLoan?.contactName} — Loan History
                </Dialog.Title>
                <Dialog.Description className="text-xs text-muted">
                  {detailLoan?.type === "lent"
                    ? "Money Lent (Receivable)"
                    : "Money Borrowed (Payable)"}{" "}
                  • {detailLoan?.loanDate}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            {detailLoan && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-muted p-3 text-xs">
                  <div>
                    <p className="text-muted">Principal</p>
                    <p className="font-extrabold text-foreground tabular-nums">
                      {formatINR(detailLoan.principalAmount, true)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Repaid</p>
                    <p className="font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatINR(loanPaidAmount(detailLoan), true)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Remaining</p>
                    <p className="font-extrabold text-foreground tabular-nums">
                      {formatINR(loanRemainingAmount(detailLoan), true)}
                    </p>
                  </div>
                </div>

                {detailLoan.note && (
                  <p className="text-xs text-muted">
                    <strong className="text-foreground">Note:</strong>{" "}
                    {detailLoan.note}
                  </p>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">
                    Repayment Timeline ({detailLoan.repayments.length})
                  </p>
                  {detailLoan.repayments.length === 0 ? (
                    <p className="rounded-xl border border-border bg-surface-muted/40 p-4 text-center text-xs text-muted">
                      No repayments recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detailLoan.repayments.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-bold text-foreground">
                              {rep.paymentDate}
                            </p>
                            {rep.note && (
                              <p className="text-[11px] text-muted">
                                {rep.note}
                              </p>
                            )}
                          </div>
                          <span className="font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {formatINR(rep.amount, true)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {detailLoan.status !== "settled" && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailLoanId(null);
                      openRepayModal(detailLoan);
                    }}
                    className="mev-cta flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-xs font-bold"
                  >
                    <Wallet className="h-4 w-4" />
                    Record Repayment
                  </button>
                )}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete Confirmation */}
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
              Delete loan record?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-xs text-muted">
              Remove the {deleteTarget?.type} loan of{" "}
              <strong className="text-foreground">
                {deleteTarget
                  ? formatINR(deleteTarget.principalAmount, true)
                  : ""}
              </strong>{" "}
              with{" "}
              <strong className="text-foreground">
                {deleteTarget?.contactName}
              </strong>{" "}
              and its repayment history?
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
                  const ok = await deleteLoan(deleteTarget.id);
                  if (ok) toast.success("Loan deleted");
                  setDeleteTarget(null);
                }}
                className="h-10 rounded-xl bg-rose-500 px-4 text-xs font-bold text-white hover:bg-rose-600"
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

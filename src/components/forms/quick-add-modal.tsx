"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  Repeat,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { CategoryManager } from "@/components/settings/category-manager";
import { CategoryFormDialog } from "@/components/settings/category-form-dialog";
import { PAYMENT_METHODS } from "@/lib/data/demo-data";
import {
  hasCustomExpenseOrderPreference,
  partitionExpenseCategories,
} from "@/lib/constants/quick-add-categories";
import {
  transactionFormSchema,
  type TransactionFormValues,
} from "@/lib/validation/transaction";
import { CategoryIcon } from "@/components/ui/category-icon";
import { cn } from "@/lib/utils";
import {
  getSubmissionIdentity,
  type SubmissionIdentity,
} from "@/lib/data/submission-identity";
import type {
  CategoryMeta,
  RecurrenceFrequency,
  TransactionType,
} from "@/types/finance";

export function QuickAddModal() {
  const {
    quickAdd,
    closeQuickAdd,
    saveTransaction,
    activeMonthKey,
    categories: allCategories,
    mode,
  } = useDashboardState();
  const isEdit = Boolean(quickAdd.editingTransaction);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [customOrderRevision, setCustomOrderRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const submissionRef = useRef<SubmissionIdentity | null>(null);

  const defaultDate = `${activeMonthKey}-25`;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      type: "expense",
      amount: "",
      categoryId: "food",
      date: defaultDate,
      paymentMethod: "UPI",
      description: "",
      isRecurring: false,
      recurrenceFrequency: "monthly",
      isShared: false,
    },
  });

  const selectedType = watch("type");
  const selectedCategoryId = watch("categoryId");
  const isRecurring = watch("isRecurring");
  const isShared = watch("isShared");
  const isSavings = selectedType === "savings";

  useEffect(() => {
    if (!quickAdd.open) {
      setManageCategoriesOpen(false);
      setNewCategoryOpen(false);
      setShowAllCategories(false);
      return;
    }
    setShowAllCategories(false);

    if (quickAdd.editingTransaction) {
      const tx = quickAdd.editingTransaction;
      reset({
        type: tx.type,
        amount: String(tx.amount),
        categoryId: tx.type === "savings" ? "savings" : tx.categoryId,
        subcategory: tx.subcategory ?? "",
        date: tx.date,
        paymentMethod: tx.paymentMethod,
        description: tx.description ?? "",
        isRecurring: Boolean(tx.isRecurring),
        recurrenceFrequency: tx.recurrenceFrequency ?? "monthly",
        isShared: Boolean(tx.isShared),
      });
    } else {
      const defaultType = quickAdd.defaultType;
      const firstForType =
        defaultType === "savings"
          ? "savings"
          : (allCategories.find((c) => c.type === defaultType)?.id ?? "");
      reset({
        type: defaultType,
        amount: "",
        categoryId: firstForType,
        subcategory: "",
        date: `${activeMonthKey}-25`.replace(
          /-\d\d$/,
          `-${String(Math.min(28, new Date().getDate())).padStart(2, "0")}`
        ),
        paymentMethod: "UPI",
        description: "",
        isRecurring: false,
        recurrenceFrequency: "monthly",
        isShared: false,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickAdd, activeMonthKey, reset]);

  const categories = useMemo(
    () => allCategories.filter((c) => c.type === selectedType),
    [allCategories, selectedType]
  );

  const hasSavedCustomExpenseOrder = useMemo(
    () => {
      void customOrderRevision;
      return hasCustomExpenseOrderPreference();
    },
    [customOrderRevision]
  );

  const expensePartition = useMemo(
    () =>
      selectedType === "expense"
        ? partitionExpenseCategories(
            categories,
            selectedCategoryId,
            hasSavedCustomExpenseOrder
          )
        : null,
    [categories, selectedCategoryId, selectedType, hasSavedCustomExpenseOrder]
  );

  const visibleCategories =
    selectedType === "expense" && expensePartition
      ? showAllCategories
        ? expensePartition.ordered
        : expensePartition.visibleWhenCollapsed
      : categories;

  const hiddenCategoryCount =
    selectedType === "expense" && expensePartition
      ? Math.max(
          0,
          expensePartition.ordered.length -
            expensePartition.visibleWhenCollapsed.length
        )
      : 0;

  const canToggleCategories =
    selectedType === "expense" &&
    expensePartition !== null &&
    expensePartition.remaining.length > 0;

  const handleCategoryCreated = (created: CategoryMeta) => {
    if (created.type === "expense" || created.type === "income") {
      if (created.type !== selectedType) {
        setValue("type", created.type);
        if (created.type === "income") setValue("isShared", false);
      }
      setValue("categoryId", created.id, {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
  };

  const handleCategoryDeleted = (deletedId: string) => {
    if (selectedCategoryId === deletedId) {
      const nextFallback = allCategories.find(
        (c) => c.type === selectedType && c.id !== deletedId
      );
      setValue("categoryId", nextFallback?.id ?? "", {
        shouldValidate: true,
      });
    }
  };

  const handleTypeSwitch = (nextType: TransactionType) => {
    setValue("type", nextType);
    setShowAllCategories(false);
    if (nextType === "savings") {
      setValue("categoryId", "savings");
      setValue("isShared", false);
    } else if (nextType === "expense") {
      const expenseList = allCategories.filter((c) => c.type === "expense");
      const firstExpense = partitionExpenseCategories(
        expenseList,
        "",
        hasSavedCustomExpenseOrder
      ).primary[0];
      setValue("categoryId", firstExpense?.id ?? "");
    } else {
      const firstCat = allCategories.find((c) => c.type === nextType);
      setValue("categoryId", firstCat?.id ?? "");
      if (nextType === "income") setValue("isShared", false);
    }
  };

  const onSubmit = async (values: TransactionFormValues) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
    const savingEntry = values.type === "savings";
    const cat = savingEntry
      ? undefined
      : (allCategories.find((c) => c.id === values.categoryId) ?? categories[0]);

    const submission = getSubmissionIdentity(
      submissionRef,
      JSON.stringify(values)
    );
    const ok = await saveTransaction(
      {
        id: quickAdd.editingTransaction?.id ?? submission.id,
        type: values.type,
        amount: Number(values.amount),
        categoryId: savingEntry ? "savings" : (cat?.id ?? ""),
        categoryName: savingEntry ? "Savings" : (cat?.name ?? "Others"),
        categoryIcon: savingEntry ? "piggy-bank" : (cat?.icon ?? "receipt"),
        categoryColor: savingEntry ? "#7c63f5" : (cat?.color ?? "#64748b"),
        subcategory: savingEntry ? undefined : values.subcategory || undefined,
        description: values.description.trim(),
        date: values.date,
        paymentMethod: values.paymentMethod,
        status:
          values.type === "income"
            ? "Received"
            : savingEntry
              ? "Saved"
              : "Completed",
        isRecurring: values.isRecurring,
        recurrenceFrequency: values.isRecurring
          ? ((values.recurrenceFrequency ?? "monthly") as RecurrenceFrequency)
          : undefined,
        isShared: values.type === "expense" ? values.isShared : false,
        // Preserve any previously uploaded receipt when editing an existing entry
        receiptName: isEdit
          ? quickAdd.editingTransaction?.receiptName
          : undefined,
      },
      isEdit
    );
    if (!ok) return;

    submissionRef.current = null;
    const label =
      values.type === "income"
        ? "Income"
        : savingEntry
          ? "Savings"
          : "Expense";
    toast.success(
      isEdit
        ? mode === "cloud"
          ? `${label} updated & saved to Supabase`
          : `${label} updated in preview`
        : mode === "cloud"
          ? `${label} saved to Supabase`
          : `${label} added to preview`
    );
    closeQuickAdd();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? `Could not save entry: ${error.message}`
          : "Could not save entry. Please retry."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <>
    <Dialog.Root
      open={quickAdd.open}
      onOpenChange={(open) => {
        if (!open) closeQuickAdd();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92vh] overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6">
          {/* Mobile grab handle */}
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border sm:hidden" />

          <div className="flex items-center justify-between gap-3">
            <div>
              <Dialog.Title className="text-lg font-bold text-foreground">
                {isEdit ? "Edit Entry" : "New Entry"}
              </Dialog.Title>
              <Dialog.Description className="text-xs text-muted">
                {mode === "cloud"
                  ? "Saves directly to your Supabase database and updates all totals."
                  : "Preview mode — updates dashboard totals live across this session."}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-muted transition hover:bg-border/70 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
            {/* Expense / Income / Savings Toggle */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-surface-muted p-1.5">
              <button
                type="button"
                onClick={() => handleTypeSwitch("expense")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition sm:text-sm",
                  selectedType === "expense"
                    ? "bg-[#f25f62] text-white shadow-sm"
                    : "text-muted hover:text-foreground"
                )}
              >
                <ArrowUpRight className="h-4 w-4 shrink-0" />
                Expense
              </button>
              <button
                type="button"
                onClick={() => handleTypeSwitch("income")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition sm:text-sm",
                  selectedType === "income"
                    ? "bg-[#10b981] text-white shadow-sm"
                    : "text-muted hover:text-foreground"
                )}
              >
                <ArrowDownLeft className="h-4 w-4 shrink-0" />
                Income
              </button>
              <button
                type="button"
                onClick={() => handleTypeSwitch("savings")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition sm:text-sm",
                  selectedType === "savings"
                    ? "bg-[#7c63f5] text-white shadow-sm"
                    : "text-muted hover:text-foreground"
                )}
              >
                <PiggyBank className="h-4 w-4 shrink-0" />
                Savings
              </button>
            </div>

            {isSavings && (
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 px-3.5 py-2.5 text-xs text-foreground">
                <strong className="font-semibold text-violet-600 dark:text-violet-300">
                  Savings Entry:
                </strong>{" "}
                Tracks money you explicitly set aside. It is{" "}
                <strong>not counted as an expense</strong> and stays separate
                from your calculated Income − Expenses balance.
              </div>
            )}

            {/* Amount */}
            <div>
              <label
                htmlFor="quick-add-amount"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                Amount (₹)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-muted">
                  ₹
                </span>
                <input
                  id="quick-add-amount"
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0"
                  {...register("amount")}
                  className="h-12 w-full rounded-xl border border-border bg-surface-muted pl-10 pr-4 text-lg font-bold text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
                />
              </div>
              {errors.amount && (
                <p className="mt-1 text-xs font-medium text-rose-500">
                  {errors.amount.message}
                </p>
              )}
            </div>

            {/* Category compact chips (hidden for Savings) */}
            {!isSavings && (
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {selectedType === "income" ? "Income Source" : "Category"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setManageCategoriesOpen(true)}
                    className="mev-btn inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {visibleCategories.map((cat) => {
                    const active = cat.id === selectedCategoryId;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() =>
                          setValue("categoryId", cat.id, {
                            shouldValidate: true,
                            shouldDirty: true,
                          })
                        }
                        aria-pressed={active}
                        className={cn(
                          "mev-pressable flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left",
                          active
                            ? "border-accent bg-accent-soft text-foreground shadow-xs ring-1 ring-accent/30"
                            : "border-border bg-surface-muted/60 text-foreground/90 hover:border-accent/40 hover:bg-surface-muted"
                        )}
                      >
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: cat.color }}
                        >
                          <CategoryIcon
                            name={cat.icon}
                            className="h-3.5 w-3.5"
                          />
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-semibold leading-tight line-clamp-2">
                          {cat.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex flex-col gap-2">
                  {canToggleCategories && (
                    <button
                      type="button"
                      onClick={() => setShowAllCategories((prev) => !prev)}
                      aria-expanded={showAllCategories}
                      className="mev-pressable flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-muted/80 px-3 py-2 text-xs font-semibold text-foreground hover:border-accent/40 hover:bg-accent-soft/60 hover:text-accent"
                    >
                      {showAllCategories ? (
                        <>
                          <ChevronUp className="h-4 w-4 shrink-0" />
                          <span>Show Less</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-4 w-4 shrink-0" />
                          <span>
                            More Categories
                            {hiddenCategoryCount > 0
                              ? ` (${hiddenCategoryCount})`
                              : ""}
                          </span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setNewCategoryOpen(true)}
                    className="mev-pressable flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-accent/45 bg-accent-soft/45 px-3 py-2 text-xs font-bold text-accent hover:border-accent hover:bg-accent-soft"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    New Category
                  </button>
                </div>
                {errors.categoryId && (
                  <p className="mt-1 text-xs font-medium text-rose-500">
                    {errors.categoryId.message}
                  </p>
                )}
              </div>
            )}

            {/* Date + Payment Method */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quick-add-date"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Date
                </label>
                <input
                  id="quick-add-date"
                  type="date"
                  {...register("date")}
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-medium text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
                />
              </div>
              <div>
                <label
                  htmlFor="quick-add-method"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Payment Method
                </label>
                <select
                  id="quick-add-method"
                  {...register("paymentMethod")}
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-medium text-foreground outline-none transition focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Description / Note (Optional) */}
            <div>
              <label
                htmlFor="quick-add-desc"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                Description / Note (Optional)
              </label>
              <input
                id="quick-add-desc"
                type="text"
                maxLength={120}
                placeholder={
                  selectedType === "income"
                    ? "e.g., Monthly Salary Credit"
                    : isSavings
                      ? "e.g., Emergency fund, RD, FD transfer"
                      : "e.g., Supermarket Groceries"
                }
                {...register("description")}
                className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none transition placeholder:text-muted/70 focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
              />
              {errors.description && (
                <p className="mt-1 text-xs font-medium text-rose-500">
                  {errors.description.message}
                </p>
              )}
            </div>

            {/* Entry Toggles */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setValue("isRecurring", !isRecurring)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  isRecurring
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border bg-surface-muted text-muted hover:text-foreground"
                )}
              >
                <Repeat className="h-3.5 w-3.5" />
                Recurring
              </button>

              {selectedType === "expense" && (
                <button
                  type="button"
                  onClick={() => setValue("isShared", !isShared)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                    isShared
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface-muted text-muted hover:text-foreground"
                  )}
                >
                  <Users className="h-3.5 w-3.5" />
                  Shared Expense
                </button>
              )}
            </div>

            {isRecurring && (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted p-2.5 text-xs">
                <span className="font-semibold text-foreground">Repeat:</span>
                {(["daily", "weekly", "monthly"] as const).map((freq) => {
                  const active = watch("recurrenceFrequency") === freq;
                  return (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setValue("recurrenceFrequency", freq)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 capitalize font-semibold transition",
                        active
                          ? "bg-accent text-white"
                          : "bg-surface text-muted hover:text-foreground"
                      )}
                    >
                      {freq}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={closeQuickAdd}
                className="mev-btn h-11 rounded-xl border border-border px-4 text-sm font-semibold text-muted hover:bg-surface-muted hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || saving}
                className="mev-cta h-11 flex-1 rounded-xl px-6 text-sm font-bold sm:flex-none disabled:opacity-60"
              >
                {saving || isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                    Saving…
                  </>
                ) : isEdit ? (
                  "Update Entry"
                ) : (
                  "Save Entry"
                )}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>

    {/* Direct "+ New Category" dialog rendered outside New Entry <Dialog> and <form> */}
    <CategoryFormDialog
      open={newCategoryOpen}
      onOpenChange={setNewCategoryOpen}
      editing={null}
      defaultType={selectedType === "income" ? "income" : "expense"}
      zIndexClass="z-[70]"
      onSaved={(cat, isEdit) => {
        if (!isEdit) handleCategoryCreated(cat);
      }}
    />

    {/* Manage / Edit Categories modal reusing CategoryManager */}
    <Dialog.Root
      open={manageCategoriesOpen}
      onOpenChange={setManageCategoriesOpen}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/55 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-[60] max-h-[90vh] overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[94vw] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6">
          {/* Mobile grab handle */}
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border sm:hidden" />

          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <Dialog.Title className="text-lg font-bold text-foreground">
                Manage Categories
              </Dialog.Title>
              <Dialog.Description className="text-xs text-muted">
                Your unfinished entry fields stay preserved.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close category manager"
                className="mev-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <CategoryManager
            compact
            defaultEditingOrder
            initialType={selectedType === "income" ? "income" : "expense"}
            zIndexClass="z-[70]"
            onCategoryCreated={handleCategoryCreated}
            onCategoryDeleted={handleCategoryDeleted}
            onOrderSaved={() => {
              setCustomOrderRevision((n) => n + 1);
              setManageCategoriesOpen(false);
            }}
            onOrderCancelled={() => setManageCategoriesOpen(false)}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    </>
  );
}

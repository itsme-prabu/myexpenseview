"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { format, subMonths } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_CATEGORIES,
  DEMO_MONTH_DATASETS,
} from "@/lib/data/demo-data";
import {
  buildDailySpendingTrend,
  buildMonthlyComparison,
  getNextOccurrenceDate,
} from "@/lib/calculations/dashboard";
import { validateReceiptFile } from "@/lib/validation/transaction";
import { createRecordId } from "@/lib/data/submission-identity";
import type {
  BudgetItem,
  CategoryMeta,
  DashboardMonthDataset,
  PaymentMethod,
  RecurrenceFrequency,
  RecurringRuleRecord,
  TransactionRecord,
  TransactionType,
} from "@/types/finance";

interface QuickAddState {
  open: boolean;
  defaultType: TransactionType;
  editingTransaction: TransactionRecord | null;
}

export interface SaveBudgetInput {
  id?: string;
  idempotencyKey?: string;
  categoryId: string;
  categoryName: string;
  limitAmount: number;
  warningThreshold: number;
  month: number;
  year: number;
}

interface DashboardStateContextValue {
  mode: "cloud" | "demo";
  loadingData: boolean;
  months: { monthKey: string; label: string }[];
  activeMonthKey: string;
  setActiveMonthKey: (key: string) => void;
  categories: CategoryMeta[];
  allTransactions: TransactionRecord[];
  allBudgets: BudgetItem[];
  activeDataset: DashboardMonthDataset;
  budgetsForMonth: BudgetItem[];
  overallBudgetLimit: number;
  recurringRules: RecurringRuleRecord[];
  quickAdd: QuickAddState;
  openQuickAdd: (type?: TransactionType) => void;
  openEditTransaction: (tx: TransactionRecord) => void;
  closeQuickAdd: () => void;
  saveTransaction: (
    tx: TransactionRecord,
    isEdit: boolean,
    receiptFile?: File | null
  ) => Promise<boolean>;
  deleteTransaction: (id: string) => Promise<void>;
  addCategory: (
    cat: Omit<CategoryMeta, "id"> & { idempotencyKey?: string }
  ) => Promise<CategoryMeta | null>;
  updateCategory: (cat: CategoryMeta) => Promise<boolean>;
  deleteCategory: (id: string, reassignToId?: string) => Promise<boolean>;
  reorderCategories: (
    type: TransactionType,
    orderedIds: string[]
  ) => Promise<boolean>;
  saveBudget: (input: SaveBudgetInput) => Promise<boolean>;
  deleteBudget: (id: string) => Promise<boolean>;
  saveOverallBudget: (
    limitAmount: number,
    idempotencyKey?: string
  ) => Promise<boolean>;
  toggleRecurringRule: (id: string, active: boolean) => Promise<void>;
  deleteRecurringRule: (id: string) => Promise<void>;
  refreshData: () => Promise<void>;
}

const DashboardStateContext = createContext<DashboardStateContextValue | null>(
  null
);

const INITIAL_DEMO_TRANSACTIONS: TransactionRecord[] =
  DEMO_MONTH_DATASETS.flatMap((d) => d.transactions);

const INITIAL_DEMO_BUDGETS: BudgetItem[] = DEMO_MONTH_DATASETS.flatMap(
  (d) => d.budgets
);

const INITIAL_DEMO_OVERALL: Record<string, number> = Object.fromEntries(
  DEMO_MONTH_DATASETS.map((d) => [d.monthKey, d.overallBudgetLimit])
);

const INITIAL_DEMO_RECURRING: RecurringRuleRecord[] = [
  {
    id: "rec-demo-1",
    frequency: "monthly",
    nextDate: "2024-11-01",
    lastGeneratedDate: "2024-10-01",
    active: true,
    template: {
      type: "income",
      amount: 45000,
      categoryId: "salary",
      categoryName: "Salary",
      description: "Monthly Salary Credit",
      paymentMethod: "Bank Transfer",
    },
  },
  {
    id: "rec-demo-2",
    frequency: "monthly",
    nextDate: "2024-11-15",
    lastGeneratedDate: "2024-10-15",
    active: true,
    template: {
      type: "expense",
      amount: 1199,
      categoryId: "bills",
      categoryName: "Bills",
      description: "Fiber Internet Subscription",
      paymentMethod: "UPI",
    },
  },
];

function buildMonthOptions(isCloud: boolean): { monthKey: string; label: string }[] {
  if (!isCloud) {
    return DEMO_MONTH_DATASETS.map((d) => ({
      monthKey: d.monthKey,
      label: d.label,
    }));
  }
  const now = new Date();
  const list: { monthKey: string; label: string }[] = [];
  for (let i = 0; i < 12; i += 1) {
    const dt = subMonths(now, i);
    list.push({
      monthKey: format(dt, "yyyy-MM"),
      label: format(dt, "MMMM yyyy"),
    });
  }
  return list;
}

function monthKeyToParts(monthKey: string): { year: number; month: number } {
  const [y, m] = monthKey.split("-").map(Number);
  return { year: y || 2024, month: m || 10 };
}

const CATEGORY_TYPE_RANK: Record<TransactionType, number> = {
  expense: 0,
  income: 1,
  savings: 2,
};

function sortCategoriesList(list: CategoryMeta[]): CategoryMeta[] {
  return [...list].sort((a, b) => {
    const rankDiff =
      (CATEGORY_TYPE_RANK[a.type] ?? 9) - (CATEGORY_TYPE_RANK[b.type] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name);
  });
}

export function DashboardStateProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, configured } = useAuth();
  const userId = user?.id ?? null;
  const isCloud = Boolean(configured && userId);
  const mode: "cloud" | "demo" = isCloud ? "cloud" : "demo";

  const [activeMonthKey, setActiveMonthKey] = useState<string>("2024-10");
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const lastLoadedUserIdRef = useRef<string | null>(null);
  const inFlightLoadRef = useRef<Promise<void> | null>(null);

  const [categories, setCategories] =
    useState<CategoryMeta[]>(DEFAULT_CATEGORIES);
  const [allTransactions, setAllTransactions] = useState<TransactionRecord[]>(
    INITIAL_DEMO_TRANSACTIONS
  );
  const [budgets, setBudgets] = useState<BudgetItem[]>(INITIAL_DEMO_BUDGETS);
  const [overallLimits, setOverallLimits] =
    useState<Record<string, number>>(INITIAL_DEMO_OVERALL);
  const [recurringRules, setRecurringRules] = useState<RecurringRuleRecord[]>(
    INITIAL_DEMO_RECURRING
  );

  const [quickAdd, setQuickAdd] = useState<QuickAddState>({
    open: false,
    defaultType: "expense",
    editingTransaction: null,
  });

  // Switch activeMonthKey to current real month when entering cloud mode
  useEffect(() => {
    if (isCloud) {
      setActiveMonthKey(format(new Date(), "yyyy-MM"));
    } else {
      setActiveMonthKey("2024-10");
    }
  }, [isCloud]);

  const loadCloudData = useCallback(async (options?: { force?: boolean }) => {
    if (!userId) return;
    if (!options?.force && lastLoadedUserIdRef.current === userId) {
      return;
    }
    if (inFlightLoadRef.current) {
      return inFlightLoadRef.current;
    }
    const supabase = createClient();
    if (!supabase) return;

    const run = (async () => {
      if (lastLoadedUserIdRef.current !== userId) {
        setLoadingData(true);
      }
      try {
        const [catRes, txRes, budRes, recRes] = await Promise.all([
          supabase
            .from("categories")
            .select("*")
            .eq("user_id", userId)
            .order("sort_order", { ascending: true })
            .order("name", { ascending: true }),
          supabase
            .from("transactions")
            .select("*")
            .eq("user_id", userId)
            .order("transaction_date", { ascending: false }),
          supabase.from("budgets").select("*").eq("user_id", userId),
          supabase
            .from("recurring_rules")
            .select("*")
            .eq("user_id", userId)
            .order("next_date", { ascending: true }),
        ]);
        const failedQuery = [catRes, txRes, budRes, recRes].find(
          (result) => result.error
        );
        if (failedQuery?.error) throw failedQuery.error;

        const loadedCategories: CategoryMeta[] = sortCategoriesList(
          (catRes.data ?? []).map((row, idx) => ({
            id: row.id as string,
            name: row.name as string,
            group: (row.group_name as string) || "Personal",
            icon: (row.icon as string) || "receipt",
            color: (row.color as string) || "#5b6be8",
            type: row.type as TransactionType,
            parentId: (row.parent_id as string | null) ?? null,
            sortOrder:
              typeof row.sort_order === "number"
                ? (row.sort_order as number)
                : idx,
          }))
        );
        const catById = new Map(loadedCategories.map((c) => [c.id, c]));

        setCategories(loadedCategories);

        const loadedTransactions: TransactionRecord[] = (txRes.data ?? []).map(
          (row) => {
            const txType = row.type as TransactionType;
            const isSavings = txType === "savings";
            const cat = row.category_id
              ? catById.get(row.category_id as string)
              : undefined;
            return {
              id: row.id as string,
              type: txType,
              amount: Number(row.amount),
              categoryId: isSavings ? "savings" : (row.category_id as string) || "",
              categoryName: isSavings
                ? "Savings"
                : (cat?.name ?? "Uncategorized"),
              categoryIcon: isSavings
                ? "piggy-bank"
                : (cat?.icon ?? "receipt"),
              categoryColor: isSavings ? "#7c63f5" : (cat?.color ?? "#64748b"),
              subcategory: (row.subcategory as string | undefined) ?? undefined,
              description: ((row.description as string | null) ?? "").trim(),
              date: row.transaction_date as string,
              paymentMethod: row.payment_method as PaymentMethod,
              status:
                txType === "income"
                  ? "Received"
                  : txType === "savings"
                    ? "Saved"
                    : "Completed",
              receiptName: (row.receipt_path as string | undefined) ?? undefined,
            };
          }
        );
        setAllTransactions(loadedTransactions);

        const nextOverall: Record<string, number> = {};
        const nextBudgets: BudgetItem[] = [];
        for (const row of budRes.data ?? []) {
          const key = `${row.year}-${String(row.month).padStart(2, "0")}`;
          if (!row.category_id) {
            nextOverall[key] = Number(row.limit_amount);
          } else {
            const cat = catById.get(row.category_id as string);
            nextBudgets.push({
              id: row.id as string,
              categoryId: row.category_id as string,
              categoryName: cat?.name ?? "Category",
              limitAmount: Number(row.limit_amount),
              spentAmount: 0,
              warningThreshold: Number(row.warning_threshold ?? 80),
              month: Number(row.month),
              year: Number(row.year),
            });
          }
        }
        setOverallLimits(nextOverall);
        setBudgets(nextBudgets);

        const loadedRules: RecurringRuleRecord[] = (recRes.data ?? []).map(
          (row) => {
            const tpl = (row.transaction_template ?? {}) as RecurringRuleRecord["template"];
            return {
              id: row.id as string,
              frequency: row.frequency as RecurrenceFrequency,
              nextDate: row.next_date as string,
              lastGeneratedDate: (row.last_generated_date as string | null) ?? null,
              active: Boolean(row.active),
              template: tpl,
            };
          }
        );
        setRecurringRules(loadedRules);
        lastLoadedUserIdRef.current = userId;
      } catch {
        toast.error("Failed to load your saved data from Supabase.");
      } finally {
        setLoadingData(false);
        inFlightLoadRef.current = null;
      }
    })();

    inFlightLoadRef.current = run;
    return run;
  }, [userId]);

  useEffect(() => {
    if (isCloud && userId) {
      void loadCloudData();
    } else {
      lastLoadedUserIdRef.current = null;
      setCategories(DEFAULT_CATEGORIES);
      setAllTransactions(INITIAL_DEMO_TRANSACTIONS);
      setBudgets(INITIAL_DEMO_BUDGETS);
      setOverallLimits(INITIAL_DEMO_OVERALL);
      setRecurringRules(INITIAL_DEMO_RECURRING);
    }
  }, [isCloud, userId, loadCloudData]);

  const months = useMemo(() => buildMonthOptions(isCloud), [isCloud]);

  const monthTransactions = useMemo(
    () => allTransactions.filter((t) => t.date.startsWith(activeMonthKey)),
    [allTransactions, activeMonthKey]
  );

  const budgetsForMonth = useMemo(() => {
    const { year, month } = monthKeyToParts(activeMonthKey);
    return budgets
      .filter((b) => b.year === year && b.month === month)
      .map((b) => {
        const spentAmount = monthTransactions
          .filter(
            (t) =>
              t.type === "expense" &&
              (t.categoryId === b.categoryId ||
                t.categoryName.toLowerCase() === b.categoryName.toLowerCase())
          )
          .reduce((acc, t) => acc + t.amount, 0);
        return { ...b, spentAmount };
      });
  }, [budgets, activeMonthKey, monthTransactions]);

  const overallBudgetLimit = overallLimits[activeMonthKey] ?? 0;

  const activeDataset = useMemo<DashboardMonthDataset>(() => {
    const demoMonth = DEMO_MONTH_DATASETS.find(
      (d) => d.monthKey === activeMonthKey
    );
    const label =
      months.find((m) => m.monthKey === activeMonthKey)?.label ?? activeMonthKey;

    const monthlyComparison = buildMonthlyComparison(
      allTransactions,
      activeMonthKey,
      6
    );
    const spendingTrend =
      monthTransactions.some((t) => t.type === "expense")
        ? buildDailySpendingTrend(monthTransactions)
        : [];

    return {
      monthKey: activeMonthKey,
      label,
      overallBudgetLimit,
      transactions: monthTransactions,
      budgets: budgetsForMonth,
      monthlyComparison,
      spendingTrend,
      sharedSummary: isCloud
        ? {
            youOwe: 0,
            youAreOwed: 0,
            pendingConfirmations: 0,
            activeBills: 0,
            items: [],
          }
        : (demoMonth?.sharedSummary ?? DEMO_MONTH_DATASETS[0].sharedSummary),
      loanSummary: isCloud
        ? {
            totalLent: 0,
            totalBorrowed: 0,
            lentRepaid: 0,
            borrowedRepaid: 0,
            activeLoans: 0,
            recentLoans: [],
          }
        : (demoMonth?.loanSummary ?? DEMO_MONTH_DATASETS[0].loanSummary),
    };
  }, [
    activeMonthKey,
    months,
    allTransactions,
    monthTransactions,
    budgetsForMonth,
    overallBudgetLimit,
    isCloud,
  ]);

  const openQuickAdd = useCallback((type: TransactionType = "expense") => {
    setQuickAdd({ open: true, defaultType: type, editingTransaction: null });
  }, []);

  const openEditTransaction = useCallback((tx: TransactionRecord) => {
    setQuickAdd({ open: true, defaultType: tx.type, editingTransaction: tx });
  }, []);

  const closeQuickAdd = useCallback(() => {
    setQuickAdd((prev) => ({ ...prev, open: false, editingTransaction: null }));
  }, []);

  const saveTransaction = useCallback(
    async (
      tx: TransactionRecord,
      isEdit: boolean,
      receiptFile?: File | null
    ): Promise<boolean> => {
      if (receiptFile) {
        const validationErr = validateReceiptFile(receiptFile);
        if (validationErr) {
          toast.error(validationErr);
          return false;
        }
      }

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;

        let receiptPath: string | null = tx.receiptName ?? null;
        if (receiptFile) {
          const ext = receiptFile.name.split(".").pop()?.toLowerCase() ?? "jpg";
          const uploadPath = `${user.id}/receipt-${Date.now()}.${ext}`;
          const { error: uploadErr } = await supabase.storage
            .from("receipts")
            .upload(uploadPath, receiptFile, { upsert: true });
          if (uploadErr) {
            toast.error(`Receipt upload failed: ${uploadErr.message}`);
            return false;
          }
          receiptPath = uploadPath;
        }

        const isSavings = tx.type === "savings";
        const payload = {
          id: tx.id,
          user_id: user.id,
          type: tx.type,
          amount: tx.amount,
          category_id: isSavings ? null : tx.categoryId || null,
          subcategory: tx.subcategory || null,
          transaction_date: tx.date,
          payment_method: tx.paymentMethod,
          description: (tx.description ?? "").trim(),
          receipt_path: receiptPath,
        };

        if (isEdit) {
          const { error } = await supabase
            .from("transactions")
            .update(payload)
            .eq("id", tx.id)
            .eq("user_id", user.id);
          if (error) {
            toast.error(error.message);
            return false;
          }
        } else {
          const { error } = await supabase
            .from("transactions")
            .upsert(payload, { onConflict: "id", ignoreDuplicates: true });
          if (error) {
            toast.error(error.message);
            return false;
          }

          if (tx.isRecurring && tx.recurrenceFrequency) {
            const nextDate = getNextOccurrenceDate(
              tx.date,
              tx.recurrenceFrequency
            );
            await supabase.from("recurring_rules").upsert({
              id: tx.id,
              user_id: user.id,
              frequency: tx.recurrenceFrequency,
              next_date: nextDate,
              last_generated_date: tx.date,
              active: true,
              transaction_template: {
                type: tx.type,
                amount: tx.amount,
                categoryId: isSavings ? "savings" : tx.categoryId,
                categoryName: isSavings ? "Savings" : tx.categoryName,
                description: (tx.description ?? "").trim(),
                paymentMethod: tx.paymentMethod,
              },
            }, { onConflict: "id", ignoreDuplicates: true });
          }
        }

        setAllTransactions((prev) =>
          isEdit
            ? prev.map((existing) => (existing.id === tx.id ? tx : existing))
            : prev.some((existing) => existing.id === tx.id)
              ? prev
              : [tx, ...prev]
        );
        void loadCloudData({ force: true });
        return true;
      }

      // Demo mode local mutation
      setAllTransactions((prev) =>
        isEdit ? prev.map((existing) => (existing.id === tx.id ? tx : existing)) : [tx, ...prev]
      );

      if (!isEdit && tx.isRecurring && tx.recurrenceFrequency) {
        const nextDate = getNextOccurrenceDate(tx.date, tx.recurrenceFrequency);
        setRecurringRules((prev) => [
          {
            id: `rec-${Date.now()}`,
            frequency: tx.recurrenceFrequency!,
            nextDate,
            lastGeneratedDate: tx.date,
            active: true,
            template: {
              type: tx.type,
              amount: tx.amount,
              categoryId: tx.type === "savings" ? "savings" : tx.categoryId,
              categoryName: tx.type === "savings" ? "Savings" : tx.categoryName,
              description: (tx.description ?? "").trim(),
              paymentMethod: tx.paymentMethod,
            },
          },
          ...prev,
        ]);
      }
      return true;
    },
    [isCloud, user, loadCloudData]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return;
        const { error } = await supabase
          .from("transactions")
          .delete()
          .eq("id", id)
          .eq("user_id", user.id);
        if (error) {
          toast.error(error.message);
          return;
        }
        setAllTransactions((prev) => prev.filter((t) => t.id !== id));
        return;
      }

      setAllTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [isCloud, user, loadCloudData]
  );

  const addCategory = useCallback(
    async (
      cat: Omit<CategoryMeta, "id"> & { idempotencyKey?: string }
    ): Promise<CategoryMeta | null> => {
      const sameTypeMax = categories
        .filter((c) => c.type === cat.type)
        .reduce((max, c, idx) => Math.max(max, c.sortOrder ?? idx), -1);
      const nextSortOrder = sameTypeMax + 1;
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return null;
        const { data, error } = await supabase
          .from("categories")
          .upsert({
            ...(cat.idempotencyKey ? { id: cat.idempotencyKey } : {}),
            user_id: user.id,
            name: cat.name,
            type: cat.type,
            group_name: cat.group,
            color: cat.color,
            icon: cat.icon,
            parent_id: cat.parentId ?? null,
            sort_order: nextSortOrder,
          }, { onConflict: "id" })
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message ?? "Failed to create category");
          return null;
        }
        const created: CategoryMeta = {
          id: data.id as string,
          name: data.name as string,
          group: data.group_name as string,
          icon: data.icon as string,
          color: data.color as string,
          type: data.type as TransactionType,
          parentId: (data.parent_id as string | null) ?? null,
          sortOrder: nextSortOrder,
        };
        setCategories((prev) => sortCategoriesList([...prev, created]));
        return created;
      }

      const newCat: CategoryMeta = {
        ...cat,
        id: cat.idempotencyKey ?? `cat-${Date.now()}`,
        sortOrder: nextSortOrder,
      };
      setCategories((prev) => sortCategoriesList([...prev, newCat]));
      return newCat;
    },
    [isCloud, user, loadCloudData, categories]
  );

  const updateCategory = useCallback(
    async (cat: CategoryMeta): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("categories")
          .update({
            name: cat.name,
            group_name: cat.group,
            color: cat.color,
            icon: cat.icon,
          })
          .eq("id", cat.id)
          .eq("user_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        setCategories((prev) => prev.map((c) => (c.id === cat.id ? cat : c)));
        setAllTransactions((prev) =>
          prev.map((tx) =>
            tx.categoryId === cat.id
              ? {
                  ...tx,
                  categoryName: cat.name,
                  categoryColor: cat.color,
                  categoryIcon: cat.icon,
                }
              : tx
          )
        );
        return true;
      }

      setCategories((prev) => prev.map((c) => (c.id === cat.id ? cat : c)));
      setAllTransactions((prev) =>
        prev.map((tx) =>
          tx.categoryId === cat.id
            ? {
                ...tx,
                categoryName: cat.name,
                categoryColor: cat.color,
                categoryIcon: cat.icon,
              }
            : tx
        )
      );
      return true;
    },
    [isCloud, user, loadCloudData]
  );

  const deleteCategory = useCallback(
    async (id: string, reassignToId?: string): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        if (reassignToId) {
          await Promise.all([
            supabase
              .from("transactions")
              .update({ category_id: reassignToId })
              .eq("user_id", user.id)
              .eq("category_id", id),
            supabase
              .from("budgets")
              .update({ category_id: reassignToId })
              .eq("user_id", user.id)
              .eq("category_id", id),
          ]);
        }
        const { error } = await supabase
          .from("categories")
          .delete()
          .eq("id", id)
          .eq("user_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudData({ force: true });
        return true;
      }

      if (reassignToId) {
        const target = categories.find((c) => c.id === reassignToId);
        if (target) {
          setAllTransactions((prev) =>
            prev.map((tx) =>
              tx.categoryId === id
                ? {
                    ...tx,
                    categoryId: target.id,
                    categoryName: target.name,
                    categoryColor: target.color,
                    categoryIcon: target.icon,
                  }
                : tx
            )
          );
          setBudgets((prev) =>
            prev.map((b) =>
              b.categoryId === id
                ? { ...b, categoryId: target.id, categoryName: target.name }
                : b
            )
          );
        }
      }
      setCategories((prev) => prev.filter((c) => c.id !== id));
      return true;
    },
    [isCloud, user, loadCloudData, categories]
  );

  const reorderCategories = useCallback(
    async (type: TransactionType, orderedIds: string[]): Promise<boolean> => {
      const orderMap = new Map(orderedIds.map((cid, idx) => [cid, idx]));

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const updates = orderedIds.map((cid, idx) =>
          supabase
            .from("categories")
            .update({ sort_order: idx })
            .eq("id", cid)
            .eq("user_id", user.id)
        );
        const results = await Promise.all(updates);
        const failed = results.find((r) => r.error);
        if (failed?.error) {
          toast.error(`Could not save category order: ${failed.error.message}`);
          await loadCloudData({ force: true });
          return false;
        }
      }

      // Apply sorted order deterministically across all consumers
      if (type === "expense") {
        try {
          window.localStorage.setItem(
            "myexpenseview.categories.customOrder.expense",
            "1"
          );
        } catch {
          // ignore storage errors
        }
      }
      setCategories((prev) =>
        sortCategoriesList(
          prev.map((c) =>
            c.type === type && orderMap.has(c.id)
              ? { ...c, sortOrder: orderMap.get(c.id) as number }
              : c
          )
        )
      );
      return true;
    },
    [isCloud, user, loadCloudData]
  );

  const saveBudget = useCallback(
    async (input: SaveBudgetInput): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        if (input.id) {
          const { error } = await supabase
            .from("budgets")
            .update({
              limit_amount: input.limitAmount,
              warning_threshold: input.warningThreshold,
            })
            .eq("id", input.id)
            .eq("user_id", user.id);
          if (error) {
            toast.error(error.message);
            return false;
          }
        } else {
          const budgetId = input.idempotencyKey ?? createRecordId();
          const { error } = await supabase.from("budgets").upsert({
            id: budgetId,
            user_id: user.id,
            category_id: input.categoryId,
            month: input.month,
            year: input.year,
            limit_amount: input.limitAmount,
            warning_threshold: input.warningThreshold,
          }, { onConflict: "id", ignoreDuplicates: true });
          if (error) {
            toast.error(error.message);
            return false;
          }
        }
        setBudgets((prev) => {
          const existingIndex = prev.findIndex(
            (budget) =>
              budget.id === input.id ||
              (budget.categoryId === input.categoryId &&
                budget.month === input.month &&
                budget.year === input.year)
          );
          const nextBudget: BudgetItem = {
            id:
              input.id ??
              input.idempotencyKey ??
              prev[existingIndex]?.id ??
              createRecordId(),
            categoryId: input.categoryId,
            categoryName: input.categoryName,
            limitAmount: input.limitAmount,
            spentAmount: prev[existingIndex]?.spentAmount ?? 0,
            warningThreshold: input.warningThreshold,
            month: input.month,
            year: input.year,
          };
          return existingIndex >= 0
            ? prev.map((budget, idx) =>
                idx === existingIndex ? nextBudget : budget
              )
            : [...prev, nextBudget];
        });
        void loadCloudData({ force: true });
        return true;
      }

      setBudgets((prev) => {
        if (input.id) {
          return prev.map((b) =>
            b.id === input.id
              ? {
                  ...b,
                  limitAmount: input.limitAmount,
                  warningThreshold: input.warningThreshold,
                }
              : b
          );
        }
        const existingIdx = prev.findIndex(
          (b) =>
            b.categoryId === input.categoryId &&
            b.month === input.month &&
            b.year === input.year
        );
        if (existingIdx >= 0) {
          return prev.map((b, i) =>
            i === existingIdx
              ? {
                  ...b,
                  limitAmount: input.limitAmount,
                  warningThreshold: input.warningThreshold,
                }
              : b
          );
        }
        return [
          ...prev,
          {
            id: `b-${Date.now()}`,
            categoryId: input.categoryId,
            categoryName: input.categoryName,
            limitAmount: input.limitAmount,
            spentAmount: 0,
            warningThreshold: input.warningThreshold,
            month: input.month,
            year: input.year,
          },
        ];
      });
      return true;
    },
    [isCloud, user, loadCloudData]
  );

  const deleteBudget = useCallback(
    async (id: string): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("budgets")
          .delete()
          .eq("id", id)
          .eq("user_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        setBudgets((prev) => prev.filter((b) => b.id !== id));
        return true;
      }
      setBudgets((prev) => prev.filter((b) => b.id !== id));
      return true;
    },
    [isCloud, user, loadCloudData]
  );

  const saveOverallBudget = useCallback(
    async (limitAmount: number, idempotencyKey?: string): Promise<boolean> => {
      const { year, month } = monthKeyToParts(activeMonthKey);
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const budgetId = idempotencyKey ?? createRecordId();
        const { data: existing } = await supabase
          .from("budgets")
          .select("id")
          .eq("user_id", user.id)
          .is("category_id", null)
          .eq("month", month)
          .eq("year", year)
          .maybeSingle();

        if (existing?.id) {
          const { error } = await supabase
            .from("budgets")
            .update({ limit_amount: limitAmount })
            .eq("id", existing.id);
          if (error) {
            toast.error(error.message);
            return false;
          }
        } else {
          const { error } = await supabase.from("budgets").upsert({
            id: budgetId,
            user_id: user.id,
            category_id: null,
            month,
            year,
            limit_amount: limitAmount,
            warning_threshold: 80,
          }, { onConflict: "id", ignoreDuplicates: true });
          if (error) {
            toast.error(error.message);
            return false;
          }
        }
        setOverallLimits((prev) => ({
          ...prev,
          [activeMonthKey]: limitAmount,
        }));
        void loadCloudData({ force: true });
        return true;
      }

      setOverallLimits((prev) => ({ ...prev, [activeMonthKey]: limitAmount }));
      return true;
    },
    [activeMonthKey, isCloud, user, loadCloudData]
  );

  const toggleRecurringRule = useCallback(
    async (id: string, active: boolean) => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return;
        await supabase
          .from("recurring_rules")
          .update({ active })
          .eq("id", id)
          .eq("user_id", user.id);
        setRecurringRules((prev) =>
          prev.map((r) => (r.id === id ? { ...r, active } : r))
        );
        return;
      }
      setRecurringRules((prev) =>
        prev.map((r) => (r.id === id ? { ...r, active } : r))
      );
    },
    [isCloud, user, loadCloudData]
  );

  const deleteRecurringRule = useCallback(
    async (id: string) => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return;
        await supabase
          .from("recurring_rules")
          .delete()
          .eq("id", id)
          .eq("user_id", user.id);
        setRecurringRules((prev) => prev.filter((r) => r.id !== id));
        return;
      }
      setRecurringRules((prev) => prev.filter((r) => r.id !== id));
    },
    [isCloud, user, loadCloudData]
  );

  const value = useMemo(
    () => ({
      mode,
      loadingData:
        loadingData || (isCloud && lastLoadedUserIdRef.current !== userId),
      months,
      activeMonthKey,
      setActiveMonthKey,
      categories,
      allTransactions,
      allBudgets: budgets,
      activeDataset,
      budgetsForMonth,
      overallBudgetLimit,
      recurringRules,
      quickAdd,
      openQuickAdd,
      openEditTransaction,
      closeQuickAdd,
      saveTransaction,
      deleteTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      reorderCategories,
      saveBudget,
      deleteBudget,
      saveOverallBudget,
      toggleRecurringRule,
      deleteRecurringRule,
      refreshData: () => loadCloudData({ force: true }),
    }),
    [
      mode,
      loadingData,
      isCloud,
      userId,
      months,
      activeMonthKey,
      categories,
      allTransactions,
      budgets,
      activeDataset,
      budgetsForMonth,
      overallBudgetLimit,
      recurringRules,
      quickAdd,
      openQuickAdd,
      openEditTransaction,
      closeQuickAdd,
      saveTransaction,
      deleteTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      reorderCategories,
      saveBudget,
      deleteBudget,
      saveOverallBudget,
      toggleRecurringRule,
      deleteRecurringRule,
      loadCloudData,
    ]
  );

  return (
    <DashboardStateContext.Provider value={value}>
      {children}
    </DashboardStateContext.Provider>
  );
}

export function useDashboardState() {
  const ctx = useContext(DashboardStateContext);
  if (!ctx) {
    throw new Error(
      "useDashboardState must be used inside DashboardStateProvider"
    );
  }
  return ctx;
}

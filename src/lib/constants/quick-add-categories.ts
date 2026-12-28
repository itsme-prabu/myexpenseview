import { DEFAULT_CATEGORIES } from "@/lib/data/demo-data";
import type { CategoryMeta } from "@/types/finance";

export const INITIAL_EXPENSE_CATEGORY_LIMIT = 10;
export const CUSTOM_EXPENSE_ORDER_KEY = "myexpenseview.categories.customOrder.expense";

/**
 * Prioritized expense categories shown by default in New Entry for students,
 * people renting rooms, and people living independently.
 * Matched against existing category records by id or normalized name — never
 * creates, renames, or duplicates categories.
 */
const PRIORITY_EXPENSE_MATCHERS: readonly (readonly string[])[] = [
  ["food"],
  ["groceries"],
  ["snacks"],
  ["tea-coffee", "tea & coffee", "tea and coffee", "tea"],
  ["travel"],
  ["rent"],
  ["electricity"],
  ["internet"],
  ["mobile", "mobile recharge", "recharge"],
  ["education"],
];

const DEFAULT_EXPENSE_NAME_INDEX = new Map<string, number>(
  DEFAULT_CATEGORIES.filter((c) => c.type === "expense").map((c, idx) => [
    c.name.trim().toLowerCase(),
    idx,
  ])
);

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Checks whether the user's expense categories still follow the original
 * seeded relative order. If the user reordered categories (locally or synced
 * from Supabase on another device), we respect their exact saved order.
 */
function isDefaultSeededExpenseOrder(expenseCategories: CategoryMeta[]): boolean {
  let prevRank = -1;
  let matchedCount = 0;

  for (const cat of expenseCategories) {
    const rank = DEFAULT_EXPENSE_NAME_INDEX.get(normalize(cat.name));
    if (rank === undefined) continue;
    matchedCount += 1;
    if (rank < prevRank) {
      return false;
    }
    prevRank = rank;
  }

  return matchedCount > 0;
}

export function hasCustomExpenseOrderPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CUSTOM_EXPENSE_ORDER_KEY) === "1";
  } catch {
    return false;
  }
}

export interface PartitionedExpenseCategories {
  ordered: CategoryMeta[];
  primary: CategoryMeta[];
  remaining: CategoryMeta[];
  visibleWhenCollapsed: CategoryMeta[];
}

export function partitionExpenseCategories(
  expenseCategories: CategoryMeta[],
  selectedCategoryId: string,
  hasSavedCustomOrder: boolean
): PartitionedExpenseCategories {
  const respectSavedOrder =
    hasSavedCustomOrder || !isDefaultSeededExpenseOrder(expenseCategories);

  let ordered: CategoryMeta[];
  if (respectSavedOrder) {
    ordered = [...expenseCategories];
  } else {
    const pickedIds = new Set<string>();
    const prioritized: CategoryMeta[] = [];

    for (const matchers of PRIORITY_EXPENSE_MATCHERS) {
      const found = expenseCategories.find((cat) => {
        if (pickedIds.has(cat.id)) return false;
        const idNorm = normalize(cat.id);
        const nameNorm = normalize(cat.name);
        return matchers.some((m) => idNorm === m || nameNorm === m);
      });
      if (found) {
        pickedIds.add(found.id);
        prioritized.push(found);
      }
    }

    const rest = expenseCategories.filter((cat) => !pickedIds.has(cat.id));
    ordered = [...prioritized, ...rest];
  }

  const primary = ordered.slice(0, INITIAL_EXPENSE_CATEGORY_LIMIT);
  const remaining = ordered.slice(INITIAL_EXPENSE_CATEGORY_LIMIT);

  const selectedInRemaining =
    selectedCategoryId &&
    remaining.some((cat) => cat.id === selectedCategoryId)
      ? remaining.find((cat) => cat.id === selectedCategoryId)
      : undefined;

  const visibleWhenCollapsed = selectedInRemaining
    ? [...primary, selectedInRemaining]
    : primary;

  return {
    ordered,
    primary,
    remaining,
    visibleWhenCollapsed,
  };
}

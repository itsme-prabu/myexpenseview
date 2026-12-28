"use client";

import { useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { CategoryIcon } from "@/components/ui/category-icon";
import {
  CategoryFormDialog,
  type ManagedCategoryType,
} from "@/components/settings/category-form-dialog";
import type { CategoryMeta } from "@/types/finance";
import { cn } from "@/lib/utils";

interface CategoryManagerProps {
  initialType?: ManagedCategoryType;
  defaultEditingOrder?: boolean;
  compact?: boolean;
  zIndexClass?: string;
  onCategoryCreated?: (cat: CategoryMeta) => void;
  onCategoryDeleted?: (deletedId: string) => void;
  onOrderSaved?: () => void;
  onOrderCancelled?: () => void;
}

export function CategoryManager({
  initialType = "expense",
  defaultEditingOrder = false,
  compact = false,
  zIndexClass = "z-50",
  onCategoryCreated,
  onCategoryDeleted,
  onOrderSaved,
  onOrderCancelled,
}: CategoryManagerProps = {}) {
  const {
    categories,
    allTransactions,
    deleteCategory,
    reorderCategories,
  } = useDashboardState();

  const [typeFilter, setTypeFilter] =
    useState<ManagedCategoryType>(initialType);

  // Reorder Edit Mode state
  const [isEditingOrder, setIsEditingOrder] = useState(defaultEditingOrder);
  const [draftOrderByType, setDraftOrderByType] = useState<
    Partial<Record<ManagedCategoryType, string[]>>
  >(() =>
    defaultEditingOrder
      ? {
          expense: categories
            .filter((c) => c.type === "expense")
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
            .map((c) => c.id),
          income: categories
            .filter((c) => c.type === "income")
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
            .map((c) => c.id),
        }
      : {}
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  // Create / Edit Category Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryMeta | null>(null);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<CategoryMeta | null>(null);
  const [reassignId, setReassignId] = useState("");

  const savedByType = useMemo(() => {
    const sortByOrder = (a: CategoryMeta, b: CategoryMeta) => {
      const diff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    };
    return {
      expense: categories.filter((c) => c.type === "expense").sort(sortByOrder),
      income: categories.filter((c) => c.type === "income").sort(sortByOrder),
    };
  }, [categories]);

  const visibleCategories = useMemo(() => {
    const saved = savedByType[typeFilter];
    if (!isEditingOrder) return saved;
    const draftIds = draftOrderByType[typeFilter];
    if (!draftIds) return saved;

    const byId = new Map(saved.map((c) => [c.id, c]));
    const ordered: CategoryMeta[] = [];
    for (const id of draftIds) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    // Append any newly created categories to the end automatically
    for (const remaining of byId.values()) {
      ordered.push(remaining);
    }
    return ordered;
  }, [savedByType, typeFilter, isEditingOrder, draftOrderByType]);

  const hasUnsavedChanges = useMemo(() => {
    if (!isEditingOrder) return false;
    return (["expense", "income"] as const).some((t) => {
      const draft = draftOrderByType[t];
      if (!draft) return false;
      const savedIds = savedByType[t].map((c) => c.id);
      if (draft.length !== savedIds.length) return true;
      return draft.some((id, idx) => id !== savedIds[idx]);
    });
  }, [isEditingOrder, draftOrderByType, savedByType]);

  const txCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of allTransactions) {
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + 1);
    }
    return map;
  }, [allTransactions]);

  const enterEditMode = () => {
    setDraftOrderByType({
      expense: savedByType.expense.map((c) => c.id),
      income: savedByType.income.map((c) => c.id),
    });
    setDraggingId(null);
    setDragOverId(null);
    setIsEditingOrder(true);
  };

  const cancelEditMode = () => {
    setDraftOrderByType({});
    setDraggingId(null);
    setDragOverId(null);
    setIsEditingOrder(false);
    onOrderCancelled?.();
  };

  const saveEditOrder = async () => {
    const typesToSave = (["expense", "income"] as const).filter((t) => {
      const draft = draftOrderByType[t];
      if (!draft) return false;
      const savedIds = savedByType[t].map((c) => c.id);
      return (
        draft.length !== savedIds.length ||
        draft.some((id, idx) => id !== savedIds[idx])
      );
    });

    if (typesToSave.length === 0) {
      setDraftOrderByType({});
      setIsEditingOrder(false);
      onOrderSaved?.();
      return;
    }

    setSavingOrder(true);
    try {
      for (const t of typesToSave) {
        const saved = savedByType[t];
        const savedSet = new Set(saved.map((c) => c.id));
        const draftIds = (draftOrderByType[t] ?? []).filter((id) =>
          savedSet.has(id)
        );
        const draftSet = new Set(draftIds);
        for (const cat of saved) {
          if (!draftSet.has(cat.id)) {
            draftIds.push(cat.id);
          }
        }
        const ok = await reorderCategories(t, draftIds);
        if (!ok) {
          return;
        }
      }
      toast.success("Category order saved");
      setDraftOrderByType({});
      setIsEditingOrder(false);
      onOrderSaved?.();
    } finally {
      setSavingOrder(false);
    }
  };

  const applyDraftReorder = (nextList: CategoryMeta[]) => {
    setDraftOrderByType((prev) => ({
      ...prev,
      [typeFilter]: nextList.map((c) => c.id),
    }));
  };

  const handleDropOn = (targetId: string) => {
    setDragOverId(null);
    if (!isEditingOrder || !draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }

    const fromIndex = visibleCategories.findIndex((c) => c.id === draggingId);
    const toIndex = visibleCategories.findIndex((c) => c.id === targetId);
    setDraggingId(null);

    if (fromIndex < 0 || toIndex < 0) return;
    const reordered = [...visibleCategories];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    applyDraftReorder(reordered);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (!isEditingOrder) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= visibleCategories.length) return;
    const reordered = [...visibleCategories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIndex, 0, moved);
    applyDraftReorder(reordered);
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (cat: CategoryMeta) => {
    setEditing(cat);
    setModalOpen(true);
  };

  const handleCategorySaved = (cat: CategoryMeta, isEdit: boolean) => {
    if (!isEdit) {
      const targetType: ManagedCategoryType =
        cat.type === "income" ? "income" : "expense";
      if (isEditingOrder) {
        setDraftOrderByType((prev) => {
          const current =
            prev[targetType] ?? savedByType[targetType].map((c) => c.id);
          if (current.includes(cat.id)) return prev;
          return { ...prev, [targetType]: [...current, cat.id] };
        });
      }
      setTypeFilter(targetType);
      onCategoryCreated?.(cat);
    }
  };

  const initiateDelete = (cat: CategoryMeta) => {
    setDeleteTarget(cat);
    const fallback = categories.find(
      (c) => c.type === cat.type && c.id !== cat.id
    );
    setReassignId(fallback?.id ?? "");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const count = txCountByCategory.get(deleteTarget.id) ?? 0;
    const deletedId = deleteTarget.id;
    const ok = await deleteCategory(
      deletedId,
      count > 0 ? reassignId || undefined : undefined
    );
    if (ok) {
      toast.success(
        count > 0
          ? `Moved ${count} transaction(s) and deleted "${deleteTarget.name}"`
          : `Deleted "${deleteTarget.name}"`
      );
      onCategoryDeleted?.(deletedId);
      setDeleteTarget(null);
    }
  };

  const targetCount = deleteTarget
    ? (txCountByCategory.get(deleteTarget.id) ?? 0)
    : 0;

  return (
    <section className={cn("space-y-4", compact && "space-y-3")}>
      {/* Header row with Categories heading on left and Edit / Save+Cancel on top-right */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
        {!compact ? (
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Tags className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-foreground">Categories</h2>
              <p className="text-xs text-muted">
                {isEditingOrder
                  ? "Drag handles or use arrows to reorder, edit details, then save."
                  : "Organize Expense and Income categories. Click Edit to rearrange order."}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted">
            {isEditingOrder
              ? "Drag or use arrows to sort. Click pencil to rename or change icon/color."
              : "Switch tabs or click Edit to reorder categories."}
          </p>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {isEditingOrder ? (
            <>
              <button
                type="button"
                disabled={savingOrder}
                onClick={cancelEditMode}
                className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-bold text-muted hover:bg-surface-muted hover:text-foreground disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
              <button
                type="button"
                disabled={savingOrder}
                onClick={saveEditOrder}
                className="mev-cta inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-60"
              >
                {savingOrder ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                {savingOrder ? "Saving..." : "Save"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={enterEditMode}
              className="mev-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-bold text-foreground shadow-xs hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
          )}
        </div>
      </div>

      {/* Type filter tabs + status indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-xs">
          {(["expense", "income"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTypeFilter(t);
                setDraggingId(null);
                setDragOverId(null);
              }}
              className={cn(
                "mev-btn rounded-lg px-3.5 py-1.5 text-xs font-bold capitalize sm:px-4",
                typeFilter === t
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-foreground"
              )}
            >
              {t} Categories
            </button>
          ))}
        </div>

        <span
          className={cn(
            "text-[11px] font-semibold",
            hasUnsavedChanges ? "text-accent" : "text-muted"
          )}
        >
          {savingOrder
            ? "Saving order..."
            : isEditingOrder
              ? hasUnsavedChanges
                ? "Unsaved order changes"
                : "Editing mode"
              : `${visibleCategories.length} ${typeFilter} categories`}
        </span>
      </div>

      {/* Category List */}
      <div
        role="list"
        aria-label={
          isEditingOrder
            ? `Sortable ${typeFilter} categories`
            : `${typeFilter} categories`
        }
        className={cn(
          "grid grid-cols-1 gap-2.5",
          !compact && "gap-3 md:grid-cols-2",
          compact && "max-h-[46vh] overflow-y-auto pr-1"
        )}
      >
        {visibleCategories.map((cat, index) => {
          const used = txCountByCategory.get(cat.id) ?? 0;
          const isDragging = draggingId === cat.id;
          const isDragOver =
            isEditingOrder && dragOverId === cat.id && draggingId !== cat.id;

          return (
            <div
              key={cat.id}
              role="listitem"
              draggable={isEditingOrder}
              onDragStart={(e) => {
                if (!isEditingOrder) return;
                setDraggingId(cat.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", cat.id);
              }}
              onDragOver={(e) => {
                if (!isEditingOrder) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverId !== cat.id) setDragOverId(cat.id);
              }}
              onDragLeave={() => {
                if (dragOverId === cat.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                if (!isEditingOrder) return;
                e.preventDefault();
                handleDropOn(cat.id);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setDragOverId(null);
              }}
              onKeyDown={(e) => {
                if (!isEditingOrder) return;
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  handleMove(index, -1);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  handleMove(index, 1);
                }
              }}
              tabIndex={isEditingOrder ? 0 : undefined}
              className={cn(
                "mev-card flex items-center justify-between gap-2 rounded-2xl p-2.5 outline-none sm:p-3",
                !isEditingOrder && !compact && "mev-card-interactive",
                isEditingOrder &&
                  "cursor-grab border-dashed border-accent/35 focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing",
                isDragging && "opacity-50 ring-2 ring-accent",
                isDragOver &&
                  "border-solid border-accent bg-accent-soft/60 ring-2 ring-accent/50"
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                {isEditingOrder && (
                  <span
                    title="Drag to reorder"
                    aria-hidden="true"
                    className="flex h-8 w-5 shrink-0 items-center justify-center rounded-lg text-accent/80 hover:bg-accent-soft hover:text-accent sm:w-6"
                  >
                    <GripVertical className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                  </span>
                )}

                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                  style={{ backgroundColor: cat.color }}
                >
                  <CategoryIcon name={cat.icon} className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">
                    {cat.name}
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    {cat.group} • {used} {used === 1 ? "entry" : "entries"}
                  </p>
                </div>
              </div>

              {isEditingOrder ? (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0 || savingOrder}
                    onClick={() => handleMove(index, -1)}
                    aria-label={`Move ${cat.name} up`}
                    title="Move up"
                    className="mev-btn flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent disabled:opacity-30 sm:h-8 sm:w-8"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={
                      index === visibleCategories.length - 1 || savingOrder
                    }
                    onClick={() => handleMove(index, 1)}
                    aria-label={`Move ${cat.name} down`}
                    title="Move down"
                    className="mev-btn flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent disabled:opacity-30 sm:h-8 sm:w-8"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    title="Edit name, icon & color"
                    className="mev-btn flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted hover:border-accent/40 hover:bg-accent-soft hover:text-accent sm:h-8 sm:w-8"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => initiateDelete(cat)}
                    aria-label={`Delete ${cat.name}`}
                    className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-rose-500/15 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom "+ New Category" Button */}
      <div className="pt-1">
        <button
          type="button"
          onClick={openCreate}
          className="mev-btn flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 bg-accent-soft/45 px-5 py-3 text-sm font-bold text-accent hover:border-accent hover:bg-accent-soft"
        >
          <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
          New Category
        </button>
      </div>

      {/* Shared Create / Edit Category Dialog */}
      <CategoryFormDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        editing={editing}
        defaultType={typeFilter}
        zIndexClass={zIndexClass}
        onSaved={handleCategorySaved}
      />

      {/* Safe Delete + Reassign Modal */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay
            className={cn(
              "fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]",
              zIndexClass
            )}
          />
          <Dialog.Content
            className={cn(
              "fixed left-1/2 top-1/2 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl",
              zIndexClass
            )}
          >
            <Dialog.Title className="text-base font-bold text-foreground">
              Delete &quot;{deleteTarget?.name}&quot;?
            </Dialog.Title>
            {targetCount > 0 ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-relaxed text-muted">
                  <strong className="text-foreground">{targetCount}</strong>{" "}
                  existing transaction(s) use this category. Move them (and any
                  linked budgets) to another category before deleting:
                </p>
                <select
                  value={reassignId}
                  onChange={(e) => setReassignId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-surface-muted px-3 text-xs font-medium text-foreground outline-none"
                >
                  {categories
                    .filter(
                      (c) =>
                        c.type === deleteTarget?.type &&
                        c.id !== deleteTarget?.id
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">
                No transactions use this category, so it can be deleted safely.
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="mev-btn h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted hover:bg-surface-muted hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="mev-btn h-10 rounded-xl bg-rose-500 px-4 text-xs font-bold text-white hover:bg-rose-600"
              >
                {targetCount > 0 ? "Move & Delete" : "Delete"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

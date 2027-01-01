"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useDashboardState } from "@/components/dashboard/dashboard-state-provider";
import { CategoryIcon } from "@/components/ui/category-icon";
import {
  CATEGORY_COLOR_SWATCHES,
  CATEGORY_ICON_CHOICES,
} from "@/lib/constants/category-options";
import type { CategoryMeta } from "@/types/finance";
import { cn } from "@/lib/utils";
import {
  getSubmissionIdentity,
  type SubmissionIdentity,
} from "@/lib/data/submission-identity";

export type ManagedCategoryType = "expense" | "income";

export const CATEGORY_GROUP_OPTIONS: Record<ManagedCategoryType, string[]> = {
  expense: ["Food", "Travel & Transport", "Home & Bills", "Personal"],
  income: ["Income", "Side Income", "Investments", "Family & Gifts", "Other"],
};

interface CategoryFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: CategoryMeta | null;
  defaultType: ManagedCategoryType;
  zIndexClass?: string;
  onSaved?: (category: CategoryMeta, isEdit: boolean) => void;
}

export function CategoryFormDialog({
  open,
  onOpenChange,
  editing,
  defaultType,
  zIndexClass = "z-50",
  onSaved,
}: CategoryFormDialogProps) {
  const { addCategory, updateCategory } = useDashboardState();

  const [name, setName] = useState("");
  const [formType, setFormType] = useState<ManagedCategoryType>(defaultType);
  const [group, setGroup] = useState("Personal");
  const [color, setColor] = useState(CATEGORY_COLOR_SWATCHES[10]);
  const [icon, setIcon] = useState("wrench");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const submissionRef = useRef<SubmissionIdentity | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      const resolvedType: ManagedCategoryType =
        editing.type === "income" ? "income" : "expense";
      setName(editing.name);
      setFormType(resolvedType);
      setGroup(editing.group);
      setColor(editing.color);
      setIcon(editing.icon);
    } else {
      setName("");
      setFormType(defaultType);
      setGroup(defaultType === "income" ? "Income" : "Personal");
      setColor(CATEGORY_COLOR_SWATCHES[10]);
      setIcon(defaultType === "income" ? "wallet" : "wrench");
    }
    setSubmitting(false);
  }, [open, editing, defaultType]);

  const groupChoices = useMemo(() => {
    const defaults = CATEGORY_GROUP_OPTIONS[formType];
    if (group && !defaults.includes(group)) {
      return [...defaults, group];
    }
    return defaults;
  }, [formType, group]);

  const handleFormTypeChange = (nextType: ManagedCategoryType) => {
    setFormType(nextType);
    const allowedGroups = CATEGORY_GROUP_OPTIONS[nextType];
    if (!allowedGroups.includes(group)) {
      setGroup(nextType === "income" ? "Income" : "Personal");
    }
    if (!editing) {
      setIcon(nextType === "income" ? "wallet" : "wrench");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (submittingRef.current) return;

    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a category name.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (editing) {
        const updated: CategoryMeta = {
          ...editing,
          name: trimmed,
          group,
          color,
          icon,
        };
        const ok = await updateCategory(updated);
        if (ok) {
          toast.success(`Updated "${trimmed}"`);
          onSaved?.(updated, true);
          onOpenChange(false);
        }
      } else {
        const submission = getSubmissionIdentity(
          submissionRef,
          JSON.stringify({ trimmed, group, color, icon, type: formType })
        );
        const created = await addCategory({
          name: trimmed,
          group,
          color,
          icon,
          type: formType,
          idempotencyKey: submission.id,
        });
        if (created) {
          submissionRef.current = null;
          toast.success(`Added category "${trimmed}"`);
          onSaved?.(created, false);
          onOpenChange(false);
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={cn(
            "fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]",
            zIndexClass
          )}
        />
        <Dialog.Content
          className={cn(
            "fixed inset-x-0 bottom-0 max-h-[90vh] overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 pb-[calc(1.25rem+var(--mev-safe-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[92vw] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-6",
            zIndexClass
          )}
        >
          {/* Mobile grab handle */}
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border sm:hidden" />

          <div className="flex items-center justify-between gap-2">
            <div>
              <Dialog.Title className="text-base font-bold text-foreground">
                {editing ? "Edit Category" : "New Category"}
              </Dialog.Title>
              <Dialog.Description className="text-xs text-muted">
                {editing
                  ? "Update name, group, color, or icon across the app."
                  : "Added to the end of the list — rearrange anytime."}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close modal"
                className="mev-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {/* Name */}
            <div>
              <label
                htmlFor="cat-name-input"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                Category Name
              </label>
              <input
                id="cat-name-input"
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  formType === "income"
                    ? "e.g., Dividends"
                    : "e.g., Bike Service"
                }
                className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-medium text-foreground outline-none transition focus:border-accent focus:bg-surface"
              />
            </div>

            {/* Type */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-foreground">
                Type
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-muted p-1">
                {(["expense", "income"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={Boolean(editing)}
                    onClick={() => handleFormTypeChange(t)}
                    className={cn(
                      "mev-btn rounded-lg py-2 text-xs font-bold capitalize disabled:cursor-not-allowed",
                      formType === t
                        ? "bg-accent text-white shadow-xs"
                        : "text-muted hover:text-foreground",
                      editing && formType !== t && "opacity-45"
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {editing && (
                <p className="mt-1 text-[11px] text-muted">
                  Type cannot be changed for an existing category.
                </p>
              )}
            </div>

            {/* Group */}
            <div>
              <label
                htmlFor="cat-group-select"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                Group
              </label>
              <select
                id="cat-group-select"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3 text-sm font-medium text-foreground outline-none transition focus:border-accent focus:bg-surface"
              >
                {groupChoices.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            {/* Color */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-foreground">
                Color
              </span>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    className={cn(
                      "mev-btn h-7 w-7 rounded-full border-2",
                      color === swatch
                        ? "scale-110 border-foreground ring-2 ring-accent/40"
                        : "border-transparent"
                    )}
                    style={{ backgroundColor: swatch }}
                    aria-label={`Select color ${swatch}`}
                  />
                ))}
              </div>
            </div>

            {/* Icon */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-foreground">
                Icon
              </span>
              <div className="grid max-h-36 grid-cols-7 gap-2 overflow-y-auto rounded-xl border border-border bg-surface-muted/50 p-2">
                {CATEGORY_ICON_CHOICES.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={cn(
                      "mev-btn flex h-9 w-9 items-center justify-center rounded-lg",
                      icon === ic
                        ? "text-white shadow-xs"
                        : "text-muted hover:bg-surface hover:text-foreground"
                    )}
                    style={
                      icon === ic ? { backgroundColor: color } : undefined
                    }
                    aria-label={`Choose icon ${ic}`}
                  >
                    <CategoryIcon name={ic} className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
                className="mev-btn h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted hover:bg-surface-muted hover:text-foreground disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="mev-cta inline-flex h-10 items-center gap-1.5 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting
                  ? "Saving…"
                  : editing
                    ? "Save Changes"
                    : "Add Category"}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

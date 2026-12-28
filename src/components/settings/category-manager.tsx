"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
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

const DRAG_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const SHIFT_DURATION_MS = 220;
const SETTLE_DURATION_MS = 200;
const LIFT_DURATION_MS = 160;
const LIFT_SCALE = 1.03;

interface SlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

interface GridGeometry {
  slots: SlotRect[];
  colCount: number;
  rowCount: number;
  rowMidYs: number[];
  colDivXs: number[];
  rowHeight: number;
  colWidth: number;
}

interface ActiveDragState {
  id: string;
  cat: CategoryMeta;
  usedCount: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  initialX: number;
  initialY: number;
  initialSlotX: number;
  initialSlotY: number;
  reducedMotion: boolean;
}

interface DragSession {
  pointerId: number;
  pointerType: string;
  cat: CategoryMeta;
  usedCount: number;
  fromIndex: number;
  targetIndex: number;
  itemIds: string[];
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  started: boolean;
  settling: boolean;
  reducedMotion: boolean;
  scrollTarget: HTMLElement | Window;
  startListLeft: number;
  startListTop: number;
  startListScrollLeft: number;
  startListScrollTop: number;
  startScrollLeft: number;
  startScrollTop: number;
  geometry: GridGeometry;
}

function prefersReducedMotionNow(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getScrollParent(el: HTMLElement | null): HTMLElement | Window {
  let node = el;
  while (
    node &&
    node !== document.body &&
    node !== document.documentElement
  ) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" ||
        overflowY === "scroll" ||
        overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 2
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return window;
}

function readScrollPosition(target: HTMLElement | Window): {
  left: number;
  top: number;
} {
  if (target instanceof Window) {
    return {
      left: window.scrollX || document.documentElement.scrollLeft || 0,
      top: window.scrollY || document.documentElement.scrollTop || 0,
    };
  }
  return { left: target.scrollLeft, top: target.scrollTop };
}

function buildGridGeometry(slots: SlotRect[]): GridGeometry {
  if (slots.length === 0) {
    return {
      slots: [],
      colCount: 1,
      rowCount: 0,
      rowMidYs: [],
      colDivXs: [],
      rowHeight: 0,
      colWidth: 0,
    };
  }

  const first = slots[0];
  let colCount = 1;
  while (
    colCount < slots.length &&
    Math.abs(slots[colCount].y - first.y) < first.height * 0.5
  ) {
    colCount += 1;
  }

  const rowCount = Math.ceil(slots.length / colCount);
  const rowMidYs: number[] = [];
  for (let r = 0; r < rowCount - 1; r += 1) {
    const curRowSlot = slots[r * colCount];
    const nextRowSlot = slots[(r + 1) * colCount];
    rowMidYs.push((curRowSlot.y + curRowSlot.height + nextRowSlot.y) / 2);
  }

  const colDivXs: number[] = [];
  if (colCount > 1) {
    for (let c = 0; c < colCount - 1; c += 1) {
      const leftSlot = slots[c];
      const rightSlot = slots[c + 1];
      colDivXs.push((leftSlot.x + leftSlot.width + rightSlot.x) / 2);
    }
  }

  return {
    slots,
    colCount,
    rowCount,
    rowMidYs,
    colDivXs,
    rowHeight: first.height,
    colWidth: first.width,
  };
}

function findTargetIndex(
  cardCX: number,
  cardCY: number,
  currentIdx: number,
  geom: GridGeometry
): number {
  const {
    slots,
    colCount,
    rowCount,
    rowMidYs,
    colDivXs,
    rowHeight,
    colWidth,
  } = geom;
  if (slots.length <= 1) return 0;

  const currentRow = Math.floor(currentIdx / colCount);
  const currentCol = currentIdx % colCount;

  // Row selection with dead-zone hysteresis to eliminate vertical flicker
  const rowHysteresis = Math.min(14, rowHeight * 0.18);
  let targetRow = currentRow;
  while (targetRow > 0 && cardCY < rowMidYs[targetRow - 1] - rowHysteresis) {
    targetRow -= 1;
  }
  while (
    targetRow < rowCount - 1 &&
    cardCY > rowMidYs[targetRow] + rowHysteresis
  ) {
    targetRow += 1;
  }

  // Column selection using dragged card center X (not the left-edge dots handle
  // pointer) plus dead-zone hysteresis so cards never jump between columns.
  let targetCol = currentCol;
  if (colCount > 1) {
    const colHysteresis = Math.min(22, colWidth * 0.12);
    while (targetCol > 0 && cardCX < colDivXs[targetCol - 1] - colHysteresis) {
      targetCol -= 1;
    }
    while (
      targetCol < colCount - 1 &&
      cardCX > colDivXs[targetCol] + colHysteresis
    ) {
      targetCol += 1;
    }
  }

  const rawIdx = targetRow * colCount + targetCol;
  return Math.max(0, Math.min(slots.length - 1, rawIdx));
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
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [holdingId, setHoldingId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [commitTick, setCommitTick] = useState(0);

  // Create / Edit Category Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryMeta | null>(null);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<CategoryMeta | null>(null);
  const [reassignId, setReassignId] = useState("");

  // DOM refs for zero-jank, GPU-accelerated pointer drag-and-drop (desktop + mobile)
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const placeholderRef = useRef<HTMLDivElement | null>(null);
  const floatingRef = useRef<HTMLDivElement | null>(null);
  const floatingInnerRef = useRef<HTMLDivElement | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const autoScrollRafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const touchMoveGuardRef = useRef<((e: TouchEvent) => void) | null>(null);
  const scrollListenerCleanupRef = useRef<(() => void) | null>(null);
  const bodyStyleBackupRef = useRef<{
    cursor: string;
    userSelect: string;
    webkitUserSelect: string;
  } | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);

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

  const visibleCategoriesRef = useRef(visibleCategories);
  visibleCategoriesRef.current = visibleCategories;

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

  const applyDraftReorder = useCallback(
    (nextList: CategoryMeta[]) => {
      setDraftOrderByType((prev) => ({
        ...prev,
        [typeFilter]: nextList.map((c) => c.id),
      }));
    },
    [typeFilter]
  );

  const clearItemStyles = useCallback((instant: boolean) => {
    for (const el of itemRefs.current.values()) {
      if (instant) {
        el.style.transition = "none";
      }
      el.style.transform = "";
      el.style.opacity = "";
      el.style.pointerEvents = "";
      el.style.willChange = "";
    }
    if (instant) {
      requestAnimationFrame(() => {
        for (const el of itemRefs.current.values()) {
          if (!dragSessionRef.current?.started) {
            el.style.transition = "";
          }
        }
      });
    }
  }, []);

  const restoreBodyDragStyles = useCallback(() => {
    const backup = bodyStyleBackupRef.current;
    if (!backup || typeof document === "undefined") return;
    document.body.style.cursor = backup.cursor;
    document.body.style.userSelect = backup.userSelect;
    (document.body.style as CSSStyleDeclaration & { webkitUserSelect?: string }).webkitUserSelect =
      backup.webkitUserSelect;
    bodyStyleBackupRef.current = null;
  }, []);

  const detachTouchMoveGuard = useCallback(() => {
    const fn = touchMoveGuardRef.current;
    if (fn) {
      window.removeEventListener("touchmove", fn);
      touchMoveGuardRef.current = null;
    }
  }, []);

  const detachScrollListener = useCallback(() => {
    if (scrollListenerCleanupRef.current) {
      scrollListenerCleanupRef.current();
      scrollListenerCleanupRef.current = null;
    }
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  }, []);

  const cleanupDrag = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    stopAutoScroll();
    detachTouchMoveGuard();
    detachScrollListener();
    restoreBodyDragStyles();
    dragSessionRef.current = null;
    clearItemStyles(true);
    setHoldingId(null);
    setActiveDrag(null);
  }, [
    clearItemStyles,
    detachScrollListener,
    detachTouchMoveGuard,
    restoreBodyDragStyles,
    stopAutoScroll,
  ]);

  // Measure and cache slot rects in list-content coordinate space.
  // Only called at drag start and when layout changes (ResizeObserver / resize).
  const measureGridGeometry = useCallback(
    (itemIds: string[], resetActiveTransforms: boolean): GridGeometry | null => {
      const listEl = listRef.current;
      if (!listEl) return null;

      const listRect = listEl.getBoundingClientRect();
      const scrollLeft = listEl.scrollLeft;
      const scrollTop = listEl.scrollTop;
      const originX = listRect.left + listEl.clientLeft - scrollLeft;
      const originY = listRect.top + listEl.clientTop - scrollTop;

      const prevTransitions = new Map<HTMLElement, string>();
      const prevTransforms = new Map<HTMLElement, string>();

      if (resetActiveTransforms) {
        for (const id of itemIds) {
          const el = itemRefs.current.get(id);
          if (!el) continue;
          prevTransitions.set(el, el.style.transition);
          prevTransforms.set(el, el.style.transform);
          el.style.transition = "none";
          el.style.transform = "";
        }
      }

      const slots: SlotRect[] = [];
      for (const id of itemIds) {
        const el = itemRefs.current.get(id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const x = r.left - originX;
        const y = r.top - originY;
        slots.push({
          x,
          y,
          width: r.width,
          height: r.height,
          cx: x + r.width / 2,
          cy: y + r.height / 2,
        });
      }

      if (resetActiveTransforms) {
        for (const [el, transform] of prevTransforms.entries()) {
          el.style.transform = transform;
        }
        for (const [el, transition] of prevTransitions.entries()) {
          el.style.transition = transition;
        }
      }

      return buildGridGeometry(slots);
    },
    []
  );

  // Shift surrounding cards & placeholder purely via GPU transforms (0 React re-renders!)
  const applySlotTransforms = useCallback((session: DragSession) => {
    const { fromIndex, targetIndex, itemIds, geometry, reducedMotion } = session;
    const { slots } = geometry;
    if (slots.length === 0) return;

    const shiftTransition = reducedMotion
      ? "none"
      : `transform ${SHIFT_DURATION_MS}ms ${DRAG_EASE}`;

    for (let i = 0; i < itemIds.length; i += 1) {
      const el = itemRefs.current.get(itemIds[i]);
      if (!el) continue;

      if (i === fromIndex) {
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
        el.style.transform = "";
        continue;
      }

      let visualSlot = i;
      if (fromIndex < targetIndex && i > fromIndex && i <= targetIndex) {
        visualSlot = i - 1;
      } else if (
        fromIndex > targetIndex &&
        i >= targetIndex &&
        i < fromIndex
      ) {
        visualSlot = i + 1;
      }

      const src = slots[i];
      const dst = slots[visualSlot];
      if (!src || !dst) continue;

      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      el.style.willChange = "transform";
      el.style.transition = shiftTransition;
      el.style.transform =
        dx === 0 && dy === 0 ? "" : `translate3d(${dx}px, ${dy}px, 0)`;
    }

    const placeholder = placeholderRef.current;
    const targetSlot = slots[targetIndex];
    if (placeholder && targetSlot) {
      placeholder.style.transition = reducedMotion
        ? "none"
        : `transform ${SHIFT_DURATION_MS}ms ${DRAG_EASE}, opacity 160ms ease`;
      placeholder.style.width = `${targetSlot.width}px`;
      placeholder.style.height = `${targetSlot.height}px`;
      placeholder.style.transform = `translate3d(${targetSlot.x}px, ${targetSlot.y}px, 0)`;
    }
  }, []);

  const updateFloatingAndTarget = useCallback(
    (session: DragSession) => {
      if (!session.started || session.settling) return;

      const floatX = session.lastX - session.offsetX;
      const floatY = session.lastY - session.offsetY;
      if (floatingRef.current) {
        floatingRef.current.style.transform = `translate3d(${floatX}px, ${floatY}px, 0)`;
      }

      // Compute card center in list-content space using cached list origin + scroll delta
      const currentScroll = readScrollPosition(session.scrollTarget);
      const scrollDeltaX = currentScroll.left - session.startScrollLeft;
      const scrollDeltaY = currentScroll.top - session.startScrollTop;

      const cardCenterViewportX = floatX + session.width / 2;
      const cardCenterViewportY = floatY + session.height / 2;
      const cardCX =
        cardCenterViewportX -
        session.startListLeft +
        session.startListScrollLeft +
        scrollDeltaX;
      const cardCY =
        cardCenterViewportY -
        session.startListTop +
        session.startListScrollTop +
        scrollDeltaY;

      const nextIdx = findTargetIndex(
        cardCX,
        cardCY,
        session.targetIndex,
        session.geometry
      );
      if (nextIdx !== session.targetIndex) {
        session.targetIndex = nextIdx;
        applySlotTransforms(session);
      }
    },
    [applySlotTransforms]
  );

  // Synchronously clear inline transforms after React commits the reordered DOM list
  // so there is zero single-frame double-shift flicker.
  useLayoutEffect(() => {
    if (commitTick === 0) return;
    clearItemStyles(true);
  }, [commitTick, clearItemStyles]);

  // Apply initial lift animation & hidden original slot once the floating portal mounts
  useLayoutEffect(() => {
    if (!activeDrag) return;
    const session = dragSessionRef.current;
    if (!session || !session.started) return;

    applySlotTransforms(session);

    const inner = floatingInnerRef.current;
    if (inner) {
      if (session.reducedMotion) {
        inner.style.transform = "scale(1)";
        inner.style.boxShadow = "var(--card-shadow-hover)";
      } else {
        requestAnimationFrame(() => {
          if (floatingInnerRef.current && dragSessionRef.current && !dragSessionRef.current.settling) {
            floatingInnerRef.current.style.transform = `scale(${LIFT_SCALE})`;
            floatingInnerRef.current.style.boxShadow = "var(--card-shadow-hover)";
          }
        });
      }
    }
  }, [activeDrag, applySlotTransforms]);

  const refreshCachedGeometry = useCallback(() => {
    const session = dragSessionRef.current;
    const listEl = listRef.current;
    if (!session || !session.started || session.settling || !listEl) return;

    const geom = measureGridGeometry(session.itemIds, true);
    if (!geom || geom.slots.length === 0) return;

    const listRect = listEl.getBoundingClientRect();
    const scrollPos = readScrollPosition(session.scrollTarget);
    session.geometry = geom;
    session.startListLeft = listRect.left + listEl.clientLeft;
    session.startListTop = listRect.top + listEl.clientTop;
    session.startListScrollLeft = listEl.scrollLeft;
    session.startListScrollTop = listEl.scrollTop;
    session.startScrollLeft = scrollPos.left;
    session.startScrollTop = scrollPos.top;

    const matchedSlot = geom.slots[session.fromIndex];
    if (matchedSlot) {
      session.width = matchedSlot.width;
      session.height = matchedSlot.height;
      if (floatingRef.current) {
        floatingRef.current.style.width = `${matchedSlot.width}px`;
        floatingRef.current.style.height = `${matchedSlot.height}px`;
      }
    }

    applySlotTransforms(session);
  }, [applySlotTransforms, measureGridGeometry]);

  const finishDrag = useCallback(
    (commit: boolean) => {
      const session = dragSessionRef.current;
      if (!session || session.settling) return;

      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      stopAutoScroll();
      detachTouchMoveGuard();
      detachScrollListener();
      restoreBodyDragStyles();

      if (!session.started) {
        dragSessionRef.current = null;
        setHoldingId(null);
        return;
      }

      session.settling = true;
      const destIndex = commit ? session.targetIndex : session.fromIndex;
      if (!commit && session.targetIndex !== session.fromIndex) {
        session.targetIndex = session.fromIndex;
        applySlotTransforms(session);
      }

      const commitOrderAndReset = () => {
        if (commit && destIndex !== session.fromIndex) {
          const current = visibleCategoriesRef.current;
          const fromIdx = current.findIndex((c) => c.id === session.cat.id);
          if (fromIdx >= 0) {
            const withoutMoved = current.filter((c) => c.id !== session.cat.id);
            const clampedIndex = Math.max(
              0,
              Math.min(withoutMoved.length, destIndex)
            );
            const reordered = [...withoutMoved];
            reordered.splice(clampedIndex, 0, session.cat);
            applyDraftReorder(reordered);
          }
        }
        dragSessionRef.current = null;
        setHoldingId(null);
        setActiveDrag(null);
        setCommitTick((n) => n + 1);
      };

      const listEl = listRef.current;
      const destSlot = session.geometry.slots[destIndex];
      const floatingEl = floatingRef.current;
      const innerEl = floatingInnerRef.current;

      if (
        session.reducedMotion ||
        !listEl ||
        !destSlot ||
        !floatingEl
      ) {
        commitOrderAndReset();
        return;
      }

      // One-time read of list rect on drop for pixel-exact settling destination
      const listRect = listEl.getBoundingClientRect();
      const targetViewportX =
        listRect.left + listEl.clientLeft - listEl.scrollLeft + destSlot.x;
      const targetViewportY =
        listRect.top + listEl.clientTop - listEl.scrollTop + destSlot.y;

      floatingEl.style.transition = `transform ${SETTLE_DURATION_MS}ms ${DRAG_EASE}`;
      floatingEl.style.transform = `translate3d(${targetViewportX}px, ${targetViewportY}px, 0)`;

      if (innerEl) {
        innerEl.style.transition = `transform ${SETTLE_DURATION_MS}ms ${DRAG_EASE}, box-shadow ${SETTLE_DURATION_MS}ms ease, border-color ${SETTLE_DURATION_MS}ms ease`;
        innerEl.style.transform = "scale(1)";
        innerEl.style.boxShadow = "var(--card-shadow)";
      }

      if (placeholderRef.current) {
        placeholderRef.current.style.opacity = "0";
      }

      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        commitOrderAndReset();
      }, SETTLE_DURATION_MS + 16);
    },
    [
      applyDraftReorder,
      applySlotTransforms,
      detachScrollListener,
      detachTouchMoveGuard,
      restoreBodyDragStyles,
      stopAutoScroll,
    ]
  );

  const activateDrag = useCallback(() => {
    const session = dragSessionRef.current;
    if (!session || session.started || session.settling) return;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const listEl = listRef.current;
    if (!listEl) return;

    const geom = measureGridGeometry(session.itemIds, false);
    if (!geom || geom.slots.length === 0) return;

    const listRect = listEl.getBoundingClientRect();
    const scrollPos = readScrollPosition(session.scrollTarget);
    session.geometry = geom;
    session.startListLeft = listRect.left + listEl.clientLeft;
    session.startListTop = listRect.top + listEl.clientTop;
    session.startListScrollLeft = listEl.scrollLeft;
    session.startListScrollTop = listEl.scrollTop;
    session.startScrollLeft = scrollPos.left;
    session.startScrollTop = scrollPos.top;
    session.started = true;
    setHoldingId(null);

    // Keep grabbing cursor & prevent text selection everywhere during drag
    if (typeof document !== "undefined") {
      const style = document.body.style as CSSStyleDeclaration & {
        webkitUserSelect?: string;
      };
      bodyStyleBackupRef.current = {
        cursor: style.cursor,
        userSelect: style.userSelect,
        webkitUserSelect: style.webkitUserSelect ?? "",
      };
      style.cursor = "grabbing";
      style.userSelect = "none";
      style.webkitUserSelect = "none";
    }

    if (
      session.pointerType === "touch" &&
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      try {
        navigator.vibrate(12);
      } catch {
        // ignore unsupported vibration errors
      }
    }

    const initialSlot = geom.slots[session.fromIndex] ?? {
      x: 0,
      y: 0,
      width: session.width,
      height: session.height,
      cx: session.width / 2,
      cy: session.height / 2,
    };

    setActiveDrag({
      id: session.cat.id,
      cat: session.cat,
      usedCount: session.usedCount,
      width: session.width,
      height: session.height,
      offsetX: session.offsetX,
      offsetY: session.offsetY,
      initialX: session.lastX - session.offsetX,
      initialY: session.lastY - session.offsetY,
      initialSlotX: initialSlot.x,
      initialSlotY: initialSlot.y,
      reducedMotion: session.reducedMotion,
    });

    // Listen for manual wheel/trackpad scroll on the active scroll container
    const onScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const s = dragSessionRef.current;
        if (s && s.started && !s.settling) {
          updateFloatingAndTarget(s);
        }
      });
    };

    const target = session.scrollTarget;
    target.addEventListener("scroll", onScroll, { passive: true });
    const resizeHandler = () => refreshCachedGeometry();
    window.addEventListener("resize", resizeHandler);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        refreshCachedGeometry();
      });
      resizeObserver.observe(listEl);
    }

    scrollListenerCleanupRef.current = () => {
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resizeHandler);
      resizeObserver?.disconnect();
    };

    // Gentle eased auto-scroll near visible top/bottom edges
    const tickAutoScroll = () => {
      const s = dragSessionRef.current;
      if (!s || !s.started || s.settling) {
        autoScrollRafRef.current = null;
        return;
      }

      const scrollTarget = s.scrollTarget;
      let delta = 0;

      if (scrollTarget instanceof Window) {
        const vh = window.innerHeight;
        const topEdge = Math.min(88, vh * 0.18);
        const bottomEdge = Math.min(104, vh * 0.2);
        const maxSpeed = 14;
        if (s.lastY < topEdge) {
          const ratio = Math.min(1, (topEdge - s.lastY) / topEdge);
          delta = -maxSpeed * (0.25 + 0.75 * ratio * ratio);
        } else if (s.lastY > vh - bottomEdge) {
          const ratio = Math.min(1, (s.lastY - (vh - bottomEdge)) / bottomEdge);
          delta = maxSpeed * (0.25 + 0.75 * ratio * ratio);
        }
        if (Math.abs(delta) > 0.4) {
          const prevY = window.scrollY;
          window.scrollBy(0, delta);
          if (window.scrollY !== prevY) {
            updateFloatingAndTarget(s);
          }
        }
      } else {
        const bounds = scrollTarget.getBoundingClientRect();
        const visibleTop = Math.max(0, bounds.top);
        const visibleBottom = Math.min(window.innerHeight, bounds.bottom);
        const visibleHeight = Math.max(1, visibleBottom - visibleTop);
        const edge = Math.min(
          compact ? 54 : 76,
          visibleHeight * 0.25
        );
        const maxSpeed = compact ? 10 : 14;

        if (s.lastY < visibleTop + edge) {
          const ratio = Math.min(
            1,
            (visibleTop + edge - s.lastY) / edge
          );
          delta = -maxSpeed * (0.25 + 0.75 * ratio * ratio);
        } else if (s.lastY > visibleBottom - edge) {
          const ratio = Math.min(
            1,
            (s.lastY - (visibleBottom - edge)) / edge
          );
          delta = maxSpeed * (0.25 + 0.75 * ratio * ratio);
        }

        if (Math.abs(delta) > 0.4) {
          const prevTop = scrollTarget.scrollTop;
          scrollTarget.scrollTop = prevTop + delta;
          if (scrollTarget.scrollTop !== prevTop) {
            updateFloatingAndTarget(s);
          }
        }
      }

      autoScrollRafRef.current = requestAnimationFrame(tickAutoScroll);
    };

    autoScrollRafRef.current = requestAnimationFrame(tickAutoScroll);
  }, [
    compact,
    measureGridGeometry,
    refreshCachedGeometry,
    updateFloatingAndTarget,
  ]);

  // Global pointer listeners with rAF coalescing and capture-phase Escape handling
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || session.settling || e.pointerId !== session.pointerId) {
        return;
      }

      session.lastX = e.clientX;
      session.lastY = e.clientY;

      if (!session.started) {
        const dist = Math.hypot(
          e.clientX - session.startX,
          e.clientY - session.startY
        );
        if (dist > 3) {
          e.preventDefault();
          activateDrag();
        }
        return;
      }

      e.preventDefault();

      if (moveRafRef.current === null) {
        moveRafRef.current = requestAnimationFrame(() => {
          moveRafRef.current = null;
          const active = dragSessionRef.current;
          if (active && active.started && !active.settling) {
            updateFloatingAndTarget(active);
          }
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || session.settling || e.pointerId !== session.pointerId) {
        return;
      }
      finishDrag(true);
    };

    const onPointerCancel = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || session.settling || e.pointerId !== session.pointerId) {
        return;
      }
      finishDrag(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragSessionRef.current) {
        e.preventDefault();
        e.stopPropagation();
        finishDrag(false);
      }
    };

    const onWindowBlur = () => {
      if (dragSessionRef.current) {
        finishDrag(false);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [activateDrag, finishDrag, updateFloatingAndTarget]);

  useEffect(() => cleanupDrag, [cleanupDrag]);

  const startHandlePress = (
    e: React.PointerEvent<HTMLButtonElement>,
    cat: CategoryMeta,
    usedCount: number
  ) => {
    if (!isEditingOrder || savingOrder) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (dragSessionRef.current?.settling) return;

    const cardEl = itemRefs.current.get(cat.id);
    const listEl = listRef.current;
    if (!cardEl || !listEl) return;

    e.stopPropagation();
    cleanupDrag();

    const rect = cardEl.getBoundingClientRect();
    const listRect = listEl.getBoundingClientRect();
    const itemIds = visibleCategoriesRef.current.map((c) => c.id);
    const fromIndex = itemIds.indexOf(cat.id);
    if (fromIndex < 0) return;

    const scrollTarget = getScrollParent(listEl);
    const scrollPos = readScrollPosition(scrollTarget);

    // Attach non-passive touchmove guard ONLY while pressing/dragging the dots handle
    // so normal scrolling everywhere else remains completely untouched.
    const guard = (ev: TouchEvent) => {
      if (dragSessionRef.current) {
        ev.preventDefault();
      }
    };
    touchMoveGuardRef.current = guard;
    window.addEventListener("touchmove", guard, { passive: false });

    dragSessionRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      cat,
      usedCount,
      fromIndex,
      targetIndex: fromIndex,
      itemIds,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      width: rect.width,
      height: rect.height,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      started: false,
      settling: false,
      reducedMotion: prefersReducedMotionNow(),
      scrollTarget,
      startListLeft: listRect.left + listEl.clientLeft,
      startListTop: listRect.top + listEl.clientTop,
      startListScrollLeft: listEl.scrollLeft,
      startListScrollTop: listEl.scrollTop,
      startScrollLeft: scrollPos.left,
      startScrollTop: scrollPos.top,
      geometry: buildGridGeometry([]),
    };

    if (e.pointerType === "touch") {
      setHoldingId(cat.id);
      // Fast swipes activate immediately on >3px movement; pressing still activates after 90ms.
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        activateDrag();
      }, 90);
    }
  };

  const enterEditMode = () => {
    cleanupDrag();
    setDraftOrderByType({
      expense: savedByType.expense.map((c) => c.id),
      income: savedByType.income.map((c) => c.id),
    });
    setIsEditingOrder(true);
  };

  const cancelEditMode = () => {
    cleanupDrag();
    setDraftOrderByType({});
    setIsEditingOrder(false);
    onOrderCancelled?.();
  };

  const saveEditOrder = async () => {
    cleanupDrag();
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
                  ? "Drag the dots handle (or use arrows) to reorder, then save."
                  : "Organize Expense and Income categories. Click Edit to rearrange order."}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted">
            {isEditingOrder
              ? "Drag the dots handle (or use arrows) to sort, then Save."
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
                cleanupDrag();
                setTypeFilter(t);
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
        ref={listRef}
        role="list"
        aria-label={
          isEditingOrder
            ? `Sortable ${typeFilter} categories`
            : `${typeFilter} categories`
        }
        className={cn(
          "relative grid grid-cols-1 gap-2.5",
          !compact && "gap-3 md:grid-cols-2",
          compact && "max-h-[46vh] overflow-y-auto overflow-x-hidden pr-1",
          activeDrag && "select-none"
        )}
      >
        {/* GPU-positioned drop placeholder overlay (zero DOM reordering during drag) */}
        {activeDrag && (
          <div
            ref={placeholderRef}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: `${activeDrag.width}px`,
              height: `${activeDrag.height}px`,
              transform: `translate3d(${activeDrag.initialSlotX}px, ${activeDrag.initialSlotY}px, 0)`,
              transition: activeDrag.reducedMotion
                ? "none"
                : `transform ${SHIFT_DURATION_MS}ms ${DRAG_EASE}, opacity 160ms ease`,
              pointerEvents: "none",
              zIndex: 0,
              willChange: "transform, opacity",
            }}
            className="flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft/75 px-4 text-xs font-bold text-accent"
          >
            Drop here
          </div>
        )}

        {visibleCategories.map((cat, index) => {
          const used = txCountByCategory.get(cat.id) ?? 0;
          const isHolding = holdingId === cat.id;
          const isDraggedOrigin = activeDrag?.id === cat.id;

          return (
            <div
              key={cat.id}
              ref={(el) => {
                if (el) itemRefs.current.set(cat.id, el);
                else itemRefs.current.delete(cat.id);
              }}
              role="listitem"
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
                "mev-card relative z-[1] flex items-center justify-between gap-2 rounded-2xl p-2.5 outline-none sm:p-3",
                !isEditingOrder && !compact && "mev-card-interactive",
                isEditingOrder &&
                  "border-dashed border-accent/35 focus-visible:ring-2 focus-visible:ring-accent",
                isHolding &&
                  "border-accent bg-accent-soft/50 ring-2 ring-accent/40",
                isDraggedOrigin && "pointer-events-none opacity-0"
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                {isEditingOrder && (
                  <button
                    type="button"
                    aria-label={`Drag ${cat.name} to reorder`}
                    title="Drag to reorder"
                    onPointerDown={(e) => startHandlePress(e, cat, used)}
                    onContextMenu={(e) => e.preventDefault()}
                    style={{ WebkitTouchCallout: "none" }}
                    className={cn(
                      "flex h-10 w-9 shrink-0 touch-none select-none items-center justify-center rounded-xl text-accent/85 transition-colors active:bg-accent-soft",
                      activeDrag
                        ? "cursor-grabbing"
                        : "cursor-grab hover:bg-accent-soft hover:text-accent active:cursor-grabbing"
                    )}
                  >
                    <GripVertical className="h-5 w-5" />
                  </button>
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
                    className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent disabled:opacity-30"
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
                    className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground hover:border-accent/40 hover:bg-accent-soft hover:text-accent disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    title="Edit name, icon & color"
                    className="mev-btn flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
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

      {/* Floating drag preview card: outer tracks pointer 1:1, inner scales around grab point */}
      {activeDrag &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={floatingRef}
            aria-hidden="true"
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              width: `${activeDrag.width}px`,
              height: `${activeDrag.height}px`,
              transform: `translate3d(${activeDrag.initialX}px, ${activeDrag.initialY}px, 0)`,
              pointerEvents: "none",
              zIndex: 200,
              willChange: "transform",
            }}
          >
            <div
              ref={floatingInnerRef}
              style={{
                width: "100%",
                height: "100%",
                transformOrigin: `${activeDrag.offsetX}px ${activeDrag.offsetY}px`,
                transform: "scale(1)",
                transition: activeDrag.reducedMotion
                  ? "none"
                  : `transform ${LIFT_DURATION_MS}ms ${DRAG_EASE}, box-shadow ${LIFT_DURATION_MS}ms ease, border-color ${LIFT_DURATION_MS}ms ease`,
                boxShadow: "var(--card-shadow)",
                willChange: "transform",
              }}
              className="flex items-center justify-between gap-2 rounded-2xl border-2 border-accent bg-surface p-2.5 ring-4 ring-accent/20 sm:p-3"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <GripVertical className="h-5 w-5" />
                </span>
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                  style={{ backgroundColor: activeDrag.cat.color }}
                >
                  <CategoryIcon name={activeDrag.cat.icon} className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">
                    {activeDrag.cat.name}
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    {activeDrag.cat.group} • {activeDrag.usedCount}{" "}
                    {activeDrag.usedCount === 1 ? "entry" : "entries"}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 opacity-45">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground">
                  <ArrowUp className="h-3.5 w-3.5" />
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground">
                  <ArrowDown className="h-3.5 w-3.5" />
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted">
                  <Pencil className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>
          </div>,
          document.body
        )}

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

"use client";

import type { CategoryBreakdownItem } from "@/lib/calculations/dashboard";
import { CategoryIcon } from "@/components/ui/category-icon";
import { formatINR } from "@/lib/formatting/currency";

export function TopCategoriesCard({
  categories,
}: {
  categories: CategoryBreakdownItem[];
}) {
  const top = categories.slice(0, 5);

  return (
    <div className="mev-card mev-card-chart animate-fade-up flex h-full flex-col rounded-2xl p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Top Spending Categories
          </h2>
          <p className="text-xs text-muted">Where most of your money went</p>
        </div>
        <span className="rounded-full bg-surface-muted px-2.5 py-1 text-[11px] font-semibold text-muted">
          Top {top.length}
        </span>
      </div>

      {top.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          Add expenses to see top spending categories.
        </p>
      ) : (
        <div className="space-y-3.5">
          {top.map((item) => (
            <div key={item.name} className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                style={{ backgroundColor: item.color }}
              >
                <CategoryIcon name={item.icon} className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {item.name}
                  </p>
                  <span className="shrink-0 text-sm font-bold text-foreground tabular-nums">
                    {formatINR(item.amount)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(4, item.percentage)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                  <span className="w-8 text-right text-[11px] font-semibold text-muted tabular-nums">
                    {item.percentage}%
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

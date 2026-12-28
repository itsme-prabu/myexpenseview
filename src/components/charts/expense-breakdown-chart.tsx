"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { CategoryBreakdownItem } from "@/lib/calculations/dashboard";
import { formatINR } from "@/lib/formatting/currency";

interface LabelProps {
  cx?: number;
  cy?: number;
  midAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
  percent?: number;
}

const RADIAN = Math.PI / 180;

function renderInnerPercentLabel({
  cx = 0,
  cy = 0,
  midAngle = 0,
  innerRadius = 0,
  outerRadius = 0,
  percent = 0,
}: LabelProps) {
  if (percent < 0.08) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.52;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  return (
    <text
      x={x}
      y={y}
      fill="#ffffff"
      textAnchor="middle"
      dominantBaseline="central"
      className="text-[11px] font-bold pointer-events-none"
    >
      {`${Math.round(percent * 100)}%`}
    </text>
  );
}

export function ExpenseBreakdownChart({
  data,
  emptyMessage = "No expenses recorded for this month yet.",
}: {
  data: CategoryBreakdownItem[];
  emptyMessage?: string;
}) {
  const total = data.reduce((acc, item) => acc + item.amount, 0);

  return (
    <div className="mev-card mev-card-chart animate-fade-up flex h-full flex-col rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Expense Breakdown
          </h2>
          <p className="text-xs text-muted">Spending share by category</p>
        </div>
        <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-bold text-foreground tabular-nums">
          {formatINR(total)}
        </span>
      </div>

      {data.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-12 text-sm text-muted">
          {emptyMessage}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-5 sm:flex-row">
          <div className="h-[220px] w-full max-w-[230px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="amount"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={94}
                  paddingAngle={2.5}
                  strokeWidth={2}
                  stroke="var(--bg-card)"
                  labelLine={false}
                  label={renderInnerPercentLabel}
                  isAnimationActive={false}
                >
                  {data.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number, name: string) => [
                    formatINR(value),
                    name,
                  ]}
                  contentStyle={{
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-soft)",
                    borderRadius: "12px",
                    color: "var(--text-primary)",
                    boxShadow: "0 10px 25px -10px rgba(0,0,0,0.2)",
                    fontSize: "12px",
                    fontWeight: 600,
                  }}
                  itemStyle={{ color: "var(--text-primary)" }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <ul className="flex w-full flex-1 flex-col gap-2.5">
            {data.map((item) => (
              <li
                key={item.name}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate font-medium text-foreground">
                    {item.name}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="text-xs font-medium text-muted">
                    {item.percentage}%
                  </span>
                  <span className="text-xs font-bold text-foreground">
                    {formatINR(item.amount)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

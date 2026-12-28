"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/themes/theme-provider";
import { formatCompactINR, formatINR } from "@/lib/formatting/currency";
import type { MonthlyCashflowPoint } from "@/types/finance";

export function IncomeVsExpensesChart({
  data,
}: {
  data: MonthlyCashflowPoint[];
}) {
  const { theme } = useTheme();

  return (
    <div className="mev-card mev-card-chart animate-fade-up flex h-full flex-col rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Income vs Expenses
          </h2>
          <p className="text-xs text-muted">6-month cashflow comparison</p>
        </div>
        <div className="flex items-center gap-3.5 text-xs font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: theme.charts.income }}
            />
            Income
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: theme.charts.expense }}
            />
            Expenses
          </span>
        </div>
      </div>

      <div className="h-[220px] w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 6, left: -12, bottom: 0 }}
            barGap={6}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="var(--border-soft)"
            />
            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--text-muted)", fontSize: 12, fontWeight: 500 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => formatCompactINR(v)}
              tick={{ fill: "var(--text-muted)", fontSize: 11, fontWeight: 500 }}
            />
            <Tooltip
              cursor={{ fill: "var(--accent-soft)", opacity: 0.45 }}
              formatter={(value: number, name: string) => [
                formatINR(value),
                name === "income" ? "Income" : "Expenses",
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
            />
            <Bar
              dataKey="income"
              name="income"
              fill={theme.charts.income}
              radius={[7, 7, 0, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            />
            <Bar
              dataKey="expenses"
              name="expenses"
              fill={theme.charts.expense}
              radius={[7, 7, 0, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/themes/theme-provider";
import { formatCompactINR, formatINR } from "@/lib/formatting/currency";
import type { DailySpendPoint } from "@/types/finance";

export function SpendingTrendChart({ data }: { data: DailySpendPoint[] }) {
  const { theme } = useTheme();
  const strokeColor = theme.charts.savings;

  return (
    <div className="mev-card mev-card-chart animate-fade-up flex h-full flex-col rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">Spending Trend</h2>
          <p className="text-xs text-muted">Daily spending flow this month</p>
        </div>
        <span
          className="rounded-full px-2.5 py-1 text-[11px] font-bold"
          style={{
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent-primary)",
          }}
        >
          Peak{" "}
          {formatCompactINR(Math.max(0, ...data.map((point) => point.amount)))}
        </span>
      </div>

      {data.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-12 text-sm text-muted">
          Add expenses to see your daily spending trend.
        </div>
      ) : (
      <div className="h-[215px] w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
          >
            <defs>
              <linearGradient id="mevSpendGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity={0.35} />
                <stop offset="100%" stopColor={strokeColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="var(--border-soft)"
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--text-muted)", fontSize: 11, fontWeight: 500 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => formatCompactINR(v)}
              tick={{ fill: "var(--text-muted)", fontSize: 11, fontWeight: 500 }}
            />
            <Tooltip
              formatter={(value: number) => [formatINR(value), "Spent"]}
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
            <Area
              type="monotone"
              dataKey="amount"
              stroke={strokeColor}
              strokeWidth={3}
              fill="url(#mevSpendGrad)"
              isAnimationActive={false}
              dot={{
                r: 4.5,
                fill: strokeColor,
                stroke: "var(--bg-card)",
                strokeWidth: 2,
              }}
              activeDot={{ r: 6.5, stroke: "#fff", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      )}
    </div>
  );
}

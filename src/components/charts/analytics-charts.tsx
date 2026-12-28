"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/themes/theme-provider";
import { formatCompactINR, formatINR } from "@/lib/formatting/currency";

export function AnalyticsSpendingOverTimeChart({
  data,
}: {
  data: { label: string; amount: number }[];
}) {
  const { theme } = useTheme();

  return (
    <div className="h-[250px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
        >
          <defs>
            <linearGradient id="analyticsGrad" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={theme.charts.balance}
                stopOpacity={0.32}
              />
              <stop
                offset="100%"
                stopColor={theme.charts.balance}
                stopOpacity={0.02}
              />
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
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCompactINR(v)}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <Tooltip
            formatter={(value: number) => [formatINR(value), "Spent"]}
            contentStyle={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-soft)",
              borderRadius: "12px",
              color: "var(--text-primary)",
              fontSize: "12px",
              fontWeight: 600,
            }}
          />
          <Area
            type="monotone"
            dataKey="amount"
            stroke={theme.charts.balance}
            strokeWidth={3}
            fill="url(#analyticsGrad)"
            isAnimationActive={false}
            dot={{
              r: 4,
              fill: theme.charts.balance,
              stroke: "var(--bg-card)",
              strokeWidth: 2,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AnalyticsPaymentMethodsChart({
  data,
}: {
  data: { method: string; amount: number }[];
}) {
  const { theme } = useTheme();

  return (
    <div className="h-[230px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            horizontal={false}
            stroke="var(--border-soft)"
          />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCompactINR(v)}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="method"
            axisLine={false}
            tickLine={false}
            width={96}
            tick={{
              fill: "var(--text-primary)",
              fontSize: 12,
              fontWeight: 600,
            }}
          />
          <Tooltip
            formatter={(value: number) => [formatINR(value), "Spent"]}
            contentStyle={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-soft)",
              borderRadius: "12px",
              fontSize: "12px",
            }}
          />
          <Bar
            dataKey="amount"
            radius={[0, 8, 8, 0]}
            maxBarSize={26}
            isAnimationActive={false}
          >
            {data.map((item, idx) => (
              <Cell
                key={item.method}
                fill={theme.charts.series[idx % theme.charts.series.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AnalyticsComparisonChart({
  data,
}: {
  data: { label: string; income: number; expenses: number }[];
}) {
  const { theme } = useTheme();

  return (
    <div className="h-[230px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 6, left: -12, bottom: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="var(--border-soft)"
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCompactINR(v)}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <Tooltip
            formatter={(value: number, name: string) => [
              formatINR(value),
              name === "income" ? "Income" : "Expenses",
            ]}
            contentStyle={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-soft)",
              borderRadius: "12px",
              fontSize: "12px",
            }}
          />
          <Bar
            dataKey="income"
            fill={theme.charts.income}
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
          <Bar
            dataKey="expenses"
            fill={theme.charts.expense}
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

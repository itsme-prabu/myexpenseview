export function ChartSkeleton({
  height = 220,
  title,
}: {
  height?: number;
  title?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label={title ? `Loading ${title}` : "Loading chart"}
      className="mev-card flex h-full flex-col rounded-2xl p-5"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <div className="h-4 w-36 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-3 w-44 animate-pulse rounded-md bg-surface-muted" />
        </div>
        <div className="h-6 w-16 animate-pulse rounded-full bg-surface-muted" />
      </div>
      <div
        className="w-full animate-pulse rounded-xl bg-surface-muted/70"
        style={{ height: `${height}px` }}
      />
    </div>
  );
}

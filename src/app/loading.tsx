export default function AppLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading page"
      className="space-y-5"
    >
      <div className="space-y-2 pt-1">
        <div className="h-7 w-56 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-3.5 w-40 animate-pulse rounded-lg bg-surface-muted" />
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="mev-card h-24 animate-pulse rounded-2xl bg-surface-muted/60"
          />
        ))}
      </div>
      <div className="mev-card h-64 animate-pulse rounded-2xl bg-surface-muted/60" />
    </div>
  );
}

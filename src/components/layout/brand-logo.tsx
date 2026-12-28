export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 shadow-inner backdrop-blur-sm">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <rect x="3" y="13" width="4" height="8" rx="1.2" fill="#34d399" />
          <rect x="9.5" y="9" width="4" height="12" rx="1.2" fill="#fbbf24" />
          <rect x="16" y="4" width="4" height="17" rx="1.2" fill="#f25f62" />
          <path
            d="M3.5 9.5L10 5L14.5 7.5L20 2.5"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!compact && (
        <span className="text-lg font-extrabold tracking-tight text-white">
          MyExpense<span className="text-white/85 font-semibold">View</span>
        </span>
      )}
    </div>
  );
}

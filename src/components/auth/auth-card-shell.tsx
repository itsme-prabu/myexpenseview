import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export function AuthCardShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const configured = isSupabaseConfigured();

  return (
    <div className="min-h-screen w-full bg-background flex items-center justify-center pt-[max(1rem,var(--mev-safe-top))] pb-[max(1rem,var(--mev-safe-bottom))] pl-[max(1rem,var(--mev-safe-left))] pr-[max(1rem,var(--mev-safe-right))] sm:p-6">
      <div className="mev-card w-full max-w-4xl overflow-hidden rounded-3xl grid grid-cols-1 lg:grid-cols-12">
        {/* Left brand panel */}
        <div className="mev-sidebar relative hidden flex-col justify-between p-8 lg:col-span-5 lg:flex">
          <Link href="/dashboard" className="focus:outline-none">
            <BrandLogo />
          </Link>

          <div className="my-10 space-y-5">
            <h2 className="text-2xl font-extrabold leading-snug text-white">
              Track every rupee, split with friends, stay effortlessly on budget.
            </h2>
            <ul className="space-y-3 text-sm text-sidebar-muted">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Cloud sync across PC & mobile devices</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Works solo — friends don&apos;t need an account</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>6 colorful themes saved to your profile</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Private records protected with Row Level Security</span>
              </li>
            </ul>
          </div>

          <p className="text-xs text-white/60">
            MyExpenseView • Personal Finance &amp; Shared Expenses
          </p>
        </div>

        {/* Right form panel */}
        <div className="p-6 sm:p-8 lg:col-span-7 flex flex-col justify-center">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <Link
              href="/dashboard?preview=1"
              className="mev-sidebar inline-flex items-center rounded-2xl px-3.5 py-2"
            >
              <BrandLogo />
            </Link>
            <Link
              href="/dashboard?preview=1"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Preview
            </Link>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>

          {!configured && (
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-bold">Supabase is not connected yet</p>
                <p className="leading-relaxed">
                  Add <code className="font-mono font-semibold">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
                  and{" "}
                  <code className="font-mono font-semibold">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                  to <code className="font-mono">.env.local</code>, then run{" "}
                  <code className="font-mono">0001_initial_schema.sql</code>,{" "}
                  <code className="font-mono">0002_savings_and_category_order.sql</code>, and{" "}
                  <code className="font-mono">0003_admin_notifications_phone_approvals.sql</code>.
                  Meanwhile, you can explore the full UI on the{" "}
                  <Link href="/dashboard?preview=1" className="font-bold underline">
                    Dashboard Preview
                  </Link>
                  .
                </p>
              </div>
            </div>
          )}

          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

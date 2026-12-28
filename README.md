# MyExpenseView — Personal Finance & Shared Expense Tracker

A complete, responsive personal finance web application built with **Next.js 15 (TypeScript)**, **Tailwind CSS v4**, **Recharts**, **React Hook Form + Zod**, **Lucide React**, **date-fns**, and **Supabase** (PostgreSQL, Auth, Storage).

Works smoothly on both **PC and mobile** with cloud synchronization across devices — and works **fully solo** even if none of your friends create an account (private Manual Contacts require a name only).

---

## Key Features

- **Dashboard:** Monthly KPI cards (`Total Income`, `Total Expenses`, `Current Balance`, `Savings` & rate, `Budget Remaining`), **Expense Breakdown** donut, **Income vs Expenses** 6-month bar chart, **Spending Trend** area chart, **Budget vs Actual** progress bars, **Top Spending Categories**, **Shared Expense Summary**, **Loan Summary**, and **Recent Transactions** with live edit/delete.
- **6 Switchable Themes:** `Lavender Blue` (default), `Ocean Blue`, `Mint Fresh`, `Sunset`, `Midnight` (dark), and `Rose Gold`. Updates sidebar, cards, buttons, accents, and Recharts palettes — synced to your Supabase profile across devices.
- **Transactions & Recurring Rules:** Searchable, filterable, sortable history with desktop table + mobile card layout, pagination, receipt upload, and daily/weekly/monthly recurring rules (pause/resume/delete).
- **Custom Categories:** Add, rename, recolor, change icons, and safely reassign transactions before deleting a category.
- **Budgets:** Overall monthly budget + per-category limits with customizable warning threshold (80% default) and green/orange/red inline alerts.
- **Analytics:** Custom `From` / `To` date ranges, daily/weekly/monthly spending views, payment-method breakdown, previous-period comparison, and factual observations derived solely from recorded transactions.
- **Reports:** Monthly, Yearly, and Custom reports with selectable sections, RFC-4180 **CSV download**, and clean **Print / Save as PDF** layout.
- **Friends & Manual Contacts:** Search registered users by unique `@username` (public profile only), manage friend requests, and add private **Manual Contacts** by name alone (archived safely if linked to financial history).
- **Shared Expenses & Settlements:** Mix registered friends & manual contacts, exact integer-paise **Equal Split** or validated **Custom Split**, option to record only your personal share to prevent double counting, partial settlement tracking, and confirmation workflow for registered friends.
- **Loans (Money Lent & Borrowed):** Track money lent and borrowed **separately from income and expenses**, with partial repayments, repayment timeline, automatic `Open` / `Partially Repaid` / `Settled` status, and no due dates.
- **Authentication & Profile:** Supabase Auth (`Sign up`, `Login`, `Logout`, `Forgot / Reset Password`), editable display name, unique `@username`, preferred currency (`INR` default with Indian number formatting `₹1,25,000`), and avatar uploads via Supabase Storage.

---

## Project Structure

```text
src/
  app/
    page.tsx, dashboard/    # Main dashboard
    transactions/           # Transactions list & Recurring Rules tab
    budgets/                # Monthly & category budgets
    analytics/              # Visual spending analysis & comparisons
    shared-expenses/        # Bill splitting, Settle Up & history
    friends/                # Registered friends & private manual contacts
    loans/                  # Money Lent & Money Borrowed
    reports/                # CSV export & print-friendly PDF report
    profile/                # Profile, @username, avatar & theme
    settings/               # 6-theme gallery, Category Manager & preferences
    login/, signup/, forgot-password/, reset-password/, auth/callback/
  components/
    auth/, charts/, dashboard/, forms/, layout/, settings/, social/, themes/, ui/
  lib/
    calculations/           # Pure financial, analytics & split math
    constants/              # Category color/icon choices
    data/                   # Isolated demo preview data
    exports/                # RFC-4180 CSV exporter
    formatting/             # Indian rupee (₹) & compact formatters
    supabase/               # Browser, server & middleware clients
    validation/             # Zod schemas
  types/                    # Shared TypeScript interfaces
supabase/
  migrations/
    0001_initial_schema.sql # Complete 12-table schema, triggers, RLS & Storage
```

---

## Local Setup

1. **Install dependencies**

   ```bash
   npm install --legacy-peer-deps
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env.local
   ```

   *(If you leave `.env.local` empty, the app runs gracefully in isolated **Demo Preview Mode** so you can explore every page immediately.)*

3. **Start the dev server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

---

## Connecting Supabase (Cloud Sync & Auth)

1. Create a free project at [https://supabase.com](https://supabase.com).
2. In **Project Settings → API**, copy your **Project URL** and **anon public key** into `.env.local`:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

3. Open **SQL Editor** in Supabase and run:

   ```text
   supabase/migrations/0001_initial_schema.sql
   ```

   This creates:
   - All 12 tables with `NUMERIC(12,2)` currency precision (`profiles`, `categories`, `transactions`, `budgets`, `friendships`, `contacts`, `shared_expenses`, `shared_expense_participants`, `settlements`, `loans`, `loan_repayments`, `recurring_rules`)
   - Auto-provisioning trigger creating a `profiles` row and 41 default categories on signup
   - Row Level Security (RLS) policies keeping personal records strictly private and shared bills limited to participants
   - Storage buckets & policies for `avatars` (public read, owner write) and `receipts` (strictly owner-private)

4. Under **Authentication → URL Configuration**, set:
   - **Site URL:** `http://localhost:3000` (replace with your Vercel URL in production)
   - **Redirect URLs:** `http://localhost:3000/auth/callback` (and `https://YOUR_DOMAIN/auth/callback`)

5. Restart `npm run dev` and visit `/signup` to create your account. New accounts start with a clean, empty personal dashboard.

---

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the project in [Vercel](https://vercel.com).
3. Add environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_SITE_URL` (your production Vercel URL)
4. Add `https://YOUR_VERCEL_DOMAIN/auth/callback` to Supabase Auth Redirect URLs.
5. Deploy.

---

## Verification & User Journeys Supported

- **Journey A:** Sign up → add salary, food & travel expenses → Dashboard updates live.
- **Journey B:** Sign in on phone → exact same cloud-synced Supabase records appear.
- **Journey C:** Settings → create custom category (`Bike Service`) → use in an expense → rename later.
- **Journey D:** Friends → add manual contact (`Ravi`) → Shared Expenses → split ₹1,200 dinner.
- **Journey E:** Loans → lend Ravi ₹2,000 → record ₹500 repayment → ₹1,500 remaining (`Partially Repaid`).
- **Journey F:** Loans → borrow ₹5,000 → repay ₹2,000 → ₹3,000 payable remaining.
- **Journey G:** Shared Expenses → registered friend settlement stays `Pending Confirmation` until confirmed, then reduces balance.
- **Journey H:** Settings → select `Sunset` theme → logout → login on another device → `Sunset` persists.
- **Journey I:** Reports → choose `Custom` date range → **Download CSV** or **Print / Save PDF**.
- **Journey J:** Edit or delete any transaction → Dashboard, Budgets, Analytics, and Reports update consistently.

## Build Status

All 7 stages are complete:
- **Stage 1:** Design system, 6 themes, responsive shell, dashboard layout & charts
- **Stage 2:** Supabase Auth, Profile with `@username` & avatar upload, PostgreSQL schema/RLS/Storage migration
- **Stage 3:** Live Transactions CRUD, Recurring Rules, Budgets CRUD & Custom Category Manager
- **Stage 4:** Analytics page (custom date ranges, comparisons, factual observations) & Reports page (CSV + Print/PDF)
- **Stage 5:** Registered Friends, private Manual Contacts, Shared Expenses (equal/custom splits) & Settlements
- **Stage 6:** Loans (Money Lent & Borrowed, partial repayments & timeline, separate cash movement)
- **Stage 7:** In-app notification badges, polished Settings, mobile polish, cleanup & full documentation

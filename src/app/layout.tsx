import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Script from "next/script";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/themes/theme-provider";
import { AuthProvider } from "@/components/auth/auth-provider";
import { SocialFinanceProvider } from "@/components/social/social-provider";
import { NotificationsProvider } from "@/components/notifications/notifications-provider";
import { DashboardStateProvider } from "@/components/dashboard/dashboard-state-provider";
import { PersistentAppShell } from "@/components/layout/app-shell";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MyExpenseView — Personal Finance & Shared Expense Tracker",
  description:
    "Track income, manage monthly budgets, analyze spending, split bills with friends, and monitor loans in one colorful dashboard.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#eef1fb",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="lavender-blue" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        <ThemeProvider>
          <Script id="restore-theme" strategy="beforeInteractive">
            {`try { const theme = localStorage.getItem("myexpenseview.theme"); if (["lavender-blue", "ocean-blue", "mint-fresh", "sunset", "midnight", "rose-gold"].includes(theme || "")) document.documentElement.setAttribute("data-theme", theme); } catch {}`}
          </Script>
          <AuthProvider>
            <SocialFinanceProvider>
              <NotificationsProvider>
                <DashboardStateProvider>
                  <Suspense
                    fallback={
                      <div
                        aria-busy="true"
                        className="min-h-screen bg-background p-6"
                      >
                        <div className="mev-card mx-auto mt-8 h-64 max-w-5xl animate-pulse rounded-3xl bg-surface-muted/60" />
                      </div>
                    }
                  >
                    <PersistentAppShell>{children}</PersistentAppShell>
                  </Suspense>
                  <Toaster
                    position="top-right"
                    richColors
                    closeButton
                    offset={{ top: "max(16px, var(--mev-safe-top, 0px))", right: 16 }}
                    mobileOffset={{
                      top: "max(12px, var(--mev-safe-top, 0px))",
                      left: 16,
                      right: 16,
                    }}
                  />
                </DashboardStateProvider>
              </NotificationsProvider>
            </SocialFinanceProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

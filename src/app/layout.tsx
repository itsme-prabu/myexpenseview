import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/themes/theme-provider";
import { AuthProvider } from "@/components/auth/auth-provider";
import { SocialFinanceProvider } from "@/components/social/social-provider";
import { DashboardStateProvider } from "@/components/dashboard/dashboard-state-provider";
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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="lavender-blue" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        <ThemeProvider>
          <AuthProvider>
            <SocialFinanceProvider>
              <DashboardStateProvider>
                {children}
                <Toaster position="top-right" richColors closeButton />
              </DashboardStateProvider>
            </SocialFinanceProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { AdminDashboard } from "@/components/admin/admin-dashboard";

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-accent" />
        </div>
      }
    >
      <AdminDashboard />
    </Suspense>
  );
}

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin-guard";

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { adminClient } = auth.ctx;

  const [
    usersCountRes,
    txCountRes,
    pendingUsersRes,
    pendingResetsRes,
    dbStatsRes,
    activityRes,
  ] = await Promise.all([
    adminClient.from("profiles").select("*", { count: "exact", head: true }),
    adminClient
      .from("transactions")
      .select("*", { count: "exact", head: true }),
    adminClient
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("account_status", "pending"),
    adminClient
      .from("password_reset_requests")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending"),
    adminClient.rpc("admin_get_database_stats"),
    adminClient
      .from("account_activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  // Fallback recent activity from profiles if activity logs table isn't migrated yet
  let recentActivity = activityRes.data ?? [];
  let migrationReady = !activityRes.error && !pendingResetsRes.error;

  if (activityRes.error) {
    migrationReady = false;
    const { data: recentProfiles } = await adminClient
      .from("profiles")
      .select("id, display_name, username, created_at")
      .order("created_at", { ascending: false })
      .limit(10);
    recentActivity = (recentProfiles ?? []).map((p) => ({
      id: `profile-${p.id}`,
      action: "account_created",
      summary: `${p.display_name || p.username || "Member"} account created`,
      created_at: p.created_at,
    }));
  }

  return NextResponse.json({
    migrationReady,
    metrics: {
      totalUsers: usersCountRes.count ?? 0,
      totalTransactions: txCountRes.count ?? 0,
      pendingApprovals: pendingUsersRes.error ? 0 : (pendingUsersRes.count ?? 0),
      pendingPasswordResets: pendingResetsRes.error
        ? 0
        : (pendingResetsRes.count ?? 0),
    },
    databaseUsage: dbStatsRes.error ? null : dbStatsRes.data,
    recentActivity,
  });
}

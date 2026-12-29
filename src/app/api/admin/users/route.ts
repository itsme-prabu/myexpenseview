import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { isDesignatedAdminEmail } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { adminClient } = auth.ctx;
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const statusFilter = (searchParams.get("status") ?? "all").toLowerCase();
  const roleFilter = (searchParams.get("role") ?? "all").toLowerCase();

  const [profilesRes, authUsersRes] = await Promise.all([
    adminClient
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false }),
    adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);

  if (profilesRes.error) {
    return NextResponse.json(
      { error: profilesRes.error.message },
      { status: 500 }
    );
  }

  const authMap = new Map<
    string,
    { email: string; lastSignInAt: string | null; createdAt: string }
  >();
  for (const u of authUsersRes.data?.users ?? []) {
    authMap.set(u.id, {
      email: (u.email ?? "").toLowerCase(),
      lastSignInAt: u.last_sign_in_at ?? null,
      createdAt: u.created_at,
    });
  }

  let users = (profilesRes.data ?? []).map((p) => {
    const authUser = authMap.get(p.id as string);
    const email = ((p.email as string | null) ?? authUser?.email ?? "").toLowerCase();
    const role =
      p.role === "admin" || isDesignatedAdminEmail(email) ? "admin" : "user";
    const accountStatus =
      role === "admin"
        ? "approved"
        : p.account_status === "pending" || p.account_status === "rejected"
          ? p.account_status
          : "approved";

    return {
      id: p.id as string,
      displayName: (p.display_name as string) || email.split("@")[0] || "Member",
      username: (p.username as string | null) ?? null,
      email,
      phoneCountryCode: (p.phone_country_code as string | null) ?? null,
      phoneNumber: (p.phone_number as string | null) ?? null,
      phoneVisible: Boolean(p.phone_visible),
      role,
      accountStatus,
      approvalNote: (p.approval_note as string | null) ?? null,
      approvedAt: (p.approved_at as string | null) ?? null,
      mustChangePassword: Boolean(p.must_change_password),
      currency: (p.currency as string) || "INR",
      createdAt: (p.created_at as string) ?? authUser?.createdAt ?? "",
      lastSignInAt: authUser?.lastSignInAt ?? null,
    };
  });

  if (statusFilter !== "all") {
    users = users.filter((u) => u.accountStatus === statusFilter);
  }
  if (roleFilter !== "all") {
    users = users.filter((u) => u.role === roleFilter);
  }
  if (search) {
    users = users.filter((u) => {
      const phoneStr = `${u.phoneCountryCode ?? ""}${u.phoneNumber ?? ""}`;
      return (
        u.displayName.toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search) ||
        (u.username ?? "").toLowerCase().includes(search) ||
        phoneStr.includes(search.replace(/\s+/g, ""))
      );
    });
  }

  return NextResponse.json({ users });
}

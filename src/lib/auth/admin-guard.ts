import crypto from "crypto";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  createAdminSupabaseClient,
  isDesignatedAdminEmail,
} from "@/lib/supabase/admin";
import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AdminContext {
  user: User;
  adminClient: SupabaseClient;
}

export function hashSecretToken(token: string): string {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

export function generateRequestCode(): string {
  const bytes = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `RST-${bytes}`;
}

export function generateRecoveryToken(): string {
  return crypto.randomBytes(12).toString("base64url").toUpperCase();
}

export async function isUserAdmin(
  userId: string,
  email: string | undefined,
  adminClient: SupabaseClient | null,
  sessionClient: SupabaseClient
): Promise<boolean> {
  if (isDesignatedAdminEmail(email)) {
    return true;
  }

  const reader = adminClient ?? sessionClient;
  const { data } = await reader
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  return data?.role === "admin";
}

export async function requireAdmin(): Promise<
  { ok: true; ctx: AdminContext } | { ok: false; response: NextResponse }
> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase is not configured on this server." },
        { status: 503 }
      ),
    };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Server admin key (SUPABASE_SERVICE_ROLE_KEY) is not configured yet. Add it in Vercel / .env.local to enable admin actions.",
        },
        { status: 503 }
      ),
    };
  }

  const adminAllowed = await isUserAdmin(
    user.id,
    user.email,
    adminClient,
    supabase
  );
  if (!adminAllowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, ctx: { user, adminClient } };
}

export async function getAllAdminUserIds(
  adminClient: SupabaseClient
): Promise<string[]> {
  const ids = new Set<string>();

  const { data: roleAdmins } = await adminClient
    .from("profiles")
    .select("id")
    .eq("role", "admin");

  for (const row of roleAdmins ?? []) {
    if (row.id) ids.add(row.id as string);
  }

  const rawEmails = (process.env.ADMIN_EMAILS ?? process.env.ADMIN_EMAIL ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (rawEmails.length > 0) {
    const { data: emailAdmins } = await adminClient
      .from("profiles")
      .select("id, email")
      .in("email", rawEmails);
    for (const row of emailAdmins ?? []) {
      if (row.id) ids.add(row.id as string);
    }
  }

  return Array.from(ids);
}

export async function insertNotificationSafe(
  adminClient: SupabaseClient,
  payload: {
    user_id: string;
    category: string;
    title: string;
    body: string;
    href?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    await adminClient.from("notifications").insert({
      user_id: payload.user_id,
      category: payload.category,
      title: payload.title,
      body: payload.body,
      href: payload.href ?? null,
      metadata: payload.metadata ?? {},
    });
  } catch {
    // Non-blocking: never fail primary workflow if notifications table isn't migrated yet.
  }
}

export async function notifyAdminsSafe(
  adminClient: SupabaseClient,
  payload: {
    category:
      | "admin_new_account"
      | "admin_pending_approval"
      | "admin_password_reset";
    title: string;
    body: string;
    href?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    const adminIds = await getAllAdminUserIds(adminClient);
    if (adminIds.length === 0) return;
    await adminClient.from("notifications").insert(
      adminIds.map((uid) => ({
        user_id: uid,
        category: payload.category,
        title: payload.title,
        body: payload.body,
        href: payload.href ?? null,
        metadata: payload.metadata ?? {},
      }))
    );
  } catch {
    // Non-blocking if migration 0003 hasn't been applied yet.
  }
}

export async function logActivitySafe(
  adminClient: SupabaseClient,
  payload: {
    actor_id?: string | null;
    target_user_id?: string | null;
    action: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    await adminClient.from("account_activity_logs").insert({
      actor_id: payload.actor_id ?? null,
      target_user_id: payload.target_user_id ?? null,
      action: payload.action,
      summary: payload.summary,
      metadata: payload.metadata ?? {},
    });
  } catch {
    // Non-blocking if migration 0003 hasn't been applied yet.
  }
}

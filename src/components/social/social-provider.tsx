"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { createClient } from "@/lib/supabase/client";
import {
  calculateOutstandingDebts,
  type OutstandingDebtRow,
} from "@/lib/calculations/splits";
import {
  DEMO_CURRENT_USER_ID,
  DEMO_FRIEND_DIRECTORY,
  DEMO_FRIEND_REQUESTS,
  DEMO_FRIENDS,
  DEMO_LOANS,
  DEMO_MANUAL_CONTACTS,
  DEMO_SHARED_EXPENSES,
} from "@/lib/data/social-demo";
import type {
  FriendProfile,
  FriendRequestRecord,
  LoanRecord,
  ManualContactRecord,
  ParticipantRef,
  SharedExpenseRecord,
} from "@/types/social";
import type {
  LoanSummaryData,
  SharedExpenseSummaryData,
} from "@/types/finance";
import { createRecordId } from "@/lib/data/submission-identity";

export interface CreateSharedExpenseInput {
  idempotencyKey?: string;
  participantIds?: string[];
  title: string;
  totalAmount: number;
  categoryId?: string | null;
  categoryName: string;
  expenseDate: string;
  paidBy: ParticipantRef;
  splitType: "equal" | "custom";
  note?: string;
  shares: { participant: ParticipantRef; amount: number }[];
}

export interface RecordSettlementInput {
  idempotencyKey?: string;
  debt: OutstandingDebtRow;
  amount: number;
  paymentDate: string;
  note?: string;
}

export interface CreateLoanInput {
  idempotencyKey?: string;
  contactId?: string | null;
  linkedUserId?: string | null;
  contactName: string;
  type: "lent" | "borrowed";
  principalAmount: number;
  loanDate: string;
  note?: string;
}

interface SocialContextValue {
  mode: "cloud" | "demo";
  loadingData: boolean;
  currentUserId: string;
  friends: FriendProfile[];
  friendRequests: FriendRequestRecord[];
  manualContacts: ManualContactRecord[];
  sharedExpenses: SharedExpenseRecord[];
  outstandingDebts: OutstandingDebtRow[];
  loans: LoanRecord[];
  sharedSummary: SharedExpenseSummaryData;
  loanSummary: LoanSummaryData;
  searchUsersByUsername: (query: string) => Promise<FriendProfile[]>;
  sendFriendRequest: (target: FriendProfile) => Promise<boolean>;
  respondFriendRequest: (
    requestId: string,
    accept: boolean
  ) => Promise<boolean>;
  addManualContact: (
    name: string,
    note?: string,
    idempotencyKey?: string
  ) => Promise<ManualContactRecord | null>;
  updateManualContact: (
    id: string,
    name: string,
    note?: string,
    idempotencyKey?: string
  ) => Promise<boolean>;
  archiveOrDeleteContact: (id: string) => Promise<boolean>;
  createSharedExpense: (input: CreateSharedExpenseInput) => Promise<boolean>;
  deleteSharedExpense: (id: string) => Promise<boolean>;
  recordSettlement: (input: RecordSettlementInput) => Promise<boolean>;
  confirmOrRejectSettlement: (
    sharedExpenseId: string,
    settlementId: string,
    accept: boolean
  ) => Promise<boolean>;
  createLoan: (input: CreateLoanInput) => Promise<boolean>;
  updateLoan: (
    id: string,
    updates: {
      contactName: string;
      principalAmount: number;
      loanDate: string;
      note?: string;
    }
  ) => Promise<boolean>;
  deleteLoan: (id: string) => Promise<boolean>;
  recordLoanRepayment: (
    loanId: string,
    amount: number,
    paymentDate: string,
    note?: string,
    idempotencyKey?: string
  ) => Promise<boolean>;
  refreshSocial: () => Promise<void>;
}

const SocialContext = createContext<SocialContextValue | null>(null);

export function SocialFinanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile, configured } = useAuth();
  const userId = user?.id ?? null;
  const isCloud = Boolean(configured && userId);
  const mode: "cloud" | "demo" = isCloud ? "cloud" : "demo";
  const currentUserId = userId ?? DEMO_CURRENT_USER_ID;

  const [friends, setFriends] = useState<FriendProfile[]>(DEMO_FRIENDS);
  const [friendRequests, setFriendRequests] =
    useState<FriendRequestRecord[]>(DEMO_FRIEND_REQUESTS);
  const [manualContacts, setManualContacts] =
    useState<ManualContactRecord[]>(DEMO_MANUAL_CONTACTS);
  const [sharedExpenses, setSharedExpenses] =
    useState<SharedExpenseRecord[]>(DEMO_SHARED_EXPENSES);
  const [loans, setLoans] = useState<LoanRecord[]>(DEMO_LOANS);
  const lastLoadedUserIdRef = useRef<string | null>(null);
  const inFlightSocialRef = useRef<Promise<void> | null>(null);

  const loadCloudSocial = useCallback(async (options?: { force?: boolean }) => {
    if (!userId) return;
    if (!options?.force && lastLoadedUserIdRef.current === userId) {
      return;
    }
    if (inFlightSocialRef.current) {
      return inFlightSocialRef.current;
    }
    const supabase = createClient();
    if (!supabase) return;

    const run = (async () => {
    try {
      const [frRes, ctRes, seRes, lnRes] = await Promise.all([
        supabase
          .from("friendships")
          .select("*")
          .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`),
        supabase
          .from("contacts")
          .select("*")
          .eq("owner_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("shared_expenses")
          .select(
            "*, shared_expense_participants(*), settlements(*)"
          )
          .order("expense_date", { ascending: false }),
        supabase
          .from("loans")
          .select("*, loan_repayments(*)")
          .eq("owner_id", userId)
          .order("loan_date", { ascending: false }),
      ]);
      const failedQuery = [frRes, ctRes, seRes, lnRes].find(
        (result) => result.error
      );
      if (failedQuery?.error) throw failedQuery.error;

      // Fetch profiles for any users referenced in friendships
      const otherIds = new Set<string>();
      for (const row of frRes.data ?? []) {
        if (row.requester_id !== userId) otherIds.add(row.requester_id as string);
        if (row.receiver_id !== userId) otherIds.add(row.receiver_id as string);
      }

      const profileMap = new Map<string, FriendProfile>();
      if (otherIds.size > 0) {
        const idsArray = Array.from(otherIds);
        const { data: rpcProfs, error: rpcErr } = await supabase.rpc(
          "get_public_profiles_by_ids",
          { p_ids: idsArray }
        );
        if (!rpcErr && rpcProfs) {
          for (const p of rpcProfs as Record<string, unknown>[]) {
            profileMap.set(p.id as string, {
              id: p.id as string,
              displayName: (p.display_name as string) || "Friend",
              username: (p.username as string) || "user",
              avatarUrl: (p.avatar_url as string | null) ?? null,
            });
          }
        } else {
          const { data: profs } = await supabase
            .from("profiles")
            .select("id, display_name, username, avatar_url")
            .in("id", idsArray);
          for (const p of profs ?? []) {
            profileMap.set(p.id as string, {
              id: p.id as string,
              displayName: (p.display_name as string) || "Friend",
              username: (p.username as string) || "user",
              avatarUrl: (p.avatar_url as string | null) ?? null,
            });
          }
        }
      }

      const acceptedFriends: FriendProfile[] = [];
      const pendingRequests: FriendRequestRecord[] = [];
      for (const row of frRes.data ?? []) {
        const isRequester = row.requester_id === userId;
        const otherId = (isRequester ? row.receiver_id : row.requester_id) as string;
        const other = profileMap.get(otherId) ?? {
          id: otherId,
          displayName: "Member",
          username: "member",
        };
        if (row.status === "accepted") {
          acceptedFriends.push(other);
        } else if (row.status === "pending") {
          pendingRequests.push({
            id: row.id as string,
            requesterId: row.requester_id as string,
            receiverId: row.receiver_id as string,
            status: "pending",
            createdAt: row.created_at as string,
            otherUser: other,
            direction: isRequester ? "outgoing" : "incoming",
          });
        }
      }
      setFriends(acceptedFriends);
      setFriendRequests(pendingRequests);

      const loadedContacts: ManualContactRecord[] = (ctRes.data ?? []).map(
        (c) => ({
          id: c.id as string,
          name: c.name as string,
          note: (c.note as string | undefined) ?? undefined,
          linkedUserId: (c.linked_user_id as string | null) ?? null,
          archivedAt: (c.archived_at as string | null) ?? null,
          createdAt: c.created_at as string,
        })
      );
      setManualContacts(loadedContacts);

      const contactNameMap = new Map(loadedContacts.map((c) => [c.id, c.name]));

      const loadedExpenses: SharedExpenseRecord[] = (seRes.data ?? []).map(
        (row) => {
          const parts = ((row.shared_expense_participants as Record<string, unknown>[]) ?? []).map(
            (p) => ({
              id: p.id as string,
              sharedExpenseId: p.shared_expense_id as string,
              userId: (p.user_id as string | null) ?? null,
              contactId: (p.contact_id as string | null) ?? null,
              displayName: p.display_name as string,
              shareAmount: Number(p.share_amount),
              isCurrentUser: p.user_id === userId,
            })
          );

          const settlements = ((row.settlements as Record<string, unknown>[]) ?? []).map(
            (s) => ({
              id: s.id as string,
              sharedExpenseId: s.shared_expense_id as string,
              recordedById: s.recorded_by_id as string,
              payerUserId: (s.payer_user_id as string | null) ?? null,
              payerContactId: (s.payer_contact_id as string | null) ?? null,
              receiverUserId: (s.receiver_user_id as string | null) ?? null,
              receiverContactId: (s.receiver_contact_id as string | null) ?? null,
              payerName:
                s.payer_user_id === userId
                  ? "Me"
                  : parts.find(
                      (p) =>
                        (s.payer_user_id && p.userId === s.payer_user_id) ||
                        (s.payer_contact_id && p.contactId === s.payer_contact_id)
                    )?.displayName ?? "Participant",
              receiverName:
                s.receiver_user_id === userId
                  ? "Me"
                  : parts.find(
                      (p) =>
                        (s.receiver_user_id && p.userId === s.receiver_user_id) ||
                        (s.receiver_contact_id &&
                          p.contactId === s.receiver_contact_id)
                    )?.displayName ?? "Participant",
              amount: Number(s.amount),
              paymentDate: s.payment_date as string,
              status: s.status as "pending_confirmation" | "confirmed" | "rejected",
              note: (s.note as string | undefined) ?? undefined,
              createdAt: s.created_at as string,
            })
          );

          const paidByIsMe = row.paid_by_user_id === userId;
          const paidByName = paidByIsMe
            ? "Me"
            : row.paid_by_contact_id
              ? contactNameMap.get(row.paid_by_contact_id as string) ?? "Contact"
              : parts.find((p) => p.userId === row.paid_by_user_id)?.displayName ??
                "Friend";

          return {
            id: row.id as string,
            creatorId: row.creator_id as string,
            title: row.title as string,
            totalAmount: Number(row.total_amount),
            categoryId: (row.category_id as string | null) ?? null,
            categoryName: "Shared",
            paidByUserId: (row.paid_by_user_id as string | null) ?? null,
            paidByContactId: (row.paid_by_contact_id as string | null) ?? null,
            paidByName,
            paidByIsMe,
            expenseDate: row.expense_date as string,
            splitType: row.split_type as "equal" | "custom",
            note: (row.note as string | undefined) ?? undefined,
            participants: parts,
            settlements,
            createdAt: row.created_at as string,
          };
        }
      );
      setSharedExpenses(loadedExpenses);

      const loadedLoans: LoanRecord[] = (lnRes.data ?? []).map((row) => {
        const reps = ((row.loan_repayments as Record<string, unknown>[]) ?? []).map(
          (r) => ({
            id: r.id as string,
            loanId: r.loan_id as string,
            amount: Number(r.amount),
            paymentDate: r.payment_date as string,
            note: (r.note as string | undefined) ?? undefined,
            createdAt: r.created_at as string,
          })
        );
        return {
          id: row.id as string,
          contactId: (row.contact_id as string | null) ?? null,
          linkedUserId: (row.linked_user_id as string | null) ?? null,
          contactName: row.contact_name as string,
          type: row.type as "lent" | "borrowed",
          principalAmount: Number(row.principal_amount),
          loanDate: row.loan_date as string,
          note: (row.note as string | undefined) ?? undefined,
          status: row.status as "open" | "partially_repaid" | "settled",
          repayments: reps,
          createdAt: row.created_at as string,
        };
      });
      setLoans(loadedLoans);
      lastLoadedUserIdRef.current = userId;
    } catch {
      toast.error("Could not load friends and shared expenses.");
    } finally {
      inFlightSocialRef.current = null;
    }
    })();

    inFlightSocialRef.current = run;
    return run;
  }, [userId]);

  useEffect(() => {
    if (isCloud && userId) {
      void loadCloudSocial();
    } else {
      lastLoadedUserIdRef.current = null;
      setFriends(DEMO_FRIENDS);
      setFriendRequests(DEMO_FRIEND_REQUESTS);
      setManualContacts(DEMO_MANUAL_CONTACTS);
      setSharedExpenses(DEMO_SHARED_EXPENSES);
      setLoans(DEMO_LOANS);
    }
  }, [isCloud, userId, loadCloudSocial]);

  const outstandingDebts = useMemo(
    () => calculateOutstandingDebts(sharedExpenses, currentUserId),
    [sharedExpenses, currentUserId]
  );

  const sharedSummary = useMemo<SharedExpenseSummaryData>(() => {
    let youOwe = 0;
    let youAreOwed = 0;
    let pendingConfirmations = 0;
    const openRows = outstandingDebts.filter((r) => r.remainingAmount > 0);
    for (const row of openRows) {
      if (row.direction === "you_owe") youOwe += row.remainingAmount;
      else youAreOwed += row.remainingAmount;
      if (row.status === "Pending Confirmation") pendingConfirmations += 1;
    }

    return {
      youOwe: Math.round(youOwe * 100) / 100,
      youAreOwed: Math.round(youAreOwed * 100) / 100,
      pendingConfirmations,
      activeBills: sharedExpenses.length,
      items: openRows.slice(0, 3).map((r) => ({
        id: r.id,
        name: r.personName,
        contactType: r.contactType,
        direction: r.direction,
        amount: r.remainingAmount,
        title: r.expenseTitle,
      })),
    };
  }, [outstandingDebts, sharedExpenses.length]);

  const loanSummary = useMemo<LoanSummaryData>(() => {
    let totalLent = 0;
    let totalBorrowed = 0;
    let lentRepaid = 0;
    let borrowedRepaid = 0;
    let activeLoans = 0;

    for (const l of loans) {
      const repaid = l.repayments.reduce((a, r) => a + r.amount, 0);
      if (l.type === "lent") {
        totalLent += l.principalAmount;
        lentRepaid += repaid;
      } else {
        totalBorrowed += l.principalAmount;
        borrowedRepaid += repaid;
      }
      if (l.status !== "settled") activeLoans += 1;
    }

    return {
      totalLent,
      totalBorrowed,
      lentRepaid,
      borrowedRepaid,
      activeLoans,
      recentLoans: loans.slice(0, 3).map((l) => ({
        id: l.id,
        contactName: l.contactName,
        type: l.type,
        principal: l.principalAmount,
        repaid: l.repayments.reduce((a, r) => a + r.amount, 0),
        status:
          l.status === "settled"
            ? "Settled"
            : l.status === "partially_repaid"
              ? "Partially Repaid"
              : "Open",
      })),
    };
  }, [loans]);

  // Friends search
  const searchUsersByUsername = useCallback(
    async (query: string): Promise<FriendProfile[]> => {
      const clean = query.trim().replace(/^@/, "").toLowerCase();
      if (!clean) return [];

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return [];
        const { data: rpcData, error: rpcErr } = await supabase.rpc(
          "search_public_profiles",
          { p_query: clean }
        );
        if (!rpcErr && rpcData) {
          return (rpcData as Record<string, unknown>[]).map((p) => ({
            id: p.id as string,
            displayName: (p.display_name as string) || "Member",
            username: (p.username as string) || "",
            avatarUrl: (p.avatar_url as string | null) ?? null,
          }));
        }
        const { data } = await supabase
          .from("profiles")
          .select("id, display_name, username, avatar_url")
          .ilike("username", `%${clean}%`)
          .neq("id", user.id)
          .limit(10);
        return (data ?? []).map((p) => ({
          id: p.id as string,
          displayName: (p.display_name as string) || "Member",
          username: (p.username as string) || "",
          avatarUrl: (p.avatar_url as string | null) ?? null,
        }));
      }

      return DEMO_FRIEND_DIRECTORY.filter(
        (f) =>
          f.username.toLowerCase().includes(clean) ||
          f.displayName.toLowerCase().includes(clean)
      );
    },
    [isCloud, user]
  );

  const sendFriendRequest = useCallback(
    async (target: FriendProfile): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase.from("friendships").insert({
          requester_id: user.id,
          receiver_id: target.id,
          status: "pending",
        });
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      if (
        friends.some((f) => f.id === target.id) ||
        friendRequests.some((r) => r.otherUser.id === target.id)
      ) {
        toast.info(`Already connected or pending with @${target.username}`);
        return false;
      }
      setFriendRequests((prev) => [
        {
          id: `fr-${Date.now()}`,
          requesterId: currentUserId,
          receiverId: target.id,
          status: "pending",
          createdAt: new Date().toISOString(),
          otherUser: target,
          direction: "outgoing",
        },
        ...prev,
      ]);
      return true;
    },
    [isCloud, user, loadCloudSocial, friends, friendRequests, currentUserId]
  );

  const respondFriendRequest = useCallback(
    async (requestId: string, accept: boolean): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("friendships")
          .update({ status: accept ? "accepted" : "rejected" })
          .eq("id", requestId);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      const req = friendRequests.find((r) => r.id === requestId);
      setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
      if (accept && req) {
        setFriends((prev) =>
          prev.some((f) => f.id === req.otherUser.id)
            ? prev
            : [...prev, req.otherUser]
        );
      }
      return true;
    },
    [isCloud, user, loadCloudSocial, friendRequests]
  );

  const addManualContact = useCallback(
    async (
      name: string,
      note?: string,
      idempotencyKey?: string
    ): Promise<ManualContactRecord | null> => {
      const trimmed = name.trim();
      if (!trimmed) return null;

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return null;
        const { data, error } = await supabase
          .from("contacts")
          .upsert({
            ...(idempotencyKey ? { id: idempotencyKey } : {}),
            owner_id: user.id,
            name: trimmed,
            note: note?.trim() || null,
          }, { onConflict: "id" })
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message ?? "Failed to add contact");
          return null;
        }
        const created = {
          id: data.id as string,
          name: data.name as string,
          note: (data.note as string | undefined) ?? undefined,
          createdAt: data.created_at as string,
        };
        setManualContacts((prev) =>
          prev.some((contact) => contact.id === created.id)
            ? prev
            : [created, ...prev]
        );
        void loadCloudSocial({ force: true });
        return created;
      }

      const created: ManualContactRecord = {
        id: `c-${Date.now()}`,
        name: trimmed,
        note: note?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      setManualContacts((prev) => [created, ...prev]);
      return created;
    },
    [isCloud, user, loadCloudSocial]
  );

  const updateManualContact = useCallback(
    async (id: string, name: string, note?: string): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("contacts")
          .update({ name: name.trim(), note: note?.trim() || null })
          .eq("id", id)
          .eq("owner_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      setManualContacts((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, name: name.trim(), note: note?.trim() } : c
        )
      );
      return true;
    },
    [isCloud, user, loadCloudSocial]
  );

  const archiveOrDeleteContact = useCallback(
    async (id: string): Promise<boolean> => {
      const usedInHistory =
        sharedExpenses.some((se) =>
          se.participants.some((p) => p.contactId === id)
        ) || loans.some((l) => l.contactId === id);

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        if (usedInHistory) {
          const { error } = await supabase
            .from("contacts")
            .update({ archived_at: new Date().toISOString() })
            .eq("id", id)
            .eq("owner_id", user.id);
          if (error) {
            toast.error(error.message);
            return false;
          }
        } else {
          const { error } = await supabase
            .from("contacts")
            .delete()
            .eq("id", id)
            .eq("owner_id", user.id);
          if (error) {
            toast.error(error.message);
            return false;
          }
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      if (usedInHistory) {
        setManualContacts((prev) =>
          prev.map((c) =>
            c.id === id ? { ...c, archivedAt: new Date().toISOString() } : c
          )
        );
      } else {
        setManualContacts((prev) => prev.filter((c) => c.id !== id));
      }
      return true;
    },
    [isCloud, user, loadCloudSocial, sharedExpenses, loans]
  );

  const createSharedExpense = useCallback(
    async (input: CreateSharedExpenseInput): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;

        const sharedExpenseId = input.idempotencyKey ?? createRecordId();
        const { data: se, error: seErr } = await supabase
          .from("shared_expenses")
          .upsert({
            id: sharedExpenseId,
            creator_id: user.id,
            title: input.title,
            total_amount: input.totalAmount,
            category_id: input.categoryId || null,
            paid_by_user_id:
              input.paidBy.kind === "me"
                ? user.id
                : input.paidBy.userId ?? null,
            paid_by_contact_id:
              input.paidBy.kind === "manual"
                ? input.paidBy.contactId ?? null
                : null,
            expense_date: input.expenseDate,
            split_type: input.splitType,
            note: input.note || null,
          }, { onConflict: "id" })
          .select("id")
          .single();

        if (seErr || !se) {
          toast.error(seErr?.message ?? "Failed to create shared expense");
          return false;
        }

        const participantRows = input.shares.map((s, idx) => ({
          ...(input.participantIds?.[idx]
            ? { id: input.participantIds[idx] }
            : {}),
          shared_expense_id: se.id,
          user_id:
            s.participant.kind === "me"
              ? user.id
              : s.participant.userId ?? null,
          contact_id:
            s.participant.kind === "manual"
              ? s.participant.contactId ?? null
              : null,
          display_name:
            s.participant.kind === "me"
              ? profile?.display_name || "Me"
              : s.participant.displayName,
          share_amount: s.amount,
        }));

        const { error: partErr } = await supabase
          .from("shared_expense_participants")
          .upsert(participantRows, { onConflict: "id", ignoreDuplicates: true });

        if (partErr) {
          toast.error(partErr.message);
          return false;
        }

        const createdExpense: SharedExpenseRecord = {
          id: se.id as string,
          creatorId: user.id,
          title: input.title,
          totalAmount: input.totalAmount,
          categoryId: input.categoryId ?? null,
          categoryName: input.categoryName,
          paidByUserId:
            input.paidBy.kind === "me"
              ? user.id
              : input.paidBy.userId ?? null,
          paidByContactId:
            input.paidBy.kind === "manual"
              ? input.paidBy.contactId ?? null
              : null,
          paidByName: input.paidBy.displayName,
          paidByIsMe: input.paidBy.kind === "me",
          expenseDate: input.expenseDate,
          splitType: input.splitType,
          note: input.note,
          participants: input.shares.map((share, idx) => ({
            id: input.participantIds?.[idx] ?? createRecordId(),
            sharedExpenseId: se.id as string,
            userId:
              share.participant.kind === "me"
                ? user.id
                : share.participant.userId ?? null,
            contactId:
              share.participant.kind === "manual"
                ? share.participant.contactId ?? null
                : null,
            displayName: share.participant.displayName,
            shareAmount: share.amount,
            isCurrentUser: share.participant.kind === "me",
          })),
          settlements: [],
          createdAt: new Date().toISOString(),
        };
        setSharedExpenses((prev) =>
          prev.some((expense) => expense.id === createdExpense.id)
            ? prev.map((expense) =>
                expense.id === createdExpense.id ? createdExpense : expense
              )
            : [createdExpense, ...prev]
        );
        void loadCloudSocial({ force: true });
        return true;
      }

      const seId = `se-${Date.now()}`;
      const newExpense: SharedExpenseRecord = {
        id: seId,
        creatorId: currentUserId,
        title: input.title,
        totalAmount: input.totalAmount,
        categoryId: input.categoryId ?? null,
        categoryName: input.categoryName,
        paidByUserId:
          input.paidBy.kind === "me"
            ? currentUserId
            : input.paidBy.userId ?? null,
        paidByContactId:
          input.paidBy.kind === "manual"
            ? input.paidBy.contactId ?? null
            : null,
        paidByName:
          input.paidBy.kind === "me" ? "Me" : input.paidBy.displayName,
        paidByIsMe: input.paidBy.kind === "me",
        expenseDate: input.expenseDate,
        splitType: input.splitType,
        note: input.note,
        participants: input.shares.map((s, idx) => ({
          id: `p-${Date.now()}-${idx}`,
          sharedExpenseId: seId,
          userId:
            s.participant.kind === "me"
              ? currentUserId
              : s.participant.userId ?? null,
          contactId:
            s.participant.kind === "manual"
              ? s.participant.contactId ?? null
              : null,
          displayName: s.participant.displayName,
          shareAmount: s.amount,
          isCurrentUser: s.participant.kind === "me",
        })),
        settlements: [],
        createdAt: new Date().toISOString(),
      };
      setSharedExpenses((prev) => [newExpense, ...prev]);
      return true;
    },
    [isCloud, user, profile?.display_name, loadCloudSocial, currentUserId]
  );

  const deleteSharedExpense = useCallback(
    async (id: string): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("shared_expenses")
          .delete()
          .eq("id", id)
          .eq("creator_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      setSharedExpenses((prev) => prev.filter((e) => e.id !== id));
      return true;
    },
    [isCloud, user, loadCloudSocial]
  );

  const recordSettlement = useCallback(
    async (input: RecordSettlementInput): Promise<boolean> => {
      const { debt, amount, paymentDate, note } = input;
      if (amount <= 0 || amount > debt.remainingAmount + 0.001) {
        toast.error("Payment amount cannot exceed remaining balance.");
        return false;
      }

      // Registered friends require confirmation when payer is a registered user (unless manual contact)
      const needsConfirmation = debt.contactType === "registered";
      const status = needsConfirmation ? "pending_confirmation" : "confirmed";

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const settlementId = input.idempotencyKey ?? createRecordId();
        const { error } = await supabase.from("settlements").upsert({
          id: settlementId,
          shared_expense_id: debt.sharedExpenseId,
          recorded_by_id: user.id,
          payer_user_id: debt.payerUserId ?? null,
          payer_contact_id: debt.payerContactId ?? null,
          receiver_user_id: debt.receiverUserId ?? null,
          receiver_contact_id: debt.receiverContactId ?? null,
          amount,
          payment_date: paymentDate,
          status,
          note: note?.trim() || null,
        }, { onConflict: "id", ignoreDuplicates: true });
        if (error) {
          toast.error(error.message);
          return false;
        }
        setSharedExpenses((prev) =>
          prev.map((expense) =>
            expense.id !== debt.sharedExpenseId
              ? expense
              : {
                  ...expense,
                  settlements: [
                    {
                      id: settlementId,
                      sharedExpenseId: expense.id,
                      recordedById: user.id,
                      payerUserId: debt.payerUserId ?? null,
                      payerContactId: debt.payerContactId ?? null,
                      receiverUserId: debt.receiverUserId ?? null,
                      receiverContactId: debt.receiverContactId ?? null,
                      payerName:
                        debt.direction === "you_owe" ? "Me" : debt.personName,
                      receiverName:
                        debt.direction === "owed_to_you" ? "Me" : debt.personName,
                      amount,
                      paymentDate,
                      status,
                      note: note?.trim() || undefined,
                      createdAt: new Date().toISOString(),
                    },
                    ...expense.settlements.filter(
                      (settlement) => settlement.id !== settlementId
                    ),
                  ],
                }
          )
        );
        void loadCloudSocial({ force: true });
        return true;
      }

      setSharedExpenses((prev) =>
        prev.map((exp) => {
          if (exp.id !== debt.sharedExpenseId) return exp;
          return {
            ...exp,
            settlements: [
              {
                id: `set-${Date.now()}`,
                sharedExpenseId: exp.id,
                recordedById: currentUserId,
                payerUserId: debt.payerUserId ?? null,
                payerContactId: debt.payerContactId ?? null,
                receiverUserId: debt.receiverUserId ?? null,
                receiverContactId: debt.receiverContactId ?? null,
                payerName:
                  debt.direction === "you_owe" ? "Me" : debt.personName,
                receiverName:
                  debt.direction === "owed_to_you" ? "Me" : debt.personName,
                amount,
                paymentDate,
                status,
                note: note?.trim() || undefined,
                createdAt: new Date().toISOString(),
              },
              ...exp.settlements,
            ],
          };
        })
      );
      return true;
    },
    [isCloud, user, loadCloudSocial, currentUserId]
  );

  const confirmOrRejectSettlement = useCallback(
    async (
      sharedExpenseId: string,
      settlementId: string,
      accept: boolean
    ): Promise<boolean> => {
      const nextStatus = accept ? "confirmed" : "rejected";
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("settlements")
          .update({ status: nextStatus })
          .eq("id", settlementId);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      setSharedExpenses((prev) =>
        prev.map((exp) => {
          if (exp.id !== sharedExpenseId) return exp;
          return {
            ...exp,
            settlements: exp.settlements.map((s) =>
              s.id === settlementId ? { ...s, status: nextStatus } : s
            ),
          };
        })
      );
      return true;
    },
    [isCloud, user, loadCloudSocial]
  );

  // Loans actions (used in Stage 6)
  const createLoan = useCallback(
    async (input: CreateLoanInput): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const loanId = input.idempotencyKey ?? createRecordId();
        const { error } = await supabase.from("loans").upsert({
          id: loanId,
          owner_id: user.id,
          contact_id: input.contactId ?? null,
          linked_user_id: input.linkedUserId ?? null,
          contact_name: input.contactName,
          type: input.type,
          principal_amount: input.principalAmount,
          loan_date: input.loanDate,
          note: input.note?.trim() || null,
          status: "open",
        }, { onConflict: "id", ignoreDuplicates: true });
        if (error) {
          toast.error(error.message);
          return false;
        }
        const newLoan: LoanRecord = {
          id: loanId,
          contactId: input.contactId ?? null,
          linkedUserId: input.linkedUserId ?? null,
          contactName: input.contactName,
          type: input.type,
          principalAmount: input.principalAmount,
          loanDate: input.loanDate,
          note: input.note?.trim() || undefined,
          status: "open",
          repayments: [],
          createdAt: new Date().toISOString(),
        };
        setLoans((prev) =>
          prev.some((loan) => loan.id === loanId)
            ? prev.map((loan) => (loan.id === loanId ? newLoan : loan))
            : [newLoan, ...prev]
        );
        void loadCloudSocial({ force: true });
        return true;
      }

      const newLoan: LoanRecord = {
        id: `ln-${Date.now()}`,
        contactId: input.contactId ?? null,
        linkedUserId: input.linkedUserId ?? null,
        contactName: input.contactName,
        type: input.type,
        principalAmount: input.principalAmount,
        loanDate: input.loanDate,
        note: input.note?.trim() || undefined,
        status: "open",
        repayments: [],
        createdAt: new Date().toISOString(),
      };
      setLoans((prev) => [newLoan, ...prev]);
      return true;
    },
    [isCloud, user, loadCloudSocial]
  );

  const updateLoan = useCallback(
    async (
      id: string,
      updates: {
        contactName: string;
        principalAmount: number;
        loanDate: string;
        note?: string;
      }
    ): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const target = loans.find((l) => l.id === id);
        const repaid =
          target?.repayments.reduce((a, r) => a + r.amount, 0) ?? 0;
        const status =
          repaid >= updates.principalAmount
            ? "settled"
            : repaid > 0
              ? "partially_repaid"
              : "open";
        const { error } = await supabase
          .from("loans")
          .update({
            contact_name: updates.contactName,
            principal_amount: updates.principalAmount,
            loan_date: updates.loanDate,
            note: updates.note?.trim() || null,
            status,
          })
          .eq("id", id)
          .eq("owner_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }

      setLoans((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          const repaid = l.repayments.reduce((a, r) => a + r.amount, 0);
          const status =
            repaid >= updates.principalAmount
              ? "settled"
              : repaid > 0
                ? "partially_repaid"
                : "open";
          return {
            ...l,
            contactName: updates.contactName,
            principalAmount: updates.principalAmount,
            loanDate: updates.loanDate,
            note: updates.note?.trim() || undefined,
            status,
          };
        })
      );
      return true;
    },
    [isCloud, user, loadCloudSocial, loans]
  );

  const deleteLoan = useCallback(
    async (id: string): Promise<boolean> => {
      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const { error } = await supabase
          .from("loans")
          .delete()
          .eq("id", id)
          .eq("owner_id", user.id);
        if (error) {
          toast.error(error.message);
          return false;
        }
        await loadCloudSocial({ force: true });
        return true;
      }
      setLoans((prev) => prev.filter((l) => l.id !== id));
      return true;
    },
    [isCloud, user, loadCloudSocial]
  );

  const recordLoanRepayment = useCallback(
    async (
      loanId: string,
      amount: number,
      paymentDate: string,
      note?: string,
      idempotencyKey?: string
    ): Promise<boolean> => {
      const target = loans.find((l) => l.id === loanId);
      if (!target) return false;
      const alreadyRepaid = target.repayments.reduce((a, r) => a + r.amount, 0);
      const remaining = Math.max(0, target.principalAmount - alreadyRepaid);

      if (amount <= 0 || amount > remaining + 0.001) {
        toast.error("Repayment cannot exceed remaining balance.");
        return false;
      }

      const nextRepaid = alreadyRepaid + amount;
      const nextStatus =
        nextRepaid >= target.principalAmount - 0.001
          ? "settled"
          : "partially_repaid";

      if (isCloud && user) {
        const supabase = createClient();
        if (!supabase) return false;
        const repaymentId = idempotencyKey ?? createRecordId();
        const { error } = await supabase.from("loan_repayments").upsert({
          id: repaymentId,
          loan_id: loanId,
          owner_id: user.id,
          amount,
          payment_date: paymentDate,
          note: note?.trim() || null,
        }, { onConflict: "id", ignoreDuplicates: true });
        if (error) {
          toast.error(error.message);
          return false;
        }
        const { error: statusError } = await supabase
          .from("loans")
          .update({ status: nextStatus })
          .eq("id", loanId)
          .eq("owner_id", user.id);
        if (statusError) {
          toast.error(statusError.message);
          return false;
        }
        setLoans((prev) =>
          prev.map((loan) =>
            loan.id !== loanId
              ? loan
              : {
                  ...loan,
                  status: nextStatus,
                  repayments: [
                    {
                      id: repaymentId,
                      loanId,
                      amount,
                      paymentDate,
                      note: note?.trim() || undefined,
                      createdAt: new Date().toISOString(),
                    },
                    ...loan.repayments.filter(
                      (repayment) => repayment.id !== repaymentId
                    ),
                  ],
                }
          )
        );
        void loadCloudSocial({ force: true });
        return true;
      }

      setLoans((prev) =>
        prev.map((l) =>
          l.id !== loanId
            ? l
            : {
                ...l,
                status: nextStatus,
                repayments: [
                  {
                    id: `lr-${Date.now()}`,
                    loanId,
                    amount,
                    paymentDate,
                    note: note?.trim() || undefined,
                    createdAt: new Date().toISOString(),
                  },
                  ...l.repayments,
                ],
              }
        )
      );
      return true;
    },
    [isCloud, user, loadCloudSocial, loans]
  );

  const value = useMemo(
    () => ({
      mode,
      loadingData: isCloud && lastLoadedUserIdRef.current !== userId,
      currentUserId,
      friends,
      friendRequests,
      manualContacts,
      sharedExpenses,
      outstandingDebts,
      loans,
      sharedSummary,
      loanSummary,
      searchUsersByUsername,
      sendFriendRequest,
      respondFriendRequest,
      addManualContact,
      updateManualContact,
      archiveOrDeleteContact,
      createSharedExpense,
      deleteSharedExpense,
      recordSettlement,
      confirmOrRejectSettlement,
      createLoan,
      updateLoan,
      deleteLoan,
      recordLoanRepayment,
      refreshSocial: () => loadCloudSocial({ force: true }),
    }),
    [
      mode,
      isCloud,
      userId,
      currentUserId,
      friends,
      friendRequests,
      manualContacts,
      sharedExpenses,
      outstandingDebts,
      loans,
      sharedSummary,
      loanSummary,
      searchUsersByUsername,
      sendFriendRequest,
      respondFriendRequest,
      addManualContact,
      updateManualContact,
      archiveOrDeleteContact,
      createSharedExpense,
      deleteSharedExpense,
      recordSettlement,
      confirmOrRejectSettlement,
      createLoan,
      updateLoan,
      deleteLoan,
      recordLoanRepayment,
      loadCloudSocial,
    ]
  );

  return (
    <SocialContext.Provider value={value}>{children}</SocialContext.Provider>
  );
}

export function useSocialFinance() {
  const ctx = useContext(SocialContext);
  if (!ctx) {
    throw new Error(
      "useSocialFinance must be used inside SocialFinanceProvider"
    );
  }
  return ctx;
}

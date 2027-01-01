"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Archive,
  Check,
  Loader2,
  Pencil,
  Search,
  Share2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { useSocialFinance } from "@/components/social/social-provider";
import type { FriendProfile, ManualContactRecord } from "@/types/social";
import {
  getSubmissionIdentity,
  type SubmissionIdentity,
} from "@/lib/data/submission-identity";

export default function FriendsPage() {
  const {
    friends,
    friendRequests,
    manualContacts,
    searchUsersByUsername,
    sendFriendRequest,
    respondFriendRequest,
    addManualContact,
    updateManualContact,
    archiveOrDeleteContact,
  } = useSocialFinance();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<FriendProfile[]>([]);
  const [searching, setSearching] = useState(false);

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] =
    useState<ManualContactRecord | null>(null);
  const [contactName, setContactName] = useState("");
  const [contactNote, setContactNote] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [requestingFriendId, setRequestingFriendId] = useState<string | null>(null);
  const savingContactRef = useRef(false);
  const contactSubmissionRef = useRef<SubmissionIdentity | null>(null);

  const activeContacts = manualContacts.filter((c) => !c.archivedAt);
  const archivedContacts = manualContacts.filter((c) => c.archivedAt);
  const incomingRequests = friendRequests.filter(
    (r) => r.direction === "incoming"
  );
  const outgoingRequests = friendRequests.filter(
    (r) => r.direction === "outgoing"
  );

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const results = await searchUsersByUsername(searchQuery);
      setSearchResults(results);
    } finally {
      setSearching(false);
    }
  };

  const openAddContact = () => {
    setEditingContact(null);
    setContactName("");
    setContactNote("");
    setContactModalOpen(true);
  };

  const openEditContact = (c: ManualContactRecord) => {
    setEditingContact(c);
    setContactName(c.name);
    setContactNote(c.note ?? "");
    setContactModalOpen(true);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingContactRef.current) return;
    if (!contactName.trim()) {
      toast.error("Enter a contact name.");
      return;
    }

    savingContactRef.current = true;
    setSavingContact(true);
    try {
    if (editingContact) {
      const ok = await updateManualContact(
        editingContact.id,
        contactName,
        contactNote
      );
      if (ok) {
        toast.success("Contact updated");
        setContactModalOpen(false);
      }
    } else {
      const submission = getSubmissionIdentity(
        contactSubmissionRef,
        JSON.stringify({ name: contactName.trim(), note: contactNote.trim() })
      );
      const created = await addManualContact(
        contactName,
        contactNote,
        submission.id
      );
      if (created) {
        contactSubmissionRef.current = null;
        toast.success(`Added ${created.name} as a private contact`);
        setContactModalOpen(false);
      }
    }
    } finally {
      savingContactRef.current = false;
      setSavingContact(false);
    }
  };

  return (
    <AppShell
      title="Friends & Contacts"
      subtitle="Registered friends and private manual contacts (no account required)"
    >
      <div className="space-y-5">
        {/* Top Search & Add Manual Contact Bar */}
        <section className="mev-card mev-card-wide rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form
              onSubmit={handleSearch}
              className="flex min-w-[240px] flex-1 items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search registered users by @username (e.g., arun23)"
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-10 pr-3 text-sm text-foreground outline-none transition focus:border-accent focus:bg-surface"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="mev-btn h-11 rounded-xl border border-border bg-surface-muted px-4 text-xs font-bold text-foreground hover:border-accent/40 hover:bg-accent-soft"
              >
                {searching ? "Searching..." : "Search"}
              </button>
            </form>

            <button
              type="button"
              onClick={openAddContact}
              className="mev-cta inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-xs font-bold sm:text-sm"
            >
              <UserPlus className="h-4 w-4" />
              Add Contact
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Search Results (Public profiles only)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {searchResults.map((user) => {
                  const isFriend = friends.some((f) => f.id === user.id);
                  const isPending = friendRequests.some(
                    (r) => r.otherUser.id === user.id
                  );
                  return (
                    <div
                      key={user.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/60 px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
                          {user.displayName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">
                            {user.displayName}
                          </p>
                          <p className="truncate text-xs text-muted">
                            @{user.username}
                          </p>
                        </div>
                      </div>
                      {isFriend ? (
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                          Friend
                        </span>
                      ) : isPending ? (
                        <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                          Pending
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            if (requestingFriendId) return;
                            setRequestingFriendId(user.id);
                            try {
                              const ok = await sendFriendRequest(user);
                              if (ok) {
                                toast.success(
                                  `Friend request sent to @${user.username}`
                                );
                              }
                            } finally {
                              setRequestingFriendId(null);
                            }
                          }}
                          disabled={requestingFriendId !== null}
                          className="rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-white transition hover:opacity-90 disabled:opacity-60"
                        >
                          {requestingFriendId === user.id ? "Sending…" : "Add Friend"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Friend Requests */}
        {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
          <section className="mev-card mev-card-wide rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-foreground">
              Friend Requests
            </h2>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {incomingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/60 p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-xs font-bold text-violet-600 dark:text-violet-300">
                      {req.otherUser.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">
                        {req.otherUser.displayName}
                      </p>
                      <p className="truncate text-xs text-muted">
                        @{req.otherUser.username} wants to connect
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await respondFriendRequest(req.id, true);
                        if (ok) toast.success("Friend request accepted");
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-emerald-500 px-3 text-[11px] font-bold text-white hover:bg-emerald-600"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await respondFriendRequest(req.id, false);
                        if (ok) toast.info("Request rejected");
                      }}
                      className="inline-flex h-8 items-center rounded-full border border-border px-2.5 text-[11px] font-semibold text-muted hover:text-rose-500"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
              {outgoingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {req.otherUser.displayName}
                    </p>
                    <p className="truncate text-xs text-muted">
                      @{req.otherUser.username} • Sent
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    Pending
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Registered Friends */}
        <section className="mev-card mev-card-wide rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="h-4.5 w-4.5 text-accent" />
            <h2 className="text-base font-bold text-foreground">
              Registered Friends ({friends.length})
            </h2>
          </div>

          {friends.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">
              No registered friends yet — you can search by @username or use
              private manual contacts below.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {friends.map((friend) => (
                <div
                  key={friend.id}
                  className="mev-pressable flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-muted/50 p-3.5 hover:border-accent/35 hover:bg-surface-muted"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-extrabold text-accent">
                      {friend.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">
                        {friend.displayName}
                      </p>
                      <p className="truncate text-xs text-muted">
                        @{friend.username}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/shared-expenses"
                    className="mev-btn inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface px-3 text-[11px] font-bold text-accent shadow-xs ring-1 ring-border hover:bg-accent-soft"
                  >
                    <Share2 className="h-3 w-3" />
                    Share
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Manual Contacts (private, no account needed) */}
        <section className="mev-card mev-card-wide rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Manual Contacts ({activeContacts.length})
              </h2>
              <p className="text-xs text-muted">
                Private to you — use them for shared bills, money lent, and
                money borrowed even if they never sign up.
              </p>
            </div>
          </div>

          {activeContacts.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm text-muted">No manual contacts added yet.</p>
              <button
                type="button"
                onClick={openAddContact}
                className="text-xs font-bold text-accent hover:underline"
              >
                + Add your first contact by name
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeContacts.map((contact) => (
                <div
                  key={contact.id}
                  className="mev-pressable flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-muted/50 p-3.5 hover:border-accent/35 hover:bg-surface-muted"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                      {contact.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">
                        {contact.name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {contact.note || "Private contact"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditContact(contact)}
                      aria-label={`Edit ${contact.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await archiveOrDeleteContact(contact.id);
                        if (ok) {
                          toast.success(
                            `${contact.name} removed (history preserved if linked)`
                          );
                        }
                      }}
                      aria-label={`Archive or delete ${contact.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-amber-500/15 hover:text-amber-600"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {archivedContacts.length > 0 && (
            <div className="border-t border-border pt-3">
              <p className="text-[11px] font-semibold text-muted">
                Archived contacts (history preserved):{" "}
                {archivedContacts.map((c) => c.name).join(", ")}
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Add/Edit Manual Contact Modal */}
      <Dialog.Root open={contactModalOpen} onOpenChange={setContactModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-foreground">
                {editingContact ? "Edit Contact" : "Add Manual Contact"}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <p className="mt-1 text-xs text-muted">
              No email or account needed. Private to your account only.
            </p>
            <form onSubmit={handleSaveContact} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g., Ravi"
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-medium text-foreground outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={contactNote}
                  onChange={(e) => setContactNote(e.target.value)}
                  placeholder="e.g., College roommate"
                  className="h-11 w-full rounded-xl border border-border bg-surface-muted px-3.5 text-sm text-foreground outline-none focus:border-accent"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContactModalOpen(false)}
                  className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingContact}
                  className="mev-cta inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold disabled:opacity-60"
                >
                  {savingContact ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : editingContact ? (
                    "Save"
                  ) : (
                    "Add Contact"
                  )}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AppShell>
  );
}

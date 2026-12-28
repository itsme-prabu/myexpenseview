export interface FriendProfile {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string | null;
}

export interface FriendRequestRecord {
  id: string;
  requesterId: string;
  receiverId: string;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
  otherUser: FriendProfile;
  direction: "incoming" | "outgoing";
}

export interface ManualContactRecord {
  id: string;
  name: string;
  note?: string;
  linkedUserId?: string | null;
  archivedAt?: string | null;
  createdAt: string;
}

export interface ParticipantRef {
  key: string; // "me" | "user:<id>" | "contact:<id>"
  kind: "me" | "registered" | "manual";
  userId?: string;
  contactId?: string;
  displayName: string;
  handle?: string;
}

export interface SharedExpenseParticipant {
  id: string;
  sharedExpenseId: string;
  userId?: string | null;
  contactId?: string | null;
  displayName: string;
  shareAmount: number;
  isCurrentUser?: boolean;
}

export interface SettlementRecord {
  id: string;
  sharedExpenseId: string;
  recordedById: string;
  payerUserId?: string | null;
  payerContactId?: string | null;
  receiverUserId?: string | null;
  receiverContactId?: string | null;
  payerName: string;
  receiverName: string;
  amount: number;
  paymentDate: string;
  status: "pending_confirmation" | "confirmed" | "rejected";
  note?: string;
  createdAt: string;
}

export interface SharedExpenseRecord {
  id: string;
  creatorId: string;
  title: string;
  totalAmount: number;
  categoryId?: string | null;
  categoryName: string;
  paidByUserId?: string | null;
  paidByContactId?: string | null;
  paidByName: string;
  paidByIsMe: boolean;
  expenseDate: string;
  splitType: "equal" | "custom";
  note?: string;
  participants: SharedExpenseParticipant[];
  settlements: SettlementRecord[];
  createdAt: string;
}

export interface LoanRepaymentRecord {
  id: string;
  loanId: string;
  amount: number;
  paymentDate: string;
  note?: string;
  createdAt: string;
}

export interface LoanRecord {
  id: string;
  contactId?: string | null;
  linkedUserId?: string | null;
  contactName: string;
  type: "lent" | "borrowed";
  principalAmount: number;
  loanDate: string;
  note?: string;
  status: "open" | "partially_repaid" | "settled";
  repayments: LoanRepaymentRecord[];
  createdAt: string;
}

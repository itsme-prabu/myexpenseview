import type {
  FriendProfile,
  FriendRequestRecord,
  LoanRecord,
  ManualContactRecord,
  SharedExpenseRecord,
} from "@/types/social";

export const DEMO_CURRENT_USER_ID = "demo-me";

export const DEMO_FRIENDS: FriendProfile[] = [
  { id: "u-arun", displayName: "Arun Kumar", username: "arun23" },
  { id: "u-priya", displayName: "Priya Nair", username: "priya07" },
];

export const DEMO_FRIEND_DIRECTORY: FriendProfile[] = [
  ...DEMO_FRIENDS,
  { id: "u-vikram", displayName: "Vikram Rao", username: "vikram_r" },
  { id: "u-meera", displayName: "Meera Iyer", username: "meera99" },
];

export const DEMO_FRIEND_REQUESTS: FriendRequestRecord[] = [
  {
    id: "fr-1",
    requesterId: "u-vikram",
    receiverId: DEMO_CURRENT_USER_ID,
    status: "pending",
    createdAt: "2024-10-20T10:00:00Z",
    otherUser: { id: "u-vikram", displayName: "Vikram Rao", username: "vikram_r" },
    direction: "incoming",
  },
];

export const DEMO_MANUAL_CONTACTS: ManualContactRecord[] = [
  {
    id: "c-ravi",
    name: "Ravi",
    note: "College roommate",
    createdAt: "2024-09-01T10:00:00Z",
  },
  {
    id: "c-karthik",
    name: "Karthik",
    note: "Office teammate",
    createdAt: "2024-09-12T10:00:00Z",
  },
  {
    id: "c-kumar",
    name: "Kumar",
    note: "Neighbor",
    createdAt: "2024-09-15T10:00:00Z",
  },
];

export const DEMO_SHARED_EXPENSES: SharedExpenseRecord[] = [
  {
    id: "se-1",
    creatorId: DEMO_CURRENT_USER_ID,
    title: "Weekend Dinner Split",
    totalAmount: 1200,
    categoryName: "Food",
    paidByUserId: DEMO_CURRENT_USER_ID,
    paidByName: "Me",
    paidByIsMe: true,
    expenseDate: "2024-10-19",
    splitType: "equal",
    note: "South Indian restaurant near Indiranagar",
    createdAt: "2024-10-19T20:00:00Z",
    participants: [
      {
        id: "p-1",
        sharedExpenseId: "se-1",
        userId: DEMO_CURRENT_USER_ID,
        displayName: "Me",
        shareAmount: 300,
        isCurrentUser: true,
      },
      {
        id: "p-2",
        sharedExpenseId: "se-1",
        userId: "u-arun",
        displayName: "Arun Kumar",
        shareAmount: 300,
      },
      {
        id: "p-3",
        sharedExpenseId: "se-1",
        contactId: "c-ravi",
        displayName: "Ravi",
        shareAmount: 300,
      },
      {
        id: "p-4",
        sharedExpenseId: "se-1",
        userId: "u-priya",
        displayName: "Priya Nair",
        shareAmount: 300,
      },
    ],
    settlements: [
      {
        id: "set-1",
        sharedExpenseId: "se-1",
        recordedById: "u-arun",
        payerUserId: "u-arun",
        receiverUserId: DEMO_CURRENT_USER_ID,
        payerName: "Arun Kumar",
        receiverName: "Me",
        amount: 150,
        paymentDate: "2024-10-21",
        status: "pending_confirmation",
        note: "Half via UPI",
        createdAt: "2024-10-21T11:00:00Z",
      },
      {
        id: "set-2",
        sharedExpenseId: "se-1",
        recordedById: DEMO_CURRENT_USER_ID,
        payerContactId: "c-ravi",
        receiverUserId: DEMO_CURRENT_USER_ID,
        payerName: "Ravi",
        receiverName: "Me",
        amount: 100,
        paymentDate: "2024-10-20",
        status: "confirmed",
        note: "Cash given",
        createdAt: "2024-10-20T15:00:00Z",
      },
    ],
  },
  {
    id: "se-2",
    creatorId: "u-priya",
    title: "Movie & Snacks",
    totalAmount: 1300,
    categoryName: "Entertainment",
    paidByUserId: "u-priya",
    paidByName: "Priya Nair",
    paidByIsMe: false,
    expenseDate: "2024-10-22",
    splitType: "equal",
    note: "IMAX tickets + popcorn",
    createdAt: "2024-10-22T19:00:00Z",
    participants: [
      {
        id: "p-5",
        sharedExpenseId: "se-2",
        userId: "u-priya",
        displayName: "Priya Nair",
        shareAmount: 650,
      },
      {
        id: "p-6",
        sharedExpenseId: "se-2",
        userId: DEMO_CURRENT_USER_ID,
        displayName: "Me",
        shareAmount: 650,
        isCurrentUser: true,
      },
    ],
    settlements: [],
  },
];

export const DEMO_LOANS: LoanRecord[] = [
  {
    id: "ln-demo-1",
    contactId: "c-ravi",
    contactName: "Ravi",
    type: "lent",
    principalAmount: 2000,
    loanDate: "2024-10-05",
    note: "Emergency cash help",
    status: "partially_repaid",
    createdAt: "2024-10-05T09:00:00Z",
    repayments: [
      {
        id: "lr-1",
        loanId: "ln-demo-1",
        amount: 500,
        paymentDate: "2024-10-18",
        note: "First partial return",
        createdAt: "2024-10-18T12:00:00Z",
      },
    ],
  },
  {
    id: "ln-demo-2",
    contactId: "c-kumar",
    contactName: "Kumar",
    type: "borrowed",
    principalAmount: 5000,
    loanDate: "2024-09-25",
    note: "Laptop repair advance",
    status: "partially_repaid",
    createdAt: "2024-09-25T14:00:00Z",
    repayments: [
      {
        id: "lr-2",
        loanId: "ln-demo-2",
        amount: 2000,
        paymentDate: "2024-10-10",
        note: "Bank transfer",
        createdAt: "2024-10-10T16:00:00Z",
      },
    ],
  },
];

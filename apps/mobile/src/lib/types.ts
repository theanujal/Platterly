/** Caterly's mobile API answers (src/modules/mobile-api/serialize.ts and the v1 routes). A section the role may not see is absent. */
export type DashboardOrderRow = {
  id: string;
  orderNumber: string | null;
  customerName: string;
  eventTypeName: string | null;
  eventStartDate: string;
  guests: number | null;
  status: string;
  total?: number;
  paymentStatus?: string;
};

export type Dashboard = {
  orders?: { active: number; needsReview: number; awaitingApproval: number; upcomingEvents: number };
  today?: { count: number; rows: DashboardOrderRow[] };
  money?: { outstanding: number; outstandingOrders: number; overdue: { count: number; amount: number } };
  kitchenWorkload?: { meal: string; guests: number }[];
  inventory?: { lowStock: number; expiringSoon: number; expired: number };
};

export type Inbox = { unread: number; items: { id: string; title: string; message: string; href: string | null; read: boolean; createdAt: string }[] };

export type OrderRow = Omit<DashboardOrderRow, "eventStartDate"> & { eventStartDate: string; eventEndDate: string };
export type OrdersPage = { orders: OrderRow[]; hasMore: boolean };

export type OrderDetail = {
  id: string;
  /** The order's event, for its staffing (#136). */
  eventId: string | null;
  orderNumber: string | null;
  status: string;
  orderKind: string;
  /** Phone and email only for someone who can edit orders. */
  customer: { name: string; phone?: string; email?: string | null };
  eventTypeName: string | null;
  eventStartDate: string;
  eventEndDate: string;
  venue: string | null;
  eventAddress?: string | null;
  guests: { total: number; adults: number; below5: number; from5to10: number };
  meals: { date: string; mealType: string; menuName: string | null }[];
  /** Present only when the business uses locations. */
  location?: string | null;
  menuApproval: { status: string; kitchenStage: string } | null;
  money?: { total?: number; advance?: number; balance?: number; paymentStatus?: string };
  /** The live invoice, only for someone who may open invoice PDFs. */
  invoice?: { id: string; number: string };
  /** The payments panel: only with the paymentDetails key, on the full order page. */
  payments?: { rows: PaymentRow[]; can: { record: boolean; manage: boolean }; recordBlocked: boolean };
};

export type PaymentRow = {
  id: string;
  amount: number;
  type: "ADVANCE" | "PARTIAL" | "FINAL";
  method: "UPI" | "CARD" | "NET_BANKING" | "CASH" | "BANK_TRANSFER";
  source: "MANUAL" | "RAZORPAY" | "UPI_QR";
  status: "PENDING" | "CONFIRMED" | "FAILED";
  receivedAt: string;
  reference: string | null;
  receiptNumber: string | null;
};

export type PaymentLink = { url: string; amount: number; qr: string };

export type OverdueRow = {
  id: string;
  orderNumber: string | null;
  customer: { name: string; phone: string };
  eventTypeName: string | null;
  eventEndDate: string;
  venue: string | null;
  total: number;
  paid: number;
  balance: number;
  daysOverdue: number;
};
export type Duty = "KITCHEN" | "SERVING" | "SETUP";
export type Booking = { eventId: string; orderId: string | null; label: string; meals: { date: string; mealType: string }[] };
export type StaffingEvent = {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  customerName: string;
  eventManager: string | null;
  can: { edit: boolean };
  duties: { duty: Duty; planned: number; picks: { id: string; name: string; hasLogin: boolean }[] }[];
};
export type Pickable = { key: string; staffMemberId: string | null; memberId: string | null; name: string; defaultDuty: string | null; bookings: Booking[] };
export type MyEvent = { eventId: string; orderId: string | null; orderNumber: string | null; customerName: string; startDate: string; endDate: string; meals: { date: string; mealType: string }[]; duty: string; venue: string | null; location?: string | null };

export type OverdueList = { can: { record: boolean; openOrders: boolean }; rows: OverdueRow[] };

export type KitchenItem = { id: string; stage: string; customerName: string; orderNumber: string | null; eventTypeName: string; date: string; guests: number | null; notes: string | null; location?: string | null };
export type KitchenBoard = { windowDays: number; can: { updateStage: boolean; pdf: boolean }; items: KitchenItem[] };

export type PrepSheet = {
  id: string;
  eventId: string;
  stage: string;
  orderNumber: string | null;
  customerName: string;
  eventTypeName: string;
  date: string;
  guests: number;
  extraPercent: number;
  isMultiOrder: boolean;
  location?: string | null;
  notes: string[];
  meals: { date: string; mealType: string; menuName: string | null; categories: { name: string; items: { name: string; guestQuantity: number; cookQuantity: number }[] }[] }[];
  can: { updateStage: boolean; pdf: boolean };
};

/** A row of the web's Team Members tab. `email` is left out when the Privacy tab hides it; `location` only when locations are on (null = all). */
export type TeamMember = { id: string; name: string; email?: string; role: string; location?: string | null; disabled: boolean; you: boolean; joinedAt: string };

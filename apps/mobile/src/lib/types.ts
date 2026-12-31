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
  kitchenWorkload?: { meal: string; mealType: string; guests: number }[];
  inventory?: { lowStock: number; expiringSoon: number; expired: number };
};

export type Inbox = { unread: number; items: { id: string; title: string; message: string; href: string | null; read: boolean; createdAt: string; textKey?: string | null; textParams?: Record<string, string | number> | null }[] };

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
  money?: { total?: number; tax?: { name: string; rate: number; amount: number }[]; advance?: number; balance?: number; paymentStatus?: string };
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
  meals: { date: string; mealType: string; menuName: string | null; categories: { name: string; items: { name: string; guestQuantity: number; cookQuantity: number; marks?: { code: string; clash: string }[] }[] }[] }[];
  /** The guests' needs and the dishes that clash (W6b). Left out when there are none. */
  needs?: {
    updatedAt: string | null;
    summaries: { need: { kind: string; code?: string; text?: string; guests: number; note?: string }; contains: string[]; mayContain: string[]; notConfirmed: string[]; suits: string[] }[];
  };
  can: { updateStage: boolean; pdf: boolean };
};

/** A row of the web's Team Members tab. `email` is left out when the Privacy tab hides it; `location` only when locations are on (null = all). */
export type TeamMember = { id: string; name: string; email?: string; role: string; location?: string | null; disabled: boolean; you: boolean; joinedAt: string };

export type PoStatus = "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
/** `value` only with the supplierCosts key: the ordered value once priced, else what has arrived so far; null = not yet priced. */
export type PoRow = { id: string; number: string; supplierName: string; status: PoStatus; itemCount: number; createdAt: string; value?: { kind: "ordered" | "received"; amount: number } | null };
export type PoList = { can: { create: boolean }; orders: PoRow[] };
export type PoLine = { id: string; inventoryId: string; name: string; unit: string; quantity: number; receivedQuantity: number; remaining: number; expiryRequired: boolean; unitCost?: number; lastCost?: number | null };
export type PoReceipt = {
  id: string;
  receivedDate: string | null;
  invoiceNumber: string | null;
  notes: string | null;
  lines: { id: string; name: string; unit: string; quantity: number; expiryDate: string | null; lotNumber: string | null; extraQuantity: number; extraReason: string | null; unitCost?: number; costNote?: string | null }[];
};
/** The web's purchase order page. Prices (`unitCost`, `total`, `receivedValue`, receipt costs) only with the supplierCosts key (`can.costs`). */
export type PurchaseOrder = {
  id: string;
  number: string;
  status: PoStatus;
  supplier: { id: string; name: string };
  notes: string | null;
  createdAt: string;
  lines: PoLine[];
  total?: number;
  receivedValue?: number;
  legacyQuantity: number;
  receipts: PoReceipt[];
  whatsapp?: { link: string | null; message: string };
  /** The text-message button (W8), only when the kitchen has it on; missing from an older server. */
  sms?: { link: string | null };
  can: { edit: boolean; delete: boolean; receive: boolean; costs: boolean };
};
export type PoForm = { suppliers: { id: string; name: string }[]; items: { id: string; name: string; unit: string }[]; supplierProducts: Record<string, string[]>; suggested: { inventoryId: string; quantity: number }[] };
export type StockAlert = { id: string; name: string; unit: string; stock: number; threshold: number | null; level: "out" | "low" | null; expiry: "expired" | "soon" | null; earliestExpiry: string | null };
export type StockAlerts = { can: { reorder: boolean }; items: StockAlert[] };
export type SupplierMoney = {
  supplier: { id: string; name: string; phone: string | null };
  balance: { received: number; paid: number; outstanding: number };
  payments: { id: string; amount: number; paidAt: string; method: PaymentRow["method"] | null; note: string | null }[];
  can: { record: boolean; delete: boolean };
};

/** Finance (Phase 3 step 5): the period a finance or report answer is for, as the server read it. */
export type RangeEcho = { preset: string; from: string | null; to: string | null };
export type ProfitRow = {
  orderId: string;
  orderNumber: string | null;
  customerName: string;
  eventDate: string;
  eventTypeName: string | null;
  venue: string | null;
  expenseCount: number;
  revenue: number;
  totalCost: number;
  profit: number;
  marginPercent: number | null;
  foodCostPercent: number | null;
};
export type ProfitabilityList = { range: RangeEcho; totals: { revenue: number; cost: number; profit: number; marginPercent: number | null }; can: { openOrders: boolean }; orders: ProfitRow[] };
export type ExpenseRow = {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  customerName: string | null;
  category: string;
  categoryLabel: string;
  amount: number;
  spentAt: string;
  paymentMethod: string | null;
  supplierName: string | null;
  notes: string | null;
  recurring: boolean;
};
export type ExpenseList = { totals: { order: number; company: number; all: number }; expenses: ExpenseRow[] };
export type OrderProfit = { revenue: number; totalCost: number; profit: number; marginPercent: number | null; foodCostPercent: number | null; inventoryFoodCost: number; byCategory: Record<string, number> };
export type OrderExpenses = { profitability: OrderProfit | null; expenses: Omit<ExpenseRow, "orderId" | "orderNumber" | "customerName" | "recurring">[] };

/** Reports (Phase 3 step 5): each tab's data as the web loader returns it, dates as ISO strings. Only the fields the app draws. */
type Labelled = { label: string; count: number };
export type SalesData = {
  revenue: number;
  orders: number;
  averageOrderValue: number | null;
  confirmedOrderValue: number;
  confirmedOrders: number;
  enquiries: number;
  conversionRate: number | null;
  converted: number;
  quotationValue: number;
  quotationsSent: number;
  acceptedQuotationValue: number;
  revenueByMonth: { month: string; label: string; revenue: number; count: number }[];
};
export type EventsData = {
  events: number;
  guests: number;
  averageGuests: number | null;
  revenue: number;
  byMonth: { month: string; label: string; count: number; guests: number; revenue: number }[];
  byType: { name: string; count: number; guests: number; revenue: number }[];
  topEvents: { id: string; orderNumber: string | null; customerName: string; eventStartDate: string; eventType: string | null; guests: number | null; total: number }[];
};
export type MenuData = {
  ordersCounted: number;
  distinctDishes: number;
  neverPicked: { total: number; names: string[] };
  mostSelected: { name: string; orders: number; asExtra: number }[];
  leastSelected: { name: string; orders: number }[];
  menuTypes: { name: string; orders: number; sharePercent: number; meals: number; avgPerOrder: number; revenue: number }[];
};
export type InventoryData = {
  stock: {
    totalValue: number;
    incomplete: boolean;
    itemsWithUnknownCost: number;
    byCategory: { category: string; value: number; items: number }[];
    lowStock: { id: string; name: string; unit: string; stock: number; threshold: number }[];
    expiring: { name: string; unit: string; stock: number; daysLeft: number; expiryDate: string }[];
  };
  movements: { movements: number; stockInValue: number; stockOutValue: number; takenForOrders: number; adjustmentValue: number; unknownCostMovements: number; estimatedUnknownValue: number; busiest: { name: string; unit: string; moves: number; inQty: number; outQty: number }[] };
  purchases: { orderedValue: number; orders: number; receivedValue: number; stillToReceive: number; bySupplier: { supplierName: string; orders: number; orderedValue: number; receivedValue: number }[] };
};
export type FinanceData = {
  finance: { revenue: number; expenses: number; profit: number; marginPercent: number | null; months: { month: string; label: string; revenue: number; expenses: number; profit: number }[]; expensesByCategory: { category: string; label: string; amount: number }[] };
  receivables: { total: number; orders: number; buckets: { key?: string; label: string; amount: number; orders: number }[]; biggest: { id: string; orderNumber: string | null; customerName: string; eventDate: string; balance: number }[] };
  payables: { total: number; buckets: { key?: string; label: string; amount: number }[]; suppliers: { supplierName: string; oldestDays: number; outstanding: number }[] };
  /** Null for India; missing from an older server (W6). */
  tax?: { rows: { location: string | null; name: string; rate: number; net: number; tax: number; invoices: number }[]; totalTax: number } | null;
};
export type StorefrontData = {
  storefront: {
    visits: number;
    visitors: number;
    started: number;
    submitted: number;
    conversionPercent: number | null;
    bySource: { source: string; label: string; visits: number; visitors: number; sharePercent: number }[];
    seriesUnit: "day" | "month";
    series: { key?: string; label: string; visits: number }[];
    funnel: { source?: string | null; label: string; visits: number; started: number; reachedReview: number; submitted: number; conversionPercent: number | null }[];
    devices: (Labelled & { code?: string })[];
    browsers: Labelled[];
    countries: Labelled[];
    cities: Labelled[];
    embedSites: (Labelled & { unknown?: true })[];
    referralSites: Labelled[];
    campaignTags: Labelled[];
  };
  channels: { channel: string; label: string; orders: number; sharePercent: number; avgOrder: number; revenue: number }[];
  recent: { visitedAt: string; source?: string; sourceLabel: string; sourceDetail: string | null; deviceCode?: string; device: string; browser: string | null; place: string | null; ipAddress: string | null }[] | null;
};
export type ReportTab = "sales" | "events" | "menu" | "inventory" | "finance" | "storefront";
export type ReportAnswer<T> = { range: RangeEcho; tab: ReportTab; location: string | null; can: { openOrders: boolean }; data: T };

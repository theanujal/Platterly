import { afterEach, describe, expect, it, vi } from "vitest";

// The order actions' error text, in the person's language. Sign-in and the order modules are stubbed: only the messages are under test.
const lang = vi.hoisted(() => ({ locale: "en" as "en" | "hi" }));
const stubs = vi.hoisted(() => ({ createCustomer: vi.fn(), getEvent: vi.fn(), recordStagedPayments: vi.fn() }));

vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: "u1" } }, organizationId: "org1" }),
  requirePermission: async () => undefined,
  canSee: async () => true,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/modules/locations/active-location", () => ({
  assertEventAtMyLocationById: async () => undefined,
  assertMayMoveEventTo: async () => undefined,
  assertOrderAtMyLocation: async () => undefined,
  myHeldLocation: async () => null,
}));
vi.mock("@/modules/customers/customer", () => ({ listCustomers: vi.fn(), createCustomer: stubs.createCustomer }));
vi.mock("@/modules/events/event", () => ({ getEvent: stubs.getEvent, updateEventOperations: vi.fn() }));
vi.mock("@/modules/orders/order", () => ({
  createOrder: async () => ({ id: "ord1" }),
  deleteOrder: vi.fn(),
  getOrder: vi.fn(),
  sendOrderWhatsApp: vi.fn(),
  syncOrderEvent: async () => undefined,
}));
vi.mock("@/modules/menu-approvals/approval-link", () => ({ ensureOrderMenuSelection: async () => undefined }));
vi.mock("@/modules/payments/payment", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/payments/payment")>()),
  parseStagedPayments: () => [],
  recordStagedPayments: stubs.recordStagedPayments,
}));
// Hindi stand-ins for the keys under test (the real drafts come in Task 7); English is the real catalog.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const en = (await import("../../../../../packages/messages/en.json")).default;
  const hi = {
    ...en,
    common: { ...en.common, customerPicker: { ...en.common.customerPicker, nameRequired: "ग्राहक का नाम ज़रूरी है।" } },
    orders: {
      ...en.orders,
      form: { ...en.orders.form, fields: { ...en.orders.form.fields, eventType: "इवेंट का प्रकार" } },
      errors: {
        ...en.orders.errors,
        missingField: "{field} ज़रूरी है।",
        endBeforeStart: "आख़िरी तारीख़ शुरुआत से पहले नहीं हो सकती।",
        eventNotFound: "इवेंट नहीं मिला।",
        somethingWrong: "कुछ गलत हो गया।",
        paymentNotRecorded: "ऑर्डर सेव हो गया, पर भुगतान दर्ज नहीं हुआ: {reason} इसे भुगतान टैब से दर्ज करें।",
      },
    },
  };
  return { getTranslations: async () => createTranslator({ locale: lang.locale, messages: (lang.locale === "hi" ? hi : en) as never }) };
});

import { PaymentError } from "@/modules/payments/payment";
import { createCustomerForOrderAction, createOrderAction, updateEventOperationsAction } from "@/app/(app)/orders/actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const complete = { customerId: "c1", eventTypeId: "et1", eventStartDate: "2031-03-10", eventEndDate: "2031-03-10", venue: "Hall", adultCount: "50" };
const prismaError = () => Object.assign(new Error("Invalid `prisma.customer.create()` invocation: Unique constraint failed on the fields: (`phone`)"), { name: "PrismaClientKnownRequestError" });

afterEach(() => {
  lang.locale = "en";
  vi.clearAllMocks();
});

describe("order action errors", () => {
  it("say a missing customer name in the person's language", async () => {
    lang.locale = "hi";
    expect(await createCustomerForOrderAction(form({ phone: "9876543210" }))).toEqual({ ok: false, error: "ग्राहक का नाम ज़रूरी है।" });
  });

  it("say an end date before the start in the person's language", async () => {
    lang.locale = "hi";
    expect(await createOrderAction(form({ ...complete, eventEndDate: "2031-03-09" }))).toEqual({ ok: false, error: "आख़िरी तारीख़ शुरुआत से पहले नहीं हो सकती।" });
  });

  it("name a missing required field in the person's language", async () => {
    lang.locale = "hi";
    expect(await createOrderAction(form({ ...complete, eventTypeId: "" }))).toEqual({ ok: false, error: "इवेंट का प्रकार ज़रूरी है।" });
  });

  it("say an event that isn't the order's in the person's language", async () => {
    lang.locale = "hi";
    stubs.getEvent.mockResolvedValue(null);
    expect(await updateEventOperationsAction("ord1", "ev1", {})).toEqual({ ok: false, error: "इवेंट नहीं मिला।" });
  });

  it("put a payment that wasn't recorded into the person's language, with the payment's own reason", async () => {
    lang.locale = "hi";
    stubs.recordStagedPayments.mockRejectedValue(new PaymentError("That is more than the balance."));
    expect(await createOrderAction(form(complete))).toEqual({ ok: false, error: "ऑर्डर सेव हो गया, पर भुगतान दर्ज नहीं हुआ: That is more than the balance. इसे भुगतान टैब से दर्ज करें।" });
  });

  it("hide a database error behind the person's own fallback", async () => {
    lang.locale = "hi";
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubs.createCustomer.mockRejectedValue(prismaError());
    const result = await createCustomerForOrderAction(form({ name: "Asha", phone: "9876543210" }));
    expect(result).toEqual({ ok: false, error: "कुछ गलत हो गया।" });
  });

  it("keep today's English text word for word", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cases: [Promise<unknown>, string][] = [
      [createCustomerForOrderAction(form({ phone: "9876543210" })), "Customer name is required."],
      [createCustomerForOrderAction(form({ name: "Asha" })), "Phone is required."],
      [createOrderAction(form({ ...complete, customerId: "" })), "A Customer is required."],
      [createOrderAction(form({ ...complete, eventStartDate: "" })), "A valid Event Start Date is required."],
      [createOrderAction(form({ ...complete, eventEndDate: "nope" })), "A valid Event End Date is required."],
      [createOrderAction(form({ ...complete, eventEndDate: "2031-03-09" })), "Event End Date can't be before Start Date."],
      [createOrderAction(form({ ...complete, eventStartDate: "2020-01-01", eventEndDate: "2020-01-01" })), "Event Date can't be in the past."],
      [createOrderAction(form({ ...complete, eventTypeId: "" })), "Event Type is required."],
      [createOrderAction(form({ ...complete, venue: "" })), "Venue / Building Name is required."],
      [createOrderAction(form({ ...complete, adultCount: "0" })), "Adults: enter at least 1 guest."],
    ];
    for (const [result, error] of cases) expect(await result).toEqual({ ok: false, error });
    stubs.getEvent.mockResolvedValue(null);
    expect(await updateEventOperationsAction("ord1", "ev1", {})).toEqual({ ok: false, error: "Event not found." });
    stubs.createCustomer.mockRejectedValue(prismaError());
    expect(await createCustomerForOrderAction(form({ name: "Asha", phone: "9876543210" }))).toEqual({ ok: false, error: "Something went wrong." });
    stubs.recordStagedPayments.mockRejectedValue(new PaymentError("That is more than the balance."));
    expect(await createOrderAction(form(complete))).toEqual({
      ok: false,
      error: "The order was saved, but a payment could not be recorded: That is more than the balance. Record it from the order's Pricing & Payment tab.",
    });
  });
});

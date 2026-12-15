import { afterEach, describe, expect, it, vi } from "vitest";
import { KeyedError, ValidationError } from "@/lib/errors";

// The customers actions' messages, in the person's language. Sign-in and the customer modules are stubbed: only the text is under test.
const lang = vi.hoisted(() => ({ locale: "en" as "en" | "hi" }));
const stubs = vi.hoisted(() => ({ createCustomer: vi.fn(), updateCustomer: vi.fn(), deleteCustomer: vi.fn(), addCustomerNote: vi.fn(), updateCustomerNote: vi.fn(), deleteCustomerNote: vi.fn() }));

vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: "u1", name: "Owner" } }, organizationId: "org1" }),
  requirePermission: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/modules/customers/customer", () => ({ createCustomer: stubs.createCustomer, updateCustomer: stubs.updateCustomer, deleteCustomer: stubs.deleteCustomer }));
vi.mock("@/modules/customers/customer-notes", () => ({ addCustomerNote: stubs.addCustomerNote, updateCustomerNote: stubs.updateCustomerNote, deleteCustomerNote: stubs.deleteCustomerNote }));
// Hindi stand-ins for the keys under test (the real drafts come in Task 6); English is the real catalog.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const en = (await import("../../../../../packages/messages/en.json")).default as Record<string, Record<string, unknown>>;
  const c = en.customers as Record<string, Record<string, unknown>>;
  const o = en.orders as Record<string, Record<string, unknown>>;
  const hi = {
    ...en,
    orders: { ...o, errors: { ...o.errors, somethingWrong: "कुछ गलत हो गया।" } },
    customers: {
      ...c,
      errors: {
        ...c.errors,
        nameRequired: "नाम ज़रूरी है।",
        phoneTaken: "{name} के पास पहले से यह फ़ोन नंबर है।",
        noteEmpty: "पहले कुछ लिखें।",
        noteTooLong: "नोट {max} अक्षरों से छोटा रखें।",
        cannotDelete: "{name} के {parts} हैं, इसलिए उन्हें हटाया नहीं जा सकता। उन्हें निष्क्रिय करें।",
        count: { orders: "{count, plural, one {{n} ऑर्डर} other {{n} ऑर्डर}}", quotations: "{count, plural, one {{n} कोटेशन} other {{n} कोटेशन}}", events: "{count, plural, one {{n} इवेंट} other {{n} इवेंट}}" },
      },
    },
  };
  return { getTranslations: async (namespace?: string) => createTranslator({ locale: lang.locale, messages: (lang.locale === "hi" ? hi : en) as never, namespace: namespace as never }) };
});

import { addCustomerNoteAction, createCustomerAction, deleteCustomerAction } from "../actions";
import { deleteRefusalText } from "../delete-refusal";

afterEach(() => {
  lang.locale = "en";
  vi.clearAllMocks();
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

/** Today's English refusal, built the way customer.ts builds it. */
function englishRefusal(name: string, orders: number, quotations: number, events: number) {
  const parts = [
    orders > 0 && `${orders} order${orders === 1 ? "" : "s"}`,
    quotations > 0 && `${quotations} quotation${quotations === 1 ? "" : "s"}`,
    events > 0 && `${events} event${events === 1 ? "" : "s"}`,
  ].filter(Boolean);
  return `${name} has ${parts.join(", ")}, so they can't be deleted. Mark them Inactive instead.`;
}
const refusal = (name: string, orders: number, quotations: number, events: number) =>
  new ValidationError(englishRefusal(name, orders, quotations, events), { key: "customers.errors.cannotDelete", params: { name, orders, quotations, events } });

describe("customers action messages (L2 area 6, Task 5)", () => {
  it("the delete refusal is today's English for every mix of orders, quotations and events", async () => {
    const { getTranslations } = await import("next-intl/server");
    const t = (await getTranslations()) as unknown as Parameters<typeof deleteRefusalText>[0];
    for (const [o, q, e] of [[1, 0, 0], [0, 2, 0], [0, 0, 1], [2, 1, 0], [1, 0, 2], [0, 1, 1], [2, 2, 2], [1000, 0, 0]]) {
      expect(deleteRefusalText(t, { name: "Meera Iyer", orders: o, quotations: q, events: e })).toBe(englishRefusal("Meera Iyer", o, q, e));
    }
  });

  it("the delete refusal answers in the person's language, the name as typed", async () => {
    stubs.deleteCustomer.mockRejectedValue(refusal("Meera Iyer", 2, 1, 0));
    expect(await deleteCustomerAction("c1")).toEqual({ ok: false, error: "Meera Iyer has 2 orders, 1 quotation, so they can't be deleted. Mark them Inactive instead." });
    lang.locale = "hi";
    expect(await deleteCustomerAction("c1")).toEqual({ ok: false, error: "Meera Iyer के 2 ऑर्डर, 1 कोटेशन हैं, इसलिए उन्हें हटाया नहीं जा सकता। उन्हें निष्क्रिय करें।" });
    stubs.deleteCustomer.mockRejectedValue(refusal("Ravi", 0, 0, 1));
    expect(await deleteCustomerAction("c1")).toEqual({ ok: false, error: "Ravi के 1 इवेंट हैं, इसलिए उन्हें हटाया नहीं जा सकता। उन्हें निष्क्रिय करें।" });
  });

  it("a missing name is refused before the module, in the person's language", async () => {
    expect(await createCustomerAction(form({ phone: "+919800000101" }))).toEqual({ ok: false, error: "Name is required." });
    lang.locale = "hi";
    expect(await createCustomerAction(form({ phone: "+919800000101" }))).toEqual({ ok: false, error: "नाम ज़रूरी है।" });
    expect(stubs.createCustomer).not.toHaveBeenCalled();
  });

  it("a taken phone answers in the person's language", async () => {
    stubs.createCustomer.mockRejectedValue(new ValidationError("Asha already has this phone number.", { key: "customers.errors.phoneTaken", params: { name: "Asha" } }));
    expect(await createCustomerAction(form({ name: "A", phone: "1" }))).toEqual({ ok: false, error: "Asha already has this phone number." });
    lang.locale = "hi";
    expect(await createCustomerAction(form({ name: "A", phone: "1" }))).toEqual({ ok: false, error: "Asha के पास पहले से यह फ़ोन नंबर है।" });
  });

  it("note errors answer in the person's language, the limit without grouping", async () => {
    lang.locale = "hi";
    stubs.addCustomerNote.mockRejectedValue(new KeyedError("Write something first.", { key: "customers.errors.noteEmpty" }));
    expect(await addCustomerNoteAction("c1", " ")).toEqual({ ok: false, error: "पहले कुछ लिखें।" });
    stubs.addCustomerNote.mockRejectedValue(new KeyedError("Keep a note under 2000 characters.", { key: "customers.errors.noteTooLong", params: { max: "2000" } }));
    expect(await addCustomerNoteAction("c1", "x")).toEqual({ ok: false, error: "नोट 2000 अक्षरों से छोटा रखें।" });
  });

  it("an internal error shows the plain fallback, in the person's language, with nothing of the original", async () => {
    stubs.deleteCustomer.mockRejectedValue(new Error("Invalid `prisma.customer.delete()` invocation in /src/modules/customers/customer.ts:140"));
    expect(await deleteCustomerAction("c1")).toEqual({ ok: false, error: "Something went wrong." });
    lang.locale = "hi";
    expect(await deleteCustomerAction("c1")).toEqual({ ok: false, error: "कुछ गलत हो गया।" });
  });
});

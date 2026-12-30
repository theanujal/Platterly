import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import en from "../../../../packages/messages/en.json";

// W6 Task 2: the kitchen's own tax rates, outside India. India keeps its GST settings.
let organizationId = "";
let userId = "";
const requirePermission = vi.fn<(...args: unknown[]) => Promise<void>>();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ organizationId, session: { user: { id: userId } } }),
  requirePermission: (...args: unknown[]) => requirePermission(...args),
}));

import PaymentsSettingsPage from "@/app/(app)/settings/(sections)/integration/payments/page";
import { saveTaxAction } from "@/app/(app)/settings/(sections)/integration/payments/actions";
import { completeOnboardingAction } from "@/app/kitchenlogin/actions";
import { getGstSettings, saveGstSettings } from "../payment-settings";
import { businessOnInvoice, getTaxSettings, saveTaxSettings } from "../tax-settings";

const orgIds: string[] = [];
async function kitchen(countryCode: string, state: string | null = null) {
  organizationId = crypto.randomUUID();
  orgIds.push(organizationId);
  await prisma.organization.create({ data: { id: organizationId, name: `Tax ${countryCode}`, slug: `tax-${organizationId.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date(), countryCode, state } });
}
const QUEBEC = [{ name: "GST", rate: 5 }, { name: "QST", rate: 9.975, number: "1234567890TQ0001" }];
/** The form sends one name, rate and number per row; a blank rate means the tax is not charged. */
function form(number: string, rows: [name: string, rate: string, number: string][]) {
  const data = new FormData();
  data.set("number", number);
  for (const [name, rate, own] of rows) {
    data.append("taxName", name);
    data.append("taxRate", rate);
    data.append("taxNumber", own);
  }
  return data;
}
beforeEach(async () => {
  requirePermission.mockReset().mockResolvedValue(undefined);
  if (!userId) userId = (await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `tax-${crypto.randomUUID()}@example.test`, emailVerified: true } })).id;
});
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: userId } });
});

describe("tax settings", () => {
  it("start with no lines abroad, and do not exist in India", async () => {
    await kitchen("US");
    expect(await getTaxSettings(organizationId)).toEqual({ number: "", lines: [] });
    await kitchen("IN");
    expect(await getTaxSettings(organizationId)).toBeNull();
  });
  it("keep three decimals and the second registration number, and never touch the GST number", async () => {
    await kitchen("CA");
    await saveTaxSettings(organizationId, { number: " 123456782RT0001 ", lines: QUEBEC });
    expect(await getTaxSettings(organizationId)).toEqual({ number: "123456782RT0001", lines: QUEBEC });
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).gstNumber).toBeNull();
    await saveTaxSettings(organizationId, { number: "", lines: [] });
    expect(await getTaxSettings(organizationId)).toEqual({ number: "", lines: [] });
  });
  it("check the number by country, and accept a blank one everywhere", async () => {
    await kitchen("GB");
    await expect(saveTaxSettings(organizationId, { number: "GB123", lines: [] })).rejects.toThrow("That VAT number doesn't look right.");
    for (const code of ["US", "GB", "CA", "AU"]) {
      await kitchen(code);
      await saveTaxSettings(organizationId, { number: "", lines: [] });
    }
    await kitchen("US");
    await saveTaxSettings(organizationId, { number: "TX 3-20012-3456-7", lines: [{ name: "Sales tax", rate: 8.25 }] });
    expect((await getTaxSettings(organizationId))?.number).toBe("TX 3-20012-3456-7");
  });
  it("refuse a bad rate, a second tax in the US, and any save in India", async () => {
    await kitchen("US");
    await expect(saveTaxSettings(organizationId, { number: "", lines: [{ name: "Sales tax", rate: 31 }] })).rejects.toThrow("from 0 to 30");
    await expect(saveTaxSettings(organizationId, { number: "", lines: [{ name: "Sales tax", rate: 8 }, { name: "VAT", rate: 1 }] })).rejects.toThrow("only one tax");
    await kitchen("IN");
    await expect(saveTaxSettings(organizationId, { number: "", lines: [] })).rejects.toThrow("GST");
    expect(await prisma.tenantSetting.count({ where: { organizationId } })).toBe(0);
  });
  it("GST settings refuse a kitchen abroad", async () => {
    await kitchen("US");
    await expect(saveGstSettings(organizationId, { number: "29ABCDE1234F1Z5", showOnInvoices: true, rate: 5, type: "IGST" })).rejects.toThrow("India");
    expect(await getGstSettings(organizationId)).toMatchObject({ number: "", showOnInvoices: false });
  });
});

describe("saveTaxAction", () => {
  it("saves with the settings edit right and is audited", async () => {
    await kitchen("CA");
    expect(await saveTaxAction(form("", [["GST", "5", ""], ["QST", "9.975", "1234567890TQ0001"]]))).toEqual({ ok: true });
    expect((await getTaxSettings(organizationId))?.lines).toEqual(QUEBEC);
    expect(requirePermission).toHaveBeenCalledWith({ settings: ["edit"] }, organizationId);
    expect(await prisma.auditLog.count({ where: { organizationId, action: "payments.tax_saved" } })).toBe(1);
  });
  it("leaves out a row with a blank rate, and refuses a rate that is not a number", async () => {
    await kitchen("CA");
    expect(await saveTaxAction(form("", [["HST", "13", ""], ["", "", ""]]))).toEqual({ ok: true });
    expect((await getTaxSettings(organizationId))?.lines).toEqual([{ name: "HST", rate: 13 }]);
    expect(await saveTaxAction(form("", [["HST", "abc", ""]]))).toMatchObject({ ok: false });
    expect(await saveTaxAction(form("", [["", "5", ""]]))).toEqual({ ok: false, error: "Choose a tax name from the list." });
    expect((await getTaxSettings(organizationId))?.lines).toEqual([{ name: "HST", rate: 13 }]);
  });
  it("saves nothing without the right", async () => {
    await kitchen("US");
    requirePermission.mockRejectedValue(new Error("forbidden"));
    await expect(saveTaxAction(form("", [["Sales tax", "8", ""]]))).rejects.toThrow("forbidden");
    expect((await getTaxSettings(organizationId))?.lines).toEqual([]);
  });
});

describe("the payments settings page", () => {
  // eslint-disable-next-line react/no-children-prop
  const html = async () => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages: en, children: await PaymentsSettingsPage() }));
  it("shows GST in India, added on top", async () => {
    await kitchen("IN");
    const page = await html();
    expect(page).toContain("GST &amp; invoices");
    expect(page).toContain("GST is added on top of your prices on new orders.");
    expect(page).not.toContain("already include");
  });
  it("shows sales tax in the US, and nothing about GST", async () => {
    await kitchen("US");
    const page = await html();
    expect(page).toContain("Sales tax &amp; invoices");
    expect(page).toContain("Sales tax permit or EIN");
    expect(page).toContain("Enter the rates you charge. Ask your accountant if you are not sure.");
    expect(page).toContain("Create the invoice automatically");
    expect(page).not.toMatch(/GST|HSN/);
  });
  it("starts Quebec with GST and QST", async () => {
    await kitchen("CA", "QC");
    const page = await html();
    expect(page).toMatch(/id="tax-name-0"[^]*?GST[^]*?id="tax-name-1"[^]*?QST/);
    expect(page).toContain("QST registration number (optional)");
  });
});

describe("the address an invoice prints", () => {
  it("follows the country's order abroad, one line each; India's stays one line joined with commas", async () => {
    const address = { addressLine1: "1 Main St", addressLine2: "Suite 4", city: "Austin", state: "TX", postalCode: "78701" };
    await kitchen("US");
    await prisma.organization.update({ where: { id: organizationId }, data: address });
    expect((await businessOnInvoice(organizationId, null)).businessAddress).toBe("1 Main St\nSuite 4\nAustin, TX 78701");
    await kitchen("IN");
    await prisma.organization.update({ where: { id: organizationId }, data: { ...address, city: "Pune", state: "Maharashtra", postalCode: "411001" } });
    expect((await businessOnInvoice(organizationId, null)).businessAddress).toBe("1 Main St, Suite 4, Pune, Maharashtra, 411001");
  });
});

describe("onboarding abroad", () => {
  it("never stores a GST number", async () => {
    await kitchen("US");
    const data = new FormData();
    const fields = { businessName: "Tax US", addressLine1: "1 Main St", city: "Austin", state: "TX", postalCode: "78701", country: "United States", mobileNumber: "+15125550123", gstNumber: "29ABCDE1234F1Z5", gstShowOnInvoices: "true" };
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    expect(await completeOnboardingAction(data)).toEqual({ ok: true });
    expect(await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).toMatchObject({ gstNumber: null, gstShowOnInvoices: false });
  });

  it("refuses a region or postcode the address step would refuse (a hand-made request); India takes free text as today", async () => {
    const send = async (fields: Record<string, string>) => {
      const data = new FormData();
      for (const [k, v] of Object.entries({ businessName: "Tax", addressLine1: "1 Main St", city: "Austin", country: "X", mobileNumber: "+15125550123", ...fields })) data.set(k, v);
      return completeOnboardingAction(data);
    };
    await kitchen("CA");
    expect(await send({ state: "Texas", postalCode: "K1A 0B1" })).toEqual({ ok: false, error: "Choose the province or territory from the list." });
    expect(await send({ state: "Ontario", postalCode: "78701" })).toEqual({ ok: false, error: "Enter a valid postal code." });
    expect(await send({ state: "Ontario", postalCode: "" })).toEqual({ ok: false, error: "Postal code is required." });
    expect(await send({ state: "Ontario", postalCode: "K1A 0B1" })).toEqual({ ok: true });
    await kitchen("GB");
    expect(await send({ state: "", postalCode: "LS1 4AP" })).toEqual({ ok: true }); // the county is optional
    await kitchen("IN");
    expect(await send({ state: "Anywhere", postalCode: "1", mobileNumber: "+919876543210" })).toEqual({ ok: true });
    expect(await send({ state: "", postalCode: "560001", mobileNumber: "+919876543210" })).toEqual({ ok: false, error: "State is required." });
  });
});

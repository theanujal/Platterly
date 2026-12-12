import { afterEach, describe, expect, it, vi } from "vitest";

// The menu-approval actions' refusals, in the person's language (L2 area 4, Task 4). The real actions, modules and database (a throwaway
// business, as in phase2-actions.test.ts); only the session, the language and one forced database failure are faked.
const who = vi.hoisted(() => ({ userId: "", activeOrganizationId: "", locale: "en" as "en" | "hi", boom: false }));
vi.mock("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: async () => ({ user: { id: who.userId, email: "x@example.test" }, session: { activeOrganizationId: who.activeOrganizationId } }),
      setActiveOrganization: async () => undefined,
    },
  },
}));
vi.mock("@/modules/ops-link/entitlements", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/modules/ops-link/entitlements")>()), isLocked: async () => false }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
// A Prisma failure that names a table and a file: what a person must never read.
vi.mock("@/modules/menu-approvals/approval-link", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/modules/menu-approvals/approval-link")>();
  return {
    ...real,
    recallMenuFromCustomer: async (...args: Parameters<typeof real.recallMenuFromCustomer>) => {
      if (who.boom) throw Object.assign(new Error("Invalid `prisma.menuSelection.update()` invocation in /src/modules/x.ts:12:3 — table menu_selection"), { name: "PrismaClientKnownRequestError" });
      return real.recallMenuFromCustomer(...args);
    },
  };
});
// Hindi stand-ins for the keys under test (the real drafts come in Task 7); English is the real catalog.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const en = (await import("../../../../../packages/messages/en.json")).default as Record<string, Record<string, unknown>>;
  const review = en.menuApprovalReview as Record<string, Record<string, string>>;
  const hi = {
    ...en,
    menuApprovalReview: {
      ...review,
      errors: {
        ...review.errors,
        cannotMove: "यह मेन्यू अब यह कदम नहीं ले सकता।",
        noteEmpty: "पहले नोट लिखें।",
        reasonRequired: "बदलाव का कारण लिखें।",
        customQuoteMissing: "इस कस्टम मेन्यू की अभी कोई कीमत नहीं है।",
        somethingWrong: "कुछ गलत हो गया।",
      },
    },
  };
  const messages = () => (who.locale === "hi" ? hi : en) as never;
  return {
    getTranslations: async (namespace?: string) => createTranslator({ locale: who.locale, messages: messages(), namespace: namespace as never }),
    getLocale: async () => who.locale,
  };
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTranslator } from "next-intl";
import enCatalog from "../../../../../packages/messages/en.json";
import { prisma } from "@/lib/db";
import { recalculateOrderTotals } from "@/modules/orders/order";
import { MEAL_PLAN_FROZEN_MESSAGE, PRICE_FROZEN_MESSAGE } from "@/modules/menu-approvals/approval-stages";
import { CUSTOM_QUOTE_MISSING_MESSAGE } from "@/modules/menu-approvals/approval-link";
import { ORDER_COMPLETED_MESSAGE } from "@/modules/orders/order-guard";
import { ORDER_LOCKED_MESSAGE } from "@/modules/orders/order-lock";
import { KITCHEN_STARTED_MESSAGE } from "@/modules/orders/kitchen-lock";
import { addMenuApprovalNoteAction, changeMenuStatusAction, recallMenuAction, sendMenuForApprovalAction } from "../actions";
import { cleanupWorlds, newBusiness, orgIds } from "@/modules/menu-approvals/__tests__/phase2-world";

afterEach(async () => {
  who.locale = "en";
  who.boom = false;
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await cleanupWorlds();
});

async function ownerWithOrder() {
  const b = await newBusiness();
  const made = await b.makeOrder();
  who.userId = b.owner.user.id;
  who.activeOrganizationId = b.org.id;
  return { b, ...made };
}

const inBoth = async (run: () => Promise<{ ok: boolean; error?: string }>) => {
  who.locale = "en";
  const en = await run();
  who.locale = "hi";
  const hi = await run();
  who.locale = "en";
  return { en: (en as { error?: string }).error, hi: (hi as { error?: string }).error };
};

describe("the thrown English is unchanged (L2 area 4, Task 4)", () => {
  const t = createTranslator({ locale: "en", messages: enCatalog as never }) as unknown as (key: string, params?: Record<string, string>) => string;
  const src = (path: string) => readFileSync(join(__dirname, "../../../../", path), "utf8");
  const files = ["modules/menu-approvals/menu-approval.ts", "modules/menu-approvals/approval-link.ts", "modules/menu-approvals/manual-status.ts", "modules/orders/order-guard.ts", "modules/orders/order-lock.ts"].map(src);
  const constants: Record<string, string> = { MEAL_PLAN_FROZEN_MESSAGE, PRICE_FROZEN_MESSAGE, CUSTOM_QUOTE_MISSING_MESSAGE, ORDER_COMPLETED_MESSAGE, ORDER_LOCKED_MESSAGE, KITCHEN_STARTED_MESSAGE };

  it("every key named beside a fixed English text gives that same text", () => {
    const pairs = files.flatMap((code) => [...code.matchAll(/\(\s*("(?:[^"\\]|\\.)*"|[A-Z_]+_MESSAGE),\s*\{\s*key:\s*"([^"]+)"\s*\}/g)].map((m) => ({ text: m[1].startsWith('"') ? (JSON.parse(m[1]) as string) : constants[m[1]], key: m[2] })));
    expect(pairs.length).toBeGreaterThanOrEqual(25);
    for (const { text, key } of pairs) expect(t(key), key).toBe(text);
  });

  it("the keys with values build today's sentences", () => {
    expect(t("menuApprovalReview.errors.alreadyThere", { from: "DRAFT", to: "DRAFT", status: "Needs Review" })).toBe(
      'Cannot move a MenuSelection from DRAFT to DRAFT. It is already "Needs Review" (it may have just been changed by someone else), so nothing was repeated. Refresh to see where it stands.',
    );
    expect(t("menuApprovalReview.errors.priceChanged", { was: "₹1,000.00", now: "₹1,200.00" })).toBe(
      "The price has changed since the customer last saw this menu (it was ₹1,000.00, it is now ₹1,200.00). Send the updated menu and let the customer approve it; a status change can't replace that approval.",
    );
  });
});

describe("menu approval action errors (L2 area 4, Task 4)", () => {
  it("a recall the menu can't make answers in Hindi under Hindi, and in today's English under English", async () => {
    const { selection } = await ownerWithOrder();
    // A recall only takes a menu back from the customer: from Changes Requested it is a move the menu can't make.
    await prisma.menuSelection.update({ where: { id: selection.id }, data: { status: "CHANGES_REQUESTED" } });
    const { en, hi } = await inBoth(() => recallMenuAction(selection.id));
    expect(en).toBe("Cannot move a MenuSelection from CHANGES_REQUESTED to DRAFT.");
    expect(hi).toBe("यह मेन्यू अब यह कदम नहीं ले सकता।");
  });

  it("an empty note is refused in the person's language", async () => {
    const { selection } = await ownerWithOrder();
    const { en, hi } = await inBoth(() => addMenuApprovalNoteAction(selection.id, "   "));
    expect(en).toBe("Write a note first.");
    expect(hi).toBe("पहले नोट लिखें।");
  });

  it("a hand-made status change without a real reason is refused in the person's language", async () => {
    const { selection } = await ownerWithOrder();
    const { en, hi } = await inBoth(() => changeMenuStatusAction(selection.id, "CUSTOMER_APPROVED", "ok"));
    expect(en).toBe("Write a reason for the change (at least a few words), so the team can see why it was made.");
    expect(hi).toBe("बदलाव का कारण लिखें।");
  });

  it("an unquoted custom menu's send is refused in the person's language", async () => {
    const { selection, order } = await ownerWithOrder();
    await prisma.menuSelection.update({ where: { id: selection.id }, data: { isCustomMenu: true } });
    await prisma.mealPlanEntry.updateMany({ where: { orderId: order.id }, data: { menuId: null, price: null } });
    await recalculateOrderTotals(order.id);
    const { en, hi } = await inBoth(() => sendMenuForApprovalAction({ menuSelectionId: selection.id }));
    expect(en).toBe(
      'This custom menu has no price yet. Enter the price per plate under "Quote the price per plate" before sending it to the customer. If you can\'t change order prices, ask someone who can to enter it.',
    );
    expect(hi).toBe("इस कस्टम मेन्यू की अभी कोई कीमत नहीं है।");
  });

  it("a database failure shows only the plain sentence, in the person's language, nothing of the original", async () => {
    const { selection } = await ownerWithOrder();
    await prisma.menuSelection.update({ where: { id: selection.id }, data: { status: "SENT_TO_CUSTOMER" } });
    who.boom = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { en, hi } = await inBoth(() => recallMenuAction(selection.id));
    quiet.mockRestore();
    expect(en).toBe("Something went wrong.");
    expect(hi).toBe("कुछ गलत हो गया।");
    expect(`${en} ${hi}`).not.toMatch(/prisma|menu_selection|\/src\//i);
  });

  it("a menu with the kitchen refuses the recall in the person's language", async () => {
    const { selection, order } = await ownerWithOrder();
    await prisma.menuSelection.update({ where: { id: selection.id }, data: { status: "FINAL_LOCKED", lockedAt: new Date() } });
    await prisma.order.update({ where: { id: order.id }, data: { status: "SENT_TO_KITCHEN" } });
    const { en, hi } = await inBoth(() => recallMenuAction(selection.id));
    expect(en).toBe("Cannot move a MenuSelection from FINAL_LOCKED to DRAFT.");
    expect(hi).toBe("यह मेन्यू अब यह कदम नहीं ले सकता।");
  });
});

import { describe, it, expect, afterEach } from "vitest";
import { createTranslator } from "use-intl";
import { prisma } from "@/lib/db";
import { KeyedError, userMessage, type Translate } from "@/lib/errors";
import { assignStaff } from "@/modules/employees/assignment";
import { createStaffMember, deleteStaffMember } from "@/modules/employees/staff-member";
import { saveEventManager, saveStaffCounts } from "@/modules/employees/staff-counts";
import { pickPerson } from "@/modules/employees/pick";
import { MAX_STAFF_COUNT } from "@/modules/employees/staff-count-limits";
import { saveLogistics } from "@/modules/logistics/logistics";
import en from "../../../../packages/messages/en.json";

// Languages L2 area 6, Task 4 (decision 2): the staffing refusals keep their English `message` and name a key, so the web words them in the
// person's language; the app (no translator) stays English.
const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.staffAssignment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.eventStaffCount.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.event.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.staffMember.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.eventType.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.customer.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = 0;
  userIds.length = 0;
});

async function setup() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Keys Org", slug: `sk-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date() } });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `o-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Cust", phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}` } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const d = new Date();
  const event = await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, name: "E", startDate: d, endDate: d } });
  const order = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber: `SK-${crypto.randomUUID().slice(0, 6)}`, eventStartDate: d, eventEndDate: d, status: "APPROVED" } });
  const waiting = await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: "W", startDate: d, endDate: d } });
  const sleeping = await prisma.staffMember.create({ data: { organizationId: org.id, name: "Old Keeper", defaultDuty: "STORE", isActive: false } });
  const ravi = await prisma.staffMember.create({ data: { organizationId: org.id, name: "Ravi", defaultDuty: "SERVING" } });
  return { org, actor, event, waiting, sleeping, ravi };
}

/** What a call throws; fails the test when it doesn't. */
async function thrown(call: Promise<unknown>): Promise<KeyedError> {
  try {
    await call;
  } catch (error) {
    return error as KeyedError;
  }
  throw new Error("expected a refusal");
}

/** Stand-in Hindi for the refusal keys: "हि·<key>" plus its values; the "event(s)" sentence keeps a real plural. */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") {
    if (node.includes(", plural,")) return `{count, plural, one {हि·${path}.one {name} #} other {हि·${path}.other {name} #}}`;
    return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
const HI = { ...EN, staffing: { ...EN.staffing, errors: fakeHindi(EN.staffing.errors, "staffing.errors") }, staff: { ...EN.staff, errors: fakeHindi(EN.staff.errors, "staff.errors") } };
const tHi = createTranslator({ locale: "hi", messages: HI as never }) as unknown as Translate;
const tEn = createTranslator({ locale: "en", messages: EN as never }) as unknown as Translate;

describe("staffing refusals by key (L2 area 6, Task 4)", () => {
  it("keeps every English message word for word, names its key, and words it from the key", async () => {
    const { org, actor, event, waiting, sleeping, ravi } = await setup();
    await assignStaff(org.id, event.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    const cases: [() => Promise<unknown>, string, string, Record<string, string | number>?][] = [
      [() => assignStaff(org.id, event.id, { staffMemberId: ravi.id, duty: "CHEF" as never }, actor.id), "Choose a duty.", "staffing.errors.chooseDuty"],
      [() => assignStaff(org.id, event.id, { staffMemberId: ravi.id, memberId: "m", duty: "SERVING" }, actor.id), "Choose one person.", "staffing.errors.chooseOne"],
      [() => assignStaff(org.id, event.id, { staffMemberId: "nobody", duty: "SERVING" }, actor.id), "That person was not found.", "staffing.errors.personNotFound"],
      [() => assignStaff(org.id, event.id, { memberId: "nobody", duty: "SERVING" }, actor.id), "That team member was not found.", "staffing.errors.memberNotFound"],
      [() => assignStaff(org.id, event.id, { staffMemberId: sleeping.id, duty: "SERVING" }, actor.id), "Old Keeper is marked inactive.", "staffing.errors.inactive", { name: "Old Keeper" }],
      [() => assignStaff(org.id, event.id, { staffMemberId: ravi.id, duty: "KITCHEN" }, actor.id), "Ravi is already on this event.", "staffing.errors.duplicate", { name: "Ravi" }],
      [() => createStaffMember(org.id, { name: "X", defaultDuty: "CHEF" as never }, actor.id), "Choose a duty.", "staffing.errors.chooseDuty"],
      [() => deleteStaffMember(org.id, ravi.id, actor.id), '"Ravi" has been scheduled on 1 event(s). Mark them inactive instead.', "staff.errors.scheduled", { name: "Ravi", count: 1 }],
      [() => saveEventManager(org.id, event.id, "x".repeat(101), actor.id), "Keep the Event Manager name under 100 characters.", "staffing.errors.managerTooLong"],
      [() => saveEventManager(org.id, event.id, "Somebody Else", actor.id), "Pick the Event Manager from the list: a team member with access, or a staff member whose duty is Event Manager.", "staffing.errors.managerFromList"],
      [() => saveStaffCounts(org.id, event.id, { CHEF: 1 }, actor.id), "Choose a duty from the list.", "staffing.errors.dutyFromList"],
      [() => saveStaffCounts(org.id, event.id, { SERVING: -1 }, actor.id), `Enter a whole number from 0 to ${MAX_STAFF_COUNT}.`, "staffing.errors.wholeNumber", { max: MAX_STAFF_COUNT }],
      [() => saveLogistics(org.id, event.id, { dispatchStatus: "LOST" as never, setupStatus: "NOT_STARTED" }, actor.id), "Choose a dispatch status.", "staffing.errors.chooseDispatch"],
      [() => saveLogistics(org.id, event.id, { dispatchStatus: "NOT_DISPATCHED", setupStatus: "LOST" as never }, actor.id), "Choose a setup status.", "staffing.errors.chooseSetup"],
      [() => saveLogistics(org.id, event.id, { dispatchStatus: "NOT_DISPATCHED", setupStatus: "NOT_STARTED", setupTime: new Date("nope") }, actor.id), "Enter a valid date and time.", "staffing.errors.validDateTime"],
      [() => saveLogistics(org.id, waiting.id, { dispatchStatus: "NOT_DISPATCHED", setupStatus: "NOT_STARTED" }, actor.id), "Logistics can be filled in once the order is sent to the kitchen.", "staffing.errors.notOpen"],
      [() => saveLogistics(org.id, event.id, { dispatchStatus: "NOT_DISPATCHED", setupStatus: "NOT_STARTED" }, actor.id, "2026-12-24-LUNCH"), "This order has a single event.", "staffing.errors.singleEvent"],
    ];
    for (const [call, message, key, params] of cases) {
      const error = await thrown(call());
      expect(error, message).toBeInstanceOf(KeyedError);
      expect(error.message).toBe(message);
      expect(error.key, message).toBe(key);
      if (params) expect(error.params, message).toEqual(params);
      // English from the key is the same sentence; Hindi comes from the key.
      expect(userMessage(error, "fallback", tEn)).toBe(message);
      expect(userMessage(error, "fallback", tHi), message).toMatch(new RegExp(`^हि·${key.replace(/\./g, "\\.")}`));
    }
  });

  it('"{count} event(s)": English keeps "event(s)", Hindi picks its plural', async () => {
    const { org, actor, event, ravi } = await setup();
    await assignStaff(org.id, event.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    const error = await thrown(deleteStaffMember(org.id, ravi.id, actor.id));
    expect(userMessage(error, "fallback", tEn)).toBe('"Ravi" has been scheduled on 1 event(s). Mark them inactive instead.');
    expect(userMessage(error, "fallback", tHi)).toBe("हि·staff.errors.scheduled.one Ravi 1");
    expect(tEn("staff.errors.scheduled", { name: "Ravi", count: 3 })).toBe('"Ravi" has been scheduled on 3 event(s). Mark them inactive instead.');
  });

  it("pickPerson words its refusals with a translator, and stays English without one (the app)", async () => {
    const { org, actor, event, sleeping } = await setup();
    const inactive = { person: { staffMemberId: sleeping.id }, duty: "SERVING" };
    expect(await pickPerson(org.id, actor.id, event.id, inactive)).toEqual({ ok: false, error: "Old Keeper is marked inactive." });
    expect(await pickPerson(org.id, actor.id, event.id, inactive, tHi)).toEqual({ ok: false, error: "हि·staffing.errors.inactive Old Keeper" });
    expect(await pickPerson(org.id, actor.id, event.id, { person: {}, duty: "CHEF" })).toEqual({ ok: false, error: "Choose a duty." });
    expect(await pickPerson(org.id, actor.id, event.id, { person: {}, duty: "CHEF" }, tHi)).toEqual({ ok: false, error: "हि·staffing.errors.chooseDuty" });
    expect(await pickPerson(org.id, actor.id, event.id, { person: {}, duty: "SERVING" }, tHi)).toEqual({ ok: false, error: "हि·staffing.errors.chooseOne" });
  });
});

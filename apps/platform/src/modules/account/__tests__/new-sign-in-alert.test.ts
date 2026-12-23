import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendAuthEmail = vi.hoisted(() => vi.fn());
vi.mock("../../auth/mailer", () => ({ sendAuthEmail }));

import { alertIfNewDevice } from "../new-sign-in-alert";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
/** A pool that answers the alert's reads: one earlier sign-in from another device, default choices, and this person's zone (null: never chosen). */
const pool = (timeZone: string | null) =>
  ({ query: async (sql: string) => ({ rows: sql.includes('"signInEvent"') ? [{ userAgent: "curl/8.0" }] : sql.includes('"notificationPreference"') ? [{}] : [{ email: "owner@kitchen.test", name: "Owner", timeZone }] }) }) as unknown as Pool;

describe("new sign-in alert: the time is in the person's own zone (W3 Task 5)", () => {
  const at = new Date("2026-12-22T15:16:00Z");
  beforeEach(() => sendAuthEmail.mockReset());

  it.each([
    [null, "22 Dec 2026, 8:46 pm IST"],
    ["Asia/Kolkata", "22 Dec 2026, 8:46 pm IST"],
    ["America/New_York", "22 Dec 2026, 10:16 am EST"],
  ])("zone %s", async (zone, text) => {
    expect(await alertIfNewDevice(pool(zone), "u1", CHROME, at)).toBe(true);
    expect(JSON.stringify(sendAuthEmail.mock.calls[0][0])).toContain(text);
  });
});

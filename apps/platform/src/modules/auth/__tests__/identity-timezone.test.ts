import { Client } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { identityPool } from "../identity-db";
import { openHarness, testUrl, type Harness } from "./helpers";

// W3b: the identity database runs in UTC, like catering, Ops and the Platform. Every identity column is a timestamptz (an instant), so the zone only
// changes how SQL prints or casts a time; the app must read and write the same instants either way.
const MINUTE = 60_000;

describe.skipIf(!process.env.IDENTITY_DATABASE_URL)("identity connections", () => {
  afterAll(async () => {
    await globalThis.__identityPool?.end();
    globalThis.__identityPool = undefined;
  });

  it("identity connections run in UTC", async () => {
    expect((await identityPool().query("show timezone")).rows[0].TimeZone).toBe("UTC");
  });

  it("an instant goes in and comes out unchanged", async () => {
    const sent = new Date();
    const { rows } = await identityPool().query("select now() as now, (extract(epoch from $1::timestamptz) * 1000)::float8 as ms", [sent]);
    expect(Math.abs(rows[0].now.getTime() - Date.now())).toBeLessThan(MINUTE);
    expect(Math.abs(rows[0].ms - sent.getTime())).toBeLessThan(MINUTE);
  });
});

describe.skipIf(!testUrl)("the identity database", () => {
  let h: Harness | undefined;
  afterAll(async () => h?.pool.end());

  it("the identity database itself defaults to UTC", async () => {
    h = await openHarness();
    // A plain connection, as scripts, psql and identity:migrate open one: no options, so it gets the database's own default.
    const plain = new Client({ connectionString: testUrl });
    await plain.connect();
    try {
      expect((await plain.query("show timezone")).rows[0].TimeZone).toBe("UTC");
    } finally {
      await plain.end();
    }
  });
});

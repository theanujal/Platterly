import { describe, expect, it, vi } from "vitest";
import { makeCardsCache } from "../header-cards";
import type { AccountProductCard } from "../types";

const card = (name: string) => ({ key: "catering", accountKey: "caterly", name }) as unknown as AccountProductCard;
const ok = (...names: string[]) => ({ status: "ok" as const, cards: names.map(card) });
const clock = () => {
  let t = 1_000_000;
  return { now: () => t, tick: (ms: number) => (t += ms) };
};

describe("the header's product names", () => {
  it("asks Ops once and serves the same answer until the time is up", async () => {
    const c = clock();
    const load = vi.fn().mockResolvedValue(ok("Caterly by Platterly"));
    const get = makeCardsCache(load, 300_000, 30_000, c.now);
    expect((await get())[0].name).toBe("Caterly by Platterly");
    c.tick(299_000);
    await get();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("asks again after the time is up, so a rename in Ops shows", async () => {
    const c = clock();
    const load = vi.fn().mockResolvedValueOnce(ok("Old name")).mockResolvedValueOnce(ok("New name"));
    const get = makeCardsCache(load, 300_000, 30_000, c.now);
    await get();
    c.tick(300_001);
    expect((await get())[0].name).toBe("New name");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("lets callers who arrive during a load share it", async () => {
    const c = clock();
    let release: (v: ReturnType<typeof ok>) => void = () => {};
    const load = vi.fn().mockReturnValue(new Promise((r) => (release = r)));
    const get = makeCardsCache(load, 300_000, 30_000, c.now);
    const three = [get(), get(), get()];
    release(ok("Caterly by Platterly"));
    expect((await Promise.all(three)).every((cards) => cards[0].name === "Caterly by Platterly")).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("with Ops unavailable gives no names (the header uses its own) and leaves Ops alone for 30 seconds", async () => {
    const c = clock();
    const load = vi.fn().mockResolvedValue({ status: "unavailable" });
    const get = makeCardsCache(load, 300_000, 30_000, c.now);
    expect(await get()).toEqual([]);
    c.tick(29_000);
    expect(await get()).toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
    c.tick(2_000);
    await get();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps the last good names when Ops fails later, even when it throws", async () => {
    const c = clock();
    const load = vi.fn().mockResolvedValueOnce(ok("Caterly by Platterly")).mockRejectedValueOnce(new Error("down"));
    const get = makeCardsCache(load, 300_000, 30_000, c.now);
    await get();
    c.tick(300_001);
    expect((await get())[0].name).toBe("Caterly by Platterly");
    expect(load).toHaveBeenCalledTimes(2);
  });
});

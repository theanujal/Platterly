import { beforeEach, describe, expect, it, vi } from "vitest";
import { withIndiaCode } from "./content";

// The Ops bundle a build would have fetched: set per test; null means no bundle (this repo's own files).
let opsBundle: string | null = null;
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const readFileSync = ((file: string, ...rest: unknown[]) => {
    if (String(file).endsWith("bundle.json")) {
      if (opsBundle === null) throw new Error("no bundle");
      return opsBundle;
    }
    return (fs.readFileSync as (...a: unknown[]) => unknown)(file, ...rest);
  }) as typeof fs.readFileSync;
  return { ...fs, readFileSync, default: { ...fs, readFileSync } };
});

const author = { slug: "anoop-jalota", name: "Anoop Jalota", role: "Founder", bio: "Bio.", photo: null, linkedin: null };
const post = { slug: "p1", title: "P", excerpt: "E", date: "2026-10-01", author: "Anoop Jalota", tags: [], colourway: "sunrise", body: "Hi", metaTitle: null, metaDescription: null, ogImage: null };
const bundle = (extra: object) => JSON.stringify({ version: 1, notice: null, contact: null, releases: [], posts: [post], pages: [], ...extra });

describe("blog authors", () => {
  beforeEach(() => vi.resetModules()); // the bundle is read once per module

  it("finds a post's author by name and by address when Ops sends authors", async () => {
    opsBundle = bundle({ authors: [author] });
    const content = await import("./content");
    expect(await content.getAuthorByName("Anoop Jalota")).toEqual(author);
    expect(await content.getAuthor("anoop-jalota")).toEqual(author);
    expect(await content.getAuthorByName("Someone else")).toBeNull();
  });

  it("has no authors when Ops sends none (older Ops), and the posts are unchanged", async () => {
    opsBundle = bundle({});
    const content = await import("./content");
    expect(await content.getAuthors()).toEqual([]);
    expect((await content.getPosts()).map((p) => [p.slug, p.author])).toEqual([["p1", "Anoop Jalota"]]);
  });

  it("has no authors when the build uses this repo's own files", async () => {
    opsBundle = null;
    const content = await import("./content");
    expect(await content.getAuthors()).toEqual([]);
    expect((await content.getPosts()).length).toBeGreaterThan(0);
  });
});

describe("withIndiaCode", () => {
  it("adds +91 to a bare 10-digit Indian mobile number, so tel: and wa.me links reach it", () => {
    expect(withIndiaCode("7624964646")).toBe("+91 7624964646");
    expect(withIndiaCode(" 76249 64646 ")).toBe("+91 7624964646");
  });

  it("leaves a number that already has a country code, and an empty field, as they are", () => {
    expect(withIndiaCode("+91 7624964646")).toBe("+91 7624964646");
    expect(withIndiaCode("+44 20 7946 0958")).toBe("+44 20 7946 0958");
    expect(withIndiaCode("")).toBe("");
  });
});

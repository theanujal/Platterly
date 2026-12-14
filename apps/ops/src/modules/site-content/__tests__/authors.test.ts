import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { mediaUsage } from "../media";
import { SiteContentError, buildBundle, cleanAuthor, deleteSiteAuthor, listSiteAuthors, saveSiteAuthor, saveSitePost, type AuthorInput } from "../site-content";

const author: AuthorInput = { slug: "anoop-jalota", name: "Anoop Jalota", role: "Founder, Platterly", bio: "Twenty years of wedding catering.", photo: "", linkedin: "" };
const post = { slug: "authortest-post", title: "A post", excerpt: "Short.", date: "2026-10-08", author: "Anoop Jalota", tags: "Kitchen", colourway: "citrus", body: "Hello", metaTitle: "", metaDescription: "", ogImage: "", status: "PUBLISHED", publishAt: "" };

async function clean() {
  await prisma.sitePost.deleteMany();
  await prisma.siteAuthor.deleteMany();
  await prisma.siteMedia.deleteMany();
}
// The tests share the dev database, so real content already there is set aside and put back afterwards.
let saved: { posts: Awaited<ReturnType<typeof prisma.sitePost.findMany>>; authors: Awaited<ReturnType<typeof prisma.siteAuthor.findMany>>; media: Awaited<ReturnType<typeof prisma.siteMedia.findMany>> };
beforeAll(async () => {
  saved = { posts: await prisma.sitePost.findMany(), authors: await prisma.siteAuthor.findMany(), media: await prisma.siteMedia.findMany() };
});
afterAll(async () => {
  await clean();
  await prisma.siteAuthor.createMany({ data: saved.authors });
  await prisma.sitePost.createMany({ data: saved.posts });
  await prisma.siteMedia.createMany({ data: saved.media });
});
beforeEach(clean);

describe("authors", () => {
  it("needs only a name; trims, keeps empty role and bio as empty text and empty photo and LinkedIn as nothing", () => {
    expect(cleanAuthor({ ...author, name: "  Anoop Jalota ", role: " ", bio: "", photo: " ", linkedin: "" })).toEqual({ slug: "anoop-jalota", name: "Anoop Jalota", role: "", bio: "", photo: null, linkedin: null });
    expect(() => cleanAuthor({ ...author, name: " " })).toThrow(/Name is required/);
    expect(() => cleanAuthor({ ...author, linkedin: "http://linkedin.com/in/x" })).toThrow(/https:\/\//);
    expect(() => cleanAuthor({ ...author, bio: "x".repeat(601) })).toThrow(/at most 600/);
    expect(() => cleanAuthor({ ...author, slug: "Anoop Jalota" })).toThrow(SiteContentError);
    expect(() => cleanAuthor({ ...author, photo: "../x.png" })).toThrow(/picture from the library/);
    expect(cleanAuthor({ ...author, linkedin: "https://www.linkedin.com/in/anoop" }).linkedin).toBe("https://www.linkedin.com/in/anoop");
  });

  it("refuses a second author at a taken address or with a taken name", async () => {
    await saveSiteAuthor(author, null, "create");
    await expect(saveSiteAuthor({ ...author, name: "Someone Else" }, null, "create")).rejects.toThrow("Another author already uses the address /blog/author/anoop-jalota/.");
    await expect(saveSiteAuthor({ ...author, slug: "anoop-2" }, null, "create")).rejects.toThrow(/already an author called Anoop Jalota/);
    expect((await prisma.siteAuthor.findUniqueOrThrow({ where: { slug: "anoop-jalota" } })).name).toBe("Anoop Jalota");
  });

  it("renaming an author moves every one of their posts to the new name, and is audited", async () => {
    await saveSiteAuthor(author, null, "create");
    await saveSitePost(post, null, "create");
    await saveSitePost({ ...post, slug: "authortest-two" }, null, "create");
    await saveSiteAuthor({ ...author, name: "Anoop J." }, "staff1", "edit");
    expect((await prisma.sitePost.findMany({ orderBy: { slug: "asc" } })).map((p) => p.author)).toEqual(["Anoop J.", "Anoop J."]);
    expect(await prisma.auditLog.count({ where: { action: "site.author.saved", subject: "anoop-jalota" } })).toBeGreaterThanOrEqual(1);
    expect((await listSiteAuthors()).map((a) => [a.name, a.posts])).toEqual([["Anoop J.", 2]]);
  });

  it("will not delete an author who still has posts, and deletes one who has none", async () => {
    await saveSiteAuthor(author, null, "create");
    await saveSitePost(post, null, "create");
    await saveSitePost({ ...post, slug: "authortest-two" }, null, "create");
    await expect(deleteSiteAuthor("anoop-jalota", null)).rejects.toThrow(/used by 2 posts/);
    await prisma.sitePost.deleteMany();
    await deleteSiteAuthor("anoop-jalota", null);
    expect(await prisma.siteAuthor.count()).toBe(0);
  });

  it("a post must name an author from the list", async () => {
    await expect(saveSitePost({ ...post, author: "Nobody" }, null, "create")).rejects.toThrow("Pick an author from the list.");
  });

  it("a photo an author uses shows as in use in the picture library", async () => {
    await prisma.siteMedia.create({ data: { name: "abc-anoop.png", originalName: "anoop.png", mime: "image/png", bytes: 10 } });
    await saveSiteAuthor({ ...author, photo: "abc-anoop.png" }, null, "create");
    expect(await mediaUsage("abc-anoop.png")).toEqual(["Author: Anoop Jalota"]);
  });

  it("the site's content lists every author, with nothing for an empty photo or LinkedIn", async () => {
    await saveSiteAuthor(author, null, "create");
    expect((await buildBundle()).authors).toEqual([{ slug: "anoop-jalota", name: "Anoop Jalota", role: "Founder, Platterly", bio: "Twenty years of wedding catering.", photo: null, linkedin: null }]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NOTICE } from "@/content/notice";
import { RELEASES } from "@/content/releases";
import { CONTACT } from "@/content/site";
import type { AuthorDoc, Colourway, Notice, PageDoc, PostDoc, Release, UpcomingItem } from "@/content/types";
import { UPCOMING } from "@/content/upcoming";
import { parseFrontMatter, readingMinutes } from "@/lib/markdown-meta";
import { type OpsPlan, type PricingData, pricingFromPlans } from "@/lib/pricing";

/**
 * The one place pages read their content from. The notice bar, contact details, What's new, the blog and the legal pages
 * are managed in Platterly Ops: when OPS_CONTENT_URL and SITE_SECRET are set, scripts/fetch-content.mjs fetches them before the
 * build (a failed fetch fails the build, so a deploy never goes out with silently stale text) and these functions read that
 * copy. When they are not set (local work, CI), the Markdown and TypeScript files in this repo are used. A section Ops has never been given falls back to
 * those files too. Every function is async for that reason.
 */
const PAGES_DIR = join(process.cwd(), "src", "content", "pages");
const POSTS_DIR = join(process.cwd(), "src", "content", "posts");

export interface SiteScript {
  id: string;
  name: string;
  kind: "essential" | "analytics" | "marketing" | "tagmanager";
  placement: "head" | "body" | "footer";
  enabled: boolean;
  code: string;
  cookies: string;
  description: string;
}

interface OpsBundle {
  version: number;
  notice: { enabled: boolean; text: string; linkLabel: string; linkHref: string } | null;
  contact: Contact | null;
  /** Absent when Ops predates scripts or none was ever saved. */
  scripts?: SiteScript[] | null;
  releases: Release[];
  posts: Omit<PostDoc, "readingMinutes">[];
  /** Absent when Ops predates blog authors. */
  authors?: AuthorDoc[];
  pages: PageDoc[];
  /** Absent when Ops predates plans on the site. */
  plans?: OpsPlan[];
}
export type Contact = typeof CONTACT;

/** The copy scripts/fetch-content.mjs saved before this build, or null when the build is using the files in this repo. */
let bundle: OpsBundle | null | undefined;
function readBundle(): OpsBundle | null {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "src", "content", ".ops", "bundle.json"), "utf8")) as OpsBundle;
  } catch {
    return null;
  }
}
const fromOps = async () => (bundle === undefined ? (bundle = readBundle()) : bundle);

export async function getNotice(): Promise<Notice | null> {
  const ops = (await fromOps())?.notice;
  if (ops) return ops.enabled && ops.text ? { enabled: true, text: ops.text, linkLabel: ops.linkLabel || undefined, linkHref: ops.linkHref || undefined } : null;
  return NOTICE.enabled ? NOTICE : null;
}

/** The pricing cards: Ops' catering plans, or the typed-in cards when Ops sends none. */
export async function getPricing(): Promise<PricingData> {
  return pricingFromPlans((await fromOps())?.plans);
}

/** A bare 10-digit Indian mobile number gets +91: Ops held "7624964646", so tel: and wa.me links missed the country. */
export const withIndiaCode = (n: string) => {
  const digits = n.replace(/\s/g, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91 ${digits}` : n;
};

export async function getContact(): Promise<Contact> {
  const contact = (await fromOps())?.contact ?? CONTACT;
  return { ...contact, phone: withIndiaCode(contact.phone), whatsapp: withIndiaCode(contact.whatsapp) };
}

/** The scripts AJ switched on in Ops (Website, Scripts). They are never in this repo's files: no Ops content, no scripts. */
export async function getScripts(): Promise<SiteScript[]> {
  return ((await fromOps())?.scripts ?? []).filter((s) => s.enabled && s.code.trim());
}

export async function getPage(slug: string): Promise<PageDoc> {
  const managed = (await fromOps())?.pages.find((page) => page.slug === slug);
  if (managed) return managed;
  const { data, body } = parseFrontMatter(readFileSync(join(PAGES_DIR, `${slug}.md`), "utf8"));
  return { slug, title: data.title ?? slug, summary: data.summary ?? "", updated: data.updated ?? "", body };
}

export async function getPosts(): Promise<PostDoc[]> {
  const managed = (await fromOps())?.posts;
  if (managed) return managed.map((post) => ({ ...post, readingMinutes: readingMinutes(post.body) })).sort((a, b) => b.date.localeCompare(a.date));
  const posts = readdirSync(POSTS_DIR)
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const slug = file.replace(/\.md$/, "");
      const { data, body } = parseFrontMatter(readFileSync(join(POSTS_DIR, file), "utf8"));
      return {
        slug,
        title: data.title ?? slug,
        excerpt: data.excerpt ?? "",
        date: data.date ?? "",
        author: data.author ?? "The Platterly team",
        tags: (data.tags ?? "").split(",").map((t) => t.trim()).filter(Boolean),
        colourway: (data.colourway as Colourway) ?? "sunrise",
        body,
        readingMinutes: readingMinutes(body),
      } satisfies PostDoc;
    });
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getPost(slug: string): Promise<PostDoc | null> {
  return (await getPosts()).find((post) => post.slug === slug) ?? null;
}

/** Blog authors come only from Ops: without them (old Ops, or this repo's files) a byline is plain text and there are no author pages. */
export async function getAuthors(): Promise<AuthorDoc[]> {
  return (await fromOps())?.authors ?? [];
}

export async function getAuthor(slug: string): Promise<AuthorDoc | null> {
  return (await getAuthors()).find((a) => a.slug === slug) ?? null;
}

/** A post names its author by name (Ops renames the posts along with the author). */
export async function getAuthorByName(name: string): Promise<AuthorDoc | null> {
  return (await getAuthors()).find((a) => a.name === name) ?? null;
}

export async function getReleases(): Promise<Release[]> {
  return [...((await fromOps())?.releases ?? RELEASES)].sort((a, b) => b.date.localeCompare(a.date));
}

export async function getUpcoming(): Promise<UpcomingItem[]> {
  return UPCOMING;
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

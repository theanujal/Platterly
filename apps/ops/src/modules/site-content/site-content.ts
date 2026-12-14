import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { COLOURWAYS, LEGAL_SLUGS, RELEASE_KINDS, SCRIPT_KINDS, SCRIPT_PLACEMENTS, SITE_LIMITS, type ScriptKind, type ScriptPlacement } from "./limits";
import { isMediaName } from "./media";

/**
 * The text of the marketing site (platterly.in), kept in ops. The site reads it at build time through /api/site/content;
 * nothing changes on the live site until someone presses Publish (see publish.ts). Every save marks the content "changed" so
 * the screen can say there is something to publish.
 */
export class SiteContentError extends Error {}

/** A create that hit an address already in use: the person picks another one, and the item there is never replaced. */
function takenAddress(error: unknown, message: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new SiteContentError(message);
  throw error;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function required(value: string, label: string, max: number): string {
  const text = value.trim();
  if (!text) throw new SiteContentError(`${label} is required.`);
  if (text.length > max) throw new SiteContentError(`${label} can be at most ${max} characters.`);
  return text;
}
function optional(value: string, label: string, max: number): string {
  const text = value.trim();
  if (text.length > max) throw new SiteContentError(`${label} can be at most ${max} characters.`);
  return text;
}
function isoDay(value: string, label: string): string {
  const text = value.trim();
  if (!ISO_DAY.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) throw new SiteContentError(`${label} must be a date.`);
  return text;
}
function slug(value: string): string {
  const text = value.trim().toLowerCase();
  if (!SLUG.test(text) || text.length > 100) throw new SiteContentError("The address can use lower-case letters, numbers and hyphens only.");
  return text;
}
/** A link on the site: a page inside it ("/catering/") or a secure outside address. */
function link(value: string, label: string): string {
  const text = optional(value, label, SITE_LIMITS.noticeLinkHref);
  if (text && !/^(\/(?!\/)|https:\/\/)/.test(text)) throw new SiteContentError(`${label} must start with / (a page on the site) or https://.`);
  return text;
}

/** Marks the website content as changed since the last publish (the Unpublished changes badge). Called by every save that shows on the site. */
export async function markSiteChanged(): Promise<void> {
  const now = new Date().toISOString();
  await prisma.siteSetting.upsert({ where: { key: "changed" }, create: { key: "changed", value: { at: now } }, update: { value: { at: now } } });
}

// ---- Notice bar ----
export interface SiteNotice {
  enabled: boolean;
  text: string;
  linkLabel: string;
  linkHref: string;
}
export const EMPTY_NOTICE: SiteNotice = { enabled: false, text: "", linkLabel: "", linkHref: "" };

export function cleanNotice(input: SiteNotice): SiteNotice {
  const text = optional(input.text, "Message", SITE_LIMITS.noticeText);
  const linkLabel = optional(input.linkLabel, "Link label", SITE_LIMITS.noticeLinkLabel);
  const linkHref = link(input.linkHref, "Link address");
  if (input.enabled && !text) throw new SiteContentError("Add a message before switching the bar on.");
  if (linkLabel && !linkHref) throw new SiteContentError("Add an address for the link, or clear its label.");
  if (linkHref && !linkLabel) throw new SiteContentError("Add a label for the link, or clear its address.");
  return { enabled: input.enabled, text, linkLabel, linkHref };
}
export async function getSiteNotice(): Promise<SiteNotice> {
  const row = await prisma.siteSetting.findUnique({ where: { key: "notice" } });
  return row ? { ...EMPTY_NOTICE, ...(row.value as Partial<SiteNotice>) } : EMPTY_NOTICE;
}
export async function saveSiteNotice(input: SiteNotice, staffId: string | null): Promise<SiteNotice> {
  const value = cleanNotice(input);
  await prisma.siteSetting.upsert({ where: { key: "notice" }, create: { key: "notice", value: { ...value } }, update: { value: { ...value } } });
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.notice.saved", subject: "notice", detail: { enabled: value.enabled, text: value.text } });
  return value;
}

// ---- Contact information ----
export interface SiteContact {
  email: string;
  phone: string;
  whatsapp: string;
  hours: string[];
  addressLines: string[];
  reply: string;
}
export const EMPTY_CONTACT: SiteContact = { email: "", phone: "", whatsapp: "", hours: [], addressLines: [], reply: "" };

const lines = (text: string, label: string, max: number) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => required(l, label, max));

export function cleanContact(input: { email: string; phone: string; whatsapp: string; hours: string; addressLines: string; reply: string }): SiteContact {
  const email = required(input.email, "Email", 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new SiteContentError("Enter a valid email address.");
  const phone = optional(input.phone, "Phone", 30);
  const whatsapp = optional(input.whatsapp, "WhatsApp", 30);
  for (const [label, value] of [["Phone", phone], ["WhatsApp", whatsapp]] as const) {
    if (value && (!/^[\d+\-()\s]+$/.test(value) || value.replace(/\D/g, "").length < 8)) throw new SiteContentError(`${label} must be a phone number.`);
  }
  return {
    email, phone, whatsapp,
    hours: lines(input.hours, "Opening hours", 80),
    addressLines: lines(input.addressLines, "Address", 120),
    reply: optional(input.reply, "Reply time", SITE_LIMITS.reply),
  };
}
export async function getSiteContact(): Promise<SiteContact> {
  const row = await prisma.siteSetting.findUnique({ where: { key: "contact" } });
  return row ? { ...EMPTY_CONTACT, ...(row.value as Partial<SiteContact>) } : EMPTY_CONTACT;
}
export async function saveSiteContact(input: Parameters<typeof cleanContact>[0], staffId: string | null): Promise<SiteContact> {
  const value = cleanContact(input);
  await prisma.siteSetting.upsert({ where: { key: "contact" }, create: { key: "contact", value: { ...value } }, update: { value: { ...value } } });
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.contact.saved", subject: "contact" });
  return value;
}

// ---- Scripts (analytics, marketing and other tags) ----
/**
 * Tags AJ pastes from Google, Microsoft Clarity, Meta and the like. Each is its own box: a name, a kind, a place on the page and
 * its own switch. The site runs an Essential tag at once and an Analytics or Marketing tag only after the visitor accepts that kind.
 * They are kept as one list in a site setting (no table), and the code itself stays out of the audit trail.
 */
export interface SiteScript {
  id: string;
  name: string;
  kind: ScriptKind;
  placement: ScriptPlacement;
  enabled: boolean;
  code: string;
  /** Cookie names (or the start of a name) the tag sets, comma separated: Decline removes them. */
  cookies: string;
  /** One line shown in the cookie notice and the Cookie Policy. */
  description: string;
}
/** `enabled` is left out when editing an existing script: its switch on the list is the one place that changes it. */
export type ScriptInput = Omit<SiteScript, "id" | "enabled"> & { id: string; enabled?: boolean };

/** Only <script>, <noscript> and <style> blocks (and comments) may be pasted: anything else would end up on every page of the site. */
const CODE_BLOCKS = /^(?:\s*<(script|noscript|style)\b[\s\S]*?<\/\1\s*>\s*)+$/i;
const COOKIE_NAME = /^[A-Za-z0-9_.-]{1,40}$/;

export function cleanScript(input: ScriptInput & { enabled: boolean }): SiteScript {
  const name = required(input.name, "Name", SITE_LIMITS.scriptName);
  if (!(SCRIPT_KINDS as readonly string[]).includes(input.kind)) throw new SiteContentError("Choose Essential, Analytics, Marketing or Tag manager.");
  if (!(SCRIPT_PLACEMENTS as readonly string[]).includes(input.placement)) throw new SiteContentError("Choose Head, Start of body or Footer.");
  const code = required(input.code, "Code", SITE_LIMITS.scriptCode);
  const withoutComments = code.replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!CODE_BLOCKS.test(withoutComments)) throw new SiteContentError("Paste the code exactly as the tool gives it: <script>, <noscript> or <style> blocks, and nothing else.");
  if (!/<(script|style)\b/i.test(withoutComments)) throw new SiteContentError("The code needs a <script> or <style> block. A <noscript> block alone never runs, because the site only runs code once a visitor has chosen.");
  const cookies = input.cookies.split(",").map((c) => c.trim()).filter(Boolean);
  if (cookies.length > 15) throw new SiteContentError("List at most 15 cookie names.");
  if (cookies.some((c) => !COOKIE_NAME.test(c))) throw new SiteContentError("Cookie names can use letters, numbers, dots, hyphens and underscores only, separated by commas.");
  return {
    id: input.id.trim() ? slug(input.id) : "",
    name, kind: input.kind, placement: input.placement, enabled: input.enabled, code,
    cookies: cookies.join(", "),
    description: optional(input.description, "Description", SITE_LIMITS.scriptDescription),
  };
}

export async function listSiteScripts(): Promise<SiteScript[]> {
  const row = await prisma.siteSetting.findUnique({ where: { key: "scripts" } });
  const items = (row?.value as { items?: SiteScript[] } | null)?.items;
  return Array.isArray(items) ? items : [];
}
async function writeScripts(items: SiteScript[]) {
  await prisma.siteSetting.upsert({ where: { key: "scripts" }, create: { key: "scripts", value: { items: JSON.parse(JSON.stringify(items)) } }, update: { value: { items: JSON.parse(JSON.stringify(items)) } } });
  await markSiteChanged();
}
/** An empty id adds a new script (its address comes from the name); a known id replaces it. */
export async function saveSiteScript(input: ScriptInput, staffId: string | null): Promise<SiteScript> {
  const items = await listSiteScripts();
  const known = input.id.trim() ? items.findIndex((i) => i.id === input.id.trim()) : -1;
  if (input.id.trim() && known < 0) throw new SiteContentError("That script no longer exists.");
  const value = cleanScript({ ...input, enabled: input.enabled ?? (known >= 0 ? items[known].enabled : false) });
  if (known >= 0) {
    items[known] = value;
  } else {
    if (items.length >= SITE_LIMITS.scriptCount) throw new SiteContentError(`At most ${SITE_LIMITS.scriptCount} scripts.`);
    const base = value.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "script";
    let id = base;
    for (let n = 2; items.some((i) => i.id === id); n += 1) id = `${base}-${n}`;
    value.id = id;
    items.push(value);
  }
  await writeScripts(items);
  await audit({ actorUserId: staffId, action: "site.script.saved", subject: value.id, detail: { name: value.name, kind: value.kind, placement: value.placement, enabled: value.enabled, codeLength: value.code.length } });
  return value;
}
/** The switch on the list: turns one script on or off without touching the rest of it. */
export async function setSiteScriptEnabled(id: string, enabled: boolean, staffId: string | null) {
  const items = await listSiteScripts();
  const at = items.findIndex((i) => i.id === id);
  if (at < 0) throw new SiteContentError("That script no longer exists.");
  items[at] = { ...items[at], enabled };
  await writeScripts(items);
  await audit({ actorUserId: staffId, action: "site.script.toggled", subject: id, detail: { enabled } });
}
export async function deleteSiteScript(id: string, staffId: string | null) {
  const items = await listSiteScripts();
  await writeScripts(items.filter((i) => i.id !== id));
  await audit({ actorUserId: staffId, action: "site.script.deleted", subject: id });
}

// ---- What's new ----
export interface ReleaseInput {
  id: string;
  date: string;
  title: string;
  body: string;
  kind: string;
}
export function cleanRelease(input: ReleaseInput) {
  const kind = input.kind.trim();
  if (!(RELEASE_KINDS as readonly string[]).includes(kind)) throw new SiteContentError("Choose New or Improved.");
  return { id: slug(input.id), date: isoDay(input.date, "Date"), title: required(input.title, "Title", SITE_LIMITS.title), body: required(input.body, "Text", SITE_LIMITS.releaseBody), kind };
}
export const listSiteReleases = () => prisma.siteRelease.findMany({ orderBy: [{ date: "desc" }, { id: "asc" }] });
/** "create" refuses an address another update already uses; "edit" saves over the update at its (fixed) address. */
export async function saveSiteRelease(input: ReleaseInput, staffId: string | null, mode: "create" | "edit") {
  const data = cleanRelease(input);
  const { id, ...rest } = data;
  const row = await (mode === "create" ? prisma.siteRelease.create({ data }) : prisma.siteRelease.upsert({ where: { id }, create: data, update: rest })).catch((error) => takenAddress(error, `An update already uses the address ${id}. Pick another address.`));
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.release.saved", subject: id, detail: { title: data.title } });
  return row;
}
export async function deleteSiteRelease(id: string, staffId: string | null) {
  await prisma.siteRelease.deleteMany({ where: { id } });
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.release.deleted", subject: id });
}

// ---- Blog posts (their categories are the tags) ----
export interface PostInput {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  author: string;
  tags: string;
  colourway: string;
  body: string;
  metaTitle: string;
  metaDescription: string;
  /** A library picture (its file name or /uploads/<name>) or an https address; empty for none. */
  ogImage: string;
  status: string;
  /** "YYYY-MM-DDTHH:mm" in India time, or empty for "as soon as it is published". */
  publishAt: string;
}

/** Share image: a picture in the library (stored as its file name), an https address, or nothing. */
function shareImage(value: string): string | null {
  const text = value.trim().replace(/^\/uploads\//, "");
  if (!text) return null;
  if (/^https:\/\//.test(text)) { if (text.length > 500) throw new SiteContentError("The share image address is too long."); return text; }
  if (!isMediaName(text)) throw new SiteContentError("The share image must be a picture from the library or an https:// address.");
  return text;
}
function scheduledAt(value: string): Date | null {
  const text = value.trim();
  if (!text) return null;
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) ? new Date(`${text}:00+05:30`) : new Date(Number.NaN);
  if (Number.isNaN(at.getTime())) throw new SiteContentError("Publish date and time must be a date and a time.");
  return at;
}

export function cleanPost(input: PostInput) {
  const colourway = input.colourway.trim();
  if (!(COLOURWAYS as readonly string[]).includes(colourway)) throw new SiteContentError("Choose one of the colour styles.");
  const tags = [...new Set(input.tags.split(",").map((t) => t.trim()).filter(Boolean))].map((t) => required(t, "Category", SITE_LIMITS.tag));
  if (tags.length > 6) throw new SiteContentError("Use at most 6 categories.");
  return {
    slug: slug(input.slug), title: required(input.title, "Title", SITE_LIMITS.title), excerpt: required(input.excerpt, "Summary", SITE_LIMITS.excerpt),
    date: isoDay(input.date, "Date"), author: required(input.author, "Author", SITE_LIMITS.author), tags, colourway, body: required(input.body, "Post text", SITE_LIMITS.postBody),
    metaTitle: optional(input.metaTitle, "Search title", SITE_LIMITS.metaTitle) || null,
    metaDescription: optional(input.metaDescription, "Search description", SITE_LIMITS.metaDescription) || null,
    ogImage: shareImage(input.ogImage),
    status: (() => { if (input.status !== "DRAFT" && input.status !== "PUBLISHED") throw new SiteContentError("Choose Draft or Published."); return input.status; })(),
    publishAt: scheduledAt(input.publishAt),
  };
}
export const listSitePosts = () => prisma.sitePost.findMany({ orderBy: [{ date: "desc" }, { slug: "asc" }] });
export const getSitePost = (postSlug: string) => prisma.sitePost.findUnique({ where: { slug: postSlug } });
/** "create" refuses an address another post already uses, so a new post can never replace one; "edit" saves over the post at its
 * (fixed) address. */
export async function saveSitePost(input: PostInput, staffId: string | null, mode: "create" | "edit") {
  const data = cleanPost(input);
  if (!(await prisma.siteAuthor.findUnique({ where: { name: data.author } }))) throw new SiteContentError("Pick an author from the list.");
  const { slug: key, ...rest } = data;
  const row = await (mode === "create" ? prisma.sitePost.create({ data }) : prisma.sitePost.upsert({ where: { slug: key }, create: data, update: rest })).catch((error) => takenAddress(error, `A post already uses /blog/${key}/. Pick another address.`));
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.post.saved", subject: key, detail: { title: data.title } });
  return row;
}
export async function deleteSitePost(postSlug: string, staffId: string | null) {
  await prisma.sitePost.deleteMany({ where: { slug: postSlug } });
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.post.deleted", subject: postSlug });
}
/** Every category in use, with how many posts carry it. */
export async function postCategories(): Promise<{ tag: string; posts: number }[]> {
  const counts = new Map<string, number>();
  for (const post of await listSitePosts()) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].map(([tag, posts]) => ({ tag, posts })).sort((a, b) => a.tag.localeCompare(b.tag));
}
/** Renames a category on every post that has it, or removes it when `to` is blank. */
export async function renameCategory(from: string, to: string, staffId: string | null): Promise<number> {
  const target = optional(to, "Category", SITE_LIMITS.tag);
  const posts = (await listSitePosts()).filter((p) => p.tags.includes(from));
  for (const post of posts) {
    const tags = [...new Set(post.tags.map((t) => (t === from ? target : t)).filter(Boolean))];
    await prisma.sitePost.update({ where: { slug: post.slug }, data: { tags } });
  }
  if (posts.length) await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.category.renamed", subject: from, detail: { to: target, posts: posts.length } });
  return posts.length;
}

// ---- Blog authors ----
export interface AuthorInput {
  slug: string;
  name: string;
  role: string;
  bio: string;
  /** A picture file name from the library, or empty. */
  photo: string;
  /** An https address, or empty. */
  linkedin: string;
}
/** Only the name is required; an empty photo or LinkedIn is stored as nothing, so the site leaves that part out. */
export function cleanAuthor(input: AuthorInput) {
  const photo = input.photo.trim().replace(/^\/uploads\//, "");
  if (photo && !isMediaName(photo)) throw new SiteContentError("The photo must be a picture from the library.");
  const linkedin = optional(input.linkedin, "LinkedIn", SITE_LIMITS.authorLinkedin);
  if (linkedin && !/^https:\/\//.test(linkedin)) throw new SiteContentError("LinkedIn must be a full address starting with https://.");
  return { slug: slug(input.slug), name: required(input.name, "Name", SITE_LIMITS.author), role: optional(input.role, "Role", SITE_LIMITS.authorRole), bio: optional(input.bio, "Bio", SITE_LIMITS.authorBio), photo: photo || null, linkedin: linkedin || null };
}
/** Every author by name, with how many posts carry them. */
export async function listSiteAuthors() {
  const [authors, counts] = await Promise.all([prisma.siteAuthor.findMany({ orderBy: { name: "asc" } }), prisma.sitePost.groupBy({ by: ["author"], _count: { _all: true } })]);
  const posts = new Map(counts.map((c) => [c.author, c._count._all]));
  return authors.map((a) => ({ ...a, posts: posts.get(a.name) ?? 0 }));
}
export const getSiteAuthor = (authorSlug: string) => prisma.siteAuthor.findUnique({ where: { slug: authorSlug } });
/** "create" refuses a taken address; "edit" saves the author at its (fixed) address, and a new name moves every one of their
 * posts with it (posts name their author). Two authors never share a name. */
export async function saveSiteAuthor(input: AuthorInput, staffId: string | null, mode: "create" | "edit") {
  const data = cleanAuthor(input);
  const { slug: key, ...rest } = data;
  const sameName = await prisma.siteAuthor.findUnique({ where: { name: data.name } });
  if (sameName && sameName.slug !== key) throw new SiteContentError(`There is already an author called ${data.name}.`);
  const row = await (mode === "create"
    ? prisma.siteAuthor.create({ data })
    : prisma.$transaction(async (tx) => {
        const before = await tx.siteAuthor.findUnique({ where: { slug: key } });
        if (!before) throw new SiteContentError("This author was deleted. Add them again.");
        if (before.name !== data.name) await tx.sitePost.updateMany({ where: { author: before.name }, data: { author: data.name } });
        return tx.siteAuthor.update({ where: { slug: key }, data: rest });
      })
  ).catch((error) => takenAddress(error, `Another author already uses the address /blog/author/${key}/.`));
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.author.saved", subject: key, detail: { name: data.name } });
  return row;
}
/** An author is deleted only once no post names them: otherwise those posts would lose their author. */
export async function deleteSiteAuthor(authorSlug: string, staffId: string | null) {
  const author = await prisma.siteAuthor.findUnique({ where: { slug: authorSlug } });
  if (!author) return;
  const posts = await prisma.sitePost.count({ where: { author: author.name } });
  if (posts > 0) throw new SiteContentError(`${author.name} is used by ${posts} post${posts === 1 ? "" : "s"}. Pick another author for ${posts === 1 ? "it" : "them"} first.`);
  await prisma.siteAuthor.delete({ where: { slug: authorSlug } });
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.author.deleted", subject: authorSlug, detail: { name: author.name } });
}

// ---- Legal pages ----
export interface LegalInput {
  slug: string;
  title: string;
  summary: string;
  updated: string;
  body: string;
}
export function cleanLegal(input: LegalInput) {
  const key = input.slug.trim();
  if (!LEGAL_SLUGS.some((l) => l.slug === key)) throw new SiteContentError("Unknown page.");
  return { slug: key, title: required(input.title, "Title", SITE_LIMITS.title), summary: required(input.summary, "Summary", SITE_LIMITS.summary), updated: isoDay(input.updated, "Last updated"), body: required(input.body, "Page text", SITE_LIMITS.pageBody) };
}
export const listLegalPages = () => prisma.siteLegalPage.findMany();
export const getLegalPage = (pageSlug: string) => prisma.siteLegalPage.findUnique({ where: { slug: pageSlug } });
export async function saveLegalPage(input: LegalInput, staffId: string | null) {
  const data = cleanLegal(input);
  const { slug: key, ...rest } = data;
  const row = await prisma.siteLegalPage.upsert({ where: { slug: key }, create: data, update: rest });
  await markSiteChanged();
  await audit({ actorUserId: staffId, action: "site.page.saved", subject: key, detail: { title: data.title, updated: data.updated } });
  return row;
}

// ---- What the site builds from ----
export interface SiteContentBundle {
  version: 1;
  generatedAt: string;
  notice: SiteNotice | null;
  contact: SiteContact | null;
  /** Null until a script was ever saved; the site then runs none. */
  scripts: SiteScript[] | null;
  releases: { id: string; date: string; title: string; body: string; kind: string }[];
  posts: { slug: string; title: string; excerpt: string; date: string; author: string; tags: string[]; colourway: string; body: string; metaTitle: string | null; metaDescription: string | null; ogImage: string | null }[];
  /** Every blog author; a post's `author` is one of these names. `photo` is a library picture name. */
  authors: { slug: string; name: string; role: string; bio: string; photo: string | null; linkedin: string | null }[];
  /** The library's picture names. The site build copies the ones its content refers to. */
  media: string[];
  pages: { slug: string; title: string; summary: string; updated: string; body: string }[];
  /** The catering plans the pricing section shows: the active trial and every active plan with a monthly price. Prices are before GST. `featured` is the one plan marked "Most popular" (never the trial). */
  plans: { code: string; name: string; description: string | null; isTrial: boolean; trialDurationDays: number | null; priceMonthly: number | null; priceAnnual: number | null; gstPercent: number; highlights: string[]; featured: boolean }[];
}

/** An empty section is sent as null/[] only when nothing was ever saved, so the site can tell "not set up" from "set empty". */
export async function buildBundle(now = new Date()): Promise<SiteContentBundle> {
  const [notice, contact, releases, allPosts, pages, media, noticeRow, contactRow, scripts, scriptsRow, planRows, authors] = await Promise.all([
    getSiteNotice(), getSiteContact(), listSiteReleases(), listSitePosts(), listLegalPages(), prisma.siteMedia.findMany({ select: { name: true } }),
    prisma.siteSetting.findUnique({ where: { key: "notice" } }), prisma.siteSetting.findUnique({ where: { key: "contact" } }),
    listSiteScripts(), prisma.siteSetting.findUnique({ where: { key: "scripts" } }),
    prisma.plan.findMany({ where: { productKey: "catering", isActive: true, OR: [{ isTrial: true }, { priceMonthly: { not: null } }] }, orderBy: [{ isTrial: "desc" }, { priceMonthly: "asc" }] }),
    prisma.siteAuthor.findMany({ orderBy: { name: "asc" } }),
  ]);
  return {
    version: 1,
    generatedAt: now.toISOString(),
    notice: noticeRow ? notice : null,
    contact: contactRow ? contact : null,
    scripts: scriptsRow ? scripts : null,
    releases: releases.map(({ id, date, title, body, kind }) => ({ id, date, title, body, kind })),
    // A draft, or a post scheduled for later, is not in the bundle until it is due.
    posts: allPosts.filter((p) => p.status === "PUBLISHED" && (!p.publishAt || p.publishAt.getTime() <= now.getTime())).map(({ slug: s, title, excerpt, date, author, tags, colourway, body, metaTitle, metaDescription, ogImage }) => ({ slug: s, title, excerpt, date, author, tags, colourway, body, metaTitle, metaDescription, ogImage })),
    authors: authors.map(({ slug: s, name, role, bio, photo, linkedin }) => ({ slug: s, name, role, bio, photo, linkedin })),
    media: media.map((m) => m.name),
    pages: pages.map(({ slug: s, title, summary, updated, body }) => ({ slug: s, title, summary, updated, body })),
    plans: planRows.map((p) => ({ code: p.code, name: p.name, description: p.description, isTrial: p.isTrial, trialDurationDays: p.trialDurationDays, priceMonthly: p.priceMonthly === null ? null : Number(p.priceMonthly), priceAnnual: p.priceAnnual === null ? null : Number(p.priceAnnual), gstPercent: Number(p.gstPercent), highlights: p.highlights, featured: p.isFeatured && !p.isTrial })),
  };
}

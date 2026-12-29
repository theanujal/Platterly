import Link from "next/link";
import { SITE } from "@/content/site";
import type { AuthorDoc } from "@/content/types";
import { pictureFor } from "@/lib/pictures";

export const authorPath = (author: AuthorDoc) => `/blog/author/${author.slug}/`;

/** The author's picture, or their initials when Ops has no photo for them. Decorative: the name is always next to it. */
export function AuthorPhoto({ author, size }: { author: AuthorDoc; size: number }) {
  if (author.photo) {
    // eslint-disable-next-line @next/next/no-img-element -- a static export has no image server
    return <img src={`/uploads/${pictureFor(author.photo)?.copies[0].file ?? author.photo}`} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  const initials = author.name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-badge-fill font-semibold text-brand ring-1 ring-brand/10" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {initials}
    </span>
  );
}

/** Shown only when Ops has a LinkedIn address for the author. */
export function AuthorLinkedIn({ author }: { author: AuthorDoc }) {
  if (!author.linkedin) return null;
  return (
    <a href={author.linkedin} target="_blank" rel="noopener noreferrer" aria-label={`${author.name} on LinkedIn (opens in a new tab)`} className="mt-4 inline-block text-sm font-medium text-brand hover:underline">
      LinkedIn
    </a>
  );
}

/** The byline for posts nobody signs: a group, so search engines are told it is an organization. */
const TEAM = "The Platterly team";

/** schema.org data for a post's author and the author page; a field Ops left empty is left out. */
export function authorLd(author: AuthorDoc) {
  const team = author.name === TEAM;
  return {
    "@type": team ? "Organization" : "Person",
    name: author.name,
    url: `${SITE.url}${authorPath(author)}`,
    ...(author.role && !team ? { jobTitle: author.role } : {}),
    ...(author.photo ? { image: `${SITE.url}/uploads/${author.photo}` } : {}),
    ...(author.linkedin ? { sameAs: [author.linkedin] } : {}),
  };
}

/** The box after a post: who wrote it, with a link to all their posts. */
export function AuthorBox({ author }: { author: AuthorDoc }) {
  return (
    <section aria-label="About the author" className="mx-auto w-full max-w-3xl px-5 pb-16 sm:px-8">
      <div className="flex flex-col gap-5 rounded-[28px] bg-paper p-8 shadow-product ring-1 ring-ink-navy/5 sm:flex-row sm:p-10">
        <AuthorPhoto author={author} size={80} />
        <div className="min-w-0">
          <p className="text-sm text-slate-gray">Written by</p>
          <p className="h-sub mt-1 !text-2xl">
            <Link href={authorPath(author)} className="hover:underline">{author.name}</Link>
          </p>
          {author.role ? <p className="mt-1 text-slate-gray">{author.role}</p> : null}
          {author.bio ? <p className="mt-4 whitespace-pre-line leading-relaxed">{author.bio}</p> : null}
          <AuthorLinkedIn author={author} />
        </div>
      </div>
    </section>
  );
}

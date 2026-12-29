import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AuthorBox, AuthorPhoto, authorPath, authorLd } from "@/components/author";
import { JsonLd } from "@/components/json-ld";
import { Markdown } from "@/components/markdown";
import { ButtonLink } from "@/components/ui";
import { OPEN_GRAPH, ORGANIZATION_ID, SITE } from "@/content/site";
import type { PostDoc } from "@/content/types";
import { formatDate, getAuthorByName, getPost, getPosts } from "@/lib/content";
import { pictureFor } from "@/lib/pictures";

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getPosts()).map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = await getPost((await params).slug);
  if (!post) return {};
  const title = post.metaTitle || post.title;
  const description = post.metaDescription || post.excerpt;
  const path = `/blog/${post.slug}/`;
  // The post's own title only: with " | Platterly" most were cut off in search results.
  return { title: { absolute: title }, description, alternates: { canonical: path }, openGraph: { ...OPEN_GRAPH, url: path, type: "article", publishedTime: post.date, title, description, images: [{ ...postImage(post), alt: post.title }] } };
}

/** The post's sharing picture: the one set in Ops (an upload or a full https address), else the first upload in the text, else the site picture. */
function postImage(post: PostDoc): { url: string; width?: number; height?: number } {
  const name = post.ogImage?.replace(/^\/uploads\//, "") || post.body.match(/\]\(\/uploads\/([a-z0-9][a-z0-9._-]*)/)?.[1];
  if (!name) return { url: "/og.png", width: 1200, height: 630 };
  if (/^https:\/\//.test(name)) return { url: name };
  const share = pictureFor(name)?.share;
  return share ? { url: `/uploads/${share.file}`, width: share.width, height: share.height } : { url: `/uploads/${name}` };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = await getPost((await params).slug);
  if (!post) notFound();
  const related = (await getPosts()).filter((p) => p.slug !== post.slug).slice(0, 2);
  // No author row (older Ops, or this repo's files): the byline stays plain text and Google sees the team.
  const author = await getAuthorByName(post.author);
  const url = `${SITE.url}/blog/${post.slug}/`;
  const ld = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    image: [new URL(postImage(post).url, SITE.url).href],
    datePublished: post.date,
    // Posts carry no separate edit date, so the publish date stands in.
    dateModified: post.date,
    author: author ? authorLd(author) : { "@type": "Organization", name: post.author },
    publisher: { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Platterly", url: SITE.url, logo: { "@type": "ImageObject", url: `${SITE.url}/platterly-logo.png` } },
    mainEntityOfPage: url,
  };
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE.url}/` },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE.url}/blog/` },
      { "@type": "ListItem", position: 3, name: post.title, item: url },
    ],
  };
  return (
    <>
      <JsonLd data={ld} />
      <JsonLd data={breadcrumbs} />
      <article>
        <header>
          <div className={`cw-${post.colourway} px-5 pb-16 pt-32 md:pb-24 md:pt-40`}>
            <div className="mx-auto max-w-3xl">
              <Link href="/blog/" className="inline-flex items-center gap-2 text-sm font-medium hover:underline">
                <ArrowLeft className="size-4" aria-hidden /> All posts
              </Link>
              <p className="mt-8 text-sm">{post.tags.join(" · ")}</p>
              <h1 className="h-hero mt-3 !tracking-[-0.02em]" style={{ fontFamily: "var(--font-serif), Georgia, serif" }}>
                {post.title}
              </h1>
              <p className="mt-6 text-lg leading-relaxed sm:text-xl">{post.excerpt}</p>
              {/* Plain inline text, so a narrow screen wraps it at a space like any sentence. */}
              <p className="mt-6 text-sm">
                {author ? (
                  <Link href={authorPath(author)} className="inline-flex items-center gap-2 align-middle font-medium hover:underline">
                    <AuthorPhoto author={author} size={28} />
                    {author.name}
                  </Link>
                ) : post.author}{" "}
                · {formatDate(post.date)} · {post.readingMinutes} min read
              </p>
            </div>
          </div>
        </header>
        {/* no fade-in: a fade waiting for a share of a long post never fires (#175, as #172 on the policy pages) */}
        <div className="prose-legal mx-auto w-full max-w-3xl px-5 py-16 sm:px-8 md:py-24">
          <Markdown>{post.body}</Markdown>
        </div>
        {author ? <AuthorBox author={author} /> : null}
      </article>
      <section aria-label="Try Caterly by Platterly" className="mx-auto w-full max-w-3xl px-5 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-badge-fill ring-1 ring-brand/10 p-8 sm:flex-row sm:items-center sm:p-10">
          <div>
            <p className="h-sub">Run your next event in one place</p>
            <p className="mt-2 text-slate-gray">Seven days free, no card needed.</p>
          </div>
          <ButtonLink href={SITE.signupUrl} track="trial">Start your 7-day free trial</ButtonLink>
        </div>
      </section>
      {related.length > 0 && (
        <section aria-labelledby="more" className="mx-auto w-full max-w-[1328px] px-5 py-24 sm:px-8 md:py-32">
          <h2 id="more" className="h-sub">
            Keep reading
          </h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {related.map((p) => (
              <li key={p.slug}>
                <Link href={`/blog/${p.slug}/`} className="lift flex h-full flex-col rounded-[24px] bg-paper p-7 hover:shadow-product">
                  <span className="text-sm text-slate-gray">{p.tags.join(" · ")}</span>
                  <span className="h-sub mt-2 !text-2xl">{p.title}</span>
                  <span className="mt-2 text-slate-gray">{p.excerpt}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

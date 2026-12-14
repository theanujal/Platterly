import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthorLinkedIn, AuthorPhoto, authorPath, personLd } from "@/components/author";
import { BlogList } from "@/components/blog-list";
import { JsonLd } from "@/components/json-ld";
import { PageHero } from "@/components/page-hero";
import { OPEN_GRAPH, SITE } from "@/content/site";
import { getAuthor, getAuthors, getPosts } from "@/lib/content";

export const dynamicParams = false;

/** Every author Ops sends gets a page, even one with no posts yet, so a link to them never breaks. A static export refuses an
 * empty list, so with no authors (this repo's files, or an Ops from before authors) one address is listed that renders as not found. */
const NO_AUTHORS = "_none";
export async function generateStaticParams() {
  const authors = await getAuthors();
  return authors.length > 0 ? authors.map((author) => ({ slug: author.slug })) : [{ slug: NO_AUTHORS }];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const author = await getAuthor((await params).slug);
  if (!author) return {};
  const title = `${author.name}${author.role ? `, ${author.role}` : ""}`;
  // A fixed lead keeps it long enough for search even when the bio is short or empty; Google shows about 160 characters.
  const full = `Catering tips and guides by ${author.name}${author.role ? `, ${author.role},` : ""} on the Platterly blog.${author.bio ? ` ${author.bio}` : ""}`;
  const description = full.length <= 160 ? full : `${full.slice(0, 157).replace(/\s+\S*$/, "")}…`;
  const path = authorPath(author);
  return { title, description, alternates: { canonical: path }, openGraph: { ...OPEN_GRAPH, url: path, type: "profile", title, description } };
}

export default async function AuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  const author = await getAuthor((await params).slug);
  if (!author) notFound();
  const posts = (await getPosts()).filter((post) => post.author === author.name);
  const url = `${SITE.url}${authorPath(author)}`;
  const ld = { "@context": "https://schema.org", "@type": "ProfilePage", url, mainEntity: personLd(author) };
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE.url}/` },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE.url}/blog/` },
      { "@type": "ListItem", position: 3, name: author.name, item: url },
    ],
  };
  return (
    <>
      <JsonLd data={ld} />
      <JsonLd data={breadcrumbs} />
      <PageHero eyebrow={author.role || "Author"} title={author.name}>
        <div className="flex flex-col items-center gap-5">
          <AuthorPhoto author={author} size={96} />
          {author.bio ? <p className="whitespace-pre-line">{author.bio}</p> : null}
          <AuthorLinkedIn author={author} />
        </div>
      </PageHero>
      <div className="mx-auto w-full max-w-[1328px] px-5 py-20 sm:px-8 md:py-28">
        <h2 className="h-sub mb-10 text-center">Posts by {author.name}</h2>
        {posts.length > 0 ? <BlogList posts={posts} /> : <p className="text-center text-slate-gray">No posts yet.</p>}
      </div>
    </>
  );
}

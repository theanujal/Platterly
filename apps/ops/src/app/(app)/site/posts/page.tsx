import Link from "next/link";
import { Badge, Empty, LinkButton, Table } from "@/components/ui";
import { listSiteAuthors, listSitePosts, postCategories } from "@/modules/site-content/site-content";
import { AuthorRow, CategoryRow } from "../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Blog" };

const PER_PAGE = 20;

/** One page of a list; an out-of-range or junk page number lands on the nearest real page. */
function pageOf<T>(all: T[], param: string | undefined) {
  const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
  const page = Math.min(Math.max(1, Number(param) || 1), pages);
  return { rows: all.slice((page - 1) * PER_PAGE, page * PER_PAGE), page, pages };
}

/** Each list keeps its own page number (`page` for posts, `cpage` for categories, `apage` for authors), so paging one leaves the
 * others where they were. */
function Pager({ label, page, pages, href }: { label: string; page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center gap-3 text-sm" aria-label={label}>
      {page > 1 ? <Link href={href(page - 1)} className="text-accent-foreground hover:underline">Previous</Link> : null}
      <span className="text-muted-foreground">Page {page} of {pages}</span>
      {page < pages ? <Link href={href(page + 1)} className="text-accent-foreground hover:underline">Next</Link> : null}
    </nav>
  );
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ page?: string; cpage?: string; apage?: string }> }) {
  const [allPosts, allCategories, allAuthors, query] = await Promise.all([listSitePosts(), postCategories(), listSiteAuthors(), searchParams]);
  const { rows: posts, ...postPages } = pageOf(allPosts, query.page);
  const { rows: categories, ...categoryPages } = pageOf(allCategories, query.cpage);
  const { rows: authors, ...authorPages } = pageOf(allAuthors, query.apage);
  const link = (next: { page?: number; cpage?: number; apage?: number }) => {
    const params = new URLSearchParams();
    const p = next.page ?? postPages.page, c = next.cpage ?? categoryPages.page, a = next.apage ?? authorPages.page;
    if (p > 1) params.set("page", String(p));
    if (c > 1) params.set("cpage", String(c));
    if (a > 1) params.set("apage", String(a));
    const qs = params.toString();
    return qs ? `/site/posts?${qs}` : "/site/posts";
  };
  const now = new Date().getTime();
  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Posts</h2>
          <LinkButton href="/site/posts/new" size="md">New post</LinkButton>
        </div>
        {posts.length === 0 ? <Empty>No posts yet.</Empty> : (
          <Table head={["Post", "Categories", "Date"]}>
            {posts.map((p) => (
              <tr key={p.slug}>
                <td><Link className="font-medium text-accent-foreground hover:underline" href={`/site/posts/${p.slug}`}>{p.title}</Link><div className="font-mono text-xs text-muted-foreground">/blog/{p.slug}/</div></td>
                <td><div className="flex flex-wrap gap-1">{p.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div></td>
                <td>{p.date}{p.status === "DRAFT" ? <div><Badge tone="neutral">Draft</Badge></div> : p.publishAt && p.publishAt.getTime() > now ? <div><Badge tone="info">Scheduled</Badge></div> : null}</td>
              </tr>
            ))}
          </Table>
        )}
        <Pager label="Posts pages" {...postPages} href={(page) => link({ page })} />
      </section>
      <section className="grid gap-3">
        <h2 className="text-base font-semibold">Categories</h2>
        <p className="text-sm text-muted-foreground">Rename or remove a category on every post that has it. To add a category, use &quot;Add new category&quot; in a post.</p>
        {categories.length === 0 ? <Empty>No categories yet.</Empty> : (
          <Table head={["Category", "Used on", ""]}>
            {categories.map((c) => <CategoryRow key={c.tag} tag={c.tag} posts={c.posts} />)}
          </Table>
        )}
        <Pager label="Categories pages" {...categoryPages} href={(cpage) => link({ cpage })} />
      </section>
      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Authors</h2>
          <LinkButton href="/site/authors/new" size="md">Add author</LinkButton>
        </div>
        <p className="text-sm text-muted-foreground">A post picks its author from this list. Renaming an author renames them on all their posts.</p>
        {authors.length === 0 ? <Empty>No authors yet.</Empty> : (
          <Table head={["Photo", "Name", "Role", "Used on", ""]}>
            {authors.map((a) => <AuthorRow key={a.slug} slug={a.slug} name={a.name} role={a.role} photo={a.photo} posts={a.posts} />)}
          </Table>
        )}
        <Pager label="Authors pages" {...authorPages} href={(apage) => link({ apage })} />
      </section>
    </div>
  );
}

import { listMedia } from "@/modules/site-content/media";
import { listSiteAuthors, postCategories } from "@/modules/site-content/site-content";
import { PostForm } from "../../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "New post" };

export default async function NewPostPage() {
  const [media, categories, authors] = await Promise.all([listMedia(), postCategories(), listSiteAuthors()]);
  const library = media.map((m) => ({ name: m.name, alt: m.alt }));
  // With one author there is nothing to pick; with several, the form asks.
  return <PostForm isNew library={library} categories={categories.map((c) => c.tag)} authors={authors.map((a) => a.name)} values={{ slug: "", title: "", excerpt: "", date: new Date().toISOString().slice(0, 10), author: authors.length === 1 ? authors[0].name : "", tags: "", colourway: "sunrise", body: "", metaTitle: "", metaDescription: "", ogImage: "", status: "PUBLISHED", publishAt: "" }} />;
}

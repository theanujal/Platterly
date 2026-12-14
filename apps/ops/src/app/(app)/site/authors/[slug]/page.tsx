import { notFound } from "next/navigation";
import { listMedia } from "@/modules/site-content/media";
import { getSiteAuthor } from "@/modules/site-content/site-content";
import { AuthorForm } from "../../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit author" };

export default async function EditAuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  const author = await getSiteAuthor((await params).slug);
  if (!author) notFound();
  const library = (await listMedia()).map((m) => ({ name: m.name, alt: m.alt }));
  return <AuthorForm isNew={false} library={library} values={{ ...author, photo: author.photo ?? "", linkedin: author.linkedin ?? "" }} />;
}

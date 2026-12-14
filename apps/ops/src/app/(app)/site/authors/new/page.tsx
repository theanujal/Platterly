import { listMedia } from "@/modules/site-content/media";
import { AuthorForm } from "../../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "New author" };

export default async function NewAuthorPage() {
  const library = (await listMedia()).map((m) => ({ name: m.name, alt: m.alt }));
  return <AuthorForm isNew library={library} values={{ slug: "", name: "", role: "", bio: "", photo: "", linkedin: "" }} />;
}

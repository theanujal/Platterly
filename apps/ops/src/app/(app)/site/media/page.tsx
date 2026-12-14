import { listMedia, mediaUsage } from "@/modules/site-content/media";
import { MediaBrowser } from "./media-browser";
import { Uploader } from "./uploader";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pictures" };

export default async function MediaPage() {
  const media = await listMedia();
  const usage = await Promise.all(media.map((m) => mediaUsage(m.name)));
  return (
    <div className="grid gap-6">
      <section className="grid max-w-2xl gap-2">
        <p className="text-sm text-muted-foreground">Pictures for posts and pages. Add them here, or straight from the editor&apos;s picture button. They are stored on the Ops server and copied into the site when it is published.</p>
        <Uploader />
      </section>
      <MediaBrowser media={media.map((m, i) => ({ id: m.id, name: m.name, originalName: m.originalName, alt: m.alt, bytes: m.bytes, usage: usage[i] }))} />
    </div>
  );
}

import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ReactNode } from "react";
import { slugify } from "@/lib/markdown-meta";
import { pictureFor } from "@/lib/pictures";

const text = (children: ReactNode): string => (typeof children === "string" ? children : Array.isArray(children) ? children.map(text).join("") : "");

/** A picture in the text, in the size the screen needs when the build made smaller copies (a text column is at most 704 px wide). */
function Picture({ src, alt }: { src: string; alt: string }) {
  const picture = pictureFor(src);
  const sized = picture && {
    src: `/uploads/${picture.copies.at(-1)!.file}`,
    srcSet: picture.copies.map((c) => `/uploads/${c.file} ${c.width}w`).join(", "),
    sizes: "(min-width: 768px) 704px, calc(100vw - 40px)",
    width: picture.width,
    height: picture.height,
  };
  // eslint-disable-next-line @next/next/no-img-element -- a static export has no image server
  return <img src={src} alt={alt} loading="lazy" className="h-auto max-w-full rounded-2xl" {...sized} />;
}

/**
 * Renders a Markdown body with the site's reading styles. Raw HTML in the Markdown is ignored (not rendered), so content
 * that comes from a person or from Platterly Ops later can never inject markup. "##" headings get ids for the contents list.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h2: ({ children }) => <h2 id={slugify(text(children))}>{children}</h2>,
        a: ({ href = "", children }) => (/^(https?:|mailto:|tel:)/.test(href) ? <a href={href}>{children}</a> : <Link href={href}>{children}</Link>),
        // Only pictures from the library (/uploads/...) or a secure address are drawn; nothing else can be loaded.
        img: ({ src, alt }) => (typeof src === "string" && /^(\/uploads\/|https:\/\/)/.test(src) ? <Picture src={src} alt={alt ?? ""} /> : null),
        table: ({ children }) => (
          <div className="overflow-x-auto">
            <table>{children}</table>
          </div>
        ),
      }}
    >
      {children}
    </ReactMarkdown>
  );
}

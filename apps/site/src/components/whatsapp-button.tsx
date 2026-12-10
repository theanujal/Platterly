"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useNoticeClear } from "@/components/cookie-consent";
import type { SiteScript } from "@/lib/content";

/**
 * The WhatsApp button fixed at the bottom right of every page: it opens a chat with the Contact WhatsApp number (or the phone, when
 * there is no WhatsApp number) with a message naming the page the visitor is on. A few seconds in, a small greeting pops up beside
 * it; closing it keeps it closed for the rest of the visit. It waits while the cookie notice is open, so the two never overlap.
 */
const DISMISSED = "platterly-whatsapp-bubble";

function message(pathname: string) {
  const page = pathname === "/" ? "" : document.title.split(" | ")[0].trim();
  return `Hi Platterly! I'm on your ${page ? `"${page}" page` : "website"} and I'd like to know how Caterly can help my catering business.`;
}

export function WhatsAppButton({ number, scripts }: { number: string; scripts: SiteScript[] }) {
  const digits = number.replace(/\D/g, "");
  const pathname = usePathname();
  const clear = useNoticeClear(scripts);
  const [bubble, setBubble] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISSED)) return;
    } catch {
      /* storage blocked: show the greeting anyway */
    }
    const timer = setTimeout(() => setBubble(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  if (!digits || !clear) return null;
  const href = () => `https://wa.me/${digits}?text=${encodeURIComponent(message(pathname))}`;
  const close = () => {
    setBubble(false);
    linkRef.current?.focus(); // the close button goes away, so keyboard focus moves to the button beside it, not the page top
    try {
      sessionStorage.setItem(DISMISSED, "1");
    } catch {
      /* storage blocked: it stays closed until the next page load */
    }
  };
  // !rounded-full: the site's global :focus-visible rule sets a 4px radius, which would square these round buttons on focus.
  return (
    <div className="fixed bottom-4 right-4 z-40 flex items-end gap-3 sm:bottom-6 sm:right-6" data-testid="whatsapp">
      {bubble && (
        <div className="enter-pop relative max-w-[15rem] rounded-2xl rounded-br-sm bg-paper p-4 pr-10 text-sm text-ink-navy shadow-lg ring-1 ring-ink-navy/10" data-testid="whatsapp-bubble">
          <p className="font-medium">Hi there!</p>
          <p className="mt-1 text-slate-gray">Want a quick Caterly demo? Chat with us on WhatsApp.</p>
          <button type="button" onClick={close} aria-label="Close message" className="absolute right-2 top-2 grid size-7 place-items-center !rounded-full text-lg leading-none text-slate-gray transition-colors hover:bg-pebble focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-navy">
            ×
          </button>
        </div>
      )}
      <a
        ref={linkRef}
        href={href()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Platterly on WhatsApp"
        onClick={(e) => {
          // The title can change after a client-side page change, so the message is written again at the click.
          e.currentTarget.href = href();
          ((window as Window & { dataLayer?: unknown[] }).dataLayer ??= []).push({ event: "whatsapp_click", page: pathname });
        }}
        className="grid size-14 shrink-0 place-items-center !rounded-full bg-[#25D366] text-white shadow-lg transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-navy"
      >
        <WhatsAppIcon className="size-7" />
      </a>
    </div>
  );
}

// The WhatsApp mark, the same inline SVG as the catering app's src/components/icons/whatsapp-icon.tsx (lucide has no brand glyphs).
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12.001 2c-5.514 0-9.99 4.476-9.99 9.99 0 1.76.463 3.483 1.343 5.003L2 22l5.126-1.344a9.958 9.958 0 0 0 4.875 1.242h.004c5.514 0 9.99-4.476 9.99-9.99C21.995 6.476 17.519 2 12.005 2h-.004Zm5.792 15.778a8.28 8.28 0 0 1-5.792 2.313h-.003a8.29 8.29 0 0 1-4.226-1.156l-.303-.18-3.14.824.838-3.062-.198-.314a8.264 8.264 0 0 1-1.267-4.413c0-4.582 3.729-8.31 8.312-8.31 2.22 0 4.307.865 5.876 2.436a8.257 8.257 0 0 1 2.435 5.878c0 2.22-.865 4.308-2.532 5.984Z" />
    </svg>
  );
}

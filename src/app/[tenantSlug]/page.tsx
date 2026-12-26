import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { getPublishedTenantBySlug } from "@/modules/tenants/tenant";
import { listEventTypes } from "@/modules/events/event-type";
import { canonicalUrl } from "@/lib/seo/canonical";
import { buildRestaurantJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import { EventDetailsForm } from "./_components/event-details-form";
import { PublicShell } from "@/components/public/public-shell";
import { StorefrontContact } from "./_components/storefront-contact";
import { VisitBeacon } from "./_components/visit-beacon";
import { VISIT_RETENTION_DAYS } from "@/modules/storefront-visits/visits";
import { customerIdFromPrefillToken } from "@/modules/customers/prefill-link";
import { prisma } from "@/lib/db";
import { CountryProvider } from "@/lib/country/use-country";

interface StorefrontPageProps {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ c?: string | string[] }>;
}

// `cover` lets the bottom bar sit clear of a phone's home indicator (it pads by the safe-area inset).
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export async function generateMetadata({ params }: StorefrontPageProps): Promise<Metadata> {
  const { tenantSlug } = await params;
  const organization = await getPublishedTenantBySlug(tenantSlug);
  if (!organization) return {};

  const title = `Plan Your Event — ${organization.name}`;
  const description = organization.businessDescription?.trim() || `Plan your event with ${organization.name} on Platterly.`;
  const url = canonicalUrl(`/${organization.slug}`);
  const image = organization.logo ? canonicalUrl(organization.logo) : undefined;

  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      images: image ? [{ url: image }] : undefined,
    },
  };
}

// Chunk 8 Group 8.3 + Chunk 11 Group 11.2 + Chunk 12 — the tenant-wide Public
// Menu Link opens straight into step 1 of the multi-step order flow (Event
// Details). Submitting it saves the visitor as a Lead and continues at
// /{slug}/plan/{draftId} (menu -> items -> venue -> review).
export default async function TenantStorefrontPage({ params, searchParams }: StorefrontPageProps) {
  const { tenantSlug } = await params;
  const organization = await getPublishedTenantBySlug(tenantSlug);
  if (!organization) notFound();

  const eventTypes = (await listEventTypes(organization.id)).filter((et) => et.isActive);

  // "Send Menu on WhatsApp" links carry a signed code (?c=) that fills in that customer's details; only this kitchen's customers.
  const { c } = await searchParams;
  const prefillId = typeof c === "string" ? customerIdFromPrefillToken(c) : null;
  const known = prefillId ? await prisma.customer.findFirst({ where: { id: prefillId, organizationId: organization.id }, select: { name: true, email: true, phone: true } }) : null;
  const prefill = known ? { name: known.name, email: known.email ?? "", phone: known.phone } : undefined;

  const url = canonicalUrl(`/${organization.slug}`);
  const jsonLd = buildRestaurantJsonLd({
    name: organization.name,
    description: organization.businessDescription,
    url,
    image: organization.logo ? canonicalUrl(organization.logo) : undefined,
    telephone: organization.contactPhone,
    address: {
      streetAddress: organization.addressLine1,
      addressLocality: organization.city,
      addressRegion: organization.state,
      postalCode: organization.postalCode,
      addressCountry: organization.country,
    },
    menuItems: [],
    currency: organization.currency,
  });

  return (
    <PublicShell
      brand={{ name: organization.name, logo: organization.logo }}
      title="Plan Your Event"
      subtitle="Tell us a few details and we'll help you find the right menu."
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <VisitBeacon slug={tenantSlug} />
      <StorefrontContact organization={organization} />

      <CountryProvider value={organization.countryCode}>
        <EventDetailsForm
          tenantSlug={tenantSlug}
          businessName={organization.name}
          eventTypes={eventTypes.map((et) => ({ id: et.id, name: et.name, minGuests: et.minGuests }))}
          prefill={prefill}
        />
      </CountryProvider>
      <p className="text-center text-xs text-muted-foreground" data-testid="visit-notice">
        To help {organization.name} understand where its customers come from, we record your visit: your IP address, device and the site or link you came from. This is deleted after {VISIT_RETENTION_DAYS} days.
      </p>
    </PublicShell>
  );
}

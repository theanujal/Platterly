/** What the site can show without breaking its layout. */
export const SITE_LIMITS = {
  noticeText: 200,
  noticeLinkLabel: 30,
  noticeLinkHref: 300,
  reply: 200,
  title: 140,
  excerpt: 300,
  author: 80,
  tag: 30,
  releaseBody: 600,
  summary: 300,
  metaTitle: 70,
  metaDescription: 160,
  postBody: 40_000,
  pageBody: 60_000,
  scriptCode: 20_000,
  scriptName: 60,
  scriptDescription: 200,
  scriptCount: 20,
} as const;

export const COLOURWAYS = ["sunrise", "blossom", "citrus", "dusk"] as const;
export const RELEASE_KINDS = ["new", "improved"] as const;
/** Essential runs at once; Analytics and Marketing wait for the visitor to accept that kind. A tag manager also runs at once, after
 * Google Consent Mode says everything is denied, and its own tags follow the visitor's choice (both kinds are asked about). */
export const SCRIPT_KINDS = ["essential", "analytics", "marketing", "tagmanager"] as const;
export const SCRIPT_PLACEMENTS = ["head", "body", "footer"] as const;
export type ScriptKind = (typeof SCRIPT_KINDS)[number];
export type ScriptPlacement = (typeof SCRIPT_PLACEMENTS)[number];

/** The policy pages the site has. Their addresses are fixed, so only their text can change. */
export const LEGAL_SLUGS = [
  { slug: "privacy", label: "Privacy policy" },
  { slug: "terms", label: "Terms of service" },
  { slug: "refund", label: "Refund and cancellation" },
  { slug: "cookie-policy", label: "Cookie policy" },
  { slug: "shipping-and-delivery", label: "Shipping and delivery" },
  { slug: "security", label: "Security" },
] as const;

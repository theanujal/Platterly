# Platterly marketing site: design system

Source: **calendly.com's own live stylesheet and page, read on 2026-10-08.** The earlier version of this file described Calendly's older look (Gilroy, `#006bff`, `#0b3558`); that is not what the site ships today. Only free-licensed fonts are used.

## Tokens (`src/app/globals.css`)
| Token (class) | Value | Calendly name |
|---|---|---|
| `ink-navy` | `#071a31` | Midnight (all text, primary buttons, dark footer) |
| `cloud` (page) | `#fcfbf8` | Magnolia |
| `pebble` (panels) | `#f5f3ee` | Linen |
| `badge-fill` | `#fff3e6` | Sunbeam |
| `slate-gray` | `#49535c` | Neutral 650 (secondary text) |
| `mist-gray` | `#a4aeb7` | Neutral 300 (text on Midnight) |
| `hairline` | `#e1e4e7` | dividers |
| `brand` (icons, lines, never text) | Platterly orange `#ff6900` | |
| `accent` (announcement bar) | Peach `#ffb067` | |
| `sky` | `#ffd39d` | |

**One palette on every page, product pages included** (calendly.com keeps one palette on every product page; Platterly's is the orange and peach of the catering app where Calendly has blue). A product only lends its own colour (`src/content/products.ts`: Catering is the catering app's orange, `#ff6900`, no darker shade) to: its icon tile (menu, scene, chapter label, platform list), the tint behind its pictures, and the thin line under the active feature. It is set inline as `--product` / `--product-tint` and read with `bg-product` / `bg-product-tint`. Orange is never text; text and buttons are Midnight. The Platterly logo mark is its own orange (`#f26a21`) everywhere.

## Type: Geist (SIL Open Font License, via `next/font/google`)
Calendly's own sans-serif for its UI. Sizes follow Calendly's scale; headings are weight 500 with tight tracking and `text-wrap: balance`.
| Class | Size (desktop / phone) | Use |
|---|---|---|
| `h-display` | 72 / 40px, tracking -2px, line-height 1.1 | Hero and closing headline |
| `h-hero` | 60 / 36px | Footer sign-off |
| `h-serif` | 52 / 36px, Newsreader 500 | Feature-chapter headings |
| `h-section` | 48 / 32px | Section headings |
| `h-sub` | 28 / 22px | Card titles |
| `eyebrow` | 12px, 600, uppercase, 0.08em | Small label above a heading |
| body | 20 / 18 / 16 / 14px, line-height 1.4 to 1.6 | |

## Buttons (`ButtonLink`)
48px tall, 8px radius, Geist 500 16px, 150ms colour transition, arrows nudge 2px on hover. **Primary** is Midnight with Magnolia text. **Outline** is a 1px Midnight border. **Ghost** is text. No coloured buttons.

## Colour: one gradient, from Pexels
The coloured surfaces (hero, scenes, chapter panels, closing band, step cards) all use the soft gradient photo AJ chose (`public/media/gradient.webp`: lavender, rose, cream, butter and orange), each cropped to a different corner, so one calm palette runs through the page: `--aurora`, `--scene-bg`, `--band-bg` and four colourways `cw-sunrise`, `cw-blossom`, `cw-citrus`, `cw-dusk`. Orange (`#ff6900`) stays the brand and the product colour, only ever as a fill, line or icon. Midnight text on any part of the gradient is above 7:1 (checked with the ui-ux-pro-max skill, whose food-service guidance matched: orange as a fill, midnight text, warm off-white page).

## Width
**Boxed content is 1328px wide** (and 24px of side padding on a phone, 32px from 640px up). That is what calendly.com's feature sections measure at 1440px (1328 for chapters, 1200 for some cards). Header pill, hero text and cards sit inside it; the Caterly hero scene card (1000px) and long-text pages (Security, Privacy, Terms, Refund, Cookie policy, Shipping: reading width) are the only narrower things. **Gradient heroes run edge to edge: no inset, no rounded corners, no border** (Home, Caterly, every `PageHero` page, blog posts). The footer panel is still 24px in from each edge. Content panels that are not heroes (`Panel` default) stay inset 24px with rounded corners.

## Page frame
- **Announcement bar:** Peach, icon, one line, a "Learn more" pill, a close button. It stays above the header.
- **Header (`src/components/header.tsx`):** **one white pill** (56px tall, up to 920px wide, centred, `bg-paper/95`, soft shadow, 1px faint ring, blurred backdrop) that floats over the top of the page, on the hero's gradient, and stays in view as the page scrolls (`sticky` zero-height wrapper, pill `absolute`, 16px from the top). It takes no room of its own, so every hero starts at the very top and carries extra top padding (`pt-32 md:pt-44` on `PageHero`; `pt-28 md:pt-40` on the Home hero; `pt-32` on the Caterly hero and blog posts). There is no second floating bar. Contents: logo, **Product** and **Resources** menus (Resources holds Discover and Support; both menus open as cards under the pill).
  - **Signed out (and before the answer arrives, and without scripts):** **Contact Sales** (text link to Talk to us) and **Get Started** (Midnight pill, full radius, to the Caterly sign-up).
  - **Signed in:** **Contact Support** (to Contact us) and a 40px circle with the person's photo or initials (peach `bg-badge-fill`, faint orange ring). One product: the circle is a link to that product's dashboard. Several products: it opens a menu (product tile + name + "Open dashboard" for each, then "Your Account"). No product yet: it links to the Account. There is no Sign out on the site: the Platform accepts it only from its own pages.
  - **Who is signed in** comes from `GET /api/account/header` on the Account host (`src/lib/header-session.ts`; address from `NEXT_PUBLIC_ACCOUNT_URL`, default `https://account.platterly.in/`), asked after the page loads with the cookie. Anything but a clean "signed_in" answer counts as signed out. The pages stay static.
  - **Below 1024px** the pill holds the logo and a menu button; the menu opens as a rounded card under it with the same choices as buttons.
- **Footer:** one dark Midnight rounded panel: the sign-off "Behind every great plate, great software." and the logo on the left; Products, Discover and Support on the right; a rule; legal links and copyright.

## Sections (home and shared)
Nothing moves by itself: no pinned or growing scene, no auto-advancing lists or carousels, no sliding rows, no filling progress lines. Things open or change only when the visitor clicks, hovers or scrolls.
- **Hero (Home):** full-width gradient, headline, line, two buttons, then **`ProductScene`**: the Caterly icon and a dashed "+" (room for more products) joined to one white card that says what Caterly is, with a small Orders card. The card is static.
- **`StepCards`** ("Built for the people behind the food"): three equal white cards (Customers, Operations, Business), each with a coloured panel holding a real screen in a window (`ScreenPanel` with a `crop`), then a serif title and one line. No icons above the titles, no points. The panels show the Orders table, the Kitchen Dashboard and the Dashboard for now; **Operations is meant to show the Kitchen Dashboard list view and Business the Reports page (AJ will send the screenshots).**
- **`ProductChapter`** ("Meet Caterly by Platterly"): small label, serif heading, a short paragraph, four pointers one per row (icon chip + title), an "Explore Caterly" button, and one real screen on the right. Home only. The Caterly page keeps `FeatureShowcase` (a list where a click or hover opens an item, beside a large panel with the real screen; nothing auto-advances).
- **`HomeBlog`:** "From the blog", "Short reads for busy caterers", the three newest posts as cards, "View all posts". Hidden when there are no posts.
- **`TrustStrip`:** "Your kitchen's data, kept safe": four facts taken from the Security page, linking to it. Add nothing here the Security page does not say.
- **`PlatformBand`** ("Caterly is where we start. More is on the way."): label, heading, line, an "Explore Caterly" link, a row of 40/44px peach tiles joined by thin orange lines (Caterly's mark, Rivo, "more tools", two dashed empty places), then three white cards (Caterly live with an arrow link; Rivo and More tools "Coming soon"). Only the live product links anywhere.
- **`ClosingBand`:** the warm band with the rounded top. On Home it is generic (not about one product): "Let's make running your food business simpler." with Get started for free and Talk to us. The Caterly page has its own, product-specific one.
- **`Voices`:** customer quotes only when `TESTIMONIALS` in `src/content/site.ts` has real ones (it is empty).
- **`ScreenPanel`** (`src/components/screen-panel.tsx`): a colourway panel with a real Caterly screen from `public/media` (`<name>-800.webp`, `-hd.webp`, 2400 x 1500) in the soft translucent frame (a pale ring, `bg-paper/40`, round the white window), pinned near the top left and cropped by the panel's right and bottom edges. Every screen has descriptive alt text (see `SCREENS`). `crop` positions the picture inside its window; `screen` overrides which file and alt text.
- **`UiCard`** (small designed sample cards) is now used only in the Home hero card; everything else shows real screens.

## Product page (Catering), after calendly.com/scheduling
Full-width aurora hero with only the product tile and name, the headline, "See plans" and "Book a Demo"; a feature chapter (`FeatureShowcase`, real screens); "How it works" (`HowSteps`: a sideways row of colourway cards each with a real screen, arrows and touch scroll, never moves by itself); a second chapter for the day itself; use cases; pricing (`#pricing`); FAQ (`#faq`); the Platterly platform list; the closing band. Pricing, FAQ and product detail live only here.

## Motion
Transform and opacity only. Hero: staggered rise-in (`enter`). Scroll: `Reveal` fades and lifts sections, children stagger (`rv-child`). Hover: cards lift 3px, buttons change colour in 150ms; menus and the account circle cross-fade. **No scroll-driven scenes, no auto-advance, no looping or filling indicators.** Everything is visible without scripts (the hidden start needs the `js` class) and for people who ask for reduced motion.

## Components
`ButtonLink`, `buttonClasses`, `Badge`, `SectionHeader`, `Section`, `Panel` (tones: linen/tint = peach tint, `aurora` = full-width gradient, `none`, `dark`), `Stage`, `StageCard`, `PictureWell`, `Crop`, `Shot`, `Media`, `LoopVideo`, `ProductTile`, `ProductScene`, `StepCards`, `NumberedSteps`, `FeatureShowcase`, `ProductChapter`, `ScreenPanel`, `HomeBlog`, `TrustStrip`, `PlatformBand` (+ `ButtonLinkInline`), `ClosingBand`, `HowSteps`, `Voices`, `Reveal`, `Faq`, `AnnouncementBar`, `Header` (+ `useHeaderSession`), `Footer`, `SiteFrame`, `LegalPage`, `DemoProvider`, `DemoButton` and the Book a Demo pop-up (native dialog: name, email, phone).

## Surfaces, chips, borders
- **No grey surfaces on pages.** Panels, strips and boxes that used to be linen grey are the peach tint (`bg-badge-fill`) with a faint orange ring (`ring-1 ring-brand/10`). White cards sit on the cream page with `shadow-product` and a faint navy ring (`ring-1 ring-ink-navy/5`) so their edges read. (Grey inside the small sample cards that imitate the app is deliberate.)
- **One icon-chip style:** peach `bg-badge-fill` with `ring-1 ring-brand/15`, Midnight icon. Solid orange chips are not used; `bg-sky` is for small check dots and the "Live now" and "New" pills.
- **Card titles are serif** (`h-sub`): contact cards, What's new entries, Upcoming cards, trust cards, platform cards, step cards.
- **Form fields:** 12px radius, 1px navy/25 border; the select's arrow is an icon laid over it (never a CSS data URI: `check:links` flags any `http://` in the built HTML, and an SVG data URI carries one).

## Titles are serif
Section titles (`h-section`) and card titles (`h-sub`) are set in Newsreader, a free serif, as calendly.com sets its feature headings in an editorial serif. The big headline at the top of a page (`h-display`, `h-hero`) and all body text stay Geist.

## Pages and templates
`PageHero` (the gradient opening panel), `ContentPage` (a Markdown page with a sticky contents list, the company's draft note and a questions card), `EnquiryForm` (Talk to us and Contact us), `BlogList` (topic filter and cards on colourways), a post page, What's new (grouped by month) and Upcoming (three columns). Policy text is Markdown rendered by `Markdown` with raw HTML switched off.

## Fonts (free licences only)
Geist for everything; Newsreader (`.h-serif`) only for the feature-chapter headings on product pages. Both are SIL Open Font License, served through `next/font/google`.

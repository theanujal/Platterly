import { CalendarDays, MapPin, UtensilsCrossed, Users, type LucideIcon } from "lucide-react";
import { createTranslator } from "use-intl";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { Badge } from "@/components/ui/badge";
import type { Translate } from "@/lib/errors";
import { longDate, longDay } from "@/modules/invoices/invoice-format";
import { moneyFor } from "@platterly/contract/money";
import { formatFor } from "@/lib/money/format";
import { DEFAULT_TIME_ZONE, sameDateOnly } from "@/lib/time/timezone";
import { paperStatusCode, summaryKey, type InvoiceDocument } from "@/modules/invoices/invoice-document";
import { cn } from "cn";

/** The paper in English: the customer's link and anything else that passes no translator (decision 3: only /invoices/<id> translates). */
const ENGLISH = createTranslator({ locale: "en", messages: en as never, namespace: "invoices.paper" as never }) as unknown as Translate;

/** One section of the bill: a grey title bar over its content, like the sample (AJ, 2026-10-10). */
function Section({ title, description, children, className, testId }: { title: string; description?: string; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-lg border border-border", className)} data-testid={testId}>
      <div className="border-b border-border bg-muted/60 px-4 py-2.5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children, wrap = false }: { label: string; children: React.ReactNode; wrap?: boolean }) {
  // A one-word status like Tamil "செலுத்தப்படவில்லை" can't break, so the badge drops under its label instead of being cut.
  if (wrap)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <dt className="w-[6.5rem] shrink-0 font-medium text-muted-foreground">{label}:</dt>
        <dd className="max-w-full">{children}</dd>
      </div>
    );
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 text-sm">
      <dt className="font-medium text-muted-foreground">{label}:</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

// English keeps the one-line truncate; longer Indic words wrap instead of being cut at 375 px.
function EventCell({ icon: Icon, label, value, wrap = false }: { icon: LucideIcon; label: string; value: string; wrap?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className={cn(wrap ? "break-words" : "truncate", "text-base font-medium")}>{value}</span>
      </span>
    </div>
  );
}

/**
 * The invoice or receipt as a paper card, laid out like the sample bill: the business and invoice number on top, invoice
 * and customer information, the event, the menu with its dishes by category, the charges, the payment summary, notes, the
 * total, and "Powered by Platterly" at the foot. The same document feeds the PDF.
 */
export function InvoicePaper({ doc, t = ENGLISH, locale = "en", timeZone = DEFAULT_TIME_ZONE }: { doc: InvoiceDocument; t?: Translate; locale?: Locale; timeZone?: string }) {
  // Every amount in the invoice's own currency (W4).
  const { money: amount, number } = formatFor(moneyFor(doc.currency));
  const half = doc.gst.rate / 2;
  // One extra column at most: HSN/SAC in India, the VAT rate in the UK (W6).
  const vatRate = doc.tax?.vatRate ?? null;
  const extraLabel = doc.gst.enabled ? t("columns.hsnSac") : vatRate !== null ? t("columns.vatRate") : null;
  const date = (d: Date) => longDate(d, locale);
  const eventDate = sameDateOnly(doc.event.start, doc.event.end) ? date(doc.event.start) : t("eventRange", { start: date(doc.event.start), end: date(doc.event.end) });
  const statusCode = paperStatusCode(doc.status.label);
  const english = locale === "en";
  const rowLabel = (label: string) => {
    const key = summaryKey(label);
    return key ? t(`rows.${key}`) : label;
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10 md:p-8" data-testid="invoice-paper">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">{doc.business.name}</h1>
          {/* Letter spacing pulls Indic letters apart, so only English keeps it. */}
          <p className={english ? "mt-1 text-xs tracking-[0.25em] text-muted-foreground uppercase" : "mt-1 text-xs text-muted-foreground"}>{t("cateringServices")}</p>
          {/* An address abroad comes one line per address line; India's single line keeps its exact markup (the India lock). */}
          {doc.business.address && <p className={doc.business.address.includes("\n") ? "mt-2 whitespace-pre-line text-sm text-muted-foreground" : "mt-2 text-sm text-muted-foreground"}>{doc.business.address}</p>}
          {doc.business.gstNumber && <p className="text-sm text-muted-foreground">{t("gstin", { number: doc.business.gstNumber })}</p>}
          {doc.business.taxIds?.map(({ label, number: taxNumber }) => (
            <p key={label} className="text-sm text-muted-foreground">
              {label} {taxNumber}
            </p>
          ))}
        </div>
        <div className="border-l border-border pl-5">
          <p className="text-3xl font-bold tracking-tight">{t(doc.title === "TAX INVOICE" ? "title.TAX_INVOICE" : `title.${doc.type}`)}</p>
          <dl className="mt-1 flex flex-col gap-0.5 text-sm">
            <div className="flex gap-3">
              <dt className="text-muted-foreground">{t(`number.${doc.type}`)}</dt>
              <dd className="font-medium" data-testid="invoice-number">{doc.number}</dd>
            </div>
            <div className="flex gap-3">
              <dt className="text-muted-foreground">{t("date")}</dt>
              <dd className="font-medium">{longDay(doc.issueDate, timeZone, locale)}</dd>
            </div>
            {doc.type === "INVOICE" && (
              <div className="flex gap-3">
                <dt className="text-muted-foreground">{t("dueDate")}</dt>
                <dd className="font-medium">{doc.dueDate ? date(doc.dueDate) : t("onReceipt")}</dd>
              </div>
            )}
          </dl>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Section title={t(`info.${doc.type}`)}>
          <dl className="flex flex-col gap-2.5 p-4">
            <Row label={t("labels.orderId")}>{doc.orderNumber ?? "—"}</Row>
            <Row label={t("labels.status")} wrap={!english}>
              <Badge variant={doc.status.tone} className="px-3 py-1 font-semibold" data-testid="invoice-status">
                {statusCode ? t(`statuses.${statusCode}`) : doc.status.label}
              </Badge>
            </Row>
          </dl>
        </Section>
        <Section title={t("customer")}>
          <dl className="flex flex-col gap-2.5 p-4">
            <Row label={t("labels.name")}>{doc.customer.name}</Row>
            {doc.customer.phone && <Row label={t("labels.phone")}>{doc.customer.phone}</Row>}
            <Row label={t("labels.address")}>{doc.customer.address ?? "—"}</Row>
          </dl>
        </Section>
      </div>

      <Section title={t("event")}>
        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <EventCell icon={CalendarDays} label={t("eventType")} value={doc.event.type ?? "—"} wrap={!english} />
          <EventCell icon={CalendarDays} label={t("eventDate")} value={eventDate} wrap={!english} />
          <EventCell icon={Users} label={t("guests")} value={doc.event.guests !== null ? String(doc.event.guests) : "—"} wrap={!english} />
        </div>
        {doc.event.venue && (
          <div className="border-t border-border">
            <EventCell icon={MapPin} label={t("venue")} value={doc.event.venue} wrap={!english} />
          </div>
        )}
      </Section>

      {doc.menu && (
        <Section title={t("menu")} description={t("menuDescription")} testId="invoice-menu">
          <div className="flex flex-col gap-3 p-3">
            {doc.menu.name && (
              <div className="flex items-center gap-4 rounded-lg border border-primary/30 bg-primary/10 p-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <UtensilsCrossed className="size-6" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs font-bold tracking-wide text-primary uppercase">{t("mainMenu")}</span>
                  <span className="text-lg font-semibold">{doc.menu.name}</span>
                </span>
              </div>
            )}
            <div className="columns-1 gap-3 sm:columns-2">
              {doc.menu.groups.map((group) => (
                <div key={group.name} className="mb-3 break-inside-avoid overflow-hidden rounded-lg border border-border">
                  <p className="border-b border-border bg-muted/60 px-3 py-2 text-sm font-semibold">{group.name}</p>
                  <ul className="flex flex-col gap-1.5 px-4 py-3 text-sm">
                    {group.items.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </Section>
      )}

      <Section title={t("charges")}>
        {/* Below sm the table was cut at 375 px; each row stacks instead: item, then "qty × rate" and the amount. CSS only, so the text stays the same. */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm max-sm:block sm:min-w-[30rem]">
            <thead className="max-sm:hidden">
              <tr className="text-left text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
                <th className="px-4 py-2.5">{t("columns.item")}</th>
                {extraLabel && <th className="px-3 py-2.5">{extraLabel}</th>}
                <th className="px-3 py-2.5 text-right">{t("columns.qty")}</th>
                <th className="px-3 py-2.5 text-right">{t("columns.rate")}</th>
                <th className="px-4 py-2.5 text-right">{vatRate !== null ? t("columns.amountExclVat") : t("columns.amount")}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums max-sm:block">
              {doc.charges.map((item) => (
                <tr key={item.id} className="border-t border-border align-top max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:gap-y-1 max-sm:px-4 max-sm:py-2.5 max-sm:first:border-t-0">
                  <td className="px-4 py-2.5 max-sm:w-full max-sm:p-0">
                    <span className="block font-medium">{item.description}</span>
                    {item.detail && <span className="block text-xs text-muted-foreground">{item.detail}</span>}
                  </td>
                  {extraLabel && (
                    <td data-label={extraLabel} className="px-3 py-2.5 text-muted-foreground max-sm:p-0 max-sm:text-xs max-sm:before:mr-1 max-sm:before:content-[attr(data-label)] max-sm:after:mx-1.5 max-sm:after:content-['·']">
                      {doc.gst.enabled ? item.hsnSac : `${vatRate}%`}
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-right max-sm:p-0 max-sm:text-muted-foreground max-sm:after:whitespace-pre max-sm:after:content-['_×_']">{number(item.quantity)}</td>
                  <td className="px-3 py-2.5 text-right max-sm:p-0 max-sm:text-muted-foreground">{amount(item.rate)}</td>
                  <td className="px-4 py-2.5 text-right max-sm:ml-auto max-sm:p-0 max-sm:pl-3 max-sm:font-medium">{amount(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title={t("summary")} testId="invoice-payment-summary">
        <div className="flex flex-col gap-2 p-4 text-sm tabular-nums">
          {doc.summary.map((row) =>
            row.kind === "balance" ? (
              <div key={row.label} className="mt-1 flex items-center justify-between gap-3 rounded-lg bg-success/10 px-3 py-2.5 font-semibold text-success" data-testid="invoice-balance">
                <span>{rowLabel(row.label)}</span>
                <span className="text-lg">{amount(row.value)}</span>
              </div>
            ) : (
              <div key={row.label} className="flex justify-between gap-3">
                <span className="font-medium text-muted-foreground">{rowLabel(row.label)}</span>
                <span>{row.kind === "discount" ? `− ${amount(row.value)}` : amount(row.value)}</span>
              </div>
            ),
          )}
          {doc.gst.enabled && !doc.tax && (
            <div className="mt-2 flex flex-col gap-1.5 border-t border-dashed border-border pt-3 text-xs text-muted-foreground">
              <div className="flex justify-between gap-3">
                <span>{t("taxableValue")}</span>
                <span>{amount(doc.gst.taxableValue)}</span>
              </div>
              {doc.gst.type === "IGST" ? (
                <div className="flex justify-between gap-3">
                  <span>{t("igst", { rate: String(doc.gst.rate) })}</span>
                  <span>{amount(doc.gst.igst)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between gap-3">
                    <span>{t("cgst", { rate: String(half) })}</span>
                    <span>{amount(doc.gst.cgst)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>{t("sgst", { rate: String(half) })}</span>
                    <span>{amount(doc.gst.sgst)}</span>
                  </div>
                </>
              )}
              <span className="text-right">{t("inclusive")}</span>
            </div>
          )}
        </div>
      </Section>

      {doc.notes && (
        <Section title={t("notes")}>
          <p className="m-3 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">{doc.notes}</p>
        </Section>
      )}

      {doc.terms && (
        <Section title={t("terms")} testId="invoice-terms">
          <p className="px-4 py-3 text-sm whitespace-pre-line text-muted-foreground">{doc.terms}</p>
        </Section>
      )}

      {/* Wraps at 375 px so the amount moves to its own line instead of running past the paper's edge. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t-2 border-foreground pt-3">
        <span className="text-2xl font-bold">{t("total")}</span>
        <span className="ml-auto text-3xl font-bold text-success" data-testid="invoice-total">
          {amount(doc.total)}
        </span>
      </div>

      <footer className="flex items-center justify-center gap-2 pt-2 text-xs text-muted-foreground" data-testid="invoice-powered-by">
        {/* eslint-disable-next-line @next/next/no-img-element -- the Platterly mark, a static asset */}
        <img src="/platterly-mark.svg" alt="" className="size-4" />
        {t("poweredBy")} <span className="font-semibold text-primary">Platterly</span>
      </footer>
    </div>
  );
}

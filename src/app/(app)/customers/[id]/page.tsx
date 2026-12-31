import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ChevronRight, Leaf, Drumstick, Mail, MessageSquare, Phone, ShoppingBag, User } from "lucide-react";
import { cn } from "cn";
import { requireActiveOrganization, requirePermission, hasPermission, canSee } from "@/lib/auth/require-session";
import { prisma } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo/canonical";
import { prefillMenuUrl } from "@/modules/customers/prefill-link";
import { getCustomer } from "@/modules/customers/customer";
import { listAbandonedOrders } from "@/modules/menu-approvals/storefront-draft";
import { stepKey } from "@/modules/menu-approvals/storefront-draft-constants";
import { getGuestCount } from "@/modules/orders/order-card";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { formatFor } from "@/lib/money/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { STATUS_ICON as ORDER_STATUS_ICON, STATUS_VARIANT as ORDER_STATUS_VARIANT } from "../../orders/_components/order-display";
import { getLocale, getTimeZone, getTranslations } from "next-intl/server";
import { STATUS_ICON as QUOTE_STATUS_ICON, STATUS_VARIANT as QUOTE_STATUS_VARIANT } from "../../quotations/_components/quotation-display";
import { EditCustomerDialog } from "../_components/edit-customer-dialog";
import { CustomerNotes, type NoteRow } from "../_components/customer-notes";
import { listCustomerNotes } from "@/modules/customers/customer-notes";
import { DeleteCustomerButton } from "../_components/delete-customer-button";
import { CustomerAvatar, CustomerStatusBadge, buildMenuMessageLinks } from "../_components/customer-display";
import { getChatChannels } from "@/lib/settings/chat-channels";
import { formatCustomerDay, formatCustomerEventDay, formatCustomerWhen } from "../customer-format";
import { activityTitle, arrivalLabel, type ActivityEntry } from "../profile-text";
import type { Locale } from "@platterly/messages";
import { DetailTabs, FilterableRows, type FilterableRow } from "../_components/customer-detail-client";
import type { CustomerFormValues } from "../_components/customer-form";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { Button } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("customers.meta");
  return { title: t("detail"), robots: { index: false, follow: false } };
}

const ACTIVITY_DOT = {
  customer: "bg-info",
  order: "bg-tone-orange",
  quotation: "bg-tone-violet",
  draft: "bg-tone-teal",
  note: "bg-tone-pink",
} as const;

function Stat({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{caption}</span>
      <span className="truncate text-sm font-semibold">{children}</span>
    </div>
  );
}

function RowShell({ href, icon, children }: { href?: string; icon: React.ReactNode; children: React.ReactNode }) {
  const body = (
    <div className="flex items-center gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</div>
      <div className="grid min-w-0 flex-1 grid-cols-2 items-center gap-x-4 gap-y-3 @2xl:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))_auto]">{children}</div>
      {href && <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
    </div>
  );
  return href ? (
    <Link href={href} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Chunk 22: where a storefront lead first came from (their first journey that has a recorded visit). */
async function loadArrival(organizationId: string, customerId: string, showIp: boolean) {
  const draft = await prisma.storefrontDraft.findFirst({ where: { organizationId, customerId, visitId: { not: null } }, orderBy: { createdAt: "asc" }, select: { visitId: true } });
  if (!draft?.visitId) return null;
  const visit = await prisma.storefrontVisit.findFirst({ where: { id: draft.visitId, organizationId } });
  if (!visit) return null;
  return { source: visit.source, detail: visit.sourceDetail, ip: showIp ? visit.ipAddress : null };
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["view"] }, organizationId);
  const tOrder = await getTranslations("orderStatus");
  const tQuote = await getTranslations("quotationStatus");
  const tStep = await getTranslations("storefrontStep");
  const tSource = await getTranslations("leadSource");
  const t = await getTranslations("customers");
  const tRoot = (await getTranslations()) as unknown as Parameters<typeof activityTitle>[0];
  const locale = (await getLocale()) as Locale;
  const timeZone = await getTimeZone();
  const formatDay = (date: Date | null) => formatCustomerDay(date, locale, timeZone);
  const formatEventDay = (date: Date | null) => formatCustomerEventDay(date, locale);
  const canSeeIp = await hasPermission({ tenant: ["view"] }, organizationId);
  // Order and quotation totals are order prices (Sensitive data): opening a customer shows none without that right (AJ, 2026-10-17).
  const showPrices = await canSee("orderPrices", organizationId);
  const { money } = formatFor(await getKitchenMoney(organizationId));
  const arrival = await loadArrival(organizationId, id, canSeeIp);
  const [customer, canEdit, canDelete, organization, orders, quotations, allDrafts, customerNotes, chat] = await Promise.all([
    getCustomer(organizationId, id),
    hasPermission({ customers: ["edit"] }, organizationId),
    hasPermission({ customers: ["delete"] }, organizationId),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, slug: true, slugChangeCount: true } }),
    prisma.order.findMany({ where: { organizationId, customerId: id }, include: { eventType: { select: { name: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.quotation.findMany({ where: { organizationId, customerId: id }, include: { eventType: { select: { name: true } }, order: { select: { deletedAt: true } } }, orderBy: { createdAt: "desc" } }),
    listAbandonedOrders(organizationId, "ALL"),
    listCustomerNotes(organizationId, id),
    getChatChannels(organizationId),
  ]);
  const noteRows: NoteRow[] = customerNotes.map((n) => ({ id: n.id, body: n.body, authorName: n.authorName, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString() }));
  if (!customer) notFound();
  const drafts = allDrafts.filter((draft) => draft.customer.id === id);

  const initialValues: CustomerFormValues = {
    name: customer.name,
    phone: customer.phone,
    email: customer.email ?? "",
    notes: customer.notes ?? "",
    isActive: customer.isActive,
    isEnquiry: customer.isEnquiry,
    leadSource: customer.leadSource ?? "MANUAL_ENTRY",
  };
  const menuUrl = organization.slugChangeCount > 0 ? canonicalUrl(`/${organization.slug}`) : null;
  const menuLinks = buildMenuMessageLinks(customer, organization.name, menuUrl && prefillMenuUrl(menuUrl, customer.id), chat);

  const orderRows: FilterableRow[] = orders.map((order) => {
    const StatusIcon = ORDER_STATUS_ICON[order.status];
    const total = Number(order.total);
    const guests = getGuestCount(order);
    const isVeg = order.menuPreference === "VEGETARIAN";
    return {
      id: order.id,
      searchText: `${order.orderNumber ?? ""} ${order.eventType?.name ?? ""}`,
      status: order.status,
      node: (
        <RowShell href={`/orders/${order.id}`} icon={<User className="size-5" />}>
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold whitespace-nowrap text-primary">{order.orderNumber ?? t("rows.order")}</span>
            <span className="text-xs text-muted-foreground">{formatEventDay(order.eventStartDate)}</span>
          </div>
          <Stat caption={t("rows.eventType")}>{order.eventType?.name ?? "—"}</Stat>
          <Stat caption={t("rows.guests")}>{guests ?? "—"}</Stat>
          {showPrices && <Stat caption={t("rows.total")}>{total > 0 ? money(total) : "—"}</Stat>}
          <div className="flex flex-wrap items-center gap-2">
            {order.menuPreference && (
              <span className={cn("flex items-center gap-1 text-xs font-medium", isVeg ? "text-success" : "text-destructive")}>
                {isVeg ? <Leaf className="size-3.5" /> : <Drumstick className="size-3.5" />}
                {isVeg ? t("rows.veg") : t("rows.nonVeg")}
              </span>
            )}
            <Badge variant={ORDER_STATUS_VARIANT[order.status]}>
              <StatusIcon data-icon="inline-start" />
              {tOrder(order.status)}
            </Badge>
          </div>
        </RowShell>
      ),
    };
  });
  const orderStatusOptions = [...new Set(orders.map((o) => o.status))].map((value) => ({ value, label: tOrder(value) }));

  // Once a quotation becomes an order, the order is the record (AJ, 2026-10-17): the tab lists only quotations still open. The activity timeline keeps the history.
  const openQuotations = quotations.filter((q) => !q.order || q.order.deletedAt);
  const quotationRows: FilterableRow[] = openQuotations.map((quotation) => {
    const StatusIcon = QUOTE_STATUS_ICON[quotation.status];
    const total = Number(quotation.total);
    return {
      id: quotation.id,
      searchText: quotation.eventType?.name ?? "",
      status: quotation.status,
      node: (
        <RowShell href={`/quotations/${quotation.id}`} icon={<User className="size-5" />}>
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold">{t("rows.quotation")}</span>
            <span className="text-xs text-muted-foreground">{t("rows.created", { date: formatDay(quotation.createdAt) })}</span>
          </div>
          <Stat caption={t("rows.eventType")}>{quotation.eventType?.name ?? "—"}</Stat>
          <Stat caption={t("rows.eventDate")}>{formatEventDay(quotation.eventStartDate)}</Stat>
          {showPrices && <Stat caption={t("rows.total")}>{total > 0 ? money(total) : "—"}</Stat>}
          <Badge variant={QUOTE_STATUS_VARIANT[quotation.status]}>
            <StatusIcon data-icon="inline-start" />
            {tQuote(quotation.status)}
          </Badge>
        </RowShell>
      ),
    };
  });
  const quotationStatusOptions = [...new Set(openQuotations.map((q) => q.status))].map((value) => ({ value, label: tQuote(value) }));

  const draftRows: FilterableRow[] = drafts.map((draft) => {
    const state = draft.isExpired ? "EXPIRED" : draft.isAbandoned ? "ABANDONED" : "IN_PROGRESS";
    const badge =
      state === "EXPIRED" ? <Badge variant="neutral">{t("rows.draftState.EXPIRED")}</Badge> : state === "ABANDONED" ? <Badge variant="warning">{t("rows.draftState.ABANDONED")}</Badge> : <Badge variant="info">{t("rows.draftState.IN_PROGRESS")}</Badge>;
    const step = tStep(stepKey(draft.currentStep));
    return {
      id: draft.id,
      searchText: `${draft.eventTypeName ?? ""} ${step}`,
      status: state,
      node: (
        <RowShell icon={<ShoppingBag className="size-5" />}>
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold">{draft.eventTypeName ?? t("rows.event")}</span>
            <span className="text-xs text-muted-foreground">{t("rows.lastActive", { date: formatDay(draft.lastActivityAt) })}</span>
          </div>
          <Stat caption={t("rows.eventDate")}>{formatEventDay(new Date(draft.eventDate))}</Stat>
          <Stat caption={t("rows.guests")}>{draft.guestCount}</Stat>
          <Stat caption={t("rows.stoppedAt")}>{step}</Stat>
          {badge}
        </RowShell>
      ),
    };
  });

  const entry = (key: string, item: ActivityEntry, at: Date) => ({ key, kind: item.kind, title: activityTitle(tRoot, item), at });
  const activity = [
    entry("customer", { kind: "customer" }, customer.createdAt),
    ...orders.map((o) => entry(`o-${o.id}`, { kind: "order", orderNumber: o.orderNumber }, o.createdAt)),
    ...quotations.map((q) => entry(`q-${q.id}`, { kind: "quotation" }, q.createdAt)),
    ...customerNotes.map((n) => entry(`n-${n.id}`, { kind: "note", author: n.authorName }, n.createdAt)),
    ...drafts.map((d) => entry(`d-${d.id}`, { kind: "draft" }, d.lastActivityAt)),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const activityList = (items: typeof activity) => (
    <ol className="flex flex-col">
      {items.map((entry, index) => (
        <li key={entry.key} className="relative flex gap-3 pb-5 last:pb-0">
          {index < items.length - 1 && <span className="absolute top-4 left-[5px] h-full w-px bg-border" aria-hidden />}
          <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", ACTIVITY_DOT[entry.kind])} />
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">{entry.title}</span>
            <span className="text-xs text-muted-foreground">{formatCustomerWhen(entry.at, locale, timeZone)}</span>
          </div>
        </li>
      ))}
    </ol>
  );

  const tabs = [
    {
      key: "orders",
      label: t("tabs.orders"),
      count: orders.length,
      content: <FilterableRows title={t("tabs.orders")} rows={orderRows} statusOptions={orderStatusOptions} searchPlaceholder={t("rows.searchOrders")} emptyLabel={t("rows.noOrders")} />,
    },
    {
      key: "quotations",
      label: t("tabs.quotations"),
      count: openQuotations.length,
      content: <FilterableRows title={t("tabs.quotations")} rows={quotationRows} statusOptions={quotationStatusOptions} searchPlaceholder={t("rows.searchQuotations")} emptyLabel={t("rows.noQuotations")} />,
    },
    {
      key: "abandoned",
      label: t("tabs.abandoned"),
      count: drafts.length,
      content: (
        <FilterableRows
          title={t("tabs.abandoned")}
          rows={draftRows}
          statusOptions={(["IN_PROGRESS", "ABANDONED", "EXPIRED"] as const).map((value) => ({ value, label: t(`rows.draftState.${value}`) }))}
          searchPlaceholder={t("rows.searchAbandoned")}
          emptyLabel={t("rows.noAbandoned")}
        />
      ),
    },
    {
      key: "notes",
      label: t("tabs.notes"),
      content: (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">{t("tabs.notes")}</h2>
            <CustomerNotes customerId={customer.id} notes={noteRows} canEdit={canEdit} idPrefix="tab" />
          </CardContent>
        </Card>
      ),
    },
    { key: "activity", label: t("tabs.activity"), content: <Card><CardContent className="flex flex-col gap-4"><h2 className="text-xl font-semibold">{t("tabs.activity")}</h2>{activityList(activity)}</CardContent></Card> },
  ];

  return (
    <div className="flex flex-col gap-6 p-6 md:p-8">
      <Link href="/customers" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline">
        <ArrowLeft className="size-4" />
        {t("profile.back")}
      </Link>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-5">
              <CustomerAvatar name={customer.name} className="size-[76px] text-2xl" />
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-semibold">{customer.name}</h1>
                  <CustomerStatusBadge status={customer.status} />
                  {!customer.isActive && <Badge variant="neutral">{t("card.inactive")}</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-muted-foreground">
                  <a href={`tel:${customer.phone}`} className="flex items-center gap-2 hover:text-foreground">
                    <Phone className="size-4" />
                    {formatPhoneDisplay(customer.phone)}
                  </a>
                  {customer.email && (
                    <a href={`mailto:${customer.email}`} className="flex items-center gap-2 hover:text-foreground">
                      <Mail className="size-4" />
                      {customer.email}
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <CalendarDays className="size-4" />
                    {t.rich("profile.since", { status: customer.status, date: formatDay(customer.createdAt), b: (chunks) => <span className="font-medium text-foreground">{chunks}</span> })}
                  </span>
                  <span className="flex items-center gap-2">
                    <ShoppingBag className="size-4" />
                    {t.rich("profile.totalOrders", { count: String(orders.length), b: (chunks) => <span className="font-medium text-foreground">{chunks}</span> })}
                  </span>
                  {arrival && (
                    <span className="flex items-center gap-2" data-testid="customer-arrival">
                      {t.rich("profile.arrivedFrom", { source: arrivalLabel(tRoot, arrival.source, arrival.detail), b: (chunks) => <span className="font-medium text-foreground">{chunks}</span> })}
                      {arrival.ip && <span className="text-xs">{t("profile.ip", { ip: arrival.ip })}</span>}
                    </span>
                  )}
                  {customer.isEnquiry && (
                    <span className="flex items-center gap-2">
                      {t("profile.leadSource")} <Badge variant="outline">{customer.leadSource ? tSource(customer.leadSource) : "—"}</Badge>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {menuLinks === null ? (
                <Button className="bg-[#25D366] text-white hover:bg-[#1FAD54]" disabled title={t("card.claimLinkFirst")} nativeButton>
                  <WhatsAppIcon className="size-5" />
                  {t("card.sendMenu")}
                </Button>
              ) : (
                menuLinks.map((link) =>
                  link.channel === "WHATSAPP" ? (
                    <Button key={link.channel} className="bg-[#25D366] text-white hover:bg-[#1FAD54]" disabled={false} render={<a href={link.href} target="_blank" rel="noreferrer" />} nativeButton={false}>
                      <WhatsAppIcon className="size-5" />
                      {t("card.sendMenu")}
                    </Button>
                  ) : (
                    <Button key={link.channel} variant="outline" render={<a href={link.href} />} nativeButton={false}>
                      <MessageSquare className="size-5" />
                      {t("card.textMenu")}
                    </Button>
                  ),
                )
              )}
              {canEdit && <EditCustomerDialog customerId={customer.id} name={customer.name} initialValues={initialValues} triggerStyle="header" />}
              {canDelete && <DeleteCustomerButton customerId={customer.id} name={customer.name} />}
            </div>
          </div>

          <DetailTabs tabs={tabs} />
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardContent className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{t("profile.recentActivity")}</h2>
              {activityList(activity.slice(0, 4))}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{t("tabs.notes")}</h2>
              <CustomerNotes customerId={customer.id} notes={noteRows} canEdit={canEdit} idPrefix="side" limit={3} />
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

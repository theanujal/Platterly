import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Redirect, router, Stack } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { BarRows } from "@/components/bar-rows";
import { Figure, RED, Tiles, useMoney } from "@/components/finance-bits";
import { RangeChips } from "@/components/range-chips";
import { Card, Chips, Loading, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { rangeParams, type RangeQuery } from "@/lib/range";
import type { EventsData, FinanceData, InventoryData, MenuData, RangeEcho, ReportAnswer, ReportTab, SalesData, StorefrontData } from "@/lib/types";
import { useServerLabels } from "@/lib/use-server-labels";

/**
 * The web Reports page, view only: the tabs this person may open (the server decides, as the web page does), the same range, and each tab's sections
 * in the web's order and wording. Tables become stacked rows; bars are plain rows. Exports stay on the web.
 */
export default function ReportsScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.reports");
  const [range, setRange] = useState<RangeQuery>({ range: "all" });
  const [picked, setPicked] = useState<ReportTab | null>(null);
  const signedIn = state.status === "signedIn";
  const location = signedIn ? state.me.location.locationId : null;
  const tabs = useQuery({ queryKey: ["reports", "tabs", location], queryFn: () => api.get<{ tabs: ReportTab[]; location: string | null }>("/reports"), enabled: signedIn });
  const tab = picked && tabs.data?.tabs.includes(picked) ? picked : tabs.data?.tabs[0];
  const report = useQuery({
    queryKey: ["reports", tab, location, rangeParams(range)],
    queryFn: () => api.get<ReportAnswer<unknown>>(`/reports/${tab}?${rangeParams(range)}`),
    enabled: signedIn && Boolean(tab),
    placeholderData: keepPreviousData,
  });
  if (state.status === "loading") return <Loading />;
  if (!signedIn) return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("title"), headerBackTitle: "" }} />
      <QueryView query={tabs}>
        {({ tabs: allowed }) => (
          <>
            <Text style={styles.detail}>{t("intro")}</Text>
            <Text style={styles.label}>{t("onWeb")}</Text>
            <Chips label={t("tab")} options={allowed.map((id) => ({ id, label: t(`tabs.${id}`) }))} value={tab ?? ""} onChange={(v) => setPicked(v as ReportTab)} />
            <RangeChips value={range} onChange={setRange} />
            {report.data && report.data.tab === tab ? <Report answer={report.data} /> : report.isError ? <Text style={styles.error}>{report.error.message}</Text> : <Loading />}
          </>
        )}
      </QueryView>
    </>
  );
}

function Report({ answer }: { answer: ReportAnswer<unknown> }) {
  const t = useTranslations("mobile.reports");
  const byLocation = answer.location !== null;
  const note = byLocation ? t(`notes.${answer.tab}`) : "";
  return (
    <>
      <Period tab={answer.tab} range={answer.range} />
      {byLocation ? <Text style={[styles.detail, styles.banner]}>{[t("showing", { location: answer.location ?? "" }), note].filter(Boolean).join(" ")}</Text> : null}
      {answer.tab === "sales" ? <Sales data={answer.data as SalesData} byLocation={byLocation} /> : null}
      {answer.tab === "events" ? <Events data={answer.data as EventsData} open={answer.can.openOrders} /> : null}
      {answer.tab === "menu" ? <Menu data={answer.data as MenuData} /> : null}
      {answer.tab === "inventory" ? <Inventory data={answer.data as InventoryData} /> : null}
      {answer.tab === "finance" ? <Finance data={answer.data as FinanceData} open={answer.can.openOrders} byLocation={byLocation} /> : null}
      {answer.tab === "storefront" ? <Storefront data={answer.data as StorefrontData} byLocation={byLocation} /> : null}
    </>
  );
}

/** The web page's period line (reports/page.tsx), with the dates the server read. */
function Period({ tab, range }: { tab: ReportTab; range: RangeEcho }) {
  const t = useTranslations("mobile.reports");
  const subject = t(`subjects.${tab}`);
  return <Text style={styles.label}>{range.from && range.to ? t("periodRange", { subject, from: range.from, to: range.to }) : t("periodAll", { subject })}</Text>;
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card title={title}>
      {note ? <Text style={styles.label}>{note}</Text> : null}
      {children}
    </Card>
  );
}

/** A web table as stacked rows: the first column as the row's title, the other columns as label and value lines. */
function Rows({ rows, empty }: { rows: { key: string; title: string; lines: [string, string][]; onPress?: () => void; color?: string }[]; empty?: string }) {
  const t = useTranslations("mobile.reports");
  if (rows.length === 0) return <Text style={styles.detail}>{empty ?? t("nothing")}</Text>;
  return (
    <View style={{ gap: 12 }}>
      {rows.map((r) => {
        const body = (
          <View style={{ gap: 2, borderTopWidth: 1, borderTopColor: "#e7e5e4", paddingTop: 8 }}>
            <Text style={[styles.strong, r.onPress ? { color: "#c2410c" } : null]}>{r.title}</Text>
            {r.lines.map(([label, value]) => (
              <Figure key={label} label={label} value={value} />
            ))}
          </View>
        );
        return r.onPress ? (
          <Pressable key={r.key} accessibilityRole="link" aria-label={r.title} onPress={r.onPress}>
            {body}
          </Pressable>
        ) : (
          <View key={r.key}>{body}</View>
        );
      })}
    </View>
  );
}

function useWhole() {
  const format = useFormatter();
  return { whole: (n: number) => format.number(n), qty: (n: number) => format.number(n, { maximumFractionDigits: 2 }) };
}

function Sales({ data, byLocation }: { data: SalesData; byLocation: boolean }) {
  const t = useTranslations("mobile.reports");
  const labels = useServerLabels();
  const { money, percent, abroad } = useMoney();
  const { whole } = useWhole();
  return (
    <>
      <Tiles
        tiles={[
          { label: t(abroad ? "revenueBeforeTax" : "revenue"), value: money(data.revenue) },
          { label: t("sales.orders"), value: whole(data.orders), hint: t("cancelledOut") },
          { label: t("sales.aov"), value: data.averageOrderValue === null ? "—" : money(data.averageOrderValue) },
          { label: t("sales.confirmed"), value: money(data.confirmedOrderValue), hint: t("sales.confirmedHint", { count: whole(data.confirmedOrders) }) },
          ...(byLocation
            ? []
            : [
                { label: t("sales.enquiries"), value: whole(data.enquiries), hint: t("sales.enquiriesHint") },
                { label: t("sales.conversion"), value: percent(data.conversionRate), hint: t("sales.conversionHint", { converted: whole(data.converted), enquiries: whole(data.enquiries) }) },
                { label: t("sales.quotations"), value: money(data.quotationValue), hint: t("sales.quotationsHint", { count: whole(data.quotationsSent) }) },
                { label: t("sales.accepted"), value: money(data.acceptedQuotationValue) },
              ]),
        ]}
      />
      <Section title={t("sales.byMonth")} note={t("sales.byMonthNote")}>
        <BarRows empty={t("nothing")} rows={data.revenueByMonth.map((m) => ({ label: labels.month(m.month, m.label), value: m.revenue, text: money(m.revenue), sub: t("orders", { count: m.count }) }))} />
      </Section>
    </>
  );
}

function Events({ data, open }: { data: EventsData; open: boolean }) {
  const t = useTranslations("mobile.reports");
  const labels = useServerLabels();
  const { money, day, abroad } = useMoney();
  const { whole } = useWhole();
  return (
    <>
      <Tiles
        tiles={[
          { label: t("eventsTab.events"), value: whole(data.events), hint: t("cancelledOut") },
          { label: t("eventsTab.guests"), value: whole(data.guests) },
          { label: t("eventsTab.average"), value: data.averageGuests === null ? "—" : whole(data.averageGuests) },
          { label: t(abroad ? "revenueBeforeTax" : "revenue"), value: money(data.revenue) },
        ]}
      />
      <Section title={t("eventsTab.byMonth")} note={t("eventsTab.byMonthNote")}>
        <BarRows empty={t("nothing")} rows={data.byMonth.map((m) => ({ label: labels.month(m.month, m.label), value: m.count, text: t("events", { count: m.count }), sub: t("eventsTab.byMonthSub", { guests: whole(m.guests), revenue: money(m.revenue) }) }))} />
      </Section>
      <Section title={t("eventsTab.byType")}>
        <Rows
          rows={data.byType.map((r) => ({
            key: r.name,
            title: r.name,
            lines: [
              [t("eventsTab.eventsCol"), whole(r.count)],
              [t("eventsTab.guestsCol"), whole(r.guests)],
              [t("revenueShort"), money(r.revenue)],
            ],
          }))}
        />
      </Section>
      <Section title={t("eventsTab.top")} note={t("eventsTab.topNote")}>
        <Rows
          rows={data.topEvents.map((o) => ({
            key: o.id,
            title: `${o.orderNumber ?? "—"} · ${o.customerName}`,
            onPress: open ? () => router.push(`/orders/${o.id}`) : undefined,
            lines: [
              [[day(o.eventStartDate), o.eventType].filter(Boolean).join(" · "), ""],
              [t("eventsTab.guestsCol"), o.guests === null ? "—" : whole(o.guests)],
              [t("revenueShort"), money(o.total)],
            ],
          }))}
        />
      </Section>
    </>
  );
}

function Menu({ data }: { data: MenuData }) {
  const t = useTranslations("mobile.reports");
  const { money } = useMoney();
  const { whole } = useWhole();
  const never = data.neverPicked;
  return (
    <>
      <Tiles
        tiles={[
          { label: t("menu.counted"), value: whole(data.ordersCounted), hint: t("cancelledOut") },
          { label: t("menu.distinct"), value: whole(data.distinctDishes) },
          { label: t("menu.never"), value: whole(never.total), hint: t("menu.neverHint") },
        ]}
      />
      <Section title={t("menu.most")} note={t("menu.mostNote")}>
        <BarRows empty={t("nothing")} rows={data.mostSelected.map((d) => ({ label: d.name, value: d.orders, text: t("orders", { count: d.orders }), sub: d.asExtra ? t("menu.asExtra", { count: whole(d.asExtra) }) : undefined }))} />
      </Section>
      <Section title={t("menu.least")} note={t("menu.leastNote")}>
        <BarRows empty={t("nothing")} rows={data.leastSelected.map((d) => ({ label: d.name, value: d.orders, text: t("orders", { count: d.orders }) }))} />
      </Section>
      {never.total > 0 ? (
        <Section title={t("menu.neverTitle")} note={never.total > never.names.length ? t("menu.neverNoteSome", { shown: never.names.length, total: whole(never.total) }) : t("menu.neverNote")}>
          <Text style={styles.detail}>{never.names.join(", ")}</Text>
        </Section>
      ) : null}
      <Section title={t("menu.types")} note={t("menu.typesNote")}>
        <Rows
          rows={data.menuTypes.map((m) => ({
            key: m.name,
            title: m.name,
            lines: [
              [t("menu.ordersCol"), whole(m.orders)],
              [t("menu.share"), `${m.sharePercent}%`],
              [t("menu.meals"), whole(m.meals)],
              [t("menu.average"), money(m.avgPerOrder)],
              [t("revenueShort"), money(m.revenue)],
            ],
          }))}
        />
      </Section>
    </>
  );
}

function Inventory({ data }: { data: InventoryData }) {
  const t = useTranslations("mobile.reports");
  const { money, day } = useMoney();
  const { whole, qty } = useWhole();
  const { stock, movements, purchases } = data;
  const unknown = movements.unknownCostMovements > 0 ? [t("inventory.unknownCost", { count: movements.unknownCostMovements }), movements.estimatedUnknownValue > 0 ? t("inventory.unknownEstimate", { amount: money(movements.estimatedUnknownValue) }) : ""].filter(Boolean).join(" ") : null;
  return (
    <>
      <Tiles
        tiles={[
          { label: t("inventory.value"), value: money(stock.totalValue), hint: stock.incomplete ? t("inventory.valueIncomplete", { count: stock.itemsWithUnknownCost }) : t("inventory.valueHint") },
          { label: t("inventory.low"), value: whole(stock.lowStock.length) },
          { label: t("inventory.ordered"), value: money(purchases.orderedValue), hint: t("inventory.orderedHint", { count: purchases.orders }) },
          { label: t("inventory.received"), value: money(purchases.receivedValue), hint: t("inventory.receivedHint", { amount: money(purchases.stillToReceive) }) },
        ]}
      />
      <Section title={t("inventory.byCategory")} note={t("inventory.byCategoryNote")}>
        <BarRows empty={t("inventory.noItems")} rows={stock.byCategory.map((c) => ({ label: c.category, value: c.value, text: money(c.value), sub: t("items", { count: c.items }) }))} />
      </Section>
      <Section title={t("inventory.low")} note={t("inventory.lowNote")}>
        <Rows
          empty={t("inventory.nothingLow")}
          rows={stock.lowStock.map((i) => ({
            key: i.id,
            title: i.name,
            lines: [
              [t("inventory.inStock"), `${qty(i.stock)} ${i.unit}`],
              [t("inventory.alertAt"), `${qty(i.threshold)} ${i.unit}`],
            ],
          }))}
        />
      </Section>
      {stock.expiring.length > 0 ? (
        <Section title={t("inventory.expiring")} note={t("inventory.expiringNote")}>
          <Rows
            rows={stock.expiring.map((i, n) => ({
              key: `${i.name}-${n}`,
              title: i.name,
              lines: [
                [t("inventory.inStock"), `${qty(i.stock)} ${i.unit}`],
                [t("inventory.expires"), i.daysLeft < 0 ? t("inventory.expiredAgo", { count: -i.daysLeft }) : i.daysLeft === 0 ? t("inventory.expiresToday", { date: day(i.expiryDate) }) : t("inventory.expiresIn", { date: day(i.expiryDate), count: i.daysLeft })],
              ],
            }))}
          />
        </Section>
      ) : null}
      <Tiles
        tiles={[
          { label: t("inventory.movements"), value: whole(movements.movements), hint: t("inventory.inPeriod") },
          { label: t("inventory.in"), value: money(movements.stockInValue) },
          { label: t("inventory.out"), value: money(movements.stockOutValue), hint: t("inventory.outHint", { count: whole(movements.takenForOrders) }) },
          { label: t("inventory.adjustments"), value: money(movements.adjustmentValue), hint: t("inventory.adjustmentsHint") },
        ]}
      />
      {unknown ? <Text style={styles.label}>{unknown}</Text> : null}
      <Section title={t("inventory.busiest")} note={t("inventory.busiestNote")}>
        <Rows
          rows={movements.busiest.map((b, n) => ({
            key: `${b.name}-${n}`,
            title: b.name,
            lines: [
              [t("inventory.moves"), whole(b.moves)],
              [t("inventory.inCol"), `${qty(b.inQty)} ${b.unit}`],
              [t("inventory.outCol"), `${qty(b.outQty)} ${b.unit}`],
            ],
          }))}
        />
      </Section>
      <Section title={t("inventory.bySupplier")} note={t("inventory.bySupplierNote")}>
        <Rows
          rows={purchases.bySupplier.map((s) => ({
            key: s.supplierName,
            title: s.supplierName,
            lines: [
              [t("menu.ordersCol"), whole(s.orders)],
              [t("inventory.orderedCol"), money(s.orderedValue)],
              [t("inventory.receivedCol"), money(s.receivedValue)],
            ],
          }))}
        />
      </Section>
    </>
  );
}

function Finance({ data, open, byLocation }: { data: FinanceData; open: boolean; byLocation: boolean }) {
  const t = useTranslations("mobile.reports");
  const { money, percent, day, abroad } = useMoney();
  const { whole } = useWhole();
  const labels = useServerLabels();
  const { finance, receivables, payables, tax } = data;
  return (
    <>
      <Tiles
        tiles={[
          { label: t(abroad ? "revenueBeforeTax" : "revenue"), value: money(finance.revenue), hint: t("cancelledOut") },
          { label: t("finance.expenses"), value: money(finance.expenses) },
          { label: t("finance.profit"), value: money(finance.profit), hint: finance.marginPercent === null ? undefined : t("finance.profitHint", { margin: percent(finance.marginPercent) }), color: finance.profit < 0 ? RED : undefined },
          { label: t("finance.owed"), value: money(receivables.total), hint: byLocation ? t("finance.owedHint", { count: receivables.orders }) : t("finance.owedHintPayables", { count: receivables.orders, amount: money(payables.total) }) },
        ]}
      />
      <Section title={t("finance.months")} note={t("finance.monthsNote")}>
        <Rows
          rows={finance.months.map((m) => ({
            key: m.month,
            title: labels.month(m.month, m.label),
            lines: [
              [t("revenueShort"), money(m.revenue)],
              [t("finance.expenses"), money(m.expenses)],
              [t("finance.profit"), money(m.profit)],
            ],
          }))}
        />
      </Section>
      <Section title={t("finance.side")} note={t("finance.sideNote")}>
        <BarRows
          empty={t("nothing")}
          rows={finance.months.flatMap((m) => [
            { label: t("finance.monthRevenue", { month: labels.month(m.month, m.label) }), value: m.revenue, text: money(m.revenue) },
            { label: t("finance.monthExpenses", { month: labels.month(m.month, m.label) }), value: m.expenses, text: money(m.expenses) },
          ])}
        />
      </Section>
      <Section title={t("finance.byCategory")}>
        <BarRows empty={t("nothing")} rows={finance.expensesByCategory.map((c) => ({ label: labels.expenseCategory(c.category, c.label), value: c.amount, text: money(c.amount) }))} />
      </Section>
      {tax ? (
        <Section title={t("finance.tax")} note={t("finance.taxNote")}>
          <Rows
            rows={tax.rows.map((r) => ({
              key: `${r.location}-${r.name}-${r.rate}`,
              title: [r.location, `${r.name} ${r.rate}%`].filter(Boolean).join(" · "),
              lines: [
                [t("finance.taxInvoices"), whole(r.invoices)],
                [t("finance.taxNet"), money(r.net)],
                [t("finance.taxAmount"), money(r.tax)],
              ],
            }))}
          />
          {tax.rows.length > 1 ? <Figure label={t("finance.taxTotal")} value={money(tax.totalTax)} /> : null}
        </Section>
      ) : null}
      <Section title={t("finance.receivables")} note={t("finance.receivablesNote")}>
        <BarRows empty={t("nothing")} rows={receivables.buckets.map((b) => ({ label: labels.receivableBucket(b.key ?? "", b.label), value: b.amount, text: money(b.amount), sub: t("orders", { count: b.orders }) }))} />
        {receivables.biggest.length > 0 ? (
          <Rows
            rows={receivables.biggest.map((o) => ({
              key: o.id,
              title: `${o.orderNumber ?? "—"} · ${o.customerName}`,
              onPress: open ? () => router.push(`/orders/${o.id}`) : undefined,
              lines: [
                [t("finance.eventDate"), day(o.eventDate)],
                [t("finance.balance"), money(o.balance)],
              ],
            }))}
          />
        ) : null}
      </Section>
      {byLocation ? null : (
        <Section title={t("finance.payables")} note={t("finance.payablesNote")}>
          <BarRows empty={t("nothing")} rows={payables.buckets.map((b) => ({ label: labels.payableBucket(b.key ?? "", b.label), value: b.amount, text: money(b.amount) }))} />
          {payables.suppliers.length > 0 ? (
            <Rows
              rows={payables.suppliers.map((s) => ({
                key: s.supplierName,
                title: s.supplierName,
                lines: [
                  [t("finance.oldest"), t("days", { count: s.oldestDays })],
                  [t("finance.outstanding"), money(s.outstanding)],
                ],
              }))}
            />
          ) : null}
        </Section>
      )}
    </>
  );
}

function Storefront({ data, byLocation }: { data: StorefrontData; byLocation: boolean }) {
  const t = useTranslations("mobile.reports");
  const { money, percent } = useMoney();
  const { whole } = useWhole();
  const format = useFormatter();
  const labels = useServerLabels();
  const source = (v: { source?: string; sourceLabel: string }) => (v.source ? labels.visitSource(v.source, v.sourceLabel) : v.sourceLabel);
  const s = data.storefront;
  const counts = (rows: { label: string; count: number }[]) => rows.map((d) => ({ label: d.label, value: d.count, text: whole(d.count) }));
  const channels = (
    <Section title={t("storefront.channels")} note={t("storefront.channelsNote")}>
      <Rows
        rows={data.channels.map((c) => ({
          key: c.channel,
          title: labels.orderChannel(c.channel, c.label),
          lines: [
            [t("menu.ordersCol"), whole(c.orders)],
            [t("menu.share"), `${c.sharePercent}%`],
            [t("storefront.averageOrder"), money(c.avgOrder)],
            [t("revenueShort"), money(c.revenue)],
          ],
        }))}
      />
    </Section>
  );
  if (byLocation) return channels;
  const reviewed = s.funnel.reduce((sum, r) => sum + r.reachedReview, 0);
  return (
    <>
      <Tiles
        tiles={[
          { label: t("storefront.visits"), value: whole(s.visits), hint: t("storefront.visitsHint") },
          { label: t("storefront.visitors"), value: whole(s.visitors), hint: t("storefront.visitorsHint") },
          { label: t("storefront.started"), value: whole(s.started) },
          { label: t("storefront.placed"), value: whole(s.submitted), hint: s.conversionPercent === null ? undefined : t("storefront.placedHint", { percent: percent(s.conversionPercent) }) },
        ]}
      />
      <Section title={t("storefront.sources")} note={t("storefront.sourcesNote")}>
        <BarRows empty={t("storefront.noVisits")} rows={s.bySource.map((r) => ({ label: labels.visitSource(r.source, r.label), value: r.visits, text: `${whole(r.visits)} (${r.sharePercent}%)`, sub: t("visitors", { count: r.visitors }) }))} />
      </Section>
      <Section title={s.seriesUnit === "day" ? t("storefront.byDay") : t("storefront.byMonth")}>
        <BarRows empty={t("storefront.noVisits")} rows={s.series.map((p) => ({ label: s.seriesUnit === "month" && p.key ? labels.month(p.key, p.label) : p.label, value: p.visits, text: whole(p.visits) }))} />
      </Section>
      <Section title={t("storefront.funnel")} note={t("storefront.funnelNote")}>
        <BarRows
          empty={t("nothing")}
          rows={[
            { label: t("storefront.visited"), value: s.visits, text: whole(s.visits) },
            { label: t("storefront.started"), value: s.started, text: whole(s.started) },
            { label: t("storefront.review"), value: reviewed, text: whole(reviewed) },
            { label: t("storefront.placedOrder"), value: s.submitted, text: whole(s.submitted) },
          ]}
        />
        {s.funnel.length > 0 ? (
          <Rows
            rows={s.funnel.map((r) => ({
              key: r.label,
              title: r.source === undefined ? r.label : labels.visitSource(r.source, r.label),
              lines: [
                [t("storefront.visits"), whole(r.visits)],
                [t("storefront.startedCol"), whole(r.started)],
                [t("storefront.review"), whole(r.reachedReview)],
                [t("storefront.orderedCol"), whole(r.submitted)],
                [t("storefront.visitToOrder"), percent(r.conversionPercent)],
              ],
            }))}
          />
        ) : null}
      </Section>
      {channels}
      <Section title={t("storefront.devices")}>
        <BarRows empty={t("storefront.noVisitsShort")} rows={counts(s.devices.map((d) => ({ ...d, label: d.code ? labels.visitDevice(d.code, d.label) : d.label })))} />
      </Section>
      <Section title={t("storefront.browsers")}>
        <BarRows empty={t("storefront.noVisitsShort")} rows={counts(s.browsers)} />
      </Section>
      <Section title={t("storefront.world")} note={t("storefront.worldNote")}>
        <BarRows empty={t("storefront.noPlaces")} rows={[...counts(s.countries), ...s.cities.slice(0, 5).map((d) => ({ label: d.label, value: d.count, text: whole(d.count), sub: t("storefront.city") }))]} />
      </Section>
      {s.embedSites.length > 0 || s.referralSites.length > 0 || s.campaignTags.length > 0 ? (
        <>
          <Section title={t("storefront.frames")}>
            <BarRows empty={t("none")} rows={counts(s.embedSites.map((d) => (d.unknown ? { ...d, label: labels.unknownWebsite() } : d)))} />
          </Section>
          <Section title={t("storefront.referrals")}>
            <BarRows empty={t("none")} rows={counts(s.referralSites)} />
          </Section>
          <Section title={t("storefront.tags")}>
            <BarRows empty={t("none")} rows={counts(s.campaignTags)} />
          </Section>
        </>
      ) : null}
      {data.recent !== null ? (
        <Section title={t("storefront.recent")} note={t("storefront.recentNote")}>
          <Rows
            empty={t("storefront.noVisits")}
            rows={data.recent.map((v, n) => ({
              key: `${v.visitedAt}-${n}`,
              title: format.dateTime(new Date(v.visitedAt), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
              lines: [
                [v.sourceDetail && v.sourceLabel !== v.sourceDetail ? `${source(v)} (${v.sourceDetail})` : source(v), ""],
                [`${v.deviceCode ? labels.visitDevice(v.deviceCode, v.device) : v.device}${v.browser ? `, ${v.browser}` : ""}`, v.place || "—"],
                [t("storefront.ip"), v.ipAddress ?? "—"],
              ],
            }))}
          />
        </Section>
      ) : null}
    </>
  );
}

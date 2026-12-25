import type { Metadata } from "next";
import Link from "next/link";
import { requireActiveOrganization, requirePermission, hasPermission } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { getProductionPlan } from "@/modules/production/production";
import { ClashSummary } from "@/components/allergens/clash-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft } from "lucide-react";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("kitchenDashboard.meta");
  return { title: t("production"), robots: { index: false, follow: false } };
}

const formatDate = (d: Date, locale: Locale) => d.toLocaleDateString(intlLocale(locale), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default async function ProductionPlanningPage() {
  const { organizationId, session } = await requireActiveOrganization();
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  await requirePermission({ kitchen: ["view"] }, organizationId);
  const [plan, canBuy] = await Promise.all([getProductionPlan(organizationId, locationId), hasPermission({ inventory: ["create"] }, organizationId)]);
  const [t, locale] = await Promise.all([getTranslations("kitchenDashboard"), getLocale() as Promise<Locale>]);
  const windowText = plan.daysBeforeEvent === 0 ? t("window.today") : t("window.days", { count: plan.daysBeforeEvent });
  const buyLink = `/purchasing/new?items=${plan.shortfalls.map((s) => `${s.inventoryId}:${s.short}`).join(",")}`;

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("board.breadcrumbDashboard"), href: "/dashboard" }, { label: t("board.title"), href: "/kitchen-dashboard" }, { label: t("board.productionPlanning") }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("board.productionPlanning")}</h1>
          <p className="text-sm text-muted-foreground">{t("production.subtitle", { window: windowText, percent: plan.extraPercent })}</p>
        </div>
        <Button variant="outline" render={<Link href="/kitchen-dashboard" />} nativeButton={false}>
          <ArrowLeft /> {t("production.back")}
        </Button>
      </div>
      <Separator />

      {plan.orders.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{t("production.empty", { window: windowText })}</p>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t("production.shortfallTitle")}</CardTitle>
              <p className="text-sm text-muted-foreground">{t("production.shortfallHelp")}</p>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {plan.shortfalls.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="no-shortfall">{t("production.noShortfall")}</p>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("production.columns.ingredient")}</TableHead>
                        <TableHead>{t("production.columns.needed")}</TableHead>
                        <TableHead>{t("production.columns.inStock")}</TableHead>
                        <TableHead>{t("production.columns.shortBy")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {plan.shortfalls.map((s) => (
                        <TableRow key={s.inventoryId}>
                          <TableCell className="font-medium">{s.name}</TableCell>
                          <TableCell>
                            {s.needed} {s.unit}
                          </TableCell>
                          <TableCell>
                            {s.inStock} {s.unit}
                          </TableCell>
                          <TableCell>
                            <Badge variant="danger">
                              {s.short} {s.unit}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {canBuy && (
                    <Button className="self-start" render={<Link href={buyLink} />} nativeButton={false}>
                      {t("production.createPo")}
                    </Button>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {plan.missingRecipe.length > 0 && (
            <p className="text-sm text-muted-foreground">
              <Badge variant="warning">{t("production.noRecipe")}</Badge> {t("production.noRecipeNote", { dishes: plan.missingRecipe.join(", ") })}
            </p>
          )}

          {plan.draftRecipes.length > 0 && (
            <p className="text-sm text-muted-foreground" data-testid="production-draft-recipes">
              <Badge variant="warning">{t("production.draftRecipe")}</Badge> {t("production.draftRecipeNote", { dishes: plan.draftRecipes.join(", ") })}
            </p>
          )}

          {plan.orders.map((o) => (
            <Card key={o.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <Link href={`/orders/${o.id}`} className="hover:underline">
                    {o.orderNumber}
                  </Link>
                  <span className="text-sm font-normal text-muted-foreground">
                    {t("production.orderLine", { customer: o.customer, date: formatDate(o.eventStartDate, locale), guests: o.guests, servings: o.servings })}
                  </span>
                  {o.taken ? <Badge variant="success">{t("production.stockTaken")}</Badge> : <Badge variant="warning">{t("production.stockNotTaken")}</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent className={o.needs && "flex flex-col gap-3"}>
                {o.needs && <ClashSummary summaries={o.needs} />}
                {o.lines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{o.guests === 0 ? t("production.noNeedsAddGuests") : t("production.noNeeds")}</p>
                ) : (
                  <p className="text-sm">{o.lines.map((l) => `${l.name} ${l.needed} ${l.unit}`).join(" · ")}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

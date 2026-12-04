import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Clock, ChefHat, PackageCheck, Truck } from "lucide-react";
import { getActiveLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { listKitchenProductionBoard } from "@/modules/menu-approvals/menu-approval";
import { getKitchenRules } from "@/modules/kitchen/kitchen-rules";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { ProductionCard, DeliveredCard } from "./_components/production-card";
import { BoardView } from "./_components/board-view";
import { ProductionList } from "./_components/production-list";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";
import type { LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("kitchenDashboard.meta");
  return { title: t("board"), robots: { index: false, follow: false } };
}

// Four columns (AJ, 2026-09-30): the 3 in-flight stages plus Delivered, which shows a small info card.
const COLUMNS: { key: KitchenProductionStatus; icon: LucideIcon; header: string; icon_tint: string }[] = [
  { key: "PENDING", icon: Clock, header: "bg-secondary", icon_tint: "text-foreground" },
  { key: "IN_PREPARATION", icon: ChefHat, header: "bg-tone-teal/10", icon_tint: "text-tone-teal" },
  { key: "READY", icon: PackageCheck, header: "bg-info/10", icon_tint: "text-info" },
  { key: "DELIVERED", icon: Truck, header: "bg-success/10", icon_tint: "text-success" },
];

export default async function KitchenDashboardPage() {
  const { organizationId, session } = await requireActiveOrganization();
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  await requirePermission({ kitchen: ["view"] }, organizationId);

  const [menuSelections, { daysBeforeEvent }] = await Promise.all([listKitchenProductionBoard(organizationId, locationId), getKitchenRules(organizationId)]);
  const [t, tKitchen] = await Promise.all([getTranslations("kitchenDashboard"), getTranslations("kitchenStage")]);
  const windowText = daysBeforeEvent === 0 ? t("window.today") : t("window.days", { count: daysBeforeEvent });

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("board.breadcrumbDashboard"), href: "/dashboard" }, { label: t("board.title") }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("board.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("board.subtitle", { window: windowText })}</p>
        </div>
        <Button variant="outline" render={<Link href="/kitchen-dashboard/production" />} nativeButton={false}>
          {t("board.productionPlanning")}
        </Button>
      </div>
      <Separator />

      {menuSelections.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {t("board.empty", { window: windowText })}
        </p>
      ) : (
        <BoardView
          list={<ProductionList key="list" menuSelections={menuSelections} />}
          grid={
        <div key="grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((column) => {
            const staged = menuSelections.filter((menuSelection) => menuSelection.kitchenProductionStatus === column.key);
            const Icon = column.icon;
            return (
              <div key={column.key} data-stage={column.key} className="flex flex-col gap-3">
                <div className={`flex items-center gap-2 rounded-xl px-4 py-3 ${column.header}`}>
                  <Icon className={`size-4.5 shrink-0 ${column.icon_tint}`} />
                  <h2 className="font-semibold">{tKitchen(column.key)}</h2>
                  <Badge variant="secondary" className="ml-auto">
                    {staged.length}
                  </Badge>
                </div>
                <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-1">
                  {staged.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t("board.nothingHere")}</p>
                  ) : (
                    staged.map((menuSelection) =>
                      column.key === "DELIVERED" ? (
                        <DeliveredCard key={menuSelection.id} menuSelection={menuSelection} />
                      ) : (
                        <ProductionCard key={menuSelection.id} menuSelection={menuSelection} />
                      ),
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
          }
        />
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProductLogo } from "@/components/product-logo";
import { usePathname } from "next/navigation";
import { LayoutDashboard, CalendarDays, ChefHat, Boxes, Users, FileText, ShoppingCart, ShoppingBasket, ClipboardCheck, Flame, Receipt, Wallet, BarChart3, UserRoundCog, BookOpenText } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { GraceCard, NoticeBox, RenewalCard, UpgradeCard, type SidebarNotice } from "@/components/app-shell/upgrade-card";
import { NAV_PERMISSIONS } from "@/components/app-shell/nav-permissions";
import { NAV_GROUPS, type NavGroupId } from "@/components/app-shell/nav-groups";

// AJ's explicit nav order, 2026-09-19 — 3 groups (sales/catalog, inventory,
// kitchen), each its own SidebarMenu so a SidebarSeparator can mark the
// boundary between "everything related to inventory" and "everything
// related to kitchen".
const SALES_AND_CATALOG_ITEMS = [
  { label: "dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "orders", href: "/orders", icon: ShoppingCart },
  { label: "calendar", href: "/calendar", icon: CalendarDays },
  { label: "abandonedOrders", href: "/abandoned-orders", icon: ShoppingBasket },
  { label: "quotations", href: "/quotations", icon: FileText },
  { label: "invoices", href: "/invoices", icon: Receipt },
  { label: "customers", href: "/customers", icon: Users },
  { label: "menuCatalog", href: "/menu-catalog", icon: ChefHat },
] as const;

// Merged entries (AJ, 2026-10-04): one menu item, several pages as tabs. `groupId` points at NAV_GROUPS.
const FINANCE_ITEM = { label: "groups.finance", groupId: "finance", icon: Wallet } as const;
const REPORTS_ITEM = { label: "groups.reports", groupId: "reports", icon: BarChart3 } as const;
const STOCK_ITEM = { label: "groups.stock", groupId: "stock", icon: Boxes } as const;

// Recipes sit on their own, just below Stock & Supplies (AJ, 2026-10-10).
const RECIPES_ITEMS = [{ label: "recipes", href: "/recipes", icon: BookOpenText }] as const;

const KITCHEN_ITEMS = [
  { label: "menuApprovals", href: "/menu-approvals", icon: ClipboardCheck },
  { label: "kitchenDashboard", href: "/kitchen-dashboard", icon: Flame },
  { label: "staff", href: "/staff", icon: UserRoundCog },
] as const;

interface NavItem {
  /** Key under `shell.nav` (the menu name on screen). */
  label: string;
  href: string;
  /** Other addresses that keep this entry highlighted (the other tabs of a merged entry). */
  also?: readonly string[];
  icon: React.ComponentType<{ className?: string }>;
}

const on = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** A merged entry as a plain nav item: it opens the first tab this role may open, and is lit on any of its tabs. */
function groupItem(entry: { label: string; groupId: NavGroupId; icon: NavItem["icon"] }, allowedHrefs: string[]): NavItem | null {
  const tabs = NAV_GROUPS[entry.groupId].tabs.filter((t) => allowedHrefs.includes(t.href));
  if (tabs.length === 0) return null;
  return { label: entry.label, href: tabs[0].href, also: tabs.map((t) => t.href), icon: entry.icon };
}

function NavItemGroup({ items, pathname }: { items: readonly NavItem[]; pathname: string }) {
  const t = useTranslations("shell.nav");
  if (items.length === 0) return null;
  return (
    <SidebarMenu>
      {items.map((item) => {
        const isActive = on(pathname, item.href) || (item.also ?? []).some((h) => on(pathname, h));
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              isActive={isActive}
              tooltip={t(item.label as Parameters<typeof t>[0])}
              render={<Link href={item.href} />}
              className="cursor-pointer"
            >
              <item.icon />
              <span>{t(item.label as Parameters<typeof t>[0])}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

interface AppSidebarProps {
  organizationName: string;
  /** Caterly's logo from Ops (via the Platform); the bundled mark shows if it cannot be loaded. */
  logoSrc: string;
  /** Links the signed-in role may open; anything in `NAV_PERMISSIONS` that is missing here is hidden. */
  allowedHrefs: string[];
  /** The Super Admin's own box. When present it replaces the trial card for every kitchen. */
  notice: SidebarNotice | null;
  /** Set only while the kitchen is on a free trial; null otherwise (nothing shows for a paid plan). */
  trial: { trialDaysLeft: number | null; trialTotalDays: number | null } | null;
  /** A paid plan's period has ended and the 7-day payment grace is running (AJ, 2026-10-12): it replaces every other box. */
  grace: { daysLeft: number; endsOn: string } | null;
  /** A yearly plan in its last 30 days: the renewal reminder. */
  renewal: { endsOn: string } | null;
}

export function AppSidebar({ organizationName, trial, notice, grace, renewal, allowedHrefs, logoSrc }: AppSidebarProps) {
  const pathname = usePathname();
  const visible = <T extends NavItem>(items: readonly T[]) => items.filter((item) => !(item.href in NAV_PERMISSIONS) || allowedHrefs.includes(item.href));
  const finance = groupItem(FINANCE_ITEM, allowedHrefs);
  const reports = groupItem(REPORTS_ITEM, allowedHrefs);
  const stock = groupItem(STOCK_ITEM, allowedHrefs);
  const salesItems = [...visible(SALES_AND_CATALOG_ITEMS), ...(finance ? [finance] : [])];
  const inventoryItems = [...(stock ? [stock] : []), ...visible(RECIPES_ITEMS)];
  const kitchenItems = visible(KITCHEN_ITEMS);
  const adminItems = reports ? [reports] : [];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/dashboard" />} className="cursor-pointer">
              <ProductLogo src={logoSrc} className="size-9 shrink-0 group-data-[collapsible=icon]:size-8" />
              <div className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-sm font-semibold">Caterly</span>
                <span className="truncate text-xs text-muted-foreground">{organizationName}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <NavItemGroup items={salesItems} pathname={pathname} />
            {inventoryItems.length > 0 && <SidebarSeparator />}
            <NavItemGroup items={inventoryItems} pathname={pathname} />
            {kitchenItems.length > 0 && <SidebarSeparator />}
            <NavItemGroup items={kitchenItems} pathname={pathname} />
            {adminItems.length > 0 && <SidebarSeparator />}
            <NavItemGroup items={adminItems} pathname={pathname} />
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-3">
        {(grace || renewal || notice || trial) && (
          <div className="group-data-[collapsible=icon]:hidden">
            {grace ? <GraceCard daysLeft={grace.daysLeft} endsOn={grace.endsOn} /> : renewal ? <RenewalCard endsOn={renewal.endsOn} /> : notice ? <NoticeBox notice={notice} /> : trial && <UpgradeCard trialDaysLeft={trial.trialDaysLeft} trialTotalDays={trial.trialTotalDays} />}
          </div>
        )}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

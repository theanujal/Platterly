"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import { StepFooter } from "@/components/public/step-footer";
import { Button } from "@/components/ui/button";
import { taxLabel } from "@platterly/contract/tax";
import { useMoney } from "@/lib/money/use-money";
import { usePlatePrice } from "@/lib/money/use-plate-price";
import type { StorefrontMenu, StorefrontMenuSection } from "@/modules/menus/menu";
import type { DraftQuote, MenuChoice } from "@/modules/menu-approvals/storefront-draft";
import type { MealType } from "@/generated/prisma/enums";
import { requiredShortfalls, splitPicks } from "@/modules/menu-approvals/storefront-selection";
import { estimateQuoteAction, saveBuildMenuAction } from "../actions";
import { MenuSection } from "./menu-section";
import { DishesSection } from "./dishes-section";
import { SummaryRow, SummarySeparator } from "@/components/public/summary-row";
import { EditDetailsSheet, type EditDetails } from "./edit-details-sheet";
import { ExtrasModal, addOnCost, type StorefrontAddOn } from "./extras-modal";

export interface BuildMenuEventSummary {
  date: string;
  eventType: string;
  adults: number;
  kidsBelow5: number;
  kids5To10: number;
  meals: string;
  preference: string;
  location: string;
}

interface BuildMenuStepProps {
  tenantSlug: string;
  draftId: string;
  /** The meal being built (AJ, 2026-10-12: every meal has its own menu, dishes and add-ons). */
  meal: MealType;
  /** Every meal asked for, in serving order, with whether its menu and dishes are saved. */
  mealTabs: { meal: MealType; label: string; done: boolean }[];
  menus: StorefrontMenu[];
  /** Every active dish, by category, for the Custom Menu. */
  customSections: StorefrontMenuSection[];
  addOns: StorefrontAddOn[];
  guests: number;
  /** How many days the event runs; the extras are served every day. */
  days: number;
  event: BuildMenuEventSummary;
  /** What the Edit panel needs to change the event details without leaving this page. */
  editDetails: EditDetails;
  initial: { choice: MenuChoice | null; itemIds: string[]; addOnIds: string[] };
  /** Open the extras pop-up on arrival (the review step's "Add or change" link). */
  openExtras?: boolean;
}

const sameChoice = (a: MenuChoice | null, b: MenuChoice | null) => JSON.stringify(a) === JSON.stringify(b);

/** A saved draft that already has a complete menu opens with the dishes folded. */
function initialDishesComplete(menus: StorefrontMenu[], customSections: StorefrontMenuSection[], initial: { choice: MenuChoice | null; itemIds: string[] }) {
  if (!initial.choice || initial.itemIds.length === 0) return false;
  if (initial.choice.kind === "CUSTOM") return true;
  const menuId = initial.choice.menuId;
  const menu = menus.find((m) => m.id === menuId);
  return menu !== undefined && requiredShortfalls(menu.sections, initial.itemIds).length === 0;
}

function scrollToRef(element: HTMLElement | null) {
  if (!element) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

/**
 * Step 2, Build Your Menu (AJ, 2026-10-02): what used to be Choose Menu, Choose Items and Add-ons & Live Counters on
 * one page that opens up as the customer goes. All menus are shown until one is picked, then only that menu stays;
 * its dishes appear; once every required category is complete the optional add-ons appear. The Estimated Total and
 * the counts sit in a sidebar on a big screen and in the bottom bar on a phone. Saving, the limits, the extras and
 * the prices are the same code as before.
 *
 * One bottom bar on every screen size and every step (Back left, Continue right, AJ 2026-10-10), like the other steps.
 * Once the dishes are complete they fold into a one-line accordion (tap to reopen and change them) and the Add-ons card
 * is brought into view.
 */
export function BuildMenuStep({ tenantSlug, draftId, meal, mealTabs, menus, customSections, addOns, guests, days, event, editDetails, initial, openExtras = false }: BuildMenuStepProps) {
  const router = useRouter();
  const { money } = useMoney();
  const plate = usePlatePrice();
  const [choice, setChoice] = useState<MenuChoice | null>(initial.choice);
  const [listOpen, setListOpen] = useState(initial.choice === null);
  // The dishes card folds away once complete; the customer can reopen it. Reopening never survives dropping below complete.
  const [dishesOpen, setDishesOpen] = useState(() => !initialDishesComplete(menus, customSections, initial));
  const [itemIds, setItemIds] = useState<string[]>(initial.itemIds);
  const [addOnIds, setAddOnIds] = useState<string[]>(initial.addOnIds);
  const [quote, setQuote] = useState<DraftQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  // Enhance your event: opened by Continue (then it carries on to the next step) or from its card (then it only saves the picks).
  const [extrasMode, setExtrasMode] = useState<"continue" | "edit" | null>(openExtras ? "edit" : null);
  // Once the customer has seen the extras (or already chose some on an earlier visit), Continue goes straight on.
  const [extrasSeen, setExtrasSeen] = useState(initial.addOnIds.length > 0);
  const dishesRef = useRef<HTMLDivElement>(null);

  const pickedMenu = choice?.kind === "MENU" ? menus.find((menu) => menu.id === choice.menuId) : undefined;
  const isCustomMenu = choice?.kind === "CUSTOM";
  const sections = useMemo(() => (isCustomMenu ? customSections : (pickedMenu?.sections ?? [])), [isCustomMenu, customSections, pickedMenu]);
  const hasMenu = isCustomMenu || pickedMenu !== undefined;
  // Each menu offers its own add-ons; a Custom Menu only gets the ones offered with every menu.
  const menuAddOns = useMemo(() => addOns.filter((a) => a.allMenus || (choice?.kind === "MENU" && a.menuIds.includes(choice.menuId))), [addOns, choice]);

  // The same rules the server re-checks on save: every limited category full, and at least one dish.
  const short = isCustomMenu ? [] : requiredShortfalls(sections, itemIds);
  const complete = hasMenu && itemIds.length > 0 && short.length === 0;
  const split = useMemo(() => splitPicks(sections, itemIds), [sections, itemIds]);
  const cappedSections = sections.filter((section) => section.maxSelection !== null);
  const categoriesDone = isCustomMenu ? 0 : cappedSections.length - short.length;
  const dishesFolded = complete && !dishesOpen;

  function choose(next: MenuChoice) {
    if (!sameChoice(choice, next)) {
      setItemIds([]); // a different menu has different dishes (the server clears them too)
      // ...and may not offer every add-on picked so far (the server drops those too)
      setAddOnIds((prev) => prev.filter((id) => addOns.some((a) => a.id === id && (a.allMenus || (next.kind === "MENU" && a.menuIds.includes(next.menuId))))));
    }
    setChoice(next);
    setListOpen(false);
    setError(null);
    setAnnouncement("Menu chosen. Now select your dishes.");
    requestAnimationFrame(() => scrollToRef(dishesRef.current));
  }

  // The moment the dishes become complete they fold away and the add-ons are brought into view; dropping below complete reopens them.
  function changeItems(update: (previous: string[]) => string[]) {
    const next = update(itemIds);
    setItemIds(next);
    const nowComplete = hasMenu && next.length > 0 && (isCustomMenu || requiredShortfalls(sections, next).length === 0);
    if (nowComplete && !complete) {
      setDishesOpen(false);
      setAnnouncement(menuAddOns.length > 0 ? "Your dishes are complete and folded away. Tap Continue to see the optional extras." : "Your dishes are complete and folded away.");
    }
    if (!nowComplete && complete) setDishesOpen(true);
  }

  // The running Estimated Total is the server's own calculation, run on the picks as they stand (not saved).
  useEffect(() => {
    if (!hasMenu || !choice) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await estimateQuoteAction(tenantSlug, draftId, meal, { choice, itemIds, addOnIds });
      if (!cancelled && result.ok) setQuote(result.quote);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tenantSlug, draftId, meal, choice, itemIds, addOnIds, hasMenu]);

  /** Continue: the first time, the extras open first (never on their own); then the meal is saved and the next step opens. */
  function handleContinue() {
    if (!choice || !complete) return;
    if (!extrasSeen && menuAddOns.length > 0) setExtrasMode("continue");
    else void saveAndContinue(addOnIds);
  }

  async function saveAndContinue(ids: string[]) {
    if (!choice || !complete) return;
    setError(null);
    setPending(true);
    const result = await saveBuildMenuAction(tenantSlug, draftId, meal, { choice, itemIds, addOnIds: ids });
    if (!result.ok) {
      setPending(false);
      setExtrasMode(null);
      setError(result.error);
      return;
    }
    // The next meal that still needs its menu, else the review.
    router.push(nextMeal ? `/${tenantSlug}/plan/${draftId}?step=menu&meal=${nextMeal.meal}` : `/${tenantSlug}/plan/${draftId}?step=review`);
  }

  /** Add selected extras / Skip extras. */
  function finishExtras(ids: string[]) {
    setAddOnIds(ids);
    setExtrasSeen(true);
    if (extrasMode === "continue") {
      void saveAndContinue(ids);
    } else {
      setExtrasMode(null);
      setAnnouncement(ids.length > 0 ? "Extras saved to your selection." : "No extras selected.");
    }
  }

  const total = hasMenu && quote ? money(quote.total) : "—";
  const includedTax = hasMenu && quote ? quote.tax.filter((line) => line.amount > 0) : [];
  const totalLabel = isCustomMenu ? "Estimated total (excl. menu price)" : "Estimated Total";
  const dishesLine = `${itemIds.length} dish${itemIds.length === 1 ? "" : "es"} selected${split.extraIds.length > 0 ? ` (${split.extraIds.length} extra)` : ""}`;
  const addOnsLine = `${addOnIds.length} add-on${addOnIds.length === 1 ? "" : "s"} selected`;
  const extrasTotal = menuAddOns.filter((a) => addOnIds.includes(a.id)).reduce((sum, a) => sum + addOnCost(a, guests) * days, 0);
  const whyDisabled = !hasMenu ? "Choose a menu to continue." : itemIds.length === 0 || short.length > 0 ? "Select your dishes to continue." : null;
  const mealIndex = mealTabs.findIndex((tab) => tab.meal === meal);
  const several = mealTabs.length > 1;
  const mealLabel = mealTabs[mealIndex]?.label ?? "";
  const nextMeal = mealTabs.find((tab) => tab.meal !== meal && !tab.done);
  const previousMeal = mealIndex > 0 ? mealTabs[mealIndex - 1] : null;
  // Back goes to the meal before this one, or to the event details from the first meal.
  const goBack = () => router.push(previousMeal ? `/${tenantSlug}/plan/${draftId}?step=menu&meal=${previousMeal.meal}` : `/${tenantSlug}/plan/${draftId}?step=details`);

  return (
    <div className="flex flex-col gap-6 pb-28 lg:pb-0">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-semibold">{several ? `Build Your Menu: ${mealLabel}` : "Build Your Menu"}</h2>
        <p className="text-sm text-muted-foreground">
          {several ? `Choose the menu for ${mealLabel}, select its dishes and add any extras. Each meal has its own menu.` : "Choose a menu, select dishes from each category and add any extras you need."}
        </p>
      </div>

      {several && (
        <nav aria-label="Meals" className="flex flex-wrap gap-2" data-testid="meal-tabs">
          {mealTabs.map((tab) => {
            const current = tab.meal === meal;
            // A meal that is saved can be reopened; one not started yet is reached with Continue.
            const reachable = current || tab.done;
            const className = `inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${current ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card"} ${reachable ? "" : "cursor-not-allowed opacity-50"}`;
            const content = (
              <>
                {tab.done ? <Check className="size-4 text-success" aria-label="done" /> : null}
                {tab.label}
              </>
            );
            return reachable ? (
              <Link key={tab.meal} href={`/${tenantSlug}/plan/${draftId}?step=menu&meal=${tab.meal}`} aria-current={current ? "step" : undefined} className={className}>
                {content}
              </Link>
            ) : (
              <span key={tab.meal} aria-disabled="true" className={className}>
                {content}
              </span>
            );
          })}
        </nav>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <MenuSection menus={menus} choice={hasMenu ? choice : null} listOpen={listOpen || !hasMenu} onChoose={choose} onChange={() => setListOpen(true)} onCancelChange={() => setListOpen(false)} />

          {hasMenu && (
            <div ref={dishesRef} className="flex scroll-mt-4 flex-col gap-3">
              <div>
                <DishesSection
                  key={isCustomMenu ? "custom" : (pickedMenu?.id ?? "none")}
                  menuName={pickedMenu?.name ?? null}
                  sections={sections}
                  guests={guests}
                  isCustomMenu={isCustomMenu}
                  kitchen={editDetails.businessName}
                  itemIds={itemIds}
                  onItemIdsChange={changeItems}
                  fold={complete ? { folded: dishesFolded, onToggle: () => setDishesOpen((open) => !open), summary: `${dishesLine}${!isCustomMenu && cappedSections.length > 0 ? ` · ${categoriesDone} of ${cappedSections.length} categories` : ""}` } : undefined}
                />
              </div>
            </div>
          )}

          {complete && menuAddOns.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between animate-in fade-in slide-in-from-bottom-2 duration-300" data-testid="extras-card">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                  <Sparkles className="size-5" />
                </span>
                <div className="flex flex-col">
                  <h3 className="text-base font-semibold">Enhance your event</h3>
                  <p className="text-sm text-muted-foreground">
                    {addOnIds.length > 0 ? `${addOnsLine} · ${plate(extrasTotal).main}` : "Optional live counters, add-ons and setup style. Tap Continue to see them, or open them now."}
                  </p>
                </div>
              </div>
              <Button type="button" size="md" variant="outline" onClick={() => setExtrasMode("edit")}>
                {addOnIds.length > 0 ? "Change extras" : "Choose extras"}
              </Button>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        {/* A big screen: the running summary beside the page. A phone gets the same facts in the bottom bar. */}
        <aside aria-label="Your selection" className="hidden flex-col gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10 lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)]">
          {/* The details scroll inside the panel on a short window, so Continue and Back below always stay in reach. */}
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
            <h3 className="text-lg font-semibold">Your Selection</h3>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Event Summary</h4>
                <button type="button" onClick={() => setEditOpen(true)} className="text-sm font-medium text-primary hover:underline">
                  Edit
                </button>
              </div>
              <dl className="flex flex-col gap-1.5 text-sm">
                <SummaryRow label="Date" value={event.date} />
                <SummaryRow label="Event Type" value={event.eventType} />
                <SummaryRow label="Adults" value={String(event.adults)} />
                <SummaryRow label="Kids (0–5)" value={String(event.kidsBelow5)} />
                <SummaryRow label="Kids (5–10)" value={String(event.kids5To10)} />
                <SummarySeparator />
                <SummaryRow label="Total Guests" value={String(event.adults + event.kidsBelow5 + event.kids5To10)} testId="summary-total-guests" />
                <SummarySeparator />
                <SummaryRow label="Meals" value={event.meals} />
                <SummaryRow label="Preference" value={event.preference} />
                <SummaryRow label="Location" value={event.location} />
              </dl>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border pt-4 text-sm">
              <h4 className="text-sm font-semibold">{several ? `Selected Menu: ${mealLabel}` : "Selected Menu"}</h4>
              {hasMenu ? (
                <p>
                  {isCustomMenu ? "Custom Menu" : pickedMenu?.name}
                  {!isCustomMenu && pickedMenu && <span className="text-muted-foreground"> · {plate(pickedMenu.pricePerPlate).main} / plate</span>}
                </p>
              ) : (
                <p className="text-muted-foreground">Not chosen yet</p>
              )}
            </div>

            <div className="flex flex-col gap-1 border-t border-border pt-4 text-sm" aria-live="polite">
              <h4 className="text-sm font-semibold">Dishes</h4>
              <p data-testid="selection-summary">{dishesLine}</p>
              {!isCustomMenu && cappedSections.length > 0 && (
                <p className="text-muted-foreground" data-testid="categories-summary">
                  {categoriesDone} of {cappedSections.length} categories complete
                </p>
              )}
              {split.extraIds.length > 0 && quote && quote.extras.length > 0 && (
                <p className="font-medium" data-testid="extras-summary">
                  Extras: {plate(quote.extras.reduce((sum, extra) => sum + extra.amount, 0)).main}
                </p>
              )}
              <h4 className="mt-3 text-sm font-semibold">Add-ons &amp; Live Counters</h4>
              <p data-testid="addon-summary">{addOnsLine}</p>
            </div>

            <div className="flex flex-col gap-1 rounded-xl bg-accent/60 p-4">
              <span className="text-sm font-semibold">{totalLabel}</span>
              <span className="text-3xl font-bold text-primary" data-testid="estimated-total" aria-live="polite">
                {total}
              </span>
              {includedTax.length > 0 && <span className="text-sm">Includes {includedTax.map(taxLabel).join(" + ")}</span>}
              <span className="text-xs text-muted-foreground">Final pricing is confirmed by the kitchen after reviewing your menu and event requirements.</span>
            </div>
          </div>

          {/* A big screen has no bottom bar (AJ, 2026-10-14): Continue and Back end the panel, under the total. */}
          <div className="flex shrink-0 flex-col gap-2">
            <Button type="button" size="lg" className="w-full" disabled={!complete || pending} onClick={handleContinue} aria-describedby={whyDisabled ? "continue-why" : undefined}>
              {pending ? "Saving…" : nextMeal ? `Continue to ${nextMeal.label}` : "Continue to Review"}
              <ArrowRight />
            </Button>
            {whyDisabled && <p className="text-center text-xs text-muted-foreground">{whyDisabled}</p>}
            <Button type="button" size="lg" variant="outline" className="w-full" onClick={goBack}>
              <ArrowLeft /> Back
            </Button>
          </div>
        </aside>
      </div>

      <ExtrasModal open={extrasMode !== null && menuAddOns.length > 0} onClose={() => !pending && setExtrasMode(null)} addOns={menuAddOns} kitchen={editDetails.businessName} guests={guests} days={days} addOnIds={addOnIds} onDone={finishExtras} busy={pending} />

      <EditDetailsSheet
        tenantSlug={tenantSlug}
        draftId={draftId}
        details={editDetails}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSaved={() => {
          setEditOpen(false);
          router.refresh(); // new summary, guest count and prices; the picks on screen are untouched
        }}
      />

      <StepFooter
        className="lg:hidden"
        onBack={goBack}
        summary={
          <span className="flex flex-col items-center leading-tight lg:flex-row lg:gap-4">
            <span>{hasMenu && !isCustomMenu ? `${categoriesDone} of ${cappedSections.length} categories` : dishesLine}</span>
            <span className="font-semibold text-foreground">
              {totalLabel}: {total}
            </span>
            {whyDisabled && (
              <span id="continue-why" className="sr-only">
                {whyDisabled}
              </span>
            )}
          </span>
        }
      >
        <Button type="button" size="lg" disabled={!complete || pending} onClick={handleContinue} aria-describedby={whyDisabled ? "continue-why" : undefined}>
          {pending ? "Saving…" : nextMeal ? <span>Continue<span className="max-sm:sr-only"> to {nextMeal.label}</span></span> : <span>Continue<span className="max-sm:sr-only"> to Review</span></span>}
          <ArrowRight />
        </Button>
      </StepFooter>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { SiteScript } from "@/lib/content";

/**
 * The cookie notice and the scripts it controls. The scripts come from Platterly Ops (Website, Scripts) as plain text. An Essential
 * script runs at once; an Analytics or Marketing script runs only after the visitor accepts that kind, so declining, or never
 * answering, runs nothing of that kind. The choice is kept on the visitor's device, as the Cookie Policy says, and "Cookie settings"
 * in the footer asks again. Nothing here knows which tool a script is for: the notice, the cookies to remove and the place on the
 * page all come from the script's own box in Ops.
 *
 * A Tag manager script (Google Tag Manager) is the one exception: it runs on every visit so visits can be counted, but only after
 * Google Consent Mode has been told that everything is denied. Each choice is then passed on as a consent update, and the tags inside
 * Tag Manager follow it. Both kinds are asked about, since its tags can be of either kind.
 *
 * The saved choice carries its date and the list of tools it was given for: it is asked again after 12 months, or when Ops adds a
 * tool. A browser sending Global Privacy Control keeps Marketing off unless the visitor ticks it (California's opt-out signal).
 */
const KEY = "platterly-consent";
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
type Kind = "analytics" | "marketing";
type Choices = Partial<Record<Kind, boolean>>;
type Saved = Choices & { at?: string; v?: string };
const KIND_LABEL: Record<Kind, string> = { analytics: "Analytics", marketing: "Marketing" };
/** The scripts a kind's answer controls: its own, and a tag manager's (whose tags can be of either kind). */
const ofKind = (scripts: SiteScript[], kind: Kind) => scripts.filter((s) => s.kind === kind || s.kind === "tagmanager");
/** The tools a saved choice was given for. Essential scripts never ask, so they are left out. */
const version = (scripts: SiteScript[]) => scripts.filter((s) => s.kind !== "essential").map((s) => s.id).sort().join(",");
const privacySignal = () => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

const listeners = new Set<() => void>();
let reopened = false;
const loaded = new Set<string>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const notify = () => listeners.forEach((cb) => cb());

function readRaw(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
/** The saved choice, or none when it is over 12 months old, was given for another list of tools, or was saved without either. */
function parse(raw: string, current: string): Choices {
  try {
    const value = JSON.parse(raw) as Saved;
    if (value.v !== current || !(Date.now() - Date.parse(value.at ?? "") < YEAR_MS)) return {};
    return { ...(typeof value.analytics === "boolean" && { analytics: value.analytics }), ...(typeof value.marketing === "boolean" && { marketing: value.marketing }) };
  } catch {
    return {};
  }
}

type LayerWindow = Window & { dataLayer?: unknown[] };
/** Google's own gtag(): Tag Manager reads consent commands only as an `arguments` object, never as a plain array. */
const gtag: (...args: unknown[]) => void = function () {
  // eslint-disable-next-line prefer-rest-params
  ((window as LayerWindow).dataLayer ??= []).push(arguments);
};
let consentDefaulted = false;
let consentTold = "";
/** Google Consent Mode: everything denied first, then each choice as it is known, then an event Tag Manager triggers can wait for. */
function tellGoogle(choices: Choices) {
  if (!consentDefaulted) {
    consentDefaulted = true;
    gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" });
    gtag("set", "ads_data_redaction", true);
  }
  const told = JSON.stringify(choices);
  if (told === consentTold || !Object.keys(choices).length) return;
  consentTold = told;
  const ads = choices.marketing ? "granted" : "denied";
  gtag("consent", "update", { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: choices.analytics ? "granted" : "denied" });
  (window as LayerWindow).dataLayer!.push({ event: "platterly_consent", analytics: !!choices.analytics, marketing: !!choices.marketing });
}

/** Runs each <script> (and adds each <style>) in the pasted text where the script's box says. Scripts set through innerHTML never
 * run, so each one is rebuilt as a real element. Anything inside <noscript> is skipped: it only applies with JavaScript off. */
function run(script: SiteScript) {
  const doc = new DOMParser().parseFromString(script.code, "text/html");
  for (const old of Array.from(doc.querySelectorAll("script, style"))) {
    if (old.closest("noscript")) continue;
    const el = document.createElement(old.tagName.toLowerCase());
    for (const { name, value } of Array.from(old.attributes)) el.setAttribute(name, value);
    el.textContent = old.textContent;
    el.setAttribute("data-platterly-script", script.id);
    if (script.placement === "head") document.head.appendChild(el);
    else if (script.placement === "body") document.body.insertBefore(el, document.body.firstChild);
    else document.body.appendChild(el);
  }
}

/** Removes the cookies a kind of script listed (a name, or the start of one), on this host and its parent domain. */
function clearCookies(prefixes: string[]) {
  if (!prefixes.length) return;
  const parts = location.hostname.split(".");
  const domains = [undefined, location.hostname, ...(parts.length > 2 ? [`.${parts.slice(-2).join(".")}`] : [`.${location.hostname}`])];
  for (const entry of document.cookie.split(";")) {
    const name = entry.split("=")[0].trim();
    if (!prefixes.some((p) => name.startsWith(p))) continue;
    for (const domain of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain ? `; domain=${domain}` : ""}`;
  }
}
const cookieNames = (scripts: SiteScript[]) => scripts.flatMap((s) => s.cookies.split(",").map((c) => c.trim()).filter(Boolean));

function save(next: Choices, scripts: SiteScript[], before: Choices) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...next, at: new Date().toISOString(), v: version(scripts) }));
  } catch {
    /* private mode: the notice asks again next visit */
  }
  reopened = false;
  let reload = false;
  for (const kind of ["analytics", "marketing"] as const) {
    if (next[kind] !== false || before[kind] === false) continue;
    const controlled = ofKind(scripts, kind);
    clearCookies(cookieNames(controlled));
    // A script already running in this page cannot be stopped, so reload without it. A tag manager runs before any choice and sets
    // nothing until one, so it needs a reload only when this kind had been accepted.
    if (controlled.some((s) => loaded.has(s.id) && (s.kind !== "tagmanager" || before[kind] === true))) reload = true;
  }
  if (reload) return location.reload();
  notify();
}

/** The footer's "Cookie settings" link (and California's "Do Not Sell or Share" link): asks the question again. */
export function CookieSettingsButton({ label = "Cookie settings", testId = "cookie-settings" }: { label?: string; testId?: string }) {
  return (
    <button type="button" onClick={() => { reopened = true; notify(); }} className="text-left transition-colors hover:text-cloud" data-testid={testId}>
      {label}
    </button>
  );
}

/** The saved choice and whether the notice is asking. "server" until the browser has read the saved choice, so nothing flashes for
 * someone who already answered. */
function useConsent(scripts: SiteScript[]) {
  const state = useSyncExternalStore(subscribe, () => `${readRaw()}|${reopened}`, () => "server");
  const choices = state === "server" ? {} : parse(state.slice(0, state.lastIndexOf("|")), version(scripts));
  const kinds = (["analytics", "marketing"] as const).filter((k) => ofKind(scripts, k).length);
  const asking = state !== "server" && kinds.length > 0 && (reopened || kinds.some((k) => choices[k] === undefined));
  return { state, choices, kinds, asking };
}

/** True once the page has loaded in the browser and the cookie notice is not showing: the WhatsApp button waits for both, so the
 * two never cover each other on a phone. */
export function useNoticeClear(scripts: SiteScript[]) {
  const { state, asking } = useConsent(scripts);
  return state !== "server" && !asking;
}

export function CookieConsent({ scripts }: { scripts: SiteScript[] }) {
  const { state, choices, kinds, asking } = useConsent(scripts);
  useEffect(() => {
    if (state === "server") return;
    // Before any script runs, so a tag manager starts with everything denied (or with the choice already made).
    if (scripts.some((s) => s.kind !== "essential")) tellGoogle(choices);
    for (const s of scripts) {
      if (loaded.has(s.id) || (s.kind !== "essential" && s.kind !== "tagmanager" && choices[s.kind] !== true)) continue;
      loaded.add(s.id);
      run(s);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scripts, state]);

  if (!asking) return null;
  return <Notice scripts={scripts} kinds={kinds} choices={choices} />;
}

function Notice({ scripts, kinds, choices }: { scripts: SiteScript[]; kinds: Kind[]; choices: Choices }) {
  const [picked, setPicked] = useState<Choices>(() => Object.fromEntries(kinds.map((k) => [k, choices[k] === true])));
  const all = (value: boolean): Choices => Object.fromEntries(kinds.map((k) => [k, value]));
  const many = kinds.length > 1;
  // With Global Privacy Control on, "Accept all" leaves Marketing off; ticking it is the visitor's own opt-in.
  const signal = many && kinds.includes("marketing") && privacySignal();
  const acceptAll = signal ? { ...all(true), marketing: picked.marketing === true } : all(true);
  const btn = "rounded-button px-4 py-2 text-sm font-medium transition-colors";
  const tagManagers = scripts.filter((s) => s.kind === "tagmanager").map((s) => s.name);
  return (
    <div role="dialog" aria-label="Cookie notice" data-testid="cookie-notice" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-[20px] bg-ink-navy p-5 text-cloud shadow-lg sm:inset-x-6 sm:bottom-6">
      <p className="text-sm leading-relaxed">This website would like to use the tools below. They stay off unless you accept. See our <Link href="/cookie-policy/" className="underline underline-offset-2">Cookie Policy</Link>.{tagManagers.length > 0 && ` Only ${tagManagers.join(", ")} loads on every visit, to count visits without cookies.`}</p>
      <ul className="mt-3 grid gap-2 text-sm">
        {kinds.map((kind) => (
          <li key={kind} className="rounded-xl bg-cloud/10 p-3">
            <label className="flex items-start gap-2">
              {many && <input type="checkbox" checked={!!picked[kind]} onChange={(e) => setPicked({ ...picked, [kind]: e.target.checked })} className="mt-1 size-4 accent-[#ff6900]" data-testid={`cookie-${kind}`} />}
              <span>
                <span className="font-medium">{KIND_LABEL[kind]}</span>
                <span className="block text-cloud/80">
                  {ofKind(scripts, kind).map((s) => (s.description ? `${s.name} (${s.description})` : s.name)).join(", ")}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {signal && <p className="mt-3 text-sm text-cloud/80" data-testid="cookie-gpc">Your browser asked us not to share your data, so Marketing stays off unless you tick it.</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => save(all(false), scripts, choices)} className={`${btn} border border-cloud/30 hover:bg-cloud/10`} data-testid="cookie-decline">{many ? "Decline all" : "Decline"}</button>
        {many && <button type="button" onClick={() => save(picked, scripts, choices)} className={`${btn} border border-cloud/30 hover:bg-cloud/10`} data-testid="cookie-save">Save my choices</button>}
        <button type="button" onClick={() => save(acceptAll, scripts, choices)} className={`${btn} bg-brand text-ink-navy hover:bg-brand-dark`} data-testid="cookie-accept">{many ? "Accept all" : "Accept"}</button>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, Field, LinkButton, inputClass } from "@/components/ui";
import { PicturePicker } from "@/components/picture-picker";
import { RichEditor, type LibraryPicture } from "@/components/rich-editor";

/** The library as the picture picker reads it: a picture's description, else its file name. */
const toPicker = (library: LibraryPicture[]) => library.map((p) => ({ name: p.name, label: p.alt || p.name }));
import { useFormAction } from "@/lib/use-form-action";
import { SEARCH_IDEAL, SITE_LIMITS, TITLE_SUFFIX } from "@/modules/site-content/limits";
import {
  deleteAuthorAction, publishSiteAction, renameCategoryAction, saveAltAction, saveAuthorAction, saveContactAction, saveLegalAction, savePostAction, saveNoticeAction, saveReleaseAction, saveScriptAction, type SiteFormState,
} from "./actions";

const areaClass = `${inputClass} h-auto py-2`;

function Feedback({ state }: { state: SiteFormState }) {
  return (
    <>
      {state.error ? <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p> : null}
      {state.saved ? <p role="status" className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{state.saved}</p> : null}
    </>
  );
}

const shown = (label: string, value: string) => (
  <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="whitespace-pre-line">{value || "Not set"}</dd></div>
);

/** Saved settings show read-only; "Edit" opens the form (the same pattern as Billing). The answer current when Edit was clicked is
 * kept, so a newer answer that saved closes the form again, and one with an error leaves it open with what was typed. */
function useEditView(state: SiteFormState) {
  const [editFrom, setEditFrom] = useState<SiteFormState | null>(null);
  return { editing: editFrom !== null && (editFrom === state || !!state.error), edit: () => setEditFrom(state), cancel: () => setEditFrom(null) };
}

function ReadOnly({ state, edit, children }: { state: SiteFormState; edit: () => void; children: React.ReactNode }) {
  return (
    <div className="grid max-w-2xl gap-4">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <dl className="grid flex-1 gap-3 text-sm sm:grid-cols-2">{children}</dl>
          <Button type="button" variant="outline" size="md" onClick={edit}>Edit</Button>
        </div>
      </Card>
      <Feedback state={state} />
    </div>
  );
}

function SaveCancel({ pending, cancel }: { pending: boolean; cancel: () => void }) {
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      <Button type="button" variant="outline" disabled={pending} onClick={cancel}>Cancel</Button>
    </div>
  );
}

export function NoticeForm({ values }: { values: { enabled: boolean; text: string; linkLabel: string; linkHref: string } }) {
  const { state, onSubmit, pending } = useFormAction(saveNoticeAction, {});
  const { editing, edit, cancel } = useEditView(state);
  if (!editing) {
    return (
      <ReadOnly state={state} edit={edit}>
        <div className="sm:col-span-2">{shown("Show the bar", values.enabled ? "Yes" : "No")}</div>
        <div className="sm:col-span-2">{shown("Message", values.text)}</div>
        {shown("Link label", values.linkLabel)}
        {shown("Link address", values.linkHref)}
      </ReadOnly>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-4">
      <Card>
        <div className="grid gap-4">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="enabled" defaultChecked={values.enabled} className="size-4 accent-[#ff6900]" /> Show the bar</label>
          <Field label="Message" htmlFor="text"><textarea id="text" name="text" rows={2} maxLength={SITE_LIMITS.noticeText} defaultValue={values.text} className={areaClass} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Link label" htmlFor="linkLabel" hint="Optional."><input id="linkLabel" name="linkLabel" maxLength={SITE_LIMITS.noticeLinkLabel} defaultValue={values.linkLabel} className={inputClass} /></Field>
            <Field label="Link address" htmlFor="linkHref" hint="A page such as /catering/, or an https:// address."><input id="linkHref" name="linkHref" maxLength={SITE_LIMITS.noticeLinkHref} defaultValue={values.linkHref} className={inputClass} /></Field>
          </div>
        </div>
      </Card>
      <Feedback state={{ error: state.error }} />
      <SaveCancel pending={pending} cancel={cancel} />
    </form>
  );
}

export function ContactForm({ values }: { values: { email: string; phone: string; whatsapp: string; hours: string; addressLines: string; reply: string } }) {
  const { state, onSubmit, pending } = useFormAction(saveContactAction, {});
  const { editing, edit, cancel } = useEditView(state);
  if (!editing) {
    return (
      <ReadOnly state={state} edit={edit}>
        {shown("Email", values.email)}
        {shown("Reply time", values.reply)}
        {shown("Phone", values.phone)}
        {shown("WhatsApp", values.whatsapp)}
        {shown("Address", values.addressLines)}
        {shown("Opening hours", values.hours)}
      </ReadOnly>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-4">
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" htmlFor="email"><input id="email" name="email" type="email" defaultValue={values.email} className={inputClass} /></Field>
          <Field label="Reply time" htmlFor="reply" hint="Shown on the contact forms."><input id="reply" name="reply" maxLength={SITE_LIMITS.reply} defaultValue={values.reply} className={inputClass} /></Field>
          <Field label="Phone" htmlFor="phone" hint="Leave empty to hide it."><input id="phone" name="phone" defaultValue={values.phone} className={inputClass} /></Field>
          <Field label="WhatsApp" htmlFor="whatsapp" hint="Leave empty to hide it."><input id="whatsapp" name="whatsapp" defaultValue={values.whatsapp} className={inputClass} /></Field>
          <Field label="Address" htmlFor="addressLines" hint="One line per row."><textarea id="addressLines" name="addressLines" rows={3} defaultValue={values.addressLines} className={areaClass} /></Field>
          <Field label="Opening hours" htmlFor="hours" hint="One line per row, such as “Mon to Fri, 9 to 6”. Leave empty to hide."><textarea id="hours" name="hours" rows={3} defaultValue={values.hours} className={areaClass} /></Field>
        </div>
      </Card>
      <Feedback state={{ error: state.error }} />
      <SaveCancel pending={pending} cancel={cancel} />
    </form>
  );
}

export interface ScriptValues { id: string; name: string; kind: string; placement: string; enabled: boolean; code: string; cookies: string; description: string }

/** One script box. The Name and Code are what matter; Kind decides whether the visitor is asked first. */
export function ScriptForm({ values, isNew, compact = false }: { values: ScriptValues; isNew: boolean; compact?: boolean }) {
  const { state, onSubmit, pending } = useFormAction(saveScriptAction, {});
  const k = values.id || "new";
  // Inside the narrow side list the fields stack in one column; the Add form beside it uses two.
  const two = compact ? "" : "sm:grid-cols-2";
  const span = compact ? "" : "sm:col-span-2";
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="id" value={values.id} />
      <Card>
        <div className={`grid gap-4 ${two}`}>
          <Field label="Name" htmlFor={`name-${k}`} hint="Shown in the cookie notice, such as Google Analytics."><input id={`name-${k}`} name="name" maxLength={SITE_LIMITS.scriptName} defaultValue={values.name} className={inputClass} /></Field>
          <Field label="Kind" htmlFor={`kind-${k}`} hint="Analytics and Marketing run only after a visitor accepts that kind. Tag manager (Google Tag Manager) runs on every visit, and Google Consent Mode tells its tags what the visitor chose. Essential runs for everyone, so use it only for what the site needs.">
            <select id={`kind-${k}`} name="kind" defaultValue={values.kind} className={inputClass}><option value="analytics">Analytics</option><option value="marketing">Marketing</option><option value="tagmanager">Tag manager</option><option value="essential">Essential</option></select>
          </Field>
          <Field label="Where on the page" htmlFor={`placement-${k}`} hint="Head is inside <head>. Start of body is right after <body> opens. Footer is the very end of the page.">
            <select id={`placement-${k}`} name="placement" defaultValue={values.placement} className={inputClass}><option value="head">Head</option><option value="body">Start of body</option><option value="footer">Footer</option></select>
          </Field>
          <Field label="What it does" htmlFor={`description-${k}`} hint="One line the visitor reads, such as counts visits."><input id={`description-${k}`} name="description" maxLength={SITE_LIMITS.scriptDescription} defaultValue={values.description} className={inputClass} /></Field>
          <div className={span}>
            <Field label="Cookies it sets" htmlFor={`cookies-${k}`} hint="Names, or the start of a name, separated by commas. Removed when a visitor declines. Google: _ga, _gid, _gat, _gcl. Microsoft Clarity: _clck, _clsk, CLID, ANONCHK, MR, SM. Meta Pixel: _fbp, _fbc.">
              <input id={`cookies-${k}`} name="cookies" defaultValue={values.cookies} className={inputClass} />
            </Field>
          </div>
          <div className={span}>
            <Field label="Code" htmlFor={`code-${k}`} hint="Paste the snippet exactly as the tool gives it: <script> or <style> blocks. A <noscript> block may come with it but is never run.">
              <textarea id={`code-${k}`} name="code" rows={10} spellCheck={false} maxLength={SITE_LIMITS.scriptCode} defaultValue={values.code} className={`${areaClass} font-mono text-xs`} />
            </Field>
          </div>
          {isNew ? <label className={`flex items-center gap-2 text-sm font-medium ${span}`}><input type="checkbox" name="enabled" defaultChecked={values.enabled} className="size-4 accent-[#ff6900]" /> Turn this script on</label> : null}
        </div>
      </Card>
      <Feedback state={state} />
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : isNew ? "Add script" : "Save"}</Button></div>
    </form>
  );
}

export function ReleaseForm({ values, isNew }: { values: { id: string; date: string; title: string; body: string; kind: string }; isNew: boolean }) {
  const { state, onSubmit, pending } = useFormAction(saveReleaseAction, {});
  // A new update that saved now sits in the list below: the add form empties for the next one (its address is taken now).
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(state);
  if (isNew && state.saved && seen !== state) { setSeen(state); setRound((r) => r + 1); }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="mode" value={isNew ? "create" : "edit"} />
      <Card key={round}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Address" htmlFor={`id-${values.id}`} hint={isNew ? "Lower-case letters, numbers and hyphens, such as 2026-10-08-reports." : "Fixed once saved."}><input id={`id-${values.id}`} name="id" defaultValue={values.id} readOnly={!isNew} className={inputClass} /></Field>
          <Field label="Date" htmlFor={`date-${values.id}`}><input id={`date-${values.id}`} name="date" type="date" defaultValue={values.date} className={inputClass} /></Field>
          <div className="sm:col-span-2"><Field label="Title" htmlFor={`title-${values.id}`}><input id={`title-${values.id}`} name="title" maxLength={SITE_LIMITS.title} defaultValue={values.title} className={inputClass} /></Field></div>
          <div className="sm:col-span-2"><Field label="Text" htmlFor={`body-${values.id}`}><textarea id={`body-${values.id}`} name="body" rows={3} maxLength={SITE_LIMITS.releaseBody} defaultValue={values.body} className={areaClass} /></Field></div>
          <Field label="Kind" htmlFor={`kind-${values.id}`}><select id={`kind-${values.id}`} name="kind" defaultValue={values.kind} className={inputClass}><option value="new">New</option><option value="improved">Improved</option></select></Field>
        </div>
      </Card>
      <Feedback state={state} />
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : isNew ? "Add" : "Save"}</Button></div>
    </form>
  );
}

/** A field with a live character count. Past `ideal` it shows the `over` warning but still saves, up to the hard cap `max`
 * (without `max`, `ideal` is the cap and the field takes no more). */
function CountedField({ id, label, hint, ideal, max = ideal, over, rows, defaultValue, onChange }: { id: string; label: string; hint: string; ideal: number; max?: number; over?: string; rows?: number; defaultValue: string; onChange?: (value: string) => void }) {
  const [length, setLength] = useState(defaultValue.length);
  const long = length > ideal;
  const field = { id, name: id, maxLength: max, defaultValue, "aria-describedby": `${id}-count`, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setLength(e.target.value.length); onChange?.(e.target.value); } };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {rows ? <textarea {...field} rows={rows} className={areaClass} /> : <input {...field} className={inputClass} />}
      <div className="flex justify-between gap-3 text-xs">
        <p className="text-muted-foreground">{hint}</p>
        <p id={`${id}-count`} className={`shrink-0 tabular-nums ${long ? "font-semibold text-warning" : "text-muted-foreground"}`}>{length} / {ideal}</p>
      </div>
      {long && over ? <p aria-live="polite" className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">{length - ideal} over. {over}</p> : null}
    </div>
  );
}

const MAX_CATEGORIES = 6;

/** Categories are picked from the ones already in use, so a typo can't start a new one. A new category needs "Add new category";
 * a name that differs from an existing one only in case picks the existing one. Sent as one comma-joined `tags` field, as before. */
function CategoryPicker({ initial, existing }: { initial: string; existing: string[] }) {
  const [picked, setPicked] = useState(() => [...new Set(initial.split(",").map((t) => t.trim()).filter(Boolean))]);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]); // kept in the list when unticked, until the page is left
  const [query, setQuery] = useState("");
  const options = [...new Set([...existing, ...added, ...picked])].sort((a, b) => a.localeCompare(b));
  const typedQuery = query.trim();
  const q = typedQuery.toLowerCase();
  // Picked ones come first and stay in view while searching, so what is ticked is always visible.
  const shown = [...options.filter((o) => picked.includes(o)), ...options.filter((o) => !picked.includes(o) && o.toLowerCase().includes(q))];
  const noMatch = q !== "" && !options.some((o) => o.toLowerCase().includes(q));
  const full = picked.length >= MAX_CATEGORIES;
  const toggle = (tag: string) => setPicked((p) => (p.includes(tag) ? p.filter((t) => t !== tag) : [...p, tag]));
  const add = () => {
    const typed = (adding ?? "").replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (!typed) return;
    const tag = options.find((o) => o.toLowerCase() === typed.toLowerCase()) ?? typed;
    if (!options.includes(tag)) setAdded((a) => [...a, tag]);
    if (!picked.includes(tag) && !full) setPicked((p) => [...p, tag]);
    setAdding(null);
    setQuery("");
  };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Categories</legend>
      <input type="hidden" name="tags" value={picked.join(", ")} />
      {options.length === 0 ? <p className="text-sm text-muted-foreground">No categories yet.</p> : (
        <>
          <input type="search" aria-label="Search categories" placeholder="Search categories" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} className={inputClass} />
          <div className="grid max-h-56 gap-1.5 overflow-y-auto rounded-lg border border-[#c2c2c3] p-3">
            {shown.map((tag) => (
              <label key={tag} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.includes(tag)} disabled={full && !picked.includes(tag)} onChange={() => toggle(tag)} />
                {tag}
              </label>
            ))}
            {noMatch ? <p className="text-sm text-muted-foreground">No category matches &quot;{typedQuery}&quot;.</p> : null}
          </div>
        </>
      )}
      {adding === null ? (
        <button type="button" disabled={full} onClick={() => setAdding(noMatch ? typedQuery : "")} className="self-start text-sm text-accent-foreground hover:underline disabled:text-muted-foreground disabled:no-underline">{noMatch ? `+ Add "${typedQuery}" as a new category` : "+ Add new category"}</button>
      ) : (
        <div className="flex gap-2">
          <input aria-label="New category name" autoFocus value={adding} maxLength={SITE_LIMITS.tag} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} className={inputClass} />
          <Button type="button" size="md" onClick={add}>Add</Button>
          <Button type="button" variant="outline" size="md" onClick={() => setAdding(null)}>Cancel</Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Pick up to {MAX_CATEGORIES}. {picked.length} picked.</p>
    </fieldset>
  );
}

export function PostForm({ values, isNew, library, categories, authors }: { values: { slug: string; title: string; excerpt: string; date: string; author: string; tags: string; colourway: string; body: string; metaTitle: string; metaDescription: string; ogImage: string; status: string; publishAt: string }; isNew: boolean; library: LibraryPicture[]; categories: string[]; authors: string[] }) {
  const { state, onSubmit, pending } = useFormAction(savePostAction, {});
  // Once a new post is saved, this form edits it: its address is taken now, and a second "create" would be refused.
  const [created, setCreated] = useState(false);
  if (isNew && !created && state.saved) setCreated(true);
  const asNew = isNew && !created;
  const [ogImage, setOgImage] = useState(values.ogImage);
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="mode" value={asNew ? "create" : "edit"} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <div className="grid gap-4">
            <Field label="Title" htmlFor="title"><input id="title" name="title" maxLength={SITE_LIMITS.title} defaultValue={values.title} className={inputClass} /></Field>
            <CountedField id="excerpt" label="Summary" hint="Shown on the blog cards, so it stays short." rows={2} ideal={SITE_LIMITS.excerpt} defaultValue={values.excerpt} />
            <RichEditor name="body" label="Post text" initial={values.body} library={library} />
          </div>
        </Card>
        <div className="grid content-start gap-4">
          <Card>
            <h2 className="mb-3 text-sm font-semibold">Publishing</h2>
            <div className="grid gap-4">
              <Field label="Status" htmlFor="status" hint="A draft is never put on the site."><select id="status" name="status" defaultValue={values.status} className={inputClass}><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option></select></Field>
              <Field label="Go live at" htmlFor="publishAt" hint="India time. Leave empty for the next publish. A later time schedules it."><input id="publishAt" name="publishAt" type="datetime-local" defaultValue={values.publishAt} className={inputClass} /></Field>
              <Field label="Date shown" htmlFor="date"><input id="date" name="date" type="date" defaultValue={values.date} className={inputClass} /></Field>
              <Field label="Address" htmlFor="slug" hint={asNew ? "Lower-case letters, numbers and hyphens. It becomes /blog/<address>/." : "Fixed once saved, so links keep working."}><input id="slug" name="slug" defaultValue={values.slug} readOnly={!asNew} className={inputClass} /></Field>
            </div>
          </Card>
          <Card>
            <h2 className="mb-3 text-sm font-semibold">Details</h2>
            <div className="grid gap-4">
              {authors.length === 0 ? (
                <div className="flex flex-col gap-1.5"><p className="text-sm font-medium">Author</p><p className="text-sm text-muted-foreground"><Link href="/site/authors/new" className="text-accent-foreground hover:underline">Add an author on the Blog page first.</Link></p></div>
              ) : (
                <Field label="Author" htmlFor="author" hint="Add or edit authors on the Blog page.">
                  {/* A post whose author has no row yet shows "Pick an author", so saving asks for one. */}
                  <select id="author" name="author" defaultValue={authors.includes(values.author) ? values.author : ""} className={inputClass}>
                    {authors.includes(values.author) ? null : <option value="" disabled>Pick an author</option>}
                    {authors.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </Field>
              )}
              <CategoryPicker initial={values.tags} existing={categories} />
              <Field label="Colour style" htmlFor="colourway"><select id="colourway" name="colourway" defaultValue={values.colourway} className={inputClass}>{["sunrise", "blossom", "citrus", "dusk"].map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
            </div>
          </Card>
          <Card>
            <h2 className="mb-3 text-sm font-semibold">Search and sharing</h2>
            <div className="grid gap-4">
              <CountedField id="metaTitle" label="Search title" hint={`Shown by Google, with "${TITLE_SUFFIX.trim()}" added after it. Empty uses the post title.`} ideal={SEARCH_IDEAL.metaTitle} max={SITE_LIMITS.metaTitle} over="Google may cut the title off. It still saves." defaultValue={values.metaTitle} />
              <CountedField id="metaDescription" label="Search description" hint="Shown under the title on Google. Empty uses the summary." rows={3} ideal={SEARCH_IDEAL.metaDescription} max={SITE_LIMITS.metaDescription} over="Google may cut the description off. It still saves." defaultValue={values.metaDescription} />
              <Field label="Share picture" htmlFor="ogImage" hint="Shown when the post is shared. Pick one from the library, or paste an https:// address."><input id="ogImage" name="ogImage" value={ogImage} onChange={(e) => setOgImage(e.target.value)} className={inputClass} /></Field>
              <PicturePicker library={toPicker(library)} value={ogImage.replace(/^\/uploads\//, "")} onPick={setOgImage} removable />
            </div>
          </Card>
        </div>
      </div>
      <Feedback state={state} />
      <div><Button type="submit" disabled={pending || authors.length === 0}>{pending ? "Saving…" : asNew ? "Add post" : "Save"}</Button></div>
    </form>
  );
}

export function LegalForm({ values, library }: { values: { slug: string; title: string; summary: string; updated: string; body: string }; library: LibraryPicture[] }) {
  const { state, onSubmit, pending } = useFormAction(saveLegalAction, {});
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="slug" value={values.slug} />
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Title" htmlFor="title"><input id="title" name="title" maxLength={SITE_LIMITS.title} defaultValue={values.title} className={inputClass} /></Field></div>
          <Field label="Last updated" htmlFor="updated" hint="Shown on the page as “Last updated”."><input id="updated" name="updated" type="date" defaultValue={values.updated} className={inputClass} /></Field>
          <div className="sm:col-span-2"><Field label="Summary" htmlFor="summary" hint="The line under the title."><textarea id="summary" name="summary" rows={2} maxLength={SITE_LIMITS.summary} defaultValue={values.summary} className={areaClass} /></Field></div>
          <div className="sm:col-span-2"><RichEditor name="body" label="Page text" initial={values.body} library={library} /></div>
        </div>
      </Card>
      <Feedback state={state} />
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button></div>
    </form>
  );
}

/** One row of the Categories table. Rename opens the name for editing in the row; Remove asks first, because it takes the category
 * off every post that has it (the server treats a blank new name as remove). */
export function CategoryRow({ tag, posts }: { tag: string; posts: number }) {
  const { state, onSubmit, pending } = useFormAction(renameCategoryAction, {});
  const [editing, setEditing] = useState(false);
  const onPosts = `${posts} post${posts === 1 ? "" : "s"}`;
  return (
    <tr>
      <td colSpan={editing ? 2 : 1}>
        {editing ? (
          <form id={`rename-${tag}`} onSubmit={(e) => { onSubmit(e); setEditing(false); }} className="flex items-center gap-2">
            <input type="hidden" name="from" value={tag} />
            <input name="to" aria-label={`New name for ${tag}`} autoFocus required defaultValue={tag} maxLength={SITE_LIMITS.tag} onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }} className={`${inputClass} max-w-72`} />
          </form>
        ) : <span className="font-medium">{tag}</span>}
        {state.error ? <p role="alert" className="mt-1 text-xs text-destructive">{state.error}</p> : null}
      </td>
      {editing ? null : <td className="text-muted-foreground">{onPosts}</td>}
      <td>
        <div className="flex justify-end gap-2">
          {editing ? (
            <>
              <Button type="submit" form={`rename-${tag}`} size="md" disabled={pending}>Save</Button>
              <Button type="button" size="md" variant="outline" disabled={pending} onClick={() => setEditing(false)}>Cancel</Button>
            </>
          ) : (
            <form onSubmit={(e) => { if (!window.confirm(`Remove "${tag}" from ${onPosts}? The posts stay; only the category goes.`)) e.preventDefault(); else onSubmit(e); }}>
              <input type="hidden" name="from" value={tag} />
              <input type="hidden" name="to" value="" />
              <div className="flex gap-2">
                <Button type="button" size="md" variant="outline" aria-label={`Rename ${tag}`} disabled={pending} onClick={() => setEditing(true)}>Rename</Button>
                <Button type="submit" size="md" variant="danger" aria-label={`Remove ${tag}`} disabled={pending}>{pending ? "Removing…" : "Remove"}</Button>
              </div>
            </form>
          )}
        </div>
      </td>
    </tr>
  );
}

/** The same rule as the server's address check: lower case, each run of other characters as one hyphen. */
const toAddress = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function AuthorPhoto({ name, photo, size }: { name: string; photo: string | null; size: string }) {
  if (photo) return <img src={`/uploads/${photo}`} alt="" className={`${size} shrink-0 rounded-full object-cover`} />;
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return <span aria-hidden className={`${size} grid shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground`}>{initials}</span>;
}

/** Only the name is needed. While new, the address follows the name until it is typed in; once saved it is fixed. */
export function AuthorForm({ values, isNew, library }: { values: { slug: string; name: string; role: string; bio: string; photo: string; linkedin: string }; isNew: boolean; library: LibraryPicture[] }) {
  const { state, onSubmit, pending } = useFormAction(saveAuthorAction, {});
  // Once a new author is saved, this form edits them: their address is taken now, and a second "create" would be refused.
  const [created, setCreated] = useState(false);
  if (isNew && !created && state.saved) setCreated(true);
  const asNew = isNew && !created;
  const [address, setAddress] = useState(values.slug);
  const [typedAddress, setTypedAddress] = useState(!isNew);
  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-4">
      <input type="hidden" name="mode" value={asNew ? "create" : "edit"} />
      <Card>
        <div className="grid gap-4">
          <CountedField id="name" label="Name" hint="Shown on every post they wrote." ideal={SITE_LIMITS.author} defaultValue={values.name} onChange={(name) => { if (!typedAddress) setAddress(toAddress(name)); }} />
          <Field label="Address" htmlFor="slug" hint={asNew ? "Their page becomes /blog/author/<address>/." : "Fixed once saved, so links keep working."}>
            <input id="slug" name="slug" value={address} readOnly={!asNew} onChange={(e) => { setTypedAddress(true); setAddress(e.target.value); }} className={inputClass} />
          </Field>
          <Field label="Role" htmlFor="role" hint="Optional, such as Founder, Platterly."><input id="role" name="role" maxLength={SITE_LIMITS.authorRole} defaultValue={values.role} className={inputClass} /></Field>
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">Photo</p>
            <PicturePicker library={toPicker(library)} name="photo" initial={values.photo.replace(/^\/uploads\//, "")} buttonLabel="Choose a photo" removable />
            <p className="text-xs text-muted-foreground">Optional. Upload it on the Pictures tab first.</p>
          </div>
          <CountedField id="bio" label="Bio" hint="Optional. Shown in the box after each post and on their page." rows={4} ideal={SITE_LIMITS.authorBio} defaultValue={values.bio} />
          <Field label="LinkedIn" htmlFor="linkedin" hint="Optional. Shown only when filled."><input id="linkedin" name="linkedin" type="url" placeholder="https://www.linkedin.com/in/…" maxLength={SITE_LIMITS.authorLinkedin} defaultValue={values.linkedin} className={inputClass} /></Field>
        </div>
      </Card>
      <Feedback state={state} />
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : asNew ? "Add author" : "Save"}</Button></div>
    </form>
  );
}

/** One row of the Authors table. Delete asks first, and the server refuses it while a post still names the author. */
export function AuthorRow({ slug, name, role, photo, posts }: { slug: string; name: string; role: string; photo: string | null; posts: number }) {
  const { state, onSubmit, pending } = useFormAction(deleteAuthorAction, {});
  return (
    <tr>
      <td><AuthorPhoto name={name} photo={photo} size="size-10" /></td>
      <td><span className="font-medium">{name}</span>{state.error ? <p role="alert" className="mt-1 text-xs text-destructive">{state.error}</p> : null}</td>
      <td className="text-muted-foreground">{role}</td>
      <td className="text-muted-foreground">{posts} post{posts === 1 ? "" : "s"}</td>
      <td>
        <div className="flex justify-end gap-2">
          <LinkButton href={`/site/authors/${slug}`} size="md" variant="outline" aria-label={`Edit ${name}`}>Edit</LinkButton>
          <form onSubmit={(e) => { if (!window.confirm(`Delete the author ${name}?`)) e.preventDefault(); else onSubmit(e); }}>
            <input type="hidden" name="slug" value={slug} />
            <Button type="submit" size="md" variant="danger" aria-label={`Delete ${name}`} disabled={pending}>{pending ? "Deleting…" : "Delete"}</Button>
          </form>
        </div>
      </td>
    </tr>
  );
}

export function PublishButton({ disabled }: { disabled: boolean }) {
  const { state, onSubmit, pending } = useFormAction(async () => publishSiteAction(), {} as SiteFormState);
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <div><Button type="submit" disabled={pending || disabled}>{pending ? "Starting…" : "Publish to the site"}</Button></div>
      <Feedback state={state} />
    </form>
  );
}

export function AltForm({ name, alt }: { name: string; alt: string }) {
  const { state, onSubmit, pending } = useFormAction(saveAltAction, {});
  return (
    <form onSubmit={onSubmit} className="grid gap-1.5">
      <input type="hidden" name="name" value={name} />
      <label htmlFor={`alt-${name}`} className="text-xs font-medium">Describe it (alt text)</label>
      <div className="flex gap-2"><input id={`alt-${name}`} name="alt" maxLength={200} defaultValue={alt} className={`${inputClass} h-9!`} /><Button type="submit" variant="outline" size="md" disabled={pending}>Save</Button></div>
      {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : state.saved ? <p role="status" className="text-xs text-success">{state.saved}</p> : null}
    </form>
  );
}

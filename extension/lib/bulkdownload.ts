// "Download all submissions" on MC's manuscript lists (Simson, 2026-12-04).
// Two controls, both counting the rows of the list that have a "View
// Submission" link:
//   - a button to the right of MC's "Export to CSV" button, and
//   - a text link "[ Download … ]" to the right of the list's title
//     ("Awaiting AE Assignment"), drawn like MC's own View Submission links.
// Neither appears when no row has a submission to download. A click finds
// each row's PDF URL (lib/click.ts resolveHref) and hands the list to the
// background, which saves the PDFs one after another (Downloads, or the
// folder picked in Settings). Only IDs and MC's URLs are passed on; nothing
// leaves the browser.

import { EMC_COLOR } from './ui';
import { resolveHref } from './click';
import { takeActionGrids } from './grid';
import type { Msg } from './messages';
import { labelKey, textOf } from './text';

export const BUTTON = 'dl-all-btn';
export const LINK = 'dl-all-link';
const STYLE_ID = 'emc-dl-all-style';

export interface Submission {
  id: string;
  link: HTMLAnchorElement;
}

export interface DownloadItem {
  id: string;
  url: string;
}

export interface DownloadResult {
  saved: number;
  failed: string[];
  where: string;
  error?: string;
  /** Saving goes on in the extension's downloads tab (a folder picked in Settings). */
  inTab?: boolean;
}

/** The words on both controls. */
export function downloadLabel(n: number): string {
  if (n === 1) return 'Download 1 submission';
  if (n === 2) return 'Download both submissions';
  return `Download ${n} submissions`;
}

const isViewSubmission = (a: Element) => labelKey(textOf(a)) === 'view submission';

/** Rows of one grid that have a View Submission link, in page order, one per ID. */
function gridSubmissions(rows: ReturnType<typeof takeActionGrids>[number]['rows']): Submission[] {
  const out: Submission[] = [];
  for (const { tr, ref } of rows) {
    const link = Array.from(tr.querySelectorAll<HTMLAnchorElement>('a')).find(isViewSubmission);
    if (link && !out.some((s) => s.id === ref.id)) out.push({ id: ref.id, link });
  }
  return out;
}

/** Every submission on the page, one per ID. */
export function submissions(doc: Document, idPattern?: string): Submission[] {
  const out: Submission[] = [];
  for (const g of takeActionGrids(doc, idPattern)) for (const s of gridSubmissions(g.rows)) if (!out.some((x) => x.id === s.id)) out.push(s);
  return out;
}

/** The bold title in MC's header bar above a grid (td.detailsheaderbg), if any. */
export function gridTitle(table: HTMLTableElement): HTMLElement | null {
  for (let t: HTMLTableElement | null = table; t; t = t.parentElement?.closest('table') ?? null) {
    const row = t.parentElement?.closest('tr');
    for (let prev = row?.previousElementSibling; prev; prev = prev.previousElementSibling) {
      const b = prev.querySelector<HTMLElement>('td.detailsheaderbg p.pagecontents b');
      if (b) return b;
    }
  }
  return null;
}

/** MC's Export to CSV button (its link), wherever it is on the page. */
function exportButtons(doc: Document): HTMLElement[] {
  return Array.from(doc.querySelectorAll<HTMLImageElement>('img[src*="/buttons/export_to_csv"]'))
    .map((img) => img.closest('td') ?? img.parentElement)
    .filter((c): c is HTMLElement => !!c);
}

const CSS = `
[data-electric-mc="${BUTTON}"] {
  display: inline-block; box-sizing: border-box; margin: 2px 2px 2px 8px; padding: 0.25em 0.8em;
  font-family: Verdana, Arial, Helvetica, sans-serif; font-size: var(--emc-textbtn-size, 13px); font-weight: 400;
  line-height: 1.3; white-space: nowrap; cursor: pointer; vertical-align: middle;
  color: #fff; background: ${EMC_COLOR}; border: 1px solid ${EMC_COLOR}; border-radius: 0.35em;
}
[data-electric-mc="${BUTTON}"]:hover { background: #92400e; border-color: #92400e; }
[data-electric-mc="${BUTTON}"][disabled] { cursor: progress; opacity: .7; }
[data-electric-mc="${BUTTON}"]:focus-visible { outline: 2px solid #1f2937; outline-offset: 2px; }
[data-electric-mc="${LINK}"] { font-weight: 400; white-space: nowrap; }
[data-electric-mc="${LINK}"] a { cursor: pointer; }
`;

type Send = (m: Msg, done?: (r: DownloadResult | undefined) => void) => void;

/** Put the controls on the page, or take them away when there's nothing to download. */
export function showDownloadAll(doc: Document, idPattern: string | undefined, send: Send): number {
  const grids = takeActionGrids(doc, idPattern).map((g) => ({ table: g.table, subs: gridSubmissions(g.rows) }));
  const all = submissions(doc, idPattern);
  if (!all.length) {
    removeDownloadAll(doc);
    return 0;
  }
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (doc.head ?? doc.documentElement).appendChild(st);
  }
  const busy = () => doc.documentElement.hasAttribute('data-emc-dl-busy');
  const start = (subs: () => Submission[]) => (e: Event) => {
    e.preventDefault();
    if (busy()) return;
    void downloadAll(doc, subs(), send);
  };

  for (const cell of exportButtons(doc)) {
    let btn = cell.querySelector<HTMLButtonElement>(`[data-electric-mc="${BUTTON}"]`);
    if (!btn) {
      btn = doc.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-electric-mc', BUTTON);
      cell.appendChild(btn);
    }
    // Set on every run, so a changed ID pattern in Settings is used.
    btn.onclick = start(() => submissions(doc, idPattern));
    label(btn, downloadLabel(all.length));
  }

  for (const { table, subs } of grids) {
    const title = gridTitle(table);
    if (!title) continue;
    let span = title.parentElement?.querySelector<HTMLElement>(`[data-electric-mc="${LINK}"]`) ?? null;
    if (!subs.length) {
      span?.remove();
      continue;
    }
    if (!span) {
      span = doc.createElement('span');
      span.setAttribute('data-electric-mc', LINK);
      span.append(' [ ');
      const a = doc.createElement('a');
      a.href = '#';
      span.append(a, ' ]');
      title.after(span);
    }
    const a = span.querySelector('a')!;
    a.onclick = start(() => gridSubmissions(takeActionGrids(doc, idPattern).find((g) => g.table === table)?.rows ?? []));
    label(a, downloadLabel(subs.length));
  }
  return all.length;
}

/** Set a control's words, touching the DOM only on a change (our own edits re-run the features). */
function label(el: HTMLElement, text: string): void {
  if (el.dataset.emcLabel !== text) el.dataset.emcLabel = text;
  if (!el.dataset.emcStatus && el.textContent !== text) el.textContent = text;
}

export function removeDownloadAll(doc: Document): void {
  doc.querySelectorAll(`[data-electric-mc="${BUTTON}"], [data-electric-mc="${LINK}"]`).forEach((e) => e.remove());
  doc.getElementById(STYLE_ID)?.remove();
}

function setStatus(doc: Document, text: string | null): void {
  const controls = Array.from(doc.querySelectorAll<HTMLElement>(`[data-electric-mc="${BUTTON}"], [data-electric-mc="${LINK}"] a`));
  for (const c of controls) {
    if (text === null) {
      delete c.dataset.emcStatus;
      c.textContent = c.dataset.emcLabel ?? c.textContent;
    } else {
      c.dataset.emcStatus = text;
      c.textContent = text;
    }
    if (c instanceof HTMLButtonElement) c.disabled = text !== null && /…$/.test(text);
  }
}

/** Find each PDF's URL and ask the background to save them in turn. */
export async function downloadAll(doc: Document, subs: Submission[], send: Send): Promise<DownloadResult> {
  const items: DownloadItem[] = [];
  const missing: string[] = [];
  for (const s of subs) {
    const url = resolveHref(s.link);
    if (url) items.push({ id: s.id, url });
    else missing.push(s.id);
  }
  if (missing.length) {
    // The shape of a link we couldn't follow, for the log: never its text.
    const l = subs.find((s) => s.id === missing[0])?.link;
    const onclick = l?.getAttribute('onclick') ?? '';
    send({ type: 'log', level: 'warn', event: 'download all: no URL', data: { count: missing.length, target: l?.getAttribute('target') ?? null, hrefLen: (l?.getAttribute('href') ?? '').length, onclickFn: onclick.match(/^\s*(?:return\s+)?([\w.$]+)\s*\(/)?.[1] ?? null, onclickLen: onclick.length } });
  }
  if (!items.length) {
    const r: DownloadResult = { saved: 0, failed: missing, where: '', error: "Couldn't find the PDF links on this page." };
    finish(doc, r);
    return r;
  }
  doc.documentElement.setAttribute('data-emc-dl-busy', '');
  setStatus(doc, `Downloading ${items.length === 1 ? '1 submission' : `${items.length} submissions`}…`);
  const r = await new Promise<DownloadResult>((resolve) => {
    send({ type: 'download-all', site: doc.location?.pathname.split('/')[1] ?? '', items, job: crypto.randomUUID() }, (res) => resolve(res ?? { saved: 0, failed: items.map((i) => i.id), where: '', error: 'No answer from the extension.' }));
  });
  r.failed = [...missing, ...r.failed];
  finish(doc, r);
  return r;
}

/** A URL's shape for the log: path and parameter names, never values. */
export function urlShape(u: string): string {
  try {
    const x = new URL(u);
    return `${x.pathname}?${[...x.searchParams.keys()].join('&')}`;
  } catch {
    return 'bad-url';
  }
}

const PDF_LINK = /DOWNLOAD=|\.pdf\b/i;

/**
 * The PDF behind `url`: the URL itself when MC answers with a PDF, or the
 * PDF link inside the page MC answers with (a frame, embed or link). Reads
 * only the headers of a PDF. Logs what it saw by shape only.
 */
export async function pdfUrl(url: string, doc: Document, send: Send, get: typeof fetch = fetch, depth = 0): Promise<string | null> {
  const ctl = new AbortController();
  let r: Response;
  try {
    r = await get(url, { credentials: 'include', signal: ctl.signal });
  } catch (e) {
    send({ type: 'log', level: 'warn', event: 'download all: fetch failed', data: { shape: urlShape(url), error: String(e) } });
    return null;
  }
  const type = r.headers.get('content-type') ?? '';
  const disposition = r.headers.get('content-disposition') ?? '';
  if (/pdf|octet-stream/i.test(type) || /\.pdf/i.test(disposition)) {
    ctl.abort();
    return r.url || url;
  }
  const body = await r.text().catch(() => '');
  if (body.startsWith('%PDF-')) return r.url || url;
  const page = new DOMParser().parseFromString(body, 'text/html');
  const cands: string[] = [];
  for (const el of Array.from(page.querySelectorAll('frame[src], iframe[src], embed[src], object[data], a[href], meta[http-equiv="refresh" i]'))) {
    let v = el.getAttribute('src') ?? el.getAttribute('data') ?? el.getAttribute('href') ?? '';
    if (el.tagName === 'META') v = (el.getAttribute('content') ?? '').replace(/^.*?url=/i, '');
    if (v && (PDF_LINK.test(v) || /^(FRAME|IFRAME|EMBED|OBJECT)$/.test(el.tagName))) {
      try {
        cands.push(new URL(v.replace(/&amp;/g, '&'), r.url || url).href);
      } catch {
        /* not a URL */
      }
    }
  }
  // Addresses MC's scripts build or jump to: quoted strings with MC's
  // parameters (DOWNLOAD=, PARAMS=) or a .pdf, anywhere in the page.
  const scripts = Array.from(page.querySelectorAll('script')).map((x) => x.textContent ?? '').join('\n');
  for (const m of scripts.matchAll(/['"]([^'"\s]*(?:DOWNLOAD=|\.pdf\b)[^'"\s]*)['"]/gi)) {
    try {
      const u = new URL(m[1]!.replace(/&amp;/g, '&'), r.url || url).href;
      if (!cands.includes(u)) cands.push(u);
    } catch {
      /* not a URL */
    }
  }
  send({
    type: 'log', level: 'warn', event: 'download all: not a PDF',
    data: {
      depth, status: r.status, type: type.split(';')[0], bytes: body.length, shape: urlShape(r.url || url),
      frames: page.querySelectorAll('frame, iframe').length, embeds: page.querySelectorAll('embed, object').length,
      forms: page.querySelectorAll('form').length, login: !!page.querySelector('input[type=password]'),
      candidates: cands.map(urlShape),
      ...(depth === 0 ? { skeleton: skeleton(page, scripts) } : {}),
    },
  });
  if (depth >= 2) return null;
  for (const c of cands) {
    const found = await pdfUrl(c, doc, send, get, depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * What a page MC sent is made of, for the log, with no text: tag counts,
 * element ids and classes, the functions its scripts call, the shapes of
 * the addresses they mention (path and parameter names) and words that tell
 * how it gets the PDF (location, setTimeout, XMLHttpRequest, ...).
 */
export function skeleton(page: Document, scripts: string): Record<string, unknown> {
  const tags: Record<string, number> = {};
  for (const el of Array.from(page.querySelectorAll('*'))) tags[el.tagName.toLowerCase()] = (tags[el.tagName.toLowerCase()] ?? 0) + 1;
  const ids = [...new Set(Array.from(page.querySelectorAll('[id]')).map((e) => e.id).filter((x) => /^[\w-]{1,40}$/.test(x)))].slice(0, 40);
  const classes = [...new Set(Array.from(page.querySelectorAll('[class]')).flatMap((e) => Array.from(e.classList)).filter((x) => /^[\w-]{1,40}$/.test(x)))].slice(0, 40);
  const calls: Record<string, number> = {};
  for (const m of scripts.matchAll(/\b([A-Za-z_$][\w$.]{1,40})\s*\(/g)) calls[m[1]!] = (calls[m[1]!] ?? 0) + 1;
  const topCalls = Object.entries(calls).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => `${k}:${v}`);
  const urls = [...new Set([...scripts.matchAll(/['"]((?:https?:\/\/[^'"\s]+|[\w/.-]*\?[^'"\s]*=[^'"\s]*))['"]/g)].map((m) => urlShape(new URL(m[1]!.replace(/&amp;/g, '&'), 'https://x/').href)))].slice(0, 20);
  const words = ['location', 'setTimeout', 'setInterval', 'XMLHttpRequest', 'fetch(', '$.ajax', 'window.open', 'submit(', 'DOWNLOAD', 'PARAMS', 'pdf', 'proof', 'blob', 'iframe']
    .filter((w) => scripts.toLowerCase().includes(w.toLowerCase()));
  const attrs = [...new Set(Array.from(page.querySelectorAll('*')).flatMap((e) => Array.from(e.attributes).map((a) => a.name)))].slice(0, 40);
  return { tags, ids, classes, scriptCount: page.querySelectorAll('script').length, scriptSrc: Array.from(page.querySelectorAll('script[src]')).map((x) => urlShape(new URL(x.getAttribute('src')!, 'https://x/').href)), scriptBytes: scripts.length, calls: topCalls, urls, words, attrs };
}

function finish(doc: Document, r: DownloadResult): void {
  doc.documentElement.removeAttribute('data-emc-dl-busy');
  const where = r.where ? ` to ${r.where}` : '';
  const failed = r.failed.length ? `; ${r.failed.length} failed (${r.failed.join(', ')})` : '';
  const text = r.inTab
    ? `Saving to ${r.where} (see the Electric MC tab)${failed}`
    : r.error && !r.saved
    ? `Download failed: ${r.error}`
    : `Saved ${r.saved}${where}${failed}`;
  setStatus(doc, text);
  // Cleared 10 s later, unless a newer batch has started since (it owns the status then).
  doc.defaultView?.setTimeout(() => {
    if (!doc.documentElement.hasAttribute('data-emc-dl-busy') && controlsShow(doc, text)) setStatus(doc, null);
  }, 10_000);
}

/** Whether the controls still show `text` (no newer batch replaced it). */
function controlsShow(doc: Document, text: string): boolean {
  const c = doc.querySelector<HTMLElement>(`[data-electric-mc="${BUTTON}"], [data-electric-mc="${LINK}"] a`);
  return !c || c.dataset.emcStatus === text;
}

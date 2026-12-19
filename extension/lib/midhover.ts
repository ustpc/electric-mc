// Manuscript ID hover cards and the right-click Audit item (0.9.3). Wherever
// a manuscript ID (MID) is shown, on MC's pages and on the extension's own
// (side panel, Team window, matrix), pausing the pointer on it shows what the
// manuscript database knows: title, authors, word count, status. A
// right-click on an MID tells the background which manuscript the
// "Electric MC: Audit" menu item is for. Nothing on the page is rewritten:
// the MID under the pointer is found from the text at that point.

import { DEFAULT_ID_PATTERN, idRegex } from './ids';
import type { Summary } from './db';
import type { Msg } from './messages';

const DWELL_MS = 350;
const CACHE_MS = 60_000;

export interface MidHoverOptions {
  /** The site's MID pattern (settings.idPattern), read on each use. */
  pattern?: () => string | undefined;
  /**
   * The journal of an MID shown in `el`: a string, null when unknown, or
   * undefined to let the background use the MC page's own journal.
   */
  siteOf?: (el: Element | null) => string | null | undefined;
  /** What the database knows about these MIDs in that journal (the 'mid-summary' message). */
  lookup: (ids: string[], site: string | null | undefined) => Promise<Record<string, Summary>>;
  /** The MID right-clicked, or null (the 'mid-context' message). */
  context: (id: string | null, site: string | null | undefined) => void;
}

/** On extension pages: the journal from the nearest data-site attribute, else unknown. */
export const siteFromAttribute = (el: Element | null): string | null => el?.closest('[data-site]')?.getAttribute('data-site') || null;

/** The MID at viewport point (x, y), if the text there is one. */
export function midAt(doc: Document, x: number, y: number, pattern = DEFAULT_ID_PATTERN): string | null {
  return hitAt(doc, x, y, pattern)?.id ?? null;
}

/** The MID at (x, y) and the element holding its text. */
function hitAt(doc: Document, x: number, y: number, pattern: string): { id: string; el: Element | null } | null {
  const caret = doc.caretRangeFromPoint?.(x, y);
  const node = caret?.startContainer;
  if (!caret || !node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = (node as Text).data;
  const re = idRegex(pattern);
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (caret.startOffset < m.index || caret.startOffset > m.index + m[0].length) continue;
    // The caret snaps to the nearest text even when the pointer is beside it:
    // the pointer must be on the ID's own box.
    const r = doc.createRange();
    r.setStart(node, m.index);
    r.setEnd(node, m.index + m[0].length);
    const on = Array.from(r.getClientRects()).some((b) => x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1);
    if (!on || !m[1]) return null;
    return { id: m[2] ? `${m[1]}.R${Number(m[2])}` : m[1], el: node.parentElement };
  }
  return null;
}

/** The hover card's lines for one MID. */
export function cardLines(id: string, s: Summary | undefined): Array<{ text: string; cls?: string }> {
  const out: Array<{ text: string; cls?: string }> = [{ text: id, cls: 'id' }];
  if (s?.ambiguous) {
    out.push({ text: `Several journals use this ID (${s.ambiguous.join(', ')}). Open it from its journal's page for details.`, cls: 'dim' });
  } else if (!s) {
    out.push({ text: 'Not in the manuscript database yet: open it once in MC.', cls: 'dim' });
  } else {
    if (s.title) out.push({ text: s.title, cls: 'title' });
    if (s.authors) out.push({ text: s.authors });
    if (s.type) out.push({ text: s.type, cls: 'dim' });
    if (s.words !== undefined) out.push({ text: `${s.words.toLocaleString('en-US')} words${s.wordsFor && s.wordsFor !== id ? ` (${s.wordsFor})` : ''}` });
    if (s.status) out.push({ text: s.status, cls: 'dim' });
  }
  out.push({ text: 'Right-click for Electric MC: Audit', cls: 'hint' });
  return out;
}

const CSS = `
.card{position:fixed;z-index:2147483647;max-width:420px;padding:6px 9px;border:1px solid #8a5a2b;border-radius:6px;
background:#fffdf8;color:#222;font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none}
.id{font-weight:600;color:#8a5a2b}.title{font-weight:600}.dim{color:#666}.hint{color:#999;font-size:11px;margin-top:3px}
div>div{overflow-wrap:anywhere}`;

/** Hover cards and right-click context for MIDs in `doc`. Returns the uninstaller. */
export function installMidHover(doc: Document, opts: MidHoverOptions): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  const cache = new Map<string, { at: number; s: Summary | undefined }>();
  let host: HTMLElement | null = null;
  let card: HTMLElement | null = null;
  let timer: number | undefined;
  let pending = '';
  let shown = '';
  const pattern = () => opts.pattern?.() || DEFAULT_ID_PATTERN;

  const hide = () => {
    if (timer !== undefined) win.clearTimeout(timer);
    timer = undefined;
    pending = '';
    shown = '';
    if (host) host.style.display = 'none';
  };

  const ensure = (): HTMLElement => {
    if (card && host?.isConnected) return card;
    host = doc.createElement('div');
    host.setAttribute('data-electric-mc', 'mid-card');
    const root = host.attachShadow({ mode: 'closed' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    card = doc.createElement('div');
    card.className = 'card';
    root.append(style, card);
    (doc.body ?? doc.documentElement).append(host);
    return card;
  };

  const lookup = async (id: string, site: string | null | undefined): Promise<Summary | undefined> => {
    const key = `${site === undefined ? '*page' : site ?? '*unknown'}\u0000${id}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.s;
    let s: Summary | undefined;
    try {
      s = (await opts.lookup([id], site))[id];
    } catch {
      s = undefined;
    }
    cache.set(key, { at: Date.now(), s });
    return s;
  };

  const show = async (id: string, site: string | null | undefined, x: number, y: number) => {
    const s = await lookup(id, site);
    if (pending !== id) return;
    const c = ensure();
    c.replaceChildren(
      ...cardLines(id, s).map((l) => {
        const d = doc.createElement('div');
        d.textContent = l.text;
        if (l.cls) d.className = l.cls;
        return d;
      }),
    );
    host!.style.display = '';
    const w = win.innerWidth;
    const h = win.innerHeight;
    c.style.left = '0px';
    c.style.top = '0px';
    const box = c.getBoundingClientRect();
    c.style.left = `${Math.max(4, Math.min(x + 12, w - box.width - 8))}px`;
    c.style.top = `${y + 18 + box.height > h ? Math.max(4, y - box.height - 10) : y + 18}px`;
    shown = id;
  };

  const siteOf = opts.siteOf ?? (() => undefined);
  const onMove = (e: MouseEvent) => {
    const hit = hitAt(doc, e.clientX, e.clientY, pattern());
    const id = hit?.id;
    if (!hit || !id) {
      if (pending || shown) hide();
      return;
    }
    if (id === pending || id === shown) return;
    hide();
    pending = id;
    const site = siteOf(hit.el);
    timer = win.setTimeout(() => void show(id, site, e.clientX, e.clientY), DWELL_MS);
  };

  const onContext = (e: MouseEvent) => {
    hide();
    const hit = hitAt(doc, e.clientX, e.clientY, pattern());
    opts.context(hit?.id ?? null, hit ? siteOf(hit.el) : undefined);
  };

  doc.addEventListener('mousemove', onMove, { passive: true });
  doc.addEventListener('contextmenu', onContext, true);
  win.addEventListener('scroll', hide, { passive: true, capture: true });
  win.addEventListener('blur', hide);
  return () => {
    hide();
    doc.removeEventListener('mousemove', onMove);
    doc.removeEventListener('contextmenu', onContext, true);
    win.removeEventListener('scroll', hide, { capture: true });
    win.removeEventListener('blur', hide);
    host?.remove();
    host = card = null;
  };
}

/**
 * installMidHover wired to the background through chrome.runtime messages.
 * On MC's pages the background knows the journal from the page; on the
 * extension's own pages it comes from data-site attributes (else unknown).
 */
export function installMidHoverViaRuntime(doc: Document, pattern?: () => string | undefined, extensionPage = true): () => void {
  const withSite = (site: string | null | undefined) => (site === undefined ? {} : { site });
  return installMidHover(doc, {
    pattern,
    siteOf: extensionPage ? siteFromAttribute : undefined,
    lookup: (ids, site) => chrome.runtime.sendMessage({ type: 'mid-summary', ids, ...withSite(site) } satisfies Msg).then((r: unknown) => (r ?? {}) as Record<string, Summary>),
    context: (id, site) => void chrome.runtime.sendMessage({ type: 'mid-context', id, ...withSite(site) } satisfies Msg).catch(() => undefined),
  });
}

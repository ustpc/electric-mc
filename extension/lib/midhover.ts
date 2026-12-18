// Manuscript ID hover cards and the right-click Audit item (0.9.3). Wherever
// a manuscript ID (MID) is shown, on MC's pages and on the extension's own
// (side panel, Team window, matrix), pausing the pointer on it shows what the
// manuscript database knows: title, authors, word count, status. A
// right-click on an MID tells the background which manuscript the
// "Electric MC: Audit" menu item is for. Nothing on the page is rewritten:
// the MID under the pointer is found from the text at that point.

import { DEFAULT_ID_PATTERN, idRegex } from './ids';
import type { Summary } from './db';

const DWELL_MS = 350;
const CACHE_MS = 60_000;

export interface MidHoverOptions {
  /** The site's MID pattern (settings.idPattern), read on each use. */
  pattern?: () => string | undefined;
  /** What the database knows about these MIDs (the 'mid-summary' message). */
  lookup: (ids: string[]) => Promise<Record<string, Summary>>;
  /** The MID right-clicked, or null (the 'mid-context' message). */
  context: (id: string | null) => void;
}

/** The MID at viewport point (x, y), if the text there is one. */
export function midAt(doc: Document, x: number, y: number, pattern = DEFAULT_ID_PATTERN): string | null {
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
    if (!on) return null;
    return m[2] ? `${m[1]}.R${Number(m[2])}` : m[1] ?? null;
  }
  return null;
}

/** The hover card's lines for one MID. */
export function cardLines(id: string, s: Summary | undefined): Array<{ text: string; cls?: string }> {
  const out: Array<{ text: string; cls?: string }> = [{ text: id, cls: 'id' }];
  if (!s) {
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

  const lookup = async (id: string): Promise<Summary | undefined> => {
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.s;
    let s: Summary | undefined;
    try {
      s = (await opts.lookup([id]))[id];
    } catch {
      s = undefined;
    }
    cache.set(id, { at: Date.now(), s });
    return s;
  };

  const show = async (id: string, x: number, y: number) => {
    const s = await lookup(id);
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

  const onMove = (e: MouseEvent) => {
    const id = midAt(doc, e.clientX, e.clientY, pattern());
    if (!id) {
      if (pending || shown) hide();
      return;
    }
    if (id === pending || id === shown) return;
    hide();
    pending = id;
    timer = win.setTimeout(() => void show(id, e.clientX, e.clientY), DWELL_MS);
  };

  const onContext = (e: MouseEvent) => {
    hide();
    opts.context(midAt(doc, e.clientX, e.clientY, pattern()));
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

/** installMidHover wired to the background through chrome.runtime messages. */
export function installMidHoverViaRuntime(doc: Document, pattern?: () => string | undefined): () => void {
  return installMidHover(doc, {
    pattern,
    lookup: (ids) => chrome.runtime.sendMessage({ type: 'mid-summary', ids }).then((r: unknown) => (r ?? {}) as Record<string, Summary>),
    context: (id) => void chrome.runtime.sendMessage({ type: 'mid-context', id }).catch(() => undefined),
  });
}

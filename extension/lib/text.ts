// Text helpers shared by the parsers. Everything the parsers compare goes
// through normalize() so that whitespace, non-breaking spaces, curly quotes
// and case changes in Manuscript Central's HTML don't break matching.

export function normalize(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .normalize('NFKC')
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Elements whose boundaries separate words. textContent runs adjacent cells
// together ("CACM-26-03-9002.R2Title"), which breaks ID and label matching.
const BREAKS = new Set([
  'ADDRESS', 'BLOCKQUOTE', 'BR', 'BUTTON', 'CAPTION', 'DD', 'DIV', 'DL', 'DT', 'FIELDSET', 'FORM', 'H1', 'H2', 'H3', 'H4',
  'H5', 'H6', 'HR', 'LI', 'OL', 'OPTION', 'P', 'PRE', 'SECTION', 'SELECT', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD',
  'TR', 'UL', 'ASIDE', 'NAV', 'HEADER', 'FOOTER', 'MAIN', 'ARTICLE', 'IMG', 'INPUT', 'TEXTAREA',
]);

/** Normalized text of an element and its descendants, with a space at block and cell boundaries. */
export function textOf(el: Element | null | undefined): string {
  if (!el) return '';
  const parts: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      parts.push(n.textContent ?? '');
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = (n as Element).tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
    const brk = BREAKS.has(tag);
    if (brk) parts.push(' ');
    n.childNodes.forEach(walk);
    if (brk) parts.push(' ');
  };
  walk(el);
  return normalize(parts.join(''));
}

/** Text that belongs to the element itself, excluding child elements. */
export function ownText(el: Element): string {
  let s = '';
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) s += n.textContent ?? '';
  });
  return normalize(s);
}

/** Label text with trailing colons, asterisks and case removed. */
export function labelKey(s: string): string {
  return normalize(s).replace(/[*:]+$/g, '').replace(/^[*]+/, '').trim().toLowerCase();
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + '…';
}

/** FNV-1a 32-bit hash, returned as 8 hex digits. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * A table row that only wraps a nested layout table, as opposed to a data
 * row whose cells happen to hold small tables (MC puts each Status bullet,
 * "Make Immediate Decision", in a table of its own).
 */
export function isLayoutRow(tr: Element): boolean {
  const nested = Array.from(tr.querySelectorAll('table'));
  if (!nested.length) return false;
  // MC's bullet tables are one row each; a nested table of several rows is
  // the real data, and this row only frames it.
  if (nested.some((t) => t.querySelectorAll('tr').length > 1)) return true;
  const outer = nested.filter((t) => !nested.some((o) => o !== t && o.contains(t)));
  const total = textOf(tr).length;
  const inner = outer.reduce((n, t) => n + textOf(t).length, 0);
  return total === 0 || inner >= total * 0.6;
}

/**
 * A cell's text as lines: a break at each <br> and block, and "• " before
 * each of MC's bullet items (a one-row table whose first cell is an image).
 * "AE: Not Assigned<br>CC: …" becomes two lines.
 */
export function cellLines(el: Element): string[] {
  const lines: string[] = [];
  let cur = '';
  const flush = () => {
    const t = normalize(cur);
    if (t) lines.push(t);
    cur = '';
  };
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      cur += n.textContent ?? '';
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName)) return;
    if (e.tagName === 'BR') return flush();
    if (e.tagName === 'TABLE' && e.querySelector('img')) {
      flush();
      const t = normalize(e.textContent);
      if (t) lines.push(`• ${t}`);
      return;
    }
    const block = BREAKS.has(e.tagName) && e.tagName !== 'TD' && e.tagName !== 'TH';
    if (block) flush();
    e.childNodes.forEach(walk);
    if (block) flush();
  };
  walk(el);
  flush();
  return lines;
}

/**
 * Text folded for comparing names and searching: accents dropped, lower
 * case. Keeps the length of plain text, so a match can be marked in the
 * original (the matrix search does).
 */
export function fold(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** A name folded for comparing: fold() with runs of spaces made one, trimmed. */
export function foldName(s: string): string {
  return fold(s).replace(/\s+/g, ' ').trim();
}

/** MC's date format, "09-Sep-2026". */
export const MC_DATE = /\b\d{1,2}-[A-Z][a-z]{2}-\d{4}\b/;

/**
 * The status in a manuscript list's Status cell. On queue lists MC puts the
 * editors ("AE: …", "CC: …") and the next tasks ("• Assign AE (Due …)") in
 * that cell, with no status at all; only lines that are neither are kept.
 * Undefined when nothing is left (the list heading is then the status).
 */
export function listStatus(cell?: string): string | undefined {
  if (!cell) return undefined;
  const kept = cell
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^(AE|CC|EIC|ADM|SE|ME|REV):?\s/.test(l) && !/^[•·▪◦*-]/.test(l) && !/\(Due \d/.test(l));
  return kept.join(' ').trim() || undefined;
}

/**
 * Authors as MC lists them, without the e-mail addresses some MC fields put
 * after a name ("Example, Pat E-Mail: pat@example.org").
 */
export function cleanAuthors(authors?: string): string | undefined {
  if (!authors) return undefined;
  const out = authors
    .replace(/\s*\bE-?mail\s*:?\s*[^\s,;]+@[^\s,;]+/gi, '')
    // An address in brackets goes with its brackets; names never hold < or >.
    .replace(/[<>]/g, ' ')
    .replace(/\s*\(\s*[^\s,;()]+@[^\s,;()]+\.[a-z]{2,}\s*\)/gi, '')
    .replace(/\s*[^\s,;()]+@[^\s,;()]+\.[a-z]{2,}/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out || undefined;
}

/** One line: undefined for a value with a line break (a parse error in a one-line field). */
export function oneLine(v?: string): string | undefined {
  return v && !/[\r\n]/.test(v) ? v : undefined;
}

/** The e-mail addresses in an MC author field, "; "-separated, without repeats. */
export function authorEmails(authors?: string): string | undefined {
  const found = authors?.match(/[^\s,;:()<>]+@[^\s,;:()<>]+\.[a-z]{2,}/gi) ?? [];
  const unique = [...new Set(found.map((e) => e.replace(/[.]+$/, '')))];
  return unique.length ? unique.join('; ') : undefined;
}

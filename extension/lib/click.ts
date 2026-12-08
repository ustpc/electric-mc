// Click an element of MC's page as the page itself would. See
// entrypoints/page-click.content.ts for why this can't be el.click().

export const CLICK_ATTR = 'data-emc-click';
export const CLICK_EVENT = 'electric-mc:click';

export function pageClick(el: HTMLElement): void {
  const token = Math.random().toString(36).slice(2);
  el.setAttribute(CLICK_ATTR, token);
  // Dispatch is synchronous: when it returns, the page world has clicked
  // and removed the mark. A mark still there means no page-world script
  // (tests, or a page it didn't load on), so click from here.
  el.ownerDocument.dispatchEvent(new CustomEvent(CLICK_EVENT, { detail: token }));
  if (el.getAttribute(CLICK_ATTR) === token) {
    el.removeAttribute(CLICK_ATTR);
    el.click();
  }
}

// Where a link of MC's would go, without going there. MC's "View Submission"
// links have an empty href and get their URL from an onclick that runs in
// the page's world; the page-world script clicks the link with navigation
// held back (and window.open caught) and puts the URL it saw in RESOLVED_ATTR.
export const RESOLVE_ATTR = 'data-emc-resolve';
export const RESOLVED_ATTR = 'data-emc-resolved';
export const RESOLVE_EVENT = 'electric-mc:resolve';

/** A real URL in an href or a quoted string in an onclick, made absolute. */
export function staticHref(el: Element, base: string): string | null {
  const href = el.getAttribute('href') ?? '';
  if (href && href !== '#' && !/^javascript:/i.test(href) && !/^\s*$/.test(href)) {
    try {
      const u = new URL(href, base);
      if (u.href !== new URL(base).href) return u.href;
    } catch {
      /* not a URL */
    }
  }
  const code = `${el.getAttribute('onclick') ?? ''} ${/^javascript:/i.test(href) ? href : ''}`;
  const m = code.match(/['"]([^'"]*(?:DOWNLOAD=|\.pdf\b)[^'"]*)['"]/i);
  if (m) {
    try {
      return new URL(m[1]!.replace(/&amp;/g, '&'), base).href;
    } catch {
      /* not a URL */
    }
  }
  return null;
}

/** The URL `el` would open: from its markup, else by asking the page world to click it quietly. */
export function resolveHref(el: HTMLElement): string | null {
  const doc = el.ownerDocument;
  const base = doc.location?.href ?? 'https://mc.manuscriptcentral.com/';
  const found = staticHref(el, base);
  if (found) return found;
  // Only links that open another window: a click there can't move this page.
  const target = el.getAttribute('target') ?? '';
  if (!target || /^_(self|top|parent)$/i.test(target)) return null;
  const token = Math.random().toString(36).slice(2);
  el.setAttribute(RESOLVE_ATTR, token);
  el.removeAttribute(RESOLVED_ATTR);
  doc.dispatchEvent(new CustomEvent(RESOLVE_EVENT, { detail: token }));
  el.removeAttribute(RESOLVE_ATTR);
  const url = el.getAttribute(RESOLVED_ATTR);
  el.removeAttribute(RESOLVED_ATTR);
  return url || null;
}

// Text buttons (issue #2). MC draws its buttons as GIF images with the
// words baked in (/images/en_US/buttons/save.gif and so on), so they don't
// grow with E-MC's text size and can't be restyled. For each button image
// we know, E-MC adds a real text button beside it, labelled from the
// image's name, and hides the image. Every text button has the same font
// and size on every page (a little over E-MC's text size, whatever font
// the cell around it has); Commit Decision is bold in the E-MC color.
//
// The image stays in the page, hidden, inside MC's own link, and a click
// on the text button is passed on to it, so MC sees the click it expects.
// Images we don't know (create_draft_email_done, ...) are left alone, and
// an image whose src changes to one we don't know gets its picture back.
// One attribute on <html> switches the setting, so turning it off shows
// MC's images again at once.

import { pageClick } from './click';
import { EMC_COLOR } from './ui';

const MARK = 'data-emc-textbtn';
/** MC's own words beside a checkbox that got a text button, hidden with it. */
const TEXT_MARK = 'data-emc-textbtn-text';
const ON = 'data-emc-textbtn-on';
const STYLE_ID = 'emc-textbtn-style';
const KIND = 'textbtn';
const SIZE_VAR = '--emc-textbtn-size';
/** MC's own text size, in px. */
const MC_FONT_PX = 11;

/**
 * Every MC control E-MC replaces with a text button, in one table.
 *  - image:    an MC button picture, /images/en_US/buttons/<match>.gif
 *  - checkbox: a checkbox followed by these words (its label)
 *  - link:     a link with a small icon and these words ("Save and Send")
 * `primary` buttons are bold. `label` is what the text button says.
 */
export interface TextButtonSpec {
  kind: 'image' | 'checkbox' | 'link';
  /** Image name for `image`; the control's words, lower case, for the others. */
  match: string;
  label: string;
  primary?: boolean;
}

export const TEXT_BUTTONS: readonly TextButtonSpec[] = [
  { kind: 'image', match: 'add_a_note', label: 'Add a Note' },
  { kind: 'image', match: 'assign', label: 'Assign' },
  { kind: 'image', match: 'attach', label: 'Attach' },
  { kind: 'image', match: 'cancel', label: 'Cancel' },
  { kind: 'image', match: 'clear', label: 'Clear' },
  { kind: 'image', match: 'close_message', label: 'Close' },
  { kind: 'image', match: 'close_window', label: 'Close Window' },
  { kind: 'image', match: 'commit_decision', label: 'Commit Decision', primary: true },
  { kind: 'image', match: 'create_add', label: 'Create and Add', primary: true },
  { kind: 'image', match: 'create_draft_email', label: 'Create Draft E-Mail' },
  { kind: 'image', match: 'edit', label: 'Edit' },
  { kind: 'image', match: 'export_to_csv', label: 'Export to CSV' },
  { kind: 'image', match: 'finish', label: 'Finish' },
  { kind: 'image', match: 'go_to_merge', label: 'Go to Merge' },
  { kind: 'image', match: 'modify_search', label: 'Modify Search' },
  { kind: 'image', match: 'new_search', label: 'New Search' },
  { kind: 'image', match: 'next', label: 'Next' },
  { kind: 'image', match: 'pick', label: 'Pick' },
  { kind: 'image', match: 'previous', label: 'Previous' },
  { kind: 'image', match: 'print', label: 'Print' },
  { kind: 'image', match: 'save', label: 'Save' },
  { kind: 'image', match: 'search', label: 'Search' },
  { kind: 'image', match: 'special_characters', label: 'Special Characters' },
  { kind: 'image', match: 'submit', label: 'Submit' },
  { kind: 'checkbox', match: 'invite all', label: 'Invite All' },
  { kind: 'link', match: 'save and send', label: 'Save and Send', primary: true },
  { kind: 'link', match: 'cancel and close window', label: 'Cancel and Close Window' },
];

const spec = (kind: TextButtonSpec['kind'], match: string) => TEXT_BUTTONS.find((b) => b.kind === kind && b.match === match);

const CSS = `
html[${ON}] img[${MARK}], html[${ON}] input[${MARK}], html[${ON}] a[${MARK}], html[${ON}] [${TEXT_MARK}] { display: none !important; }
html:not([${ON}]) [data-electric-mc="${KIND}"] { display: none !important; }
[data-electric-mc="${KIND}"] {
  display: inline-block; box-sizing: border-box; margin: 2px; padding: 0.25em 0.8em;
  font-family: Verdana, Arial, Helvetica, sans-serif; font-size: var(${SIZE_VAR}, 13px); font-weight: 400;
  font-style: normal; line-height: 1.3; white-space: nowrap; cursor: pointer;
  color: #fff; background: ${EMC_COLOR}; border: 1px solid ${EMC_COLOR}; border-radius: 0.35em;
  text-decoration: none !important; user-select: none; vertical-align: middle;
}
[data-electric-mc="${KIND}"]:hover { background: #92400e; border-color: #92400e; }
[data-electric-mc="${KIND}"]:focus-visible { outline: 2px solid #1f2937; outline-offset: 2px; }
[data-electric-mc="${KIND}"][data-primary] {
  font-weight: 700;
  color: #fff; background: ${EMC_COLOR}; border-color: ${EMC_COLOR};
}
[data-electric-mc="${KIND}"][data-primary]:hover { background: #92400e; border-color: #92400e; }
`;

const SELECTOR = 'img[src*="/images/en_US/buttons/"]';

/** The button name from an MC button image src, or null. */
export function buttonName(src: string | null): string | null {
  const m = /\/images\/en_US\/buttons\/([A-Za-z0-9_-]+)\.gif(?:[?#]|$)/.exec(src ?? '');
  return m?.[1] ? m[1].toLowerCase() : null;
}

const observers = new WeakMap<Document, MutationObserver>();

function buttonFor(img: HTMLImageElement): HTMLElement | null {
  const next = img.nextElementSibling;
  return next instanceof HTMLElement && next.getAttribute('data-electric-mc') === KIND ? next : null;
}

function unmark(img: HTMLImageElement): void {
  img.removeAttribute(MARK);
  buttonFor(img)?.remove();
}

/** Give one image its text button, or take it away. Returns true when it has one. */
function sync(img: HTMLImageElement): boolean {
  const name = buttonName(img.getAttribute('src'));
  const b = name ? spec('image', name) : undefined;
  const label = b?.label;
  if (!name || !label || img.closest('[data-electric-mc]')) {
    if (img.hasAttribute(MARK)) unmark(img);
    return false;
  }
  let btn = buttonFor(img);
  if (img.getAttribute(MARK) === name && btn) return true;
  btn?.remove();
  const doc = img.ownerDocument;
  btn = doc.createElement('span');
  btn.setAttribute('data-electric-mc', KIND);
  btn.setAttribute('role', 'button');
  btn.textContent = label;
  if (b?.primary) btn.setAttribute('data-primary', '');
  // Every click goes to the image itself, from the page's own world, so
  // MC's handlers run whether they sit on the image (Create Draft E-Mail)
  // or on the link around it (javascript: links). Inside a link, the link
  // is what the keyboard reaches; elsewhere the text button takes focus.
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    pageClick(img);
  });
  if (!img.closest('a, button')) {
    btn.tabIndex = 0;
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pageClick(img);
      }
    });
  }
  img.setAttribute(MARK, name);
  img.after(btn);
  return true;
}

/** The text buttons' size in px for E-MC's text size setting (0: MC's own 11px). */
export function buttonFontPx(fontSize: number): number {
  return Math.max(12, Math.round((fontSize > 0 ? fontSize : MC_FONT_PX) * 1.15));
}

export function textButtons(doc: Document, on: boolean, fontSize = 0): { buttons: number } {
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.setAttribute('data-electric-mc', 'textbtn-style');
    style.textContent = CSS;
    (doc.head ?? doc.documentElement).appendChild(style);
  }
  const html = doc.documentElement;
  if (!on) {
    html.removeAttribute(ON);
    html.style.removeProperty(SIZE_VAR);
    observers.get(doc)?.disconnect();
    observers.delete(doc);
    for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>(`img[${MARK}]`))) unmark(img);
    for (const box of Array.from(doc.querySelectorAll<HTMLInputElement>(`input[${MARK}]`))) unmarkBox(box);
    for (const a of Array.from(doc.querySelectorAll<HTMLElement>(`a[${MARK}]`))) unmarkLink(a);
    return { buttons: 0 };
  }
  let buttons = 0;
  for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>(SELECTOR))) if (sync(img)) buttons++;
  buttons += checkboxButtons(doc);
  buttons += linkButtons(doc);
  // Images that change their picture (Create Draft E-Mail turns into its
  // "done" image) between runs.
  if (!observers.has(doc) && typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver((records) => {
      for (const r of records) if (r.target instanceof HTMLImageElement && r.target.hasAttribute(MARK)) sync(r.target);
    });
    obs.observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['src'] });
    observers.set(doc, obs);
  }
  html.style.setProperty(SIZE_VAR, `${buttonFontPx(fontSize)}px`);
  html.setAttribute(ON, '');
  return { buttons };
}

// Checkboxes MC labels with plain words and uses as a button: "Invite All"
// beside Save on the reviewer invitation list (0.0.134). The checkbox and
// its words are hidden and a text button shows its state ("☑ Invite All");
// a press is passed on to the checkbox, so MC's own handler runs.

const words = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** The element or text node holding a checkbox's words: its <label>, or the text right after it. */
function labelOf(box: HTMLInputElement): { node: Node; text: string } | null {
  const wrap = box.closest('label');
  if (wrap?.control === box) return { node: wrap, text: words(wrap.textContent) };
  if (box.id) {
    const forLabel = Array.from(box.ownerDocument.querySelectorAll<HTMLLabelElement>('label[for]')).find((l) => l.htmlFor === box.id);
    if (forLabel) return { node: forLabel, text: words(forLabel.textContent) };
  }
  let n = box.nextSibling;
  while (n && n.nodeType === Node.TEXT_NODE && !words(n.textContent)) n = n.nextSibling;
  if (n instanceof HTMLElement && n.getAttribute('data-electric-mc') === KIND) n = n.nextSibling;
  if (n instanceof HTMLElement && n.hasAttribute(TEXT_MARK)) return { node: n, text: words(n.textContent) };
  if (n instanceof HTMLElement && n.querySelector('label, input')) return null;
  if (n && (n.nodeType === Node.TEXT_NODE || (n instanceof HTMLElement && /^(SPAN|FONT|B)$/.test(n.tagName) && !n.querySelector('input, img, a'))))
    return { node: n, text: words(n.textContent) };
  return null;
}

/**
 * The words after a checkbox when they are not right beside it: in the
 * next table cell, or wrapped in other markup (MC's "Invite All", 0.0.137).
 * The first words after the box in its table row decide, and only when no
 * other checkbox comes between.
 */
function labelNear(box: HTMLInputElement): { node: Node; text: string } | null {
  const scope = box.closest('tr') ?? box.parentElement?.parentElement ?? box.parentElement;
  if (!scope) return null;
  const doc = box.ownerDocument;
  const boxes = Array.from(scope.querySelectorAll('input[type=checkbox]')).filter((b) => b !== box && box.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const walker = doc.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!(box.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    if (t.parentElement?.closest('[data-electric-mc], script, style')) continue;
    const text = words(t.textContent);
    if (!text) continue;
    const label = t.parentElement?.closest('label');
    if (label?.control && label.control !== box) return null;
    if (boxes.some((b) => b.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) return null;
    const marked = t.parentElement?.hasAttribute(TEXT_MARK) ? t.parentElement : null;
    return { node: marked ?? t, text };
  }
  return null;
}

function boxButtonFor(box: HTMLInputElement): HTMLElement | null {
  const next = box.nextElementSibling;
  return next instanceof HTMLElement && next.getAttribute('data-electric-mc') === KIND ? next : null;
}

const boxLabel = (box: HTMLInputElement, label: string) => `${box.checked ? '☑' : '☐'} ${label}`;

function unmarkBox(box: HTMLInputElement): void {
  box.removeAttribute(MARK);
  boxButtonFor(box)?.remove();
  for (const t of Array.from(box.ownerDocument.querySelectorAll<HTMLElement>(`[${TEXT_MARK}]`))) {
    if (t.tagName === 'SPAN' && t.getAttribute(TEXT_MARK) === 'wrap') t.replaceWith(...Array.from(t.childNodes));
    else t.removeAttribute(TEXT_MARK);
  }
}

/** Give each known checkbox its text button. Returns how many have one. */
function checkboxButtons(doc: Document): number {
  let n = 0;
  for (const box of Array.from(doc.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))) {
    if (box.closest('[data-electric-mc]')) continue;
    let found = labelOf(box);
    if (!found || !spec('checkbox', found.text)) found = labelNear(box);
    const b = found ? spec('checkbox', found.text) : undefined;
    const label = b?.label;
    if (!found || !label) continue;
    let btn = boxButtonFor(box);
    if (!btn) {
      btn = doc.createElement('span');
      btn.setAttribute('data-electric-mc', KIND);
      btn.setAttribute('role', 'checkbox');
      btn.tabIndex = 0;
      const press = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        pageClick(box);
        // MC's handler has run (or runs at once in the page): show the new state.
        doc.defaultView?.setTimeout(() => refresh(), 0);
      };
      const refresh = () => {
        btn!.textContent = boxLabel(box, label);
        btn!.setAttribute('aria-checked', String(box.checked));
      };
      btn.addEventListener('click', press);
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') press(e);
      });
      box.addEventListener('change', refresh);
      box.after(btn);
    }
    if (b?.primary) btn.setAttribute('data-primary', '');
    btn.textContent = boxLabel(box, label);
    btn.setAttribute('aria-checked', String(box.checked));
    box.setAttribute(MARK, 'checkbox');
    // Hide MC's words: a <label> around the box would hide the box's button too, so only its text.
    if (found.node instanceof HTMLElement && !found.node.contains(box)) {
      if (!found.node.hasAttribute(TEXT_MARK)) found.node.setAttribute(TEXT_MARK, '');
    }
    else if (found.node.nodeType === Node.TEXT_NODE) {
      const span = doc.createElement('span');
      span.setAttribute(TEXT_MARK, 'wrap');
      found.node.parentNode!.insertBefore(span, found.node);
      span.appendChild(found.node);
    } else if (found.node instanceof HTMLElement) {
      for (const t of Array.from(found.node.childNodes)) {
        if (t.nodeType !== Node.TEXT_NODE || !words(t.textContent)) continue;
        const span = doc.createElement('span');
        span.setAttribute(TEXT_MARK, 'wrap');
        t.parentNode!.insertBefore(span, t);
        span.appendChild(t);
      }
    }
    n++;
  }
  return n;
}

// Links MC draws as a small icon and words ("✓ Save and Send", "☒ Cancel
// and Close Window" at the foot of its e-mail pages, 0.0.136). The link
// (and an icon in a link of its own just before it) is hidden, and a text
// button after it passes a press on to the link.

/** The icon link just before `a`, when MC puts the icon in a link of its own. */
function iconBefore(a: HTMLElement): HTMLElement | null {
  let p = a.previousSibling;
  while (p && p.nodeType === Node.TEXT_NODE && !words(p.textContent)) p = p.previousSibling;
  return p instanceof HTMLAnchorElement && !words(p.textContent) && p.querySelector('img') ? p : null;
}

function unmarkLink(a: HTMLElement): void {
  a.removeAttribute(MARK);
  const next = a.nextElementSibling;
  if (next instanceof HTMLElement && next.getAttribute('data-electric-mc') === KIND) next.remove();
  iconBefore(a)?.removeAttribute(MARK);
}

/** Give each known icon-and-words link its text button. Returns how many have one. */
function linkButtons(doc: Document): number {
  let n = 0;
  for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a'))) {
    if (a.closest('[data-electric-mc]')) continue;
    const b = spec('link', words(a.textContent));
    if (!b) {
      // MC changed the words of a link that had a button: take it away.
      if (a.hasAttribute(MARK)) unmarkLink(a);
      continue;
    }
    let btn = a.nextElementSibling instanceof HTMLElement && a.nextElementSibling.getAttribute('data-electric-mc') === KIND ? a.nextElementSibling : null;
    if (!btn) {
      btn = doc.createElement('span');
      btn.setAttribute('data-electric-mc', KIND);
      btn.setAttribute('role', 'button');
      btn.tabIndex = 0;
      const press = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        pageClick(a);
      };
      btn.addEventListener('click', press);
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') press(e);
      });
      a.after(btn);
    }
    // Refreshed on every scan, so a reused button follows the link's current words.
    if (btn.textContent !== b.label) btn.textContent = b.label;
    btn.toggleAttribute('data-primary', !!b.primary);
    a.setAttribute(MARK, 'link');
    iconBefore(a)?.setAttribute(MARK, 'icon');
    n++;
  }
  return n;
}

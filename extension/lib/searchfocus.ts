// Pressing MC's "+ Search" toggle opens its search bar. The text box then
// gets the keyboard focus, so a manuscript ID can be typed or pasted at once
// (0.0.131). Only a real press counts: the keepalive's synthetic presses
// (isTrusted false) leave the focus where it is, and a press that closes an
// open bar does nothing.

import { findSearchToggle } from './keepalive';
import { findSearchForm } from './search';

export const WAIT_MS = 2000;
const STEP_MS = 50;

/** Whether an element is drawn (MC hides the closed bar with display:none). */
export function drawn(el: HTMLElement): boolean {
  return el.getClientRects().length > 0;
}

/**
 * After a press on the "+ Search" toggle, focus MC's search box once it shows.
 * Returns whether the press was one to follow (a real press that opens the bar).
 */
export function focusAfterToggle(doc: Document, e: MouseEvent, shown: (el: HTMLElement) => boolean = drawn): boolean {
  if (!e.isTrusted) return false;
  const toggle = findSearchToggle(doc);
  const target = e.target as Node | null;
  if (!toggle || !target || !toggle.contains(target)) return false;
  const form = findSearchForm(doc);
  if (!form || shown(form.input)) return false; // no bar, or this press closes it
  const view = doc.defaultView!;
  const start = Date.now();
  const tick = () => {
    const input = findSearchForm(doc)?.input;
    if (input && shown(input)) {
      input.focus();
      input.select();
      return;
    }
    if (Date.now() - start < WAIT_MS) view.setTimeout(tick, STEP_MS);
  };
  view.setTimeout(tick, 0);
  return true;
}

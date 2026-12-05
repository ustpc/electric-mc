// Clicks on MC's own links, run in the page's world. MC's links are mostly
// javascript: URLs, and Chrome blocks a javascript: URL that an extension's
// content script clicks (it runs under the extension's CSP, not the page's).
// The content script marks the element and asks this script to click it.
// It also restarts MC's logout countdown after a keepalive (lib/pagetimer.ts).

import { defineContentScript } from 'wxt/utils/define-content-script';
import { CLICK_ATTR, CLICK_EVENT, RESOLVE_ATTR, RESOLVE_EVENT, RESOLVED_ATTR } from '../lib/click';
import { RESTART_EVENT, RESTARTED_ATTR, watchLongTimers } from '../lib/pagetimer';

export default defineContentScript({
  matches: ['https://*.manuscriptcentral.com/*'],
  runAt: 'document_start',
  allFrames: false,
  world: 'MAIN',
  main() {
    // MC's logout countdown (lib/pagetimer.ts): noted as the page sets it,
    // started again when the content script says a keepalive got through.
    // Not in a popup MC opened: those are left as MC made them (0.0.104).
    if (!window.opener) {
      const timers = watchLongTimers(window);
      document.addEventListener(RESTART_EVENT, () => {
        document.documentElement.setAttribute(RESTARTED_ATTR, String(timers.restart()));
      });
    }
    document.addEventListener(CLICK_EVENT, (e) => {
      const token = (e as CustomEvent<string>).detail;
      const el = document.querySelector<HTMLElement>(`[${CLICK_ATTR}="${CSS.escape(String(token))}"]`);
      if (!el) return;
      el.removeAttribute(CLICK_ATTR);
      el.click();
    });
    // Where a link would go (lib/click.ts resolveHref): click it with
    // navigation held back and window.open caught, and report the URL.
    document.addEventListener(RESOLVE_EVENT, (e) => {
      const token = (e as CustomEvent<string>).detail;
      const el = document.querySelector<HTMLAnchorElement>(`[${RESOLVE_ATTR}="${CSS.escape(String(token))}"]`);
      if (!el) return;
      let opened = '';
      const open = window.open;
      const fake = { focus() {}, close() {}, blur() {}, closed: false } as unknown as Window;
      window.open = ((url?: string | URL) => {
        if (url && !opened) opened = String(url);
        return fake;
      }) as typeof window.open;
      const hold = (ev: Event) => ev.preventDefault();
      el.addEventListener('click', hold);
      try {
        el.click();
      } catch {
        /* MC's handler threw; whatever it set is still read below */
      } finally {
        el.removeEventListener('click', hold);
        window.open = open;
      }
      let url = opened || el.getAttribute('href') || '';
      try {
        url = url ? new URL(url, location.href).href : '';
      } catch {
        url = '';
      }
      if (url && url !== location.href && !/^javascript:/i.test(url)) el.setAttribute(RESOLVED_ATTR, url);
    });
  },
});

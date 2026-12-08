// @vitest-environment jsdom
// "+ Search" focuses MC's search box. Synthetic markup only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusAfterToggle } from '../lib/searchfocus';

const PAGE = `<div class="breadcrumb"><a href="#">Co-Chair Dashboard</a>
  <a href="#" id="toggle"><i class="icon-plus"></i> Search</a></div>
  <div id="bar" style="display:none"><input type="text" id="q" value="old"><button id="go">Search</button></div>`;

const press = (el: Element, trusted = true) => ({ isTrusted: trusted, target: el }) as unknown as MouseEvent;
// jsdom draws nothing, so "shown" reads the bar's display style.
const shown = (el: HTMLElement) => (el.closest('#bar') as HTMLElement).style.display !== 'none';

describe('focus on "+ Search"', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = PAGE;
  });
  afterEach(() => vi.useRealTimers());

  it('focuses and selects the box once MC shows the bar', () => {
    const icon = document.querySelector('#toggle i')!;
    expect(focusAfterToggle(document, press(icon), shown)).toBe(true);
    vi.advanceTimersByTime(200);
    expect(document.activeElement?.id).not.toBe('q');
    document.getElementById('bar')!.style.display = '';
    vi.advanceTimersByTime(100);
    const q = document.getElementById('q') as HTMLInputElement;
    expect(document.activeElement).toBe(q);
    expect(q.selectionStart).toBe(0);
    expect(q.selectionEnd).toBe(3);
  });

  it('ignores the keepalive’s synthetic presses', () => {
    expect(focusAfterToggle(document, press(document.getElementById('toggle')!, false), shown)).toBe(false);
  });

  it('does nothing when the press closes an open bar', () => {
    document.getElementById('bar')!.style.display = '';
    expect(focusAfterToggle(document, press(document.getElementById('toggle')!), shown)).toBe(false);
  });

  it('ignores other presses and gives up if the bar never shows', () => {
    expect(focusAfterToggle(document, press(document.getElementById('go')!), shown)).toBe(false);
    expect(focusAfterToggle(document, press(document.getElementById('toggle')!), shown)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(document.activeElement?.id).not.toBe('q');
  });
});

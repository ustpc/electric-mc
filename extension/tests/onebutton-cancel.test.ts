// @vitest-environment jsdom
// Exercises the pending co-chair Submit through the real feature lifecycle.
// Each test starts on a synthetic MC recommendation form with a stored run.
// The feature receives a live context, while manuscript and role checks read
// the DOM again so an old parse result cannot authorize a changed page.
// Fake time separates scheduling from Stop, settings changes and submission.
// Click counts establish both cancellation and the unchanged successful path.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePage } from '../parsers';
import { clickBus, type ClickBus } from '../lib/clickbus';
import { featuresOff, type Feature, type PageContext } from '../lib/features/feature';
import { oneButtonReject } from '../lib/features/onebutton';
import { DEFAULT_SETTINGS } from '../lib/messages';
import { cancelRun, readRun, writeRun } from '../lib/onebutton';

const ID = 'XYZJ-26-09-9011';
let feature: Feature;
let bus: ClickBus;
let live: PageContext | null;
let submits: number;

beforeEach(() => {
  vi.useFakeTimers();
  submits = 0;
  document.body.innerHTML = `<input type="hidden" name="CURRENT_PAGE" value="ASSOCIATE_EDITOR_MANUSCRIPT_DETAILS">
    <table><tr><td>Manuscript ID:</td><td id="paper">${ID}</td></tr></table>
    <table><tr><td><b id="role">Co-Chair Recommends</b></td></tr>
    <tr><td><input type="radio" name="choice" id="reject"></td><td>Reject</td></tr>
    <tr><td><textarea name="T1_REVIEWER_COMMENTS_TO_AUTHOR"></textarea></td></tr>
    <tr><td><a href="#" id="submit">Submit</a></td></tr></table>`;
  document.getElementById('submit')!.addEventListener('click', (e) => { e.preventDefault(); submits++; });
  live = {
    doc: document, result: parsePage(document, location.href), reason: 'load',
    settings: { ...DEFAULT_SETTINGS, oneButtonReject: true },
    send: () => {}, letters: () => new Map(), get: () => Promise.resolve(undefined),
  };
  expect(live.result.pageType).toBe('manuscript');
  expect(live.result.manuscript?.id).toBe(ID);
  bus = clickBus(document);
  feature = oneButtonReject();
  feature.start!({ doc: document, clicks: bus, current: () => live });
  writeRun(document, { id: ID, step: 'cc-details', at: Date.now(), ae: 'Editor, Pat', choice: 'Reject', toAuthor: 'Synthetic comments.' });
  feature.onPage(live);
  if (document.readyState !== 'complete') window.dispatchEvent(new Event('load'));
  expect(readRun(document)?.step).toBe('cc-sent');
  expect(submits).toBe(0);
  vi.advanceTimersByTime(300);
});

afterEach(() => {
  cancelRun(document);
  bus.stop();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe('pending co-chair Submit', () => {
  it('submits once after the delay while the live run, manuscript and role still match', () => {
    vi.advanceTimersByTime(299);
    expect(submits).toBe(0);
    vi.advanceTimersByTime(1);
    expect(submits).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(submits).toBe(1);
  });

  it.each(['Stop', 'feature off', 'site off'])('%s cancels the timer and run, including after re-enabling', (action) => {
    const enabled = live!;
    if (action === 'Stop') document.querySelector<HTMLButtonElement>('[data-electric-mc="one-button-banner"] button')!.click();
    else if (action === 'feature off') {
      live = { ...enabled, settings: { ...enabled.settings, oneButtonReject: false }, reason: 'settings' };
      feature.onPage(live);
    } else {
      featuresOff([feature], document);
      live = null;
    }
    expect(readRun(document)).toBeNull();
    expect(document.querySelector('[data-electric-mc="one-button-banner"]')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    live = { ...enabled, reason: 'settings' };
    feature.onPage(live);
    vi.advanceTimersByTime(1000);
    expect(submits).toBe(0);
    expect(readRun(document)).toBeNull();
  });

  it.each(['feature', 'site'])('rechecks whether the %s is enabled even before lifecycle cleanup', (setting) => {
    live = setting === 'site' ? null : { ...live!, settings: { ...live!.settings, oneButtonReject: false } };
    vi.advanceTimersByTime(300);
    expect(submits).toBe(0);
    expect(readRun(document)).toBeNull();
  });

  it.each(['another manuscript', 'missing manuscript', 'another role', 'replaced Submit'])('stops on %s even while the context contains the old parse result', (change) => {
    if (change === 'another manuscript') document.getElementById('paper')!.textContent = 'XYZJ-26-09-9012';
    else if (change === 'missing manuscript') document.getElementById('paper')!.remove();
    else if (change === 'another role') document.getElementById('role')!.textContent = 'Associate Editor Recommends';
    else document.getElementById('submit')!.replaceWith(document.getElementById('submit')!.cloneNode(true));
    expect(live!.result.manuscript?.id).toBe(ID);
    vi.advanceTimersByTime(300);
    expect(submits).toBe(0);
    expect(readRun(document)).toBeNull();
    expect(document.querySelector('[data-electric-mc="one-button-banner"]')!.textContent).toContain('changed before Submit');
  });

  it('does not submit or erase a replacement run', () => {
    const replacement = { ...readRun(document)!, id: 'XYZJ-26-09-9012', step: 'assigned' as const };
    writeRun(document, replacement);
    vi.advanceTimersByTime(1000);
    expect(submits).toBe(0);
    expect(readRun(document)).toEqual(replacement);
  });

  it('does not submit an expired run', () => {
    vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
    vi.advanceTimersByTime(300);
    expect(submits).toBe(0);
    expect(readRun(document)).toBeNull();
  });
});

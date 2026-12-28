import { describe, expect, it, vi } from 'vitest';
import { manuscriptKey } from '../lib/seen';
import { COLUMNS, HEADERS, KEY_HEADER, SHEET_KEY, callScript, queueRows, rowFor, validWebAppUrl } from '../lib/sheetdb';
import type { ManuscriptRecord } from '../lib/db';

const ID = 'CACM-24-04-1000';
const rec: ManuscriptRecord = {
  site: 'cacm',
  baseId: ID,
  latestId: `${ID}.R2`,
  firstSeen: '2024-04-02T00:00:00.000Z',
  lastSeen: '2024-07-11T00:00:00.000Z',
  mtime: '2024-07-10T09:00:00.000Z',
  versions: {
    [ID]: { id: ID, title: 'This is a test!', submitted: '01-Apr-2024', ae: 'Ann Editor', fieldsSeenAt: {} },
    [`${ID}.R1`]: { id: `${ID}.R1`, status: 'Minor Revision', submitted: '01-Jun-2024', decided: '15-Jun-2024', wordCount: { words: 1500, withReferences: 1800, pages: 6, countedAt: 't', counter: '0.9.3' }, fieldsSeenAt: {} },
    [`${ID}.R2`]: {
      id: `${ID}.R2`, type: 'Opinion', authors: 'A. Author', abstract: 'An abstract.', keywords: 'one; two', status: 'Accept',
      submitted: '01-Jul-2024', decided: '10-Jul-2024', ae: 'Bob Editor', coChair: 'Cy Chair', reviewers: 3, fieldsSeenAt: {},
    },
  },
};

describe('manuscript database rows', () => {
  it('has unique headers with the key first, and marks the AI columns', () => {
    expect(new Set(HEADERS).size).toBe(HEADERS.length);
    expect(HEADERS[0]).toBe(KEY_HEADER);
    expect(COLUMNS.filter((c) => c.source === 'ai').map((c) => c.header)).toEqual(['Summary', 'Topics', 'Suggested section']);
  });

  it('builds a row from the database record and its last action, leaving out what is unknown', () => {
    const row = rowFor({ rec, lastAction: { at: '2024-07-09T12:00:00.000Z', label: `Recommendation sent: Accept (${ID}.R2)` } }, '0.9.6');
    expect(row).toEqual({
      [KEY_HEADER]: ID,
      'Latest version ID': `${ID}.R2`,
      'Revision count': '2',
      Journal: 'cacm',
      Title: 'This is a test!',
      'Manuscript type': 'Opinion',
      Authors: 'A. Author',
      Abstract: 'An abstract.',
      Keywords: 'one; two',
      Status: 'Accept',
      'Date first submitted': '01-Apr-2024',
      'Date latest version submitted': '01-Jul-2024',
      'Latest decision': 'Accept',
      'Date of latest decision': '10-Jul-2024',
      'Date accepted': '10-Jul-2024',
      'Handling AE': 'Bob Editor',
      'AEs by version': 'R0: Ann Editor; R2: Bob Editor',
      'Co-chair': 'Cy Chair',
      Reviewers: '3',
      'Word count': '1500',
      'Words incl. references': '1800',
      Pages: '6',
      'Last action': `Recommendation sent: Accept (${ID}.R2)`,
      'Last action date': '2024-07-09T12:00:00.000Z',
      'First seen by E-MC': '2024-04-02T00:00:00.000Z',
      'Last seen by E-MC': '2024-07-11T00:00:00.000Z',
      'Record modified': '2024-07-10T09:00:00.000Z',
      'Updated by': 'E-MC 0.9.6',
      _listOnly: '',
    });
    for (const h of Object.keys(row)) if (h !== '_listOnly') expect(HEADERS).toContain(h);
  });

  it('shows a real status, or the list heading when a queue list\'s Status cell held only editors and tasks', () => {
    const cell = 'AE: Not Assigned\nCC: Editor, Pat\n• Assign AE (Due 01-Dec-2026)7 days overdue\n• Make Immediate Decision';
    const v = { id: ID, status: cell, queue: 'Awaiting AE Assignment', fieldsSeenAt: {} };
    const r: ManuscriptRecord = { ...rec, latestId: ID, versions: { [ID]: v } };
    expect(rowFor({ rec: r }).Status).toBe('Awaiting AE Assignment');
    expect(rowFor({ rec: { ...r, versions: { [ID]: { ...v, status: `In Review\n${cell}` } } } }).Status).toBe('In Review');
    // No status and no list heading: nothing, never the multi-line cell.
    expect(rowFor({ rec: { ...r, versions: { [ID]: { ...v, queue: undefined } } } }).Status ?? '').toBe('');
    expect(rowFor({ rec: { ...r, versions: { [ID]: { ...v, authors: 'Example, Pat E-Mail: pat@example.org' } } } }).Authors).toBe('Example, Pat');
    expect(rowFor({ rec: { ...r, versions: { [ID]: { ...v, authors: 'Example, Pat E-Mail: pat@example.org' } } } })['Author e-mail']).toBe('pat@example.org');
  });

  it('keeps an earlier version\'s details out of the latest version\'s columns', () => {
    const next: ManuscriptRecord = { ...rec, latestId: `${ID}.R3`, versions: { ...rec.versions, [`${ID}.R3`]: { id: `${ID}.R3`, fieldsSeenAt: {} } } };
    const row = rowFor({ rec: next });
    for (const h of ['Manuscript type', 'Authors', 'Abstract', 'Keywords', 'Status', 'Date latest version submitted', 'Handling AE', 'Co-chair', 'Reviewers', 'Last action']) expect(row).not.toHaveProperty(h);
    // History columns still come from the earlier versions.
    expect(row).toMatchObject({ Title: 'This is a test!', 'Latest decision': 'Accept', 'Date first submitted': '01-Apr-2024', 'Word count': '1500', 'Revision count': '3' });
  });

  it('leaves the decision columns empty until a decision date is known', () => {
    const fresh: ManuscriptRecord = { site: '', baseId: 'X-1', latestId: 'X-1', firstSeen: 't', lastSeen: 't', versions: { 'X-1': { id: 'X-1', status: 'Accept', submitted: '02-Feb-2025', fieldsSeenAt: {} } } };
    const row = rowFor({ rec: fresh });
    expect(row).toMatchObject({ 'Date first submitted': '02-Feb-2025', 'Date latest version submitted': '02-Feb-2025', 'Revision count': '0' });
    for (const h of ['Journal', 'Latest decision', 'Date accepted', 'Updated by']) expect(row).not.toHaveProperty(h);
    // A record from before 0.9.7 has no mtime: its last sighting stands in.
    expect(row['Record modified']).toBe('t');
  });

  it('merges a newer row for the same manuscript over the queued one', () => {
    const q = queueRows({ A: { [KEY_HEADER]: 'A', Title: 'old', Status: 's' } }, [{ [KEY_HEADER]: 'A', Title: 'new' }, { [KEY_HEADER]: 'B' }, { Title: 'no key' }]);
    expect(q).toEqual({ A: { [KEY_HEADER]: 'A', Title: 'new', Status: 's' }, B: { [KEY_HEADER]: 'B' } });
  });

  it('drops obsolete revision details and ignores later arrivals from older revisions', () => {
    const first = { [KEY_HEADER]: 'A', 'Latest version ID': 'A', Authors: 'Author, Robin', Abstract: 'Synthetic text', Journal: 'test' };
    const second = { [KEY_HEADER]: 'A', Journal: 'test', 'Latest version ID': 'A.R1', Status: 'New' };
    expect(queueRows({ A: first }, [second, first])[manuscriptKey('test', 'A')]).toEqual({ ...second, Journal: 'test' });
  });

  it('accepts only Apps Script web app URLs', () => {
    expect(validWebAppUrl('https://script.google.com/macros/s/AKfy-cb_123/exec')).toBe(true);
    expect(validWebAppUrl(' https://script.google.com/a/macros/acm.org/s/AKfy123/exec ')).toBe(true);
    expect(validWebAppUrl('http://script.google.com/macros/s/AKfy123/exec')).toBe(false);
    expect(validWebAppUrl('https://evil.example/macros/s/AKfy123/exec')).toBe(false);
    expect(validWebAppUrl('not a url')).toBe(false);
  });

  it('posts the token, columns and rows as text, and reads the reply', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, added: 1, key: SHEET_KEY }) }));
    const r = await callScript({ webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 't' }, [{ [KEY_HEADER]: 'A' }], fetchFn);
    expect(r).toMatchObject({ ok: true, added: 1 });
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toMatchObject({ token: 't', key: SHEET_KEY, columns: HEADERS, rows: [{ [KEY_HEADER]: 'A' }] });
    expect(JSON.parse(init.body as string)).not.toHaveProperty('color');
    await callScript({ webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 't', color: '#1A73E8' }, [], fetchFn);
    expect(JSON.parse((fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).color).toBe('#1a73e8');
  });

  it('explains a sign-in page, a bad status and a reply that is not the script', async () => {
    const cfg = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 't' };
    const reply = (ok: boolean, status: number, body: string) => async () => ({ ok, status, text: async () => body });
    expect((await callScript(cfg, [], reply(true, 200, '<html>accounts.google.com</html>'))).error).toMatch(/sign in/);
    expect((await callScript(cfg, [], reply(false, 403, ''))).error).toBe('HTTP 403');
    expect((await callScript(cfg, [], reply(true, 200, '<html></html>'))).error).toMatch(/not the script/);
    expect((await callScript(cfg, [], reply(true, 200, '[1]'))).ok).toBe(false);
    // Which page came back, and whether Google refused the account.
    const page = (url: string, body: string) => async () => ({ ok: true, status: 200, url, text: async () => body });
    expect((await callScript(cfg, [], page('https://accounts.google.com/v3/signin', '<html></html>'))).error).toMatch(/sign in.*HTTP 200, a page from accounts\.google\.com/);
    expect((await callScript(cfg, [], page('https://docs.google.com/x', '<p>You need access</p>'))).error).toMatch(/may not use the script.*docs\.google\.com/);
    expect((await callScript(cfg, [], async () => ({ ok: false, status: 403, url: 'https://script.google.com/x', text: async () => 'not permitted' }))).error).toMatch(/^HTTP 403 from script\.google\.com: Google says/);
  });
});

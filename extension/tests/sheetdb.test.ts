import { describe, expect, it, vi } from 'vitest';
import { manuscriptKey } from '../lib/seen';
import { COLUMNS, HEADERS, KEY_HEADER, SHEET_KEY, callScript, queueRows, rowFor, validWebAppUrl } from '../lib/sheetdb';
import type { SeenManuscript } from '../lib/messages';

const seen: SeenManuscript = {
  baseId: 'CACM-24-04-1000',
  latestId: 'CACM-24-04-1000.R2',
  site: 'cacm',
  title: 'This is a test!',
  status: 'Accept',
  reviewers: 3,
  aeByVersion: { 'CACM-24-04-1000': 'Ann Editor', 'CACM-24-04-1000.R2': 'Bob Editor' },
  statusByVersion: { 'CACM-24-04-1000.R1': 'Minor Revision', 'CACM-24-04-1000.R2': 'Accept' },
  versionInfo: {
    'CACM-24-04-1000': { id: 'CACM-24-04-1000', submitted: '01-Apr-2024' },
    'CACM-24-04-1000.R1': { id: 'CACM-24-04-1000.R1', submitted: '01-Jun-2024', responded: '15-Jun-2024' },
    'CACM-24-04-1000.R2': { id: 'CACM-24-04-1000.R2', submitted: '01-Jul-2024', responded: '10-Jul-2024', coChair: 'Cy Chair' },
  },
  firstSeen: '2024-04-02T00:00:00.000Z',
  lastSeen: '2024-07-11T00:00:00.000Z',
  seenOn: ['manuscript'],
};

describe('manuscript database rows', () => {
  it('has unique headers with the key first, and marks the AI columns', () => {
    expect(new Set(HEADERS).size).toBe(HEADERS.length);
    expect(HEADERS[0]).toBe(KEY_HEADER);
    expect(COLUMNS.filter((c) => c.source === 'ai').map((c) => c.header)).toEqual(['Summary', 'Topics', 'Suggested section']);
  });

  it('builds a row from Seen and a details page, leaving out what is unknown', () => {
    const row = rowFor(seen, { id: 'CACM-24-04-1000.R2', type: 'Opinion', submitted: '01-Jul-2024', authors: 'A. Author', fields: { abstract: 'An abstract.', keywords: 'one; two', other: 'x' } }, '0.0.138');
    expect(row).toMatchObject({
      [KEY_HEADER]: 'CACM-24-04-1000',
      'Latest version ID': 'CACM-24-04-1000.R2',
      'Revision count': '2',
      Journal: 'cacm',
      'Manuscript type': 'Opinion',
      Abstract: 'An abstract.',
      Keywords: 'one; two',
      'Date first submitted': '01-Apr-2024',
      'Date latest version submitted': '01-Jul-2024',
      'Latest decision': 'Accept',
      'Date of latest decision': '10-Jul-2024',
      'Date accepted': '10-Jul-2024',
      'Handling AE': 'Bob Editor',
      'AEs by version': 'R0: Ann Editor; R2: Bob Editor',
      'Co-chair': 'Cy Chair',
      Reviewers: '3',
      'Updated by': 'E-MC 0.0.138',
    });
    for (const h of ['Summary', 'Topics', 'Suggested section', 'Word count', 'Queue']) expect(row).not.toHaveProperty(h);
    for (const h of Object.keys(row)) expect(HEADERS).toContain(h);
  });

  it('uses a details page of the original for the first submission date only', () => {
    const fresh: SeenManuscript = { baseId: 'X-1', latestId: 'X-1', site: null, firstSeen: 't', lastSeen: 't', seenOn: [] };
    const row = rowFor(fresh, { id: 'X-1', submitted: '02-Feb-2025', fields: {} });
    expect(row['Date first submitted']).toBe('02-Feb-2025');
    expect(row['Date latest version submitted']).toBe('02-Feb-2025');
    expect(row['Revision count']).toBe('0');
    expect(rowFor({ ...fresh, latestId: 'X-1.R1' }, { id: 'X-1', submitted: '02-Feb-2025', fields: {} })['Date latest version submitted']).toBeUndefined();
  });

  it('takes the whole abstract over the field excerpt, and ignores an earlier version\'s page', () => {
    const page = { type: 'Opinion', authors: 'A. Author', abstract: 'Whole abstract.', keywords: 'k', fields: { abstract: 'Excerpt' } };
    expect(rowFor(seen, { ...page, id: 'CACM-24-04-1000.R2' })).toMatchObject({ Abstract: 'Whole abstract.', Keywords: 'k' });
    const old = rowFor(seen, { ...page, id: 'CACM-24-04-1000.R1', submitted: '01-Jun-2024' });
    for (const h of ['Abstract', 'Keywords', 'Authors', 'Manuscript type']) expect(old).not.toHaveProperty(h);
    expect(old['Date latest version submitted']).toBe('01-Jul-2024');
  });

  it('reads the latest version\'s decision from its status when Seen has no per-version status', () => {
    const fresh: SeenManuscript = { ...seen, statusByVersion: undefined };
    expect(rowFor(fresh)).toMatchObject({ 'Latest decision': 'Accept', 'Date accepted': '10-Jul-2024' });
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
  });

  it('explains a sign-in page, a bad status and a reply that is not the script', async () => {
    const cfg = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 't' };
    const reply = (ok: boolean, status: number, body: string) => async () => ({ ok, status, text: async () => body });
    expect((await callScript(cfg, [], reply(true, 200, '<html>accounts.google.com</html>'))).error).toMatch(/sign in/);
    expect((await callScript(cfg, [], reply(false, 403, ''))).error).toBe('HTTP 403');
    expect((await callScript(cfg, [], reply(true, 200, '<html></html>'))).error).toMatch(/not the script/);
    expect((await callScript(cfg, [], reply(true, 200, '[1]'))).ok).toBe(false);
  });
});

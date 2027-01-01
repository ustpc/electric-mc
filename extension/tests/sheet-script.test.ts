// Exercise the bundled Apps Script against a small in-memory spreadsheet.
// The fake grid enforces row limits and keeps cell values across requests.
// It lets the normal doPost handler authenticate, update and grow the sheet.
// Each request uses invented manuscript data and a temporary script token.
// No credentials, Google service or live spreadsheet are needed to run it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { HEADERS, SHEET_KEY, rowFor } from '../lib/sheetdb';
import type { ManuscriptRecord } from '../lib/db';
import { expect, it } from 'vitest';

it('authenticates before locking, grows the grid, and only clears obsolete revision fields', () => {
  const header = ['Manuscript ID', 'Latest version ID', 'Authors', 'Custom', ...HEADERS.filter((h) => !['Manuscript ID', 'Latest version ID', 'Authors'].includes(h))];
  const cells = [header, ['A', 'A', 'Synthetic author', 'Keep me']];
  let maxRows = cells.length, locks = 0;
  const sheet = {
    getLastRow: () => cells.length,
    getLastColumn: () => header.length,
    getMaxRows: () => maxRows,
    insertRowsAfter: (last: number, count: number) => { expect(last).toBe(maxRows); maxRows += count; },
    getRange: (row: number, col: number, height = 1, width = 1) => {
      if (row + height - 1 > maxRows) throw new Error('Row outside the grid');
      const write = (s: string) => { (cells[row - 1] ??= [])[col - 1] = s; };
      return {
        getValues: () => Array.from({ length: height }, (_, i) => cells[row - 1 + i]!.slice(col - 1, col - 1 + width)),
        getValue: () => cells[row - 1]?.[col - 1],
        setNumberFormat: () => ({ setValue: write }),
        clearContent: () => write(''),
        setFontColor: () => undefined,
      };
    },
  };
  const services = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'synthetic-test-token', setProperty: () => undefined }) },
    LockService: { getScriptLock: () => { locks++; return { waitLock() {}, hasLock: () => true, releaseLock() {} }; } },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, getUrl: () => 'test' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ setMimeType: () => JSON.parse(text) }) },
  };
  const doPost = runInNewContext(readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8') + '\ndoPost', services) as
    (e: { postData: { contents: string } }) => { ok: boolean; added?: number; columns?: string[] };
  const post = (rows: Record<string, string>[], token = 'synthetic-test-token', key = 'Manuscript ID') =>
    doPost({ postData: { contents: JSON.stringify({ token, key, columns: ['Other label'], rows }) } });
  expect(post([], 'invalid').ok).toBe(false);
  expect(post([], 'synthetic-test-token', 'Custom').ok).toBe(false);
  expect(post([{ 'Manuscript ID': 'A', Custom: 'Manual annotation' }]).ok).toBe(false);
  expect(post([{ 'Manuscript ID': 'A', Summary: 'Reserved' }]).ok).toBe(false);
  expect(locks).toBe(0);
  expect(post([]).columns).toEqual(HEADERS);
  expect(header).not.toContain('Other label');
  expect(post([{ 'Manuscript ID': 'B', 'Latest version ID': 'B' }])).toMatchObject({ ok: true, added: 1 });
  expect(maxRows).toBe(3);
  expect(post([{ 'Manuscript ID': 'A', 'Latest version ID': 'A.R1' }]).ok).toBe(true);
  expect(post([{ 'Manuscript ID': 'A', 'Latest version ID': 'A', Authors: 'Earlier author' }]).ok).toBe(true);
  // A legacy row with no journal must not be claimed by the first journal to send that ID.
  expect(post([{ 'Manuscript ID': 'A', Journal: 'testj', Title: 'New' }])).toMatchObject({ added: 1 });
  expect(cells[1]!.slice(0, 4)).toEqual(['A', 'A.R1', '', 'Keep me']);
  expect(cells[1]![header.indexOf('Journal')]).toBeUndefined();
  expect(cells[3]![header.indexOf('Journal')]).toBe('testj');
});

it('writes a counted word count next to an ordinary row, and keeps the AI columns reserved', () => {
  const cells: string[][] = [];
  let maxRows = 1000;
  const colors = new Map<string, string | null>();
  const sheet = {
    getLastRow: () => cells.length,
    getLastColumn: () => Math.max(1, ...cells.map((r) => r.length)),
    getMaxRows: () => maxRows,
    insertRowsAfter: (_: number, count: number) => { maxRows += count; },
    getRange: (row: number, col: number, height = 1, width = 1) => {
      const write = (v: string) => { (cells[row - 1] ??= [])[col - 1] = v; };
      return {
        getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => cells[row - 1 + i]?.[col - 1 + j] ?? '')),
        setValues: (v: string[][]) => {
          v.forEach((r, i) => r.forEach((x, j) => { (cells[row - 1 + i] ??= [])[col - 1 + j] = x; }));
          return { setFontWeight: () => undefined };
        },
        getValue: () => cells[row - 1]?.[col - 1],
        setValue: write,
        setNumberFormat: () => ({ setValue: write }),
        clearContent: () => write(''),
        setFontColor: (c: string | null) => void colors.set(`${row},${col}`, c),
      };
    },
    insertColumnsAfter: () => {},
    getMaxColumns: () => 1000,
    setFrozenRows: () => {},
    setFrozenColumns: () => {},
  };
  const services = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'synthetic-test-token', setProperty: () => undefined }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, hasLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, getUrl: () => 'test' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ setMimeType: () => JSON.parse(text) }) },
  };
  const doPost = runInNewContext(readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8') + '\ndoPost', services) as
    (e: { postData: { contents: string } }) => { ok: boolean; added?: number; error?: string };
  // As callScript sends them: the list-only marks beside the rows.
  const post = (rows: Record<string, string>[], color?: string) =>
    doPost({ postData: { contents: JSON.stringify({
      token: 'synthetic-test-token', key: SHEET_KEY, columns: HEADERS, color,
      rows: rows.map(({ _listOnly: _, ...r }) => r),
      listOnly: rows.map((r) => (r._listOnly ? r._listOnly.split('|') : [])),
    }) } });
  const rec = (baseId: string, words?: number): ManuscriptRecord => ({
    site: 'testj', baseId, latestId: baseId, firstSeen: '2026-12-01T00:00:00Z', lastSeen: '2026-12-18T00:00:00Z',
    versions: { [baseId]: { id: baseId, title: 'This is a test!', fieldsSeenAt: {}, ...(words ? { wordCount: { words, withReferences: words + 300, pages: 5, countedAt: 't', counter: '0.9.6' } } : {}) } },
  });
  const counted = rowFor({ rec: rec('TEST-26-01-1001', 1234), lastAction: { at: '2026-12-18T00:00:00Z', label: 'PDF downloaded (TEST-26-01-1001)' } }, '0.9.6');
  const plain = rowFor({ rec: rec('TEST-26-01-1002') }, '0.9.6');
  expect(counted['Word count']).toBe('1234');
  const r = post([counted, plain]);
  expect(r.error ?? '').toBe('');
  expect(r).toMatchObject({ ok: true, key: SHEET_KEY, added: 2 });
  const header = cells[0]!;
  const col = (h: string) => header.indexOf(h);
  const row = (id: string) => cells.find((r) => r[col('Manuscript ID')] === id)!;
  expect(row('TEST-26-01-1001')[col('Word count')]).toBe('1234');
  expect(row('TEST-26-01-1001')[col('Words incl. references')]).toBe('1534');
  expect(row('TEST-26-01-1001')[col('Pages')]).toBe('5');
  expect(row('TEST-26-01-1001')[col('Last action')]).toBe('PDF downloaded (TEST-26-01-1001)');
  expect(row('TEST-26-01-1002')[col('Title')]).toBe('This is a test!');
  // The existing journal keeps its row, including a custom cell. Both rows
  // can then advance independently, even in a single mixed batch.
  const original = row('TEST-26-01-1001');
  original[header.length] = 'keep';
  header.push('Custom');
  const other = { 'Manuscript ID': 'TEST-26-01-1001', Journal: 'twoj', Title: 'Other' };
  expect(post([other, { ...other, Status: 'New' }, { ...counted, Title: 'Updated' }])).toMatchObject({ added: 1, updated: 2 });
  expect(original[col('Title')]).toBe('Updated');
  expect(original[col('Custom')]).toBe('keep');
  const second = cells.find((r) => r[col('Journal')] === 'twoj')!;
  expect(second[col('Status')]).toBe('New');
  expect(second[col('Word count')]).toBeUndefined();
  expect(post([{ ...other, Title: 'Changed' }])).toMatchObject({ added: 0, updated: 1 });
  expect(second[col('Title')]).toBe('Changed');
  expect(original[col('Title')]).toBe('Updated');
  expect(post([{ 'Manuscript ID': 'TEST-26-01-1003', Summary: 'Reserved' }]).ok).toBe(false);
  // A date known only from a manuscript list is written in E-MC brown, the rest in the sender's color.
  expect(post([{ 'Manuscript ID': 'TEST-26-01-1009', Journal: 'testj', Title: 'Listed', 'Date latest version submitted': '01-Dec-2026', _listOnly: 'Date latest version submitted' }], '#123456').ok).toBe(true);
  const listed = cells.findIndex((r) => r[col('Manuscript ID')] === 'TEST-26-01-1009') + 1;
  expect(colors.get(`${listed},${col('Date latest version submitted') + 1}`)).toBe('#b45309');
  expect(colors.get(`${listed},${col('Title') + 1}`)).toBe('#123456');

  // Two editors' browsers send the same manuscript: one row, updated, never
  // duplicated. An older record only fills empty cells; a newer one wins.
  const rows = () => cells.filter((r) => r[col('Manuscript ID')] === 'TEST-26-01-1004' && r[col('Journal')] === 'testj');
  const base = { 'Manuscript ID': 'TEST-26-01-1004', Journal: 'testj', 'Latest version ID': 'TEST-26-01-1004' };
  expect(post([{ ...base, Status: 'Under Review', 'Record modified': '2026-12-10T00:00:00Z', 'Updated by': 'E-MC A' }])).toMatchObject({ added: 1 });
  expect(post([{ ...base, Status: 'Awaiting Reviews', Title: 'Known to B only', 'Record modified': '2026-12-05T00:00:00Z', 'Updated by': 'E-MC B' }])).toMatchObject({ added: 0, updated: 1 });
  expect(rows()).toHaveLength(1);
  expect(rows()[0]![col('Status')]).toBe('Under Review');
  expect(rows()[0]![col('Title')]).toBe('Known to B only');
  expect(rows()[0]![col('Record modified')]).toBe('2026-12-10T00:00:00Z');
  expect(post([{ ...base, Status: 'Accept', 'Record modified': '2026-12-12T00:00:00Z', 'Updated by': 'E-MC B' }])).toMatchObject({ added: 0, updated: 1 });
  expect(rows()).toHaveLength(1);
  expect(rows()[0]![col('Status')]).toBe('Accept');
  expect(rows()[0]![col('Updated by')]).toBe('E-MC B');
  // A newer revision from an editor with an older record still replaces the old revision's details.
  expect(post([{ ...base, 'Latest version ID': 'TEST-26-01-1004.R1', Status: 'New', 'Record modified': '2026-12-11T00:00:00Z' }])).toMatchObject({ updated: 1 });
  expect(rows()[0]![col('Status')]).toBe('New');
  expect(rows()).toHaveLength(1);

  // Each editor's text color marks the cells that editor wrote; no color resets to the default.
  const at = (h: string) => `${cells.indexOf(rows()[0]!) + 1},${col(h) + 1}`;
  post([{ ...base, 'Latest version ID': 'TEST-26-01-1004.R1', Status: 'Minor Revision', 'Record modified': '2026-12-13T00:00:00Z' }], '#1a73e8');
  expect(colors.get(at('Status'))).toBe('#1a73e8');
  post([{ ...base, 'Latest version ID': 'TEST-26-01-1004.R1', Queue: 'Awaiting AE', 'Record modified': '2026-12-14T00:00:00Z' }], 'red; background: x');
  expect(colors.get(at('Queue'))).toBeNull();
  expect(colors.get(at('Status'))).toBe('#1a73e8');
});

it('adds an Electric MC menu whose sidebar makes tokens and shows counts, never row contents', () => {
  const props = new Map<string, string>();
  const menu: string[] = [];
  let sidebar = "";
  const services = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => void props.set(k, v) }) },
    Utilities: { getUuid: () => 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
    ScriptApp: { getService: () => ({ getUrl: () => null }) },
    HtmlService: { createHtmlOutput: (h: string) => ({ setTitle: () => (sidebar = h) }) },
    SpreadsheetApp: {
      getUi: () => {
        const m = { createMenu: (t: string) => (menu.push(t), m), addItem: (t: string) => (menu.push(t), m), addToUi: () => undefined, showSidebar: () => undefined };
        return m;
      },
      getActiveSpreadsheet: () => ({ getSheetByName: () => ({ getLastRow: () => 4 }) }),
    },
  };
  const api = runInNewContext(readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8') + '\n({ onOpen, showSetup, setupStatus, newToken, revealToken })', services) as
    Record<string, () => unknown>;
  api.onOpen!();
  expect(menu).toEqual(['Electric MC', 'Set up and status']);
  api.showSetup!();
  expect(sidebar).toContain('Electric MC');
  // Values reach the page only through textContent.
  expect(sidebar).not.toMatch(/innerHTML/);
  expect(api.setupStatus!()).toEqual({ hasToken: false, webAppUrl: null, rows: 3, lastWrite: null, version: expect.stringMatching(/^\d+\.\d+\.\d+$/) });
  const token = api.newToken!() as string;
  expect(token).toMatch(/^[a-e]{64}$/);
  expect(api.revealToken!()).toBe(token);
  expect((api.setupStatus!() as { hasToken: boolean }).hasToken).toBe(true);
});

it('without a token, writes only for an editor Google identifies (execute as the user accessing the web app)', () => {
  const cells: string[][] = [];
  let user = 'editor@example.org';
  const sheet = {
    getLastRow: () => cells.length,
    getLastColumn: () => Math.max(1, ...cells.map((r) => r.length)),
    getMaxRows: () => 1000,
    insertRowsAfter: () => undefined,
    getMaxColumns: () => 1000,
    insertColumnsAfter: () => undefined,
    getRange: (row: number, col: number, height = 1, width = 1) => ({
      getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => cells[row - 1 + i]?.[col - 1 + j] ?? '')),
      setValues: (v: string[][]) => {
        v.forEach((r, i) => r.forEach((x, j) => { (cells[row - 1 + i] ??= [])[col - 1 + j] = x; }));
        return { setFontWeight: () => undefined };
      },
      getValue: () => cells[row - 1]?.[col - 1],
      setNumberFormat: () => ({ setValue: (v: string) => { (cells[row - 1] ??= [])[col - 1] = v; } }),
      clearContent: () => undefined,
      setFontColor: () => undefined,
    }),
  };
  let page = '';
  const services = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => undefined }) },
    Session: { getActiveUser: () => ({ getEmail: () => user }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, hasLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, getUrl: () => 'test', getName: () => 'Test <PIF>' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ setMimeType: () => JSON.parse(text) }) },
    HtmlService: { createHtmlOutput: (h: string) => ({ setTitle: () => (page = h) }) },
  };
  const api = runInNewContext(readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8') + '\n({ doPost, doGet })', services) as {
    doPost: (e: { postData: { contents: string } }) => { ok: boolean; added?: number; error?: string };
    doGet: () => unknown;
  };
  const post = () => api.doPost({ postData: { contents: JSON.stringify({ token: '', key: SHEET_KEY, columns: HEADERS, rows: [{ 'Manuscript ID': 'TEST-26-01-1005', Journal: 'testj' }] }) } });
  expect(post()).toMatchObject({ ok: true, added: 1, user: 'editor@example.org' });
  api.doGet();
  expect(page).toContain('editor@example.org');
  expect(page).toContain('Test &lt;PIF&gt;');
  user = '';
  expect(post()).toMatchObject({ ok: false, error: expect.stringContaining('User accessing the web app'), user: '' });
});

it('is the script version this build requires, and compares versions as numbers', async () => {
  const { REQUIRED_SCRIPT_VERSION, olderScript } = await import('../lib/sheetdb');
  const code = readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8');
  expect(runInNewContext(code + '\nSCRIPT_VERSION', {})).toBe(REQUIRED_SCRIPT_VERSION);
  expect(olderScript('0.9.15', '0.9.19')).toBe(true);
  expect(olderScript('0.9.19', '0.9.19')).toBe(false);
  expect(olderScript('0.10.0', '0.9.19')).toBe(false);
  expect(olderScript('0.9.9', '0.9.19')).toBe(true);
  expect(olderScript(undefined)).toBe(true);
});

it('states the same version on its first line, in SCRIPT_VERSION and in replies', () => {
  const code = readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8');
  const version = /^\/\/ Electric MC PIF script, version (\d+\.\d+\.\d+)$/.exec(code.split('\n')[0]!)?.[1];
  expect(version).toBeDefined();
  expect(runInNewContext(code + '\nSCRIPT_VERSION', {})).toBe(version);
  expect(code).toMatch(/scriptVersion: SCRIPT_VERSION/);
});

it('finds columns by their headers on every write, and keeps one-line columns to one line', () => {
  // The Sheet's own column order, with the person's "Notes" column among E-MC's,
  // set up before E-MC had an "Author e-mail" column.
  const grid: string[][] = [HEADERS.filter((h) => h !== 'Author e-mail')];
  const sheet = {
    getLastRow: () => grid.length,
    getLastColumn: () => grid[0]!.length,
    getMaxRows: () => 1000,
    getMaxColumns: () => 100,
    insertRowsAfter: () => undefined,
    getRange: (row: number, col: number, height = 1, width = 1) => ({
      getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => grid[row - 1 + i]?.[col - 1 + j] ?? '')),
      getValue: () => grid[row - 1]?.[col - 1] ?? '',
      setNumberFormat: () => ({ setValue: (v: string) => { (grid[row - 1] ??= [])[col - 1] = v; } }),
      clearContent: () => { (grid[row - 1] ??= [])[col - 1] = ''; },
      setFontColor: () => undefined,
      setValues: (v: string[][]) => {
        v[0]!.forEach((x, j) => { grid[row - 1]![col - 1 + j] = x; });
        return { setFontWeight: () => undefined };
      },
    }),
  };
  const services = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'synthetic-test-token', setProperty: () => undefined }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, hasLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, getUrl: () => 'test' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ setMimeType: () => JSON.parse(text) }) },
  };
  const doPost = runInNewContext(readFileSync(join(__dirname, '../../tools/sheets/Code.gs'), 'utf8') + '\ndoPost', services) as
    (e: { postData: { contents: string } }) => { ok: boolean };
  const post = (row: Record<string, string>) =>
    doPost({ postData: { contents: JSON.stringify({ token: 'synthetic-test-token', key: SHEET_KEY, columns: HEADERS, rows: [row] }) } });
  const at = (h: string) => grid[0]!.indexOf(h);
  const id = { 'Manuscript ID': 'TEST-26-01-1007', Journal: 'testj', 'Latest version ID': 'TEST-26-01-1007.R1' };
  // An older build wrote a queue list's whole Status cell.
  grid.push(grid[0]!.map((h) => ({ ...id, Status: 'AE: Not Assigned\n• Make Immediate Decision' } as Record<string, string>)[h] ?? ''));
  // The person inserts "Notes" before Status and writes in it.
  const status = at('Status');
  for (const r of grid) r.splice(status, 0, '');
  grid[0]![status] = 'Notes';
  grid[1]![at('Notes')] = 'Ask the AE';
  expect(grid[1]![at('Status')]).toBe('AE: Not Assigned\n• Make Immediate Decision');
  expect(post({ ...id, Title: 'This is a test!', Queue: 'Awaiting Co-Chair Recommendation' }).ok).toBe(true);
  expect(grid[1]![at('Status')]).toBe('');
  expect(grid[1]![at('Notes')]).toBe('Ask the AE');
  expect(grid[1]![at('Title')]).toBe('This is a test!');
  expect(grid[1]![at('Queue')]).toBe('Awaiting Co-Chair Recommendation');
  // A column E-MC sends but the Sheet lacks is added at the right end.
  expect(post({ ...id, Authors: 'Example, Pat', 'Author e-mail': 'pat@example.org' }).ok).toBe(true);
  expect(grid[0]!.at(-1)).toBe('Author e-mail');
  expect(grid[1]![at('Author e-mail')]).toBe('pat@example.org');
  expect(grid[1]![at('Authors')]).toBe('Example, Pat');
  // A multi-line value is never written to a one-line column; a one-line one is.
  expect(post({ ...id, Status: 'CC: Chair, Test\n• Assign AE' }).ok).toBe(true);
  expect(grid[1]![at('Status')]).toBe('');
  expect(post({ ...id, Status: 'In Review' }).ok).toBe(true);
  expect(grid[1]![at('Status')]).toBe('In Review');
  expect(grid).toHaveLength(2);
});

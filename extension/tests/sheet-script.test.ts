// Exercise the bundled Apps Script against a small in-memory spreadsheet.
// The fake grid enforces row limits and keeps cell values across requests.
// It lets the normal doPost handler authenticate, update and grow the sheet.
// Each request uses invented manuscript data and a temporary script token.
// No credentials, Google service or live spreadsheet are needed to run it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { HEADERS } from '../lib/sheetdb';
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
      };
    },
  };
  const services = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'synthetic-test-token' }) },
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
  expect(cells[1]!.slice(0, 4)).toEqual(['A', 'A.R1', '', 'Keep me']);
});

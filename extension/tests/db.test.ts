// The manuscript database (lib/db.ts), on fake-indexeddb. Synthetic IDs and
// made-up titles and names only.
import 'fake-indexeddb/auto';
import { manuscriptKey } from '../lib/seen';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  addEvents, allManuscripts, auditText, clearDb, eventDue, eventsFor, getManuscript, importFrom, importRecords, mergeObservation, once, openDb, prune,
  record, resolveManuscript, sheetExtras, summariesFor, summarize, summaryText,
} from '../lib/db';
import type { SeenManuscript } from '../lib/messages';
import type { EicItem } from '../lib/recommend';

const fresh = () => openDb(new IDBFactory());
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-01T10:05:00.000Z';
const T2 = '2026-12-02T11:00:00.000Z';

describe('mergeObservation', () => {
  it('keeps each version apart and never blanks a value', () => {
    let r = mergeObservation(undefined, { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000', fields: { title: 'A Synthetic Paper', authors: 'Pat Example' } }, T0);
    r = mergeObservation(r, { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000.R1', fields: { title: 'A Synthetic Paper, Revised', authors: '' } }, T1);
    r = mergeObservation(r, { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000', fields: { authors: undefined, status: 'Minor Revision' } }, T2);
    expect(r.latestId).toBe('TEST-26-01-1000.R1');
    expect(r.versions['TEST-26-01-1000']).toMatchObject({ title: 'A Synthetic Paper', authors: 'Pat Example', status: 'Minor Revision' });
    expect(r.versions['TEST-26-01-1000.R1']!.title).toBe('A Synthetic Paper, Revised');
    expect(r.versions['TEST-26-01-1000.R1']!.authors).toBeUndefined();
    expect(r.firstSeen).toBe(T0);
    expect(r.lastSeen).toBe(T2);
    expect(r.versions['TEST-26-01-1000']!.fieldsSeenAt.status).toBe(T2);
  });

  it('summarizes the latest version, filling gaps from earlier ones', () => {
    let r = mergeObservation(undefined, { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000', fields: { title: 'Old', authors: 'Pat Example', wordCount: { words: 1200, countedAt: T0, counter: 't' } } }, T0);
    r = mergeObservation(r, { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000.R1', fields: { title: 'New', status: 'Awaiting AE' } }, T1);
    const s = summarize(r);
    expect(s).toMatchObject({ title: 'New', authors: 'Pat Example', words: 1200, wordsFor: 'TEST-26-01-1000', status: 'Awaiting AE' });
    expect(summaryText(s)).toContain('Words: 1,200 (TEST-26-01-1000)');
  });
});

describe('eventDue', () => {
  it('rate-limits page loads but not actions', () => {
    expect(eventDue('viewed', T0, T1)).toBe(false);
    expect(eventDue('viewed', T0, '2026-12-01T10:11:00.000Z')).toBe(true);
    expect(eventDue('listed', T0, T1)).toBe(false);
    expect(eventDue('recommended', T0, T0)).toBe(true);
    expect(eventDue('viewed', undefined, T0)).toBe(true);
  });
});

describe('IndexedDB store', () => {
  it('records observations and their events, with rate limits', async () => {
    const db = await fresh();
    const o = { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000', fields: { title: 'A Synthetic Paper' }, event: { kind: 'viewed' as const, detail: { page: 'Manuscript Details' } } };
    expect(await record(db, [o], T0)).toBe(1);
    expect(await record(db, [o], T1)).toBe(0);
    await addEvents(db, [{ site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000', kind: 'recommended', detail: { choice: 'Reject' } }], T1);
    const rec = await getManuscript(db, 'testj', 'TEST-26-01-1000');
    expect(rec?.versions['TEST-26-01-1000']?.title).toBe('A Synthetic Paper');
    const ev = await eventsFor(db, 'testj', 'TEST-26-01-1000');
    expect(ev.map((e) => e.kind)).toEqual(['viewed', 'recommended']);
    expect((await summariesFor(db, ['TEST-26-01-1000.R1']))['TEST-26-01-1000.R1']?.title).toBe('A Synthetic Paper');
    expect(auditText(rec!, ev)).toContain('recommended  choice=Reject');
  });

  it('prunes old manuscripts with their events, and clears', async () => {
    const db = await fresh();
    await record(db, [{ site: 'testj', baseId: 'TEST-24-01-1000', id: 'TEST-24-01-1000', fields: {}, event: { kind: 'viewed' } }], '2024-01-01T00:00:00.000Z');
    await record(db, [{ site: 'testj', baseId: 'TEST-26-01-1001', id: 'TEST-26-01-1001', fields: {}, event: { kind: 'viewed' } }], T0);
    expect(await prune(db, '2025-01-01T00:00:00.000Z')).toBe(1);
    expect((await allManuscripts(db)).map((m) => m.baseId)).toEqual(['TEST-26-01-1001']);
    expect(await eventsFor(db, 'testj', 'TEST-24-01-1000')).toEqual([]);
    await clearDb(db);
    expect(await allManuscripts(db)).toEqual([]);
  });

  it('imports Seen and To EIC once', async () => {
    const db = await fresh();
    const seen: Record<string, SeenManuscript> = {
      'TEST-26-01-1002': {
        baseId: 'TEST-26-01-1002', latestId: 'TEST-26-01-1002.R1', site: 'testj', title: 'Imported', status: 'In Review',
        aeByVersion: { 'TEST-26-01-1002': 'Editor, Pat' }, versionInfo: { 'TEST-26-01-1002': { id: 'TEST-26-01-1002', submitted: '01-Jan-2026', responded: '01-Feb-2026' } },
        firstSeen: T0, lastSeen: T1, seenOn: ['manuscript'],
      },
    };
    const eic: Record<string, EicItem> = { 'TEST-26-01-1002.R1': { id: 'TEST-26-01-1002.R1', baseId: 'TEST-26-01-1002', site: 'testj', recommendation: 'Accept', seen: '2026-12-01', kind: 'recommendation' } as EicItem };
    const { records, events } = importFrom(seen, eic);
    expect(await once(db, 'import', () => importRecords(db, records, events))).toBe(true);
    expect(await once(db, 'import', () => importRecords(db, records, events))).toBe(false);
    const rec = await getManuscript(db, 'testj', 'TEST-26-01-1002');
    expect(rec?.versions['TEST-26-01-1002']).toMatchObject({ ae: 'Editor, Pat', submitted: '01-Jan-2026', decided: '01-Feb-2026' });
    expect(rec?.versions['TEST-26-01-1002.R1']).toMatchObject({ title: 'Imported', status: 'In Review' });
    expect(rec?.firstSeen).toBe(T0);
    expect((await eventsFor(db, 'testj', 'TEST-26-01-1002')).map((e) => e.kind)).toEqual(['recommended', 'imported']);
  });
});

describe('two journals with the same ID', () => {
  const ID = 'TEST-26-01-9200';
  const visit = (site: string, title: string, authors: string, at: string) =>
    ({ obs: { site, baseId: ID, id: ID, fields: { title, authors, abstract: `Abstract of ${site}` }, event: { kind: 'viewed' as const } }, at });

  for (const order of [['onej', 'twoj'], ['twoj', 'onej']]) {
    it(`keeps them apart when ${order.join(' then ')} is visited first`, async () => {
      const db = await fresh();
      const data: Record<string, ReturnType<typeof visit>> = { onej: visit('onej', 'One Journal Title', 'Pat One', T0), twoj: visit('twoj', 'Two Journal Title', 'Sam Two', T1) };
      for (const site of order) await record(db, [data[site]!.obs], data[site]!.at);
      // With the journal known, each gets only its own.
      expect((await summariesFor(db, [ID], 'onej'))[ID]).toMatchObject({ site: 'onej', title: 'One Journal Title', authors: 'Pat One' });
      expect((await summariesFor(db, [ID], 'twoj'))[ID]).toMatchObject({ site: 'twoj', title: 'Two Journal Title', authors: 'Sam Two' });
      // Unknown journal: no guess, just the journals.
      const unknown = (await summariesFor(db, [ID], null))[ID]!;
      expect(unknown.ambiguous).toEqual(['onej', 'twoj']);
      expect(unknown.title).toBeUndefined();
      expect(unknown.authors).toBeUndefined();
      // A siteless observation (a note) joins neither.
      await record(db, [{ site: null, baseId: ID, id: ID, fields: {}, event: { kind: 'note' } }], T2);
      expect((await eventsFor(db, 'onej', ID)).map((e) => e.kind)).toEqual(['viewed']);
      expect((await eventsFor(db, 'twoj', ID)).map((e) => e.kind)).toEqual(['viewed']);
      // PIF rows take only the row's own journal.
      const recs = await allManuscripts(db);
      expect(sheetExtras(recs)[manuscriptKey('twoj', ID)]).toMatchObject({ authors: 'Sam Two', abstract: 'Abstract of twoj' });
      expect(sheetExtras(recs)[manuscriptKey('onej', ID)]).toMatchObject({ authors: 'Pat One', abstract: 'Abstract of onej' });
      expect(sheetExtras(recs)[manuscriptKey('otherj', ID)]).toBeUndefined();
    });
  }

  it('joins a siteless observation to the only journal that has the ID', async () => {
    const db = await fresh();
    await record(db, [visit('onej', 'One Journal Title', 'Pat One', T0).obs], T0);
    await record(db, [{ site: null, baseId: ID, id: ID, fields: {}, event: { kind: 'note' } }], T1);
    expect((await eventsFor(db, 'onej', ID)).map((e) => e.kind)).toEqual(['viewed', 'note']);
    expect((await resolveManuscript(db, ID, null)).rec?.site).toBe('onej');
  });
});

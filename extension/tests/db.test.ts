// The manuscript database (lib/db.ts), on fake-indexeddb. Synthetic IDs and
// made-up titles and names only.
import 'fake-indexeddb/auto';
import { manuscriptKey } from '../lib/seen';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  addEvents, allManuscripts, auditText, clearDb, eventDue, eventsFor, getManuscript, importFrom, importRecords, mergeObservation, once, openDb, prune,
  actionLabel, record, resolveManuscript, sheetSources, summariesFor, summarize, summaryText,
} from '../lib/db';
import type { SeenManuscript } from '../lib/messages';
import type { EicItem } from '../lib/recommend';

const fresh = () => openDb(new IDBFactory());
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-01T10:05:00.000Z';
const T2 = '2026-12-02T11:00:00.000Z';

describe('mergeObservation', () => {
  it('fills empty fields from a manuscript list and marks them until the page itself says', () => {
    const o = { site: 'testj', baseId: 'TEST-26-01-1000', id: 'TEST-26-01-1000' };
    let r = mergeObservation(undefined, { ...o, fields: { title: 'This is a test!' }, listFields: { submitted: '01-Dec-2026' } }, T0);
    expect(r.versions[o.id]).toMatchObject({ submitted: '01-Dec-2026', fromList: ['submitted'] });
    r = mergeObservation(r, { ...o, fields: {}, listFields: { submitted: '02-Dec-2026' } }, T0);
    expect(r.versions[o.id]!.submitted).toBe('01-Dec-2026');
    r = mergeObservation(r, { ...o, fields: { submitted: '01-Dec-2026' } }, T0);
    expect(r.versions[o.id]!.fromList).toBeUndefined();
    r = mergeObservation(r, { ...o, fields: {}, listFields: { submitted: '03-Dec-2026' } }, T0);
    expect(r.versions[o.id]).toMatchObject({ submitted: '01-Dec-2026' });
    expect(r.versions[o.id]!.fromList).toBeUndefined();
  });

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
      const sources = await sheetSources(db, await allManuscripts(db));
      const of = (site: string) => sources.find((s) => manuscriptKey(s.rec.site, s.rec.baseId) === manuscriptKey(site, ID));
      expect(of('twoj')?.rec.versions[ID]).toMatchObject({ authors: 'Sam Two', abstract: 'Abstract of twoj' });
      expect(of('onej')?.rec.versions[ID]).toMatchObject({ authors: 'Pat One', abstract: 'Abstract of onej' });
      expect(of('otherj')).toBeUndefined();
      // The siteless note is neither journal's last action.
      expect(of('onej')?.lastAction).toBeUndefined();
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

describe('PIF sheet sources', () => {
  it('reports the newest recommendation, decision, note or download as the last action', async () => {
    const db = await fresh();
    const ID = 'TEST-26-01-9300';
    const at = (kind: 'viewed' | 'listed' | 'note' | 'recommended' | 'downloaded' | 'word-count', when: string, detail?: Record<string, string>) =>
      record(db, [{ site: 'testj', baseId: ID, id: `${ID}.R1`, fields: {}, event: { kind, detail } }], when);
    await at('viewed', T0);
    expect((await sheetSources(db, await allManuscripts(db)))[0]!.lastAction).toBeUndefined();
    await at('recommended', T1, { choice: 'Minor Revision' });
    await at('listed', T2);
    await at('word-count', T2);
    const [src] = await sheetSources(db, await allManuscripts(db));
    expect(src!.lastAction).toEqual({ at: T1, label: `Recommendation sent: Minor Revision (${ID}.R1)` });
    await at('downloaded', '2026-12-03T09:00:00.000Z');
    expect((await sheetSources(db, await allManuscripts(db)))[0]!.lastAction?.label).toBe(`PDF downloaded (${ID}.R1)`);
  });

  it('labels each action kind', () => {
    const e = { site: 's', baseId: 'TEST-26-01-9301', id: 'TEST-26-01-9301', at: T0 };
    expect(actionLabel({ ...e, kind: 'decided', detail: { choice: 'Accept' } })).toBe('Decision sent: Accept (TEST-26-01-9301)');
    expect(actionLabel({ ...e, kind: 'note' })).toBe('Note saved (TEST-26-01-9301)');
    expect(actionLabel({ ...e, kind: 'recommended' })).toBe('Recommendation sent (TEST-26-01-9301)');
  });
});

describe('record mtime', () => {
  const ID = 'TEST-26-01-9310';
  const obs = (fields: Record<string, unknown>, kind?: 'viewed' | 'note') =>
    ({ site: 'testj', baseId: ID, id: ID, fields, ...(kind ? { event: { kind } } : {}) });

  it('moves only when the content changes or an event is kept', async () => {
    const db = await fresh();
    const mtime = async () => (await getManuscript(db, 'testj', ID))!.mtime;
    await record(db, [obs({ title: 'A Synthetic Title' }, 'viewed')], T0);
    expect(await mtime()).toBe(T0);
    // Same values, and a view inside the rate limit: nothing changed.
    await record(db, [obs({ title: 'A Synthetic Title' }, 'viewed')], T1);
    expect(await mtime()).toBe(T0);
    expect((await getManuscript(db, 'testj', ID))!.lastSeen).toBe(T1);
    await record(db, [obs({ status: 'Under Review' })], T2);
    expect(await mtime()).toBe(T2);
    const T3 = '2026-12-03T08:00:00.000Z';
    await record(db, [obs({}, 'note')], T3);
    expect(await mtime()).toBe(T3);
    const T4 = '2026-12-04T08:00:00.000Z';
    await record(db, [obs({ wordCount: { words: 900, countedAt: T4, counter: 't' } })], T4);
    expect(await mtime()).toBe(T4);
  });

  it('imports Seen entries with their last sighting as mtime', () => {
    const seen: Record<string, SeenManuscript> = { [ID]: { baseId: ID, latestId: ID, site: 'testj', firstSeen: T0, lastSeen: T1, seenOn: [] } };
    expect(importFrom(seen, {}).records[0]!.mtime).toBe(T1);
  });
});

describe('list columns', () => {
  it('reads date submitted from a manuscript list row, and marks it in the Sheet row', async () => {
    const { observationsFromParse } = await import('../lib/dbobserve');
    const { rowFor, LIST_ONLY_KEY } = await import('../lib/sheetdb');
    const [o] = observationsFromParse({
      site: 'testj', pageType: 'queue-list', breadcrumb: [], heading: null,
      rows: [{ id: 'TEST-26-01-1000', baseId: 'TEST-26-01-1000', revision: 0, title: 'This is a test!', cells: { 'manuscript id': 'TEST-26-01-1000', 'date submitted': '01-Dec-2026', status: 'x' } }],
    } as unknown as Parameters<typeof observationsFromParse>[0]);
    expect(o!.listFields).toEqual({ type: undefined, authors: undefined, submitted: '01-Dec-2026' });
    const rec = mergeObservation(undefined, o!, T0);
    const row = rowFor({ rec });
    expect(row['Date latest version submitted']).toBe('01-Dec-2026');
    expect(row[LIST_ONLY_KEY]).toBe('Date latest version submitted|Date first submitted');
  });
});

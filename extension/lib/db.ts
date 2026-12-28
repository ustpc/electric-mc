// The manuscript database (doc/planning/Manuscript database.md, 0.9.3):
// everything E-MC learns about each manuscript, kept in this Chrome
// profile's IndexedDB. Two object stores:
//   manuscripts  one record per manuscript (site + base ID), every version's
//                metadata, never overwritten by another version;
//   events       one record per thing the person did or MC showed.
// The background is the only writer (one transaction per change); the side
// panel, Team window and audit page read. Nothing here leaves the browser.
// The merge rules are pure functions so they can be tested without a database.

import { manuscriptKey } from './seen';
import type { SeenManuscript } from './messages';
import type { EicItem } from './recommend';
import type { SheetSource } from './sheetdb';
import { cleanAuthors, listStatus } from './text';

export const DB_NAME = 'emc';
const DB_VERSION = 1;
const MANUSCRIPTS = 'manuscripts';
const EVENTS = 'events';
const META = 'meta';

export interface WordCountRecord {
  /** Body words: cover page, line numbers and references excluded. */
  words: number;
  /** Everything in the first copy, references and bios included. */
  withReferences?: number;
  pages?: number;
  countedAt: string;
  /** E-MC version that counted it. */
  counter: string;
}

export interface VersionRecord {
  id: string;
  title?: string;
  type?: string;
  authors?: string;
  abstract?: string;
  keywords?: string;
  status?: string;
  /** The last manuscript list heading it appeared under. */
  queue?: string;
  submitted?: string;
  /** When the decision on this version was sent to the author. */
  decided?: string;
  ae?: string;
  coChair?: string;
  reviewers?: number;
  wordCount?: WordCountRecord;
  /** When each field was last read, ISO. */
  fieldsSeenAt: Record<string, string>;
  /** Fields known only from a manuscript list so far (type, authors, submitted); the version's own page replaces them. */
  fromList?: string[];
}

export interface ManuscriptRecord {
  /** MC site (journal); '' when unknown. */
  site: string;
  baseId: string;
  latestId: string;
  firstSeen: string;
  lastSeen: string;
  /**
   * When the record's content last changed (ISO): a field value, a new
   * version, or a kept event. Not touched by a page view that changes
   * nothing. Records before 0.9.7 have none; read them as lastSeen.
   */
  mtime?: string;
  versions: Record<string, VersionRecord>;
}

export type EventKind =
  | 'viewed'
  | 'listed'
  | 'word-count'
  | 'recommended'
  | 'decided'
  | 'downloaded'
  | 'note'
  | 'imported';

export interface EventRecord {
  seq?: number;
  site: string;
  baseId: string;
  /** Full version ID. */
  id: string;
  /** ISO time. */
  at: string;
  kind: EventKind;
  detail?: Record<string, string | number | boolean>;
}

/** What one observation says about one version. Blank values are ignored. */
export type VersionFields = Partial<Omit<VersionRecord, 'id' | 'fieldsSeenAt' | 'fromList'>>;

export interface Observation {
  site: string | null;
  baseId: string;
  id: string;
  fields: VersionFields;
  /** Values read from a manuscript list's columns: they only fill empty fields, and are marked as from the list. */
  listFields?: VersionFields;
  /** An event to record with it, subject to the rate limits below. */
  event?: { kind: EventKind; detail?: EventRecord['detail'] };
}

/** Events that would otherwise come with every page load are kept at most this often per manuscript version. */
export const RATE_LIMIT_MS: Partial<Record<EventKind, number>> = {
  listed: 86_400_000,
  viewed: 10 * 60_000,
  'word-count': 10 * 60_000,
};

export const revisionOf = (id: string): number => Number(/\.R(\d+)$/.exec(id)?.[1] ?? 0);

const blank = (v: unknown) => v === undefined || v === null || v === '';

/** The record with one observation merged in: only that version changes, and a blank never replaces a value. */
export function mergeObservation(prev: ManuscriptRecord | undefined, o: Observation, now: string): ManuscriptRecord {
  const site = o.site ?? '';
  const rec: ManuscriptRecord = prev
    ? { ...prev, versions: { ...prev.versions } }
    : { site, baseId: o.baseId, latestId: o.id, firstSeen: now, lastSeen: now, versions: {} };
  let changed = !prev || !rec.versions[o.id];
  const v: VersionRecord = { ...(rec.versions[o.id] ?? { id: o.id, fieldsSeenAt: {} }) };
  v.fieldsSeenAt = { ...v.fieldsSeenAt };
  for (const [k, val] of Object.entries(o.fields)) {
    if (blank(val)) continue;
    const was = (v as unknown as Record<string, unknown>)[k];
    if (was !== val && JSON.stringify(was) !== JSON.stringify(val)) changed = true;
    (v as unknown as Record<string, unknown>)[k] = val;
    v.fieldsSeenAt[k] = now;
    if (v.fromList?.includes(k)) {
      v.fromList = v.fromList.filter((f) => f !== k);
      if (!v.fromList.length) delete v.fromList;
      changed = true;
    }
  }
  for (const [k, val] of Object.entries(o.listFields ?? {})) {
    if (blank(val) || !blank((v as unknown as Record<string, unknown>)[k])) continue;
    (v as unknown as Record<string, unknown>)[k] = val;
    v.fieldsSeenAt[k] = now;
    v.fromList = [...(v.fromList ?? []), k];
    changed = true;
  }
  if (changed) touch(rec, now);
  rec.versions[o.id] = v;
  if (revisionOf(o.id) > revisionOf(rec.latestId)) rec.latestId = o.id;
  if (now > rec.lastSeen) rec.lastSeen = now;
  if (now < rec.firstSeen) rec.firstSeen = now;
  return rec;
}

/** Mark the record's content as changed at `now`; an mtime never goes back. */
export function touch(rec: ManuscriptRecord, now: string): void {
  if (!rec.mtime || now > rec.mtime) rec.mtime = now;
}

/** Whether a new event should be kept, given the time of the last one of its kind for that version. */
export function eventDue(kind: EventKind, lastAt: string | undefined, now: string): boolean {
  const gap = RATE_LIMIT_MS[kind];
  return !gap || !lastAt || Date.parse(now) - Date.parse(lastAt) >= gap;
}

/** The latest version's fields, with earlier versions filling gaps in title (titles rarely change). */
export interface Summary {
  site: string;
  baseId: string;
  latestId: string;
  title?: string;
  authors?: string;
  type?: string;
  status?: string;
  words?: number;
  wordsFor?: string;
  lastSeen: string;
  /** Several journals have this ID and the journal wasn't known: their names, and nothing else. */
  ambiguous?: string[];
}

export function summarize(rec: ManuscriptRecord): Summary {
  const versions = Object.values(rec.versions).sort((a, b) => revisionOf(b.id) - revisionOf(a.id));
  const latest = rec.versions[rec.latestId];
  const pick = <K extends keyof VersionRecord>(k: K) => latest?.[k] ?? versions.find((v) => !blank(v[k]))?.[k];
  const counted = versions.find((v) => v.wordCount);
  return {
    site: rec.site,
    baseId: rec.baseId,
    latestId: rec.latestId,
    title: pick('title') as string | undefined,
    authors: cleanAuthors(pick('authors') as string | undefined),
    type: pick('type') as string | undefined,
    status: listStatus(latest?.status),
    words: counted?.wordCount?.words,
    wordsFor: counted?.id,
    lastSeen: rec.lastSeen,
  };
}

/** One-line-per-field text for a tooltip. */
export function summaryText(s: Summary): string {
  const lines = [s.latestId];
  if (s.title) lines.push(s.title);
  if (s.authors) lines.push(`Authors: ${s.authors}`);
  if (s.words !== undefined) lines.push(`Words: ${s.words.toLocaleString('en-US')}${s.wordsFor && s.wordsFor !== s.latestId ? ` (${s.wordsFor})` : ''}`);
  if (s.status) lines.push(`Status: ${s.status}`);
  return lines.join('\n');
}

/** Observations and events for the one-time import of Seen and To EIC. */
export function importFrom(seen: Record<string, SeenManuscript>, eic: Record<string, EicItem>): { records: ManuscriptRecord[]; events: EventRecord[] } {
  const records: ManuscriptRecord[] = [];
  const events: EventRecord[] = [];
  for (const m of Object.values(seen)) {
    let rec: ManuscriptRecord | undefined;
    const ids = new Set([m.latestId, ...Object.keys(m.aeByVersion ?? {}), ...Object.keys(m.statusByVersion ?? {}), ...Object.keys(m.versionInfo ?? {})]);
    for (const id of ids) {
      const info = m.versionInfo?.[id];
      const latest = id === m.latestId;
      rec = mergeObservation(rec, {
        site: m.site,
        baseId: m.baseId,
        id,
        fields: {
          title: latest ? m.title : undefined,
          status: m.statusByVersion?.[id] ?? (latest ? m.status : undefined),
          queue: latest ? m.queue : undefined,
          reviewers: latest ? m.reviewers : undefined,
          ae: m.aeByVersion?.[id] ?? info?.ae,
          coChair: info?.coChair,
          submitted: info?.submitted,
          decided: info?.responded,
        },
      }, m.lastSeen);
    }
    if (!rec) continue;
    rec.firstSeen = m.firstSeen;
    rec.lastSeen = m.lastSeen;
    rec.mtime = m.lastSeen;
    records.push(rec);
    events.push({ site: rec.site, baseId: m.baseId, id: m.latestId, at: m.firstSeen, kind: 'imported', detail: { from: 'Seen', pages: m.seenOn.join(', ') } });
  }
  for (const e of Object.values(eic)) {
    events.push({
      site: e.site ?? '',
      baseId: e.baseId,
      id: e.id,
      at: `${e.seen}T00:00:00.000Z`,
      kind: e.kind === 'decision' ? 'decided' : 'recommended',
      detail: { choice: e.recommendation, from: 'To EIC' },
    });
  }
  return { records, events };
}

// ---- IndexedDB ----

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, fail) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error ?? new Error('IndexedDB request failed'));
});
const done = (t: IDBTransaction) => new Promise<void>((ok, fail) => {
  t.oncomplete = () => ok();
  t.onabort = t.onerror = () => fail(t.error ?? new Error('transaction aborted'));
});

let opening: Promise<IDBDatabase> | undefined;

/** The database, created or upgraded on first use. `factory` is for tests. */
export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  if (opening && factory === indexedDB) return opening;
  const p = new Promise<IDBDatabase>((ok, fail) => {
    const r = factory.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(MANUSCRIPTS)) {
        const s = db.createObjectStore(MANUSCRIPTS, { keyPath: ['site', 'baseId'] });
        s.createIndex('baseId', 'baseId');
        s.createIndex('lastSeen', 'lastSeen');
      }
      if (!db.objectStoreNames.contains(EVENTS)) {
        const s = db.createObjectStore(EVENTS, { keyPath: 'seq', autoIncrement: true });
        s.createIndex('byManuscript', ['site', 'baseId', 'at']);
        s.createIndex('at', 'at');
      }
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    r.onsuccess = () => {
      const db = r.result;
      // Another context deleting or upgrading the database: let it, and reopen next time.
      db.onversionchange = () => {
        db.close();
        if (factory === indexedDB) opening = undefined;
      };
      ok(db);
    };
    r.onerror = () => fail(r.error ?? new Error('IndexedDB request failed'));
    r.onblocked = () => fail(new Error('database blocked'));
  });
  if (factory === indexedDB) opening = p.catch((e: unknown) => {
    opening = undefined;
    throw e;
  });
  return p;
}

const range = (site: string, baseId: string) => IDBKeyRange.bound([site, baseId, ''], [site, baseId, '\uffff']);

/** The time of the last event of `kind` for version `id`, looking back over recent events only. */
async function lastEventAt(store: IDBObjectStore, site: string, baseId: string, id: string, kind: EventKind): Promise<string | undefined> {
  return new Promise((ok, fail) => {
    const r = store.index('byManuscript').openCursor(range(site, baseId), 'prev');
    let n = 0;
    r.onerror = () => fail(r.error ?? new Error('IndexedDB request failed'));
    r.onsuccess = () => {
      const c = r.result;
      if (!c || n++ > 200) return ok(undefined);
      const e = c.value as EventRecord;
      if (e.kind === kind && e.id === id) return ok(e.at);
      c.continue();
    };
  });
}

/** Merge observations into their records and add their events, in one transaction. Returns the events kept. */
export async function record(db: IDBDatabase, observations: Observation[], now = new Date().toISOString()): Promise<number> {
  if (!observations.length) return 0;
  const t = db.transaction([MANUSCRIPTS, EVENTS], 'readwrite');
  const ms = t.objectStore(MANUSCRIPTS);
  const es = t.objectStore(EVENTS);
  const finished = done(t);
  let kept = 0;
  const cache = new Map<string, ManuscriptRecord | undefined>();
  for (const o of observations) {
    // An observation without a site (a note) joins the record that has its
    // base ID only when exactly one journal has it; with none or several it
    // stays under the unknown journal (''), rather than guess.
    let site = o.site ?? '';
    if (!site) {
      const known = ((await req(ms.index('baseId').getAll(o.baseId))) as ManuscriptRecord[]).filter((r) => r.site);
      if (known.length === 1) site = known[0]!.site;
    }
    const key = manuscriptKey(site, o.baseId);
    const prev = cache.has(key) ? cache.get(key) : ((await req(ms.get([site, o.baseId]))) as ManuscriptRecord | undefined);
    const next = mergeObservation(prev, { ...o, site }, now);
    cache.set(key, next);
    ms.put(next);
    if (o.event && eventDue(o.event.kind, await lastEventAt(es, site, o.baseId, o.id, o.event.kind), now)) {
      es.add({ site, baseId: o.baseId, id: o.id, at: now, kind: o.event.kind, ...(o.event.detail ? { detail: o.event.detail } : {}) } satisfies EventRecord);
      kept++;
      // A history entry is a change too: the PIF row's Last action may follow it.
      touch(next, now);
      ms.put(next);
    }
  }
  await finished;
  return kept;
}

/** Add events without touching any record's fields (they still count as seen). */
export async function addEvents(db: IDBDatabase, events: Array<Omit<EventRecord, 'at' | 'site'> & { site: string | null; at?: string }>, now = new Date().toISOString()): Promise<void> {
  if (!events.length) return;
  await record(db, events.map((e) => ({ site: e.site, baseId: e.baseId, id: e.id, fields: {}, event: { kind: e.kind, detail: e.detail } })), now);
}

export async function getManuscript(db: IDBDatabase, site: string, baseId: string): Promise<ManuscriptRecord | undefined> {
  return (await req(db.transaction(MANUSCRIPTS).objectStore(MANUSCRIPTS).get([site, baseId]))) as ManuscriptRecord | undefined;
}

/** Every record with this base ID (one per site; almost always one). */
export async function findByBaseId(db: IDBDatabase, baseId: string): Promise<ManuscriptRecord[]> {
  return (await req(db.transaction(MANUSCRIPTS).objectStore(MANUSCRIPTS).index('baseId').getAll(baseId))) as ManuscriptRecord[];
}

export async function allManuscripts(db: IDBDatabase): Promise<ManuscriptRecord[]> {
  return (await req(db.transaction(MANUSCRIPTS).objectStore(MANUSCRIPTS).getAll())) as ManuscriptRecord[];
}

/** A manuscript's events, oldest first. */
export async function eventsFor(db: IDBDatabase, site: string, baseId: string): Promise<EventRecord[]> {
  return (await req(db.transaction(EVENTS).objectStore(EVENTS).index('byManuscript').getAll(range(site, baseId)))) as EventRecord[];
}

/**
 * The record for this base ID in this journal. With the journal unknown
 * (null), only when one journal has the ID: `ambiguous` lists the journals
 * when several do, so callers never show one journal's data for another's.
 */
export async function resolveManuscript(db: IDBDatabase, baseId: string, site: string | null): Promise<{ rec?: ManuscriptRecord; ambiguous?: string[] }> {
  const recs = await findByBaseId(db, baseId);
  if (site) return { rec: recs.find((r) => r.site === site) ?? recs.find((r) => r.site === '') };
  const named = recs.filter((r) => r.site);
  if (named.length > 1) return { ambiguous: named.map((r) => r.site).sort() };
  return { rec: named[0] ?? recs[0] };
}

/** Summaries for these IDs (full or base) in journal `site` (null: unknown), by the ID asked for. */
export async function summariesFor(db: IDBDatabase, ids: string[], site: string | null = null): Promise<Record<string, Summary>> {
  const out: Record<string, Summary> = {};
  for (const id of new Set(ids)) {
    const baseId = id.replace(/\.R\d+$/, '');
    const { rec, ambiguous } = await resolveManuscript(db, baseId, site);
    if (rec) out[id] = summarize(rec);
    else if (ambiguous) out[id] = { site: '', baseId, latestId: id, lastSeen: '', ambiguous };
  }
  return out;
}

/** Delete manuscripts not seen since `cutoff` (ISO), and their events. Returns how many. */
export async function prune(db: IDBDatabase, cutoff: string): Promise<number> {
  const t = db.transaction([MANUSCRIPTS, EVENTS], 'readwrite');
  const ms = t.objectStore(MANUSCRIPTS);
  const es = t.objectStore(EVENTS);
  const finished = done(t);
  const old = (await req(ms.index('lastSeen').getAll(IDBKeyRange.upperBound(cutoff, true)))) as ManuscriptRecord[];
  for (const m of old) {
    ms.delete([m.site, m.baseId]);
    const keys = await req(es.index('byManuscript').getAllKeys(range(m.site, m.baseId)));
    for (const k of keys) es.delete(k);
  }
  await finished;
  return old.length;
}

/** Run `fn` once per database: true the first time. */
export async function once(db: IDBDatabase, name: string, fn: () => Promise<void>): Promise<boolean> {
  const got: unknown = await req(db.transaction(META).objectStore(META).get(name));
  if (got) return false;
  await fn();
  const t = db.transaction(META, 'readwrite');
  t.objectStore(META).put(new Date().toISOString(), name);
  await done(t);
  return true;
}

/** Put imported records (only where none exists) and events. */
export async function importRecords(db: IDBDatabase, records: ManuscriptRecord[], events: EventRecord[]): Promise<void> {
  const t = db.transaction([MANUSCRIPTS, EVENTS], 'readwrite');
  const ms = t.objectStore(MANUSCRIPTS);
  const es = t.objectStore(EVENTS);
  const finished = done(t);
  for (const r of records) {
    if (!(await req(ms.getKey([r.site, r.baseId])))) ms.put(r);
  }
  for (const e of events) es.add(e);
  await finished;
}

/** Empty both stores (Clear all data). The import is not repeated: Seen is cleared with it. */
export async function clearDb(db: IDBDatabase): Promise<void> {
  const t = db.transaction([MANUSCRIPTS, EVENTS], 'readwrite');
  t.objectStore(MANUSCRIPTS).clear();
  t.objectStore(EVENTS).clear();
  await done(t);
}

/** The audit page's plain-text copy of a record and its events. */
export function auditText(rec: ManuscriptRecord, events: EventRecord[]): string {
  const lines = [`Electric MC audit: ${rec.baseId}${rec.site ? ` (${rec.site})` : ''}`, `First seen ${rec.firstSeen}; last seen ${rec.lastSeen}; last changed ${rec.mtime ?? rec.lastSeen}`, ''];
  for (const v of Object.values(rec.versions).sort((a, b) => revisionOf(a.id) - revisionOf(b.id))) {
    lines.push(`== ${v.id}`);
    for (const [k, val] of Object.entries(v)) {
      if (k === 'id' || k === 'fieldsSeenAt') continue;
      const shown = k === 'wordCount' ? `${(val as WordCountRecord).words} words (${(val as WordCountRecord).withReferences ?? '?'} with references), counted ${(val as WordCountRecord).countedAt}` : String(val);
      lines.push(`${k}: ${shown}${v.fieldsSeenAt[k] ? `   [read ${v.fieldsSeenAt[k]}]` : ''}`);
    }
    lines.push('');
  }
  lines.push('== History');
  for (const e of events) lines.push(`${e.at}  ${e.id}  ${e.kind}${e.detail ? `  ${Object.entries(e.detail).map(([k, v]) => `${k}=${v}`).join(', ')}` : ''}`);
  return lines.join('\n');
}

/** The kinds of event the PIF Sheet's "Last action" column reports; page views and list sightings are not actions. */
export const ACTION_KINDS: readonly EventKind[] = ['recommended', 'decided', 'note', 'downloaded'];

/** "Last action" text for an event: what happened, and to which version. */
export function actionLabel(e: EventRecord): string {
  const choice = typeof e.detail?.choice === 'string' && e.detail.choice ? `: ${e.detail.choice}` : '';
  const what = e.kind === 'recommended' ? `Recommendation sent${choice}`
    : e.kind === 'decided' ? `Decision sent${choice}`
    : e.kind === 'note' ? 'Note saved'
    : e.kind === 'downloaded' ? 'PDF downloaded'
    : e.kind;
  return `${what} (${e.id})`;
}

/** The newest action event of a manuscript, looking back over its most recent events. */
async function lastAction(db: IDBDatabase, site: string, baseId: string): Promise<EventRecord | undefined> {
  return new Promise((ok, fail) => {
    const r = db.transaction(EVENTS).objectStore(EVENTS).index('byManuscript').openCursor(range(site, baseId), 'prev');
    let n = 0;
    r.onerror = () => fail(r.error ?? new Error('IndexedDB request failed'));
    r.onsuccess = () => {
      const c = r.result;
      if (!c || n++ > 500) return ok(undefined);
      const e = c.value as EventRecord;
      if (ACTION_KINDS.includes(e.kind)) return ok(e);
      c.continue();
    };
  });
}

/** What the PIF Sheet rows are built from (lib/sheetdb.ts rowFor): each record and its latest action. */
export async function sheetSources(db: IDBDatabase, recs: ManuscriptRecord[]): Promise<SheetSource[]> {
  const out: SheetSource[] = [];
  for (const rec of recs) {
    const e = await lastAction(db, rec.site, rec.baseId);
    out.push(e ? { rec, lastAction: { at: e.at, label: actionLabel(e) } } : { rec });
  }
  return out;
}

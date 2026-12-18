// The audit page (0.9.3): everything the manuscript database holds for one
// manuscript (each version's fields with when they were read, and the
// history of what was done with it), or, with no ID, every manuscript.
// Opened from the "Electric MC: Audit" right-click item, in its own tab.
// It reads the database directly; nothing here leaves the browser.

import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  allManuscripts,
  auditText,
  eventsFor,
  findByBaseId,
  openDb,
  revisionOf,
  summarize,
  type EventRecord,
  type ManuscriptRecord,
  type VersionRecord,
  type WordCountRecord,
} from '../../lib/db';
import { installMidHoverViaRuntime } from '../../lib/midhover';

const params = new URLSearchParams(location.search);
const wantId = params.get('id') ?? '';
const wantSite = params.get('site') ?? '';

const FIELD_LABELS: Record<string, string> = {
  title: 'Title', type: 'Type', authors: 'Authors', abstract: 'Abstract', keywords: 'Keywords', status: 'Status', queue: 'List heading',
  submitted: 'Submitted', decided: 'Decided', ae: 'Associate Editor', coChair: 'Co-chair', reviewers: 'Reviewers', wordCount: 'Word count',
};
const KIND_LABELS: Record<string, string> = {
  viewed: 'Viewed', listed: 'Seen in a manuscript list', 'word-count': 'Words counted', recommended: 'Recommendation seen',
  decided: 'Decision seen', downloaded: 'Downloaded', note: 'Note saved', imported: 'Imported from the Seen list',
};

const when = (iso: string | undefined) => (iso ? new Date(iso).toLocaleString() : '');

function shown(k: string, v: unknown): string {
  if (k === 'wordCount') {
    const w = v as WordCountRecord;
    return `${w.words.toLocaleString('en-US')} words${w.withReferences !== undefined ? `, ${w.withReferences.toLocaleString('en-US')} including references` : ''} (${w.pages} pages, counted by ${w.counter})`;
  }
  return Array.isArray(v) ? v.join('; ') : String(v);
}

function Version({ v }: { v: VersionRecord }) {
  const rows = Object.entries(v).filter(([k, val]) => k !== 'id' && k !== 'fieldsSeenAt' && val !== undefined && val !== '');
  return (
    <>
      <h2 class="id">{v.id}</h2>
      <table>
        {rows.length ? rows.map(([k, val]) => (
          <tr>
            <td class="k">{FIELD_LABELS[k] ?? k}</td>
            <td class="v">{shown(k, val)}</td>
            <td class="at" title="When this was last read">{when(v.fieldsSeenAt[k])}</td>
          </tr>
        )) : <tr><td class="muted">Only the ID is known.</td></tr>}
      </table>
    </>
  );
}

function One({ rec }: { rec: ManuscriptRecord }) {
  const [events, setEvents] = useState<EventRecord[] | null>(null);
  const [copied, setCopied] = useState('');
  useEffect(() => {
    void openDb().then((db) => eventsFor(db, rec.site, rec.baseId)).then((es) => setEvents(es.slice().sort((a, b) => b.at.localeCompare(a.at))));
  }, [rec.site, rec.baseId]);
  const versions = Object.values(rec.versions).sort((a, b) => revisionOf(b.id) - revisionOf(a.id));
  const copy = () => {
    const text = auditText(rec, (events ?? []).slice().reverse());
    void navigator.clipboard.writeText(text).then(() => setCopied('Copied.'), () => setCopied('Could not copy.'));
  };
  return (
    <section data-site={rec.site}>
      <div class="tools">
        <a href="audit.html">All manuscripts</a>
        <button onClick={copy}>Copy as text</button>
        <span class="status">{copied}</span>
      </div>
      <h1><span class="id">{rec.baseId}</span></h1>
      <p class="muted">{rec.site || 'site unknown'} · first seen {when(rec.firstSeen)} · last seen {when(rec.lastSeen)}</p>
      {versions.map((v) => <Version v={v} />)}
      <h2>History ({events?.length ?? '…'})</h2>
      <table>
        <tr><th>When</th><th>Version</th><th>What</th><th>Details</th></tr>
        {(events ?? []).map((e) => (
          <tr>
            <td class="at">{when(e.at)}</td>
            <td class="k">{e.id}</td>
            <td>{KIND_LABELS[e.kind] ?? e.kind}</td>
            <td class="v">{e.detail ? Object.entries(e.detail).map(([k, v]) => `${k}: ${String(v)}`).join(', ') : ''}</td>
          </tr>
        ))}
      </table>
    </section>
  );
}

function All({ recs }: { recs: ManuscriptRecord[] }) {
  const [query, setQuery] = useState('');
  const sums = useMemo(() => recs.map(summarize).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)), [recs]);
  const q = query.trim().toLowerCase();
  const list = q ? sums.filter((s) => [s.latestId, s.title ?? '', s.authors ?? ''].some((x) => x.toLowerCase().includes(q))) : sums;
  return (
    <section>
      <h1>Manuscript database</h1>
      <p class="muted">Everything Electric MC has learned in this browser, kept here only. Pick a manuscript for its audit log.</p>
      <div class="tools">
        <input type="search" placeholder="Search ID, title or authors" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        <span class="status">{q ? `${list.length} of ${sums.length}` : sums.length} manuscripts</span>
      </div>
      <table>
        <tr><th>ID</th><th>Title</th><th>Authors</th><th>Words</th><th>Last seen</th></tr>
        {list.map((s) => (
          <tr data-site={s.site}>
            <td class="k"><a href={`audit.html?id=${encodeURIComponent(s.baseId)}&site=${encodeURIComponent(s.site)}`}>{s.latestId}</a></td>
            <td>{s.title ?? ''}</td>
            <td>{s.authors ?? ''}</td>
            <td class="k">{s.words?.toLocaleString('en-US') ?? ''}</td>
            <td class="at">{when(s.lastSeen)}</td>
          </tr>
        ))}
      </table>
    </section>
  );
}

function App() {
  const [recs, setRecs] = useState<ManuscriptRecord[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    openDb()
      .then((db) => (wantId ? findByBaseId(db, wantId.replace(/\.R\d+$/, '')) : allManuscripts(db)))
      .then(setRecs, (e: unknown) => setError(String(e)));
  }, []);
  useEffect(() => {
    document.title = wantId ? `Audit ${wantId} · Electric MC` : 'Manuscript database · Electric MC';
  }, []);
  if (error) return <div class="wrap"><p>Could not open the manuscript database: {error}</p></div>;
  if (!recs) return <div class="wrap"><p class="muted">Loading…</p></div>;
  if (!wantId) return <div class="wrap"><All recs={recs} /></div>;
  const mine = recs.filter((r) => !wantSite || r.site === wantSite);
  const pick = (mine.length ? mine : recs).slice().sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
  if (!pick.length) {
    return (
      <div class="wrap">
        <h1><span class="id">{wantId}</span></h1>
        <p>Electric MC has no record of this manuscript yet. Open it once in MC and it will be added.</p>
        <p><a href="audit.html">All manuscripts</a></p>
      </div>
    );
  }
  return <div class="wrap">{pick.map((r) => <One rec={r} />)}</div>;
}

installMidHoverViaRuntime(document);
render(<App />, document.getElementById('app')!);

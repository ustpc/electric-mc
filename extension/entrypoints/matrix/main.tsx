// The Team window (once called the editorial matrix), in its own window, in
// two tabs. Org chart: the team's tree of pills (components/TeamTree.tsx).
// People: one row per person in four sections (leadership, column heads,
// Associate Editors, columnists), each followed by one row per manuscript
// assigned to them (ID and title, from the manuscripts E-MC has seen in MC), from the team database (lib/team.ts, through the roster derived
// from it), with each editor's current assignment count read from MC's AE
// drop-down (lib/aeload.ts). The matrix is for viewing: a person's name opens
// their details form, + adds a person, and the hierarchy is edited in the
// team window. Nothing here leaves the browser.

import { render, type ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AeLoad } from '../../lib/aeload';
import { assignedLabel, assignmentsByPerson, joinLoads, latestJournal } from '../../lib/matrix';
import { KEY, type SeenManuscript } from '../../lib/messages';
import { fold } from '../../lib/text';
import { GROUPS, matchesSearch, type Roster, type RosterPerson } from '../../lib/roster';
import { parseAeMenu, type AeMenuStore } from '../../lib/aemenu';
import { openAeMenuEditor, openTeamEditor } from '../../lib/windows';
import { newId, teamFromRoster, type Team, type TeamPerson } from '../../lib/team';
import { currentTeam, saveTeamFile, storeTeam, teamFileTarget, teamFromFile } from '../../lib/teamStore';
import { TeamTree } from '../../components/TeamTree';
import { PersonForm } from '../../components/PersonForm';
import { installQuickTips } from '../../lib/quicktip';
import { installMidHoverViaRuntime } from '../../lib/midhover';
import { trapFind } from '../../lib/findkey';
import { openInMc } from '../../lib/mctab';

function useLocal<T>(key: string, fallback: T): T {
  const [v, setV] = useState<T>(fallback);
  useEffect(() => {
    void chrome.storage.local.get(key).then((g) => setV((g[key] as T) ?? fallback));
    const on = (ch: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && key in ch) setV((ch[key]?.newValue as T) ?? fallback);
    };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, [key]);
  return v;
}

/** The text with every search word marked. */
function hl(text: string, words: string[]): ComponentChildren {
  if (!words.length || !text) return text;
  const f = fold(text);
  // fold() can change lengths (ligatures); only mark when it doesn't.
  if (f.length !== text.length) return text;
  const marks: [number, number][] = [];
  for (const w of words) for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + 1)) marks.push([i, i + w.length]);
  if (!marks.length) return text;
  marks.sort((a, b) => a[0] - b[0]);
  const out: ComponentChildren[] = [];
  let at = 0;
  for (const [s, e] of marks) {
    if (e <= at) continue;
    const from = Math.max(s, at);
    if (from > at) out.push(text.slice(at, from));
    out.push(<mark>{text.slice(from, e)}</mark>);
    at = e;
  }
  out.push(text.slice(at));
  return out;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

/** The People tab's sections, in order: Associate Editors before the columnists. */
const ORDER = ['leadership', 'column_heads', 'associate_editors', 'columnists'] as const;

function App() {
  const roster = useLocal<Roster | null>(KEY.roster, null);
  const loads = useLocal<Record<string, AeLoad>>(KEY.aeLoad, {});
  const [journal, setJournal] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const stored = useLocal<Team | null>(KEY.team, null);
  const hideColumnists = useLocal<boolean>(KEY.matrixHideColumnists, false);
  const [editing, setEditing] = useState<{ person: TeamPerson; isNew: boolean } | null>(null);
  const [target, setTarget] = useState<string | undefined>();
  const [saved, setSaved] = useState('');
  const seen = useLocal<Record<string, SeenManuscript>>(KEY.seen, {});
  const [tab, setTabState] = useState<'chart' | 'people'>(() => (location.hash === '#people' ? 'people' : 'chart'));
  const setTab = (t: 'chart' | 'people') => {
    setTabState(t);
    history.replaceState(null, '', t === 'people' ? '#people' : '#chart');
  };
  useEffect(() => void teamFileTarget().then(setTarget, () => {}), []);

  const journals = Object.keys(loads);
  const shown = journal && loads[journal] ? journal : latestJournal(loads);
  const load = shown ? loads[shown] : undefined;
  const people = roster?.people ?? [];
  const joined = useMemo(() => joinLoads(people, load?.entries ?? []), [roster, load]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const assigned = useMemo(() => assignmentsByPerson(people, seen), [roster, seen]);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const json = JSON.parse(await file.text()) as { format?: unknown };
      // An AE menu config chosen here by mistake is opened in its editor instead.
      if (json?.format === 'electric-mc-ae-menu') {
        const c = parseAeMenu(json);
        const store = ((await chrome.storage.local.get(KEY.aeMenu))[KEY.aeMenu] as AeMenuStore | undefined) ?? { source: 'local' };
        await chrome.storage.local.set({ [KEY.aeMenu]: { ...store, local: c } });
        setError(`${file.name} is an AE menu config, not a roster. It's loaded as this browser's AE menu config; the editor is open to check it.`);
        await openAeMenuEditor();
        return;
      }
      await storeTeam(teamFromFile(json));
      setError(null);
    } catch (e) {
      setError(`Couldn't load ${file.name}: ${(e as Error).message}`);
    }
  };

  const team = useMemo(() => stored ?? (roster ? teamFromRoster(roster) : null), [stored, roster]);
  const editPerson = async (id: string) => {
    const t = await currentTeam();
    const p = t.people.find((x) => x.id === id);
    if (p) setEditing({ person: p, isNew: false });
  };
  const savePerson = async (p: TeamPerson) => {
    const t = await currentTeam();
    const isNew = editing?.isNew;
    const next = { ...p, id: isNew ? newId('p', `${p.given} ${p.family}`, t.people.map((x) => x.id)) : p.id };
    await storeTeam({ ...t, people: isNew ? [...t.people, next] : t.people.map((x) => (x.id === next.id ? next : x)) });
    setEditing(null);
    if (isNew) setError(`${next.given} ${next.family} is added. Place them on the tree with Edit team.`);
  };

  const saveFile = async (t: Team, pick = false) => {
    try {
      const name = await saveTeamFile(t, { pick });
      if (name) {
        setSaved(`Saved to ${name}.`);
        setError(null);
        void teamFileTarget().then(setTarget, () => {});
      }
    } catch (e) {
      setError(`Couldn't save the file: ${(e as Error).message}`);
    }
  };

  const countOf = (p: RosterPerson) => joined.counts.get(p.id);
  const badge = (p: RosterPerson) => {
    const n = countOf(p);
    if (n !== undefined) return <span class="load">{assignedLabel(n)}</span>;
    return p.assignable && load ? <span class="load none" title="Not in MC's Assign Associate Editor drop-down">not in MC's list</span> : null;
  };
  const byId = new Map(people.map((p) => [p.id, p]));
  // The People tab's sections that have anyone in them, for the section links under the tabs.
  const sections = roster
    ? ORDER.map((id) => GROUPS.find((g) => g.id === id)!).filter((g) => !(hideColumnists && g.id === 'columnists') && people.some((p) => p.group === g.id))
    : [];
  // Scroll a section to just under the sticky search bar and tabs.
  const goTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const tabs = document.querySelector<HTMLElement>('.tabs')?.getBoundingClientRect().bottom ?? 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - tabs - 8, behavior: 'smooth' });
  };
  // The tabs stick just under the search bar, whose height changes as the window narrows.
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.tools');
    if (!bar) return;
    const set = () => document.documentElement.style.setProperty('--bar', `${bar.getBoundingClientRect().height}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);
  // Opens an assigned manuscript in the MC tab through MC's own search (lib/mctab.ts).
  const openMs = async (id: string, site?: string | null) => {
    const problem = await openInMc(id, site);
    setError(problem);
  };

  return (
    <div class="wrap">
      <div class="heading">
        <h1>{roster ? `${roster.section} team` : 'Team'}</h1>
        {roster && <p class="date">{people.length} people · Researched {roster.researchedOn}</p>}
      </div>
      <div class="tools">
        <input type="search" placeholder="Name, institution, role, column, or expertise…" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Escape' && setQuery('')} />
        <button onClick={() => setQuery('')} disabled={!query}>Clear</button>
        <label class="chk" title="Columnists take no assignments. Columnists who are also heads or AEs stay.">
          <input type="checkbox" checked={hideColumnists} onChange={(e) => void chrome.storage.local.set({ [KEY.matrixHideColumnists]: (e.target as HTMLInputElement).checked })} />
          Hide columnists
        </label>
        {journals.length > 1 && (
          <label class="muted">Counts from{' '}
            <select value={shown} onChange={(e) => setJournal((e.target as HTMLSelectElement).value)}>
              {journals.map((j) => <option value={j}>{j}</option>)}
            </select>
          </label>
        )}
        <button onClick={() => setEditing({ person: { id: '', given: '', family: '', affiliations: [], expertise: '', links: [] }, isNew: true })} title="Add a person to the team">+ person</button>
        <button onClick={() => void openTeamEditor()}>Edit team…</button>
        {team && <button onClick={() => void saveFile(team)} title={target ? `Write the whole team (people, sections, columns) over ${target}` : 'Save the whole team (people, sections, columns) to a file you choose; later saves write over it. The team is already kept in this browser.'}>{target ? `Save to ${target}` : 'Save team file…'}</button>}
        {team && target && <button onClick={() => void saveFile(team, true)} title="Save the team to a different file">Save as…</button>}
        {saved && <span class="muted">{saved}</span>}
        <label class="file">{roster ? 'Load a team file…' : 'Load team or roster…'}<input type="file" accept=".json,application/json" onChange={(e) => void loadFile((e.target as HTMLInputElement).files?.[0])} /></label>
      </div>
      <p class="loads">
        {load
          ? <>Assignment counts from MC's Assign Associate Editor drop-down on {load.journal}, read {when(load.at)}. They update each time you open that drop-down in MC.</>
          : <>No assignment counts yet. Open the Assign Associate Editor drop-down on any manuscript in MC, and the counts appear here.</>}
      </p>
      {error && <p class="error">{error}</p>}
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'chart'} class={tab === 'chart' ? 'tab on' : 'tab'} onClick={() => setTab('chart')}>Org chart</button>
        <button role="tab" aria-selected={tab === 'people'} class={tab === 'people' ? 'tab on' : 'tab'} onClick={() => setTab('people')}>People &amp; assignments</button>
        {tab === 'people' && sections.length > 1 && (
          <nav class="subtabs" aria-label="Sections">
            {sections.map((g) => <a href={`#g-${g.id}`} onClick={(e) => { e.preventDefault(); goTo(`g-${g.id}`); }}>{g.title}</a>)}
          </nav>
        )}
      </div>
      {!roster && (
        <div class="intro">
          <p>Load your team to see it here: press <b>Load team or roster…</b> and choose a team file (or an older <code>roster.json</code>), or press <b>Edit team…</b> to build one. It stays in this browser only.</p>
        </div>
      )}
      {tab === 'chart' && team && team.people.length > 0 && (
        <TeamTree
          team={team}
          onPerson={(id) => {
            setTab('people');
            requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
          }}
          extra={(id) => { const n = joined.counts.get(id); return n !== undefined ? <span class="load">{n}</span> : null; }}
          hideColumns={hideColumnists}
        />
      )}
      {tab === 'people' && roster && ORDER.map((id) => GROUPS.find((g) => g.id === id)!).filter((g) => !(hideColumnists && g.id === 'columnists')).map((g) => {
        const members = people.filter((p) => p.group === g.id);
        const visible = members.filter((p) => matchesSearch(p, query, countOf(p) !== undefined ? assignedLabel(countOf(p)!) : ''));
        if (!members.length) return null;
        const total = members.reduce((n, p) => n + (countOf(p) ?? 0), 0);
        return (
          <section class="group" id={`g-${g.id}`}>
            <div class="group-heading">
              <h2>{g.title}</h2>
              <span class="count">{query ? `${visible.length} of ${members.length}` : members.length}</span>
              {load && total > 0 && <span class="sum">{assignedLabel(total)}</span>}
            </div>
            {visible.length === 0 ? <p class="muted">No people in this section match the search.</p> : (
              <table>
                <colgroup><col class="person" /><col class="role" /><col class="institution" /><col class="expertise" /></colgroup>
                <thead><tr><th>Person &amp; profiles</th><th>Roles &amp; columns</th><th>Institutions</th><th>Expertise &amp; notes</th></tr></thead>
                {visible.map((p) => {
                  const mine = assigned.get(p.id) ?? [];
                  const n = countOf(p);
                  return (
                  <tbody>
                    <tr id={p.id}>
                      <th scope="row">
                        <div class="identity">
                          {p.portrait ? <img class="portrait" src={p.portrait} alt={`Portrait of ${p.name}`} width={48} height={48} loading="lazy" /> : <div class="placeholder" aria-hidden="true">{p.initials}</div>}
                          <div>
                            <p class="person-name"><a class="edit-name" href="#" title="Edit their details" onClick={(e) => { e.preventDefault(); void editPerson(p.id); }}>{hl(p.name, words)}</a>{badge(p)}</p>
                            <div class="links">
                              {p.homepage && <a href={p.homepage} target="_blank" rel="noopener">Homepage</a>}
                              {p.acmDl && <a href={p.acmDl} target="_blank" rel="noopener">ACM DL</a>}
                              {p.linkedin && <a href={p.linkedin} target="_blank" rel="noopener">LinkedIn</a>}
                              {(p.links ?? []).filter((l) => ![p.homepage, p.acmDl, p.linkedin].includes(l.url)).map((l) => <a href={l.url} target="_blank" rel="noopener">{l.label}</a>)}
                              {p.email && <a href={`mailto:${p.email}`} title={p.email}>Email</a>}
                            </div>
                          </div>
                        </div>
                      </th>
                      <td>
                        {p.roles.map((r) => <span class="role">{hl(r, words)}</span>)}
                        {p.coheads.map((id) => byId.get(id)).filter(Boolean).map((c) => (
                          <span class="detail">Co-head: <a href={`#${c!.id}`}>{c!.name}</a>{countOf(c!) !== undefined && <span class="load">{assignedLabel(countOf(c!)!)}</span>}</span>
                        ))}
                      </td>
                      <td>
                        {p.affiliations.length ? p.affiliations.map((a) => <div>{hl(a, words)}</div>) : <span class="muted">Not verified</span>}
                        {p.mastheadAffiliation && <span class={`detail${p.affiliationMismatch ? ' mismatch' : ''}`} title={p.affiliationMismatch ? 'Differs from the current affiliation' : undefined}>Masthead: {hl(p.mastheadAffiliation, words)}</span>}
                      </td>
                      <td class="exp" rowSpan={1 + mine.length + (n !== undefined && n > mine.length ? 1 : 0)}>
                        <p class="expertise">{hl(p.expertise, words)}</p>
                        {p.notes && <p class="notes">{hl(p.notes, words)}</p>}
                      </td>
                    </tr>
                    {mine.map((a) => (
                      <tr class="ms">
                        <td colSpan={3}><a class="ms-open" href="#" title={`Search for ${a.id} in MC`} onClick={(e) => { e.preventDefault(); void openMs(a.id, a.site); }}><span class="ms-id">{hl(a.id, words)}</span> {a.title ? hl(a.title, words) : null}</a></td>
                      </tr>
                    ))}
                    {n !== undefined && n > mine.length && (
                      <tr class="ms">
                        <td colSpan={3} class="muted">{mine.length ? `MC counts ${n}; E-MC has seen ${mine.length} of them.` : `MC counts ${n}; open each manuscript in MC once and E-MC lists it here.`}</td>
                      </tr>
                    )}
                  </tbody>
                  );
                })}
              </table>
            )}
          </section>
        );
      })}
      {tab === 'people' && load && (joined.unmatched.length > 0 || !roster) && (
        <section class="group">
          <div class="group-heading">
            <h2>{roster ? 'In MC but not in the roster' : 'Editors in MC'}</h2>
            <span class="count">{(roster ? joined.unmatched : load.entries).length}</span>
          </div>
          <table class="unmatched">
            <thead><tr><th>Editor in MC</th><th>Currently assigned</th></tr></thead>
            <tbody>
              {(roster ? joined.unmatched : load.entries).filter((e) => !words.length || words.every((w) => fold(e.name).includes(w))).map((e) => (
                <tr><td>{hl(e.name, words)}</td><td><span class="load">{assignedLabel(e.count)}</span></td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {tab === 'people' && roster && (
        <p class="muted">
          Team updated {roster.exportedAt ? when(roster.exportedAt) : 'at an unknown time'}.{' '}
          {roster.mastheadSource && <a href={roster.mastheadSource} target="_blank" rel="noopener">Official CACM masthead</a>}
        </p>
      )}
      {editing && (
        <PersonForm person={editing.person} isNew={editing.isNew} onClose={() => setEditing(null)} onSave={savePerson} />
      )}
    </div>
  );
}

installMidHoverViaRuntime(document);
render(<App />, document.getElementById('app')!);
installQuickTips();
// Cmd-F / Ctrl-F goes to the search box (lib/findkey.ts).
trapFind(document, () => document.querySelector<HTMLInputElement>('.bar input[type=search], input[type=search]'));

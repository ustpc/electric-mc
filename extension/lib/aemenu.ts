// The AE-assignment menu, regrouped, relabeled and restyled. MC's Assign
// Associate Editor pull-down lists every editor in one alphabetical run as
// "Last, First (n)". A config moves the options into groups (for the
// Opinion Co-Chair: section heads, then AEs, then everyone else), each
// under a labeled divider (an <optgroup>) with its own color and weight, and
// relabels the people in the team database (lib/team.ts) with their
// sections ("Research Pathways - Pat Editor (3)"). Option values and the
// selection never change, so MC submits exactly what it would have; MC's
// own text is kept on the option (lib/aeload.ts MC_TEXT) so workload counts
// still read correctly. Chrome 135+'s `appearance: base-select` lets the
// open menu show the styles. The shipped config (config/ae-menu.json) names
// no one. A shared store on the server is planned (doc/planning/AE menu
// config.md); its client calls below are stubs.

import blank from '../config/ae-menu.json';
import { MC_TEXT, PLACEHOLDER, findAeSelect, mcText, nameParts, parseOption } from './aeload';
import { placementOf, sectionLabel, type Team, type TeamPerson } from './team';

export interface AeMenuStyle {
  /** A CSS color, such as "#7a3e00" or "darkred". */
  color?: string;
  bold?: boolean;
  italic?: boolean;
}

/** Which parts of the team a group takes. */
export type TeamPart = 'leaders' | 'heads' | 'aes' | 'columnists';
export const TEAM_PARTS: Array<{ id: TeamPart; title: string }> = [
  { id: 'leaders', title: 'EIC and co-chairs' },
  { id: 'heads', title: 'Section heads' },
  { id: 'aes', title: 'AEs' },
  { id: 'columnists', title: 'Columnists' },
];

export interface AeMenuGroup extends AeMenuStyle {
  /** The divider's label, such as "Column heads". */
  label: string;
  /** The parts of the team database it takes. */
  take?: TeamPart[];
  /** Only people in these sections (by name); none means every section. */
  sections?: string[];
  /** Editors named the way MC lists them ("Editor, Pat"); these win over everything else. */
  names?: string[];
}

export interface AeMenuConfig {
  format: 'electric-mc-ae-menu';
  version: 1;
  /** The config's name, such as "Opinion Co-Chair"; also its name on the server. */
  profile: string;
  enabled: boolean;
  /** Menu text size in px; 0 keeps MC's. */
  fontSize: number;
  /** A CSS font family; blank keeps MC's. */
  fontFamily: string;
  /** Order within each group: MC's own (alphabetical), by label, or fewest manuscripts first. */
  sort: 'mc' | 'name' | 'load';
  /**
   * How people in the team database are shown, with {section} (their
   * sections, "Education / Privacy"), {given}, {family} and {mc} (MC's own
   * name); MC's count is kept after it. Blank keeps MC's text.
   */
  label: string;
  groups: AeMenuGroup[];
  /** Everyone no group claims, last. */
  rest: AeMenuStyle & { label: string };
}

/** Where the menu's config comes from, and the copies kept in this browser. */
export interface AeMenuStore {
  source: 'local' | 'server';
  local?: AeMenuConfig;
  /** The server config last downloaded, and its name there. */
  server?: AeMenuConfig;
  serverName?: string;
  serverFetchedAt?: string;
}

/** The config shipped with the extension: the Opinion Co-Chair layout. */
export function defaultAeMenu(): AeMenuConfig {
  return parseAeMenu(structuredClone(blank));
}

/**
 * The config the menu uses now, or undefined when it's left alone. With no
 * config saved yet the shipped one is used: the menu is on by default.
 */
export function activeAeMenu(store: AeMenuStore | undefined): AeMenuConfig | undefined {
  const c = store?.source === 'server' ? store.server : store?.local;
  if (!c) return { ...defaultAeMenu(), enabled: true };
  return c.enabled ? c : undefined;
}

class Invalid extends Error {}

// Colors and fonts are set through element.style, which ignores anything that
// isn't valid CSS, but they are still kept short and plain.
const COLOR = /^(?:#[0-9a-f]{3,8}|[a-z]{3,30}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;
const FONT = /^[\w\s,'"-]{0,200}$/;
const PARTS = new Set<string>(TEAM_PARTS.map((p) => p.id));
// Configs from before the team database named roster sections.
const FROM_ROSTER: Record<string, TeamPart> = { leadership: 'leaders', column_heads: 'heads', associate_editors: 'aes', columnists: 'columnists' };

function style(v: Record<string, unknown>, at: string): AeMenuStyle {
  const out: AeMenuStyle = {};
  if (v.color !== undefined && v.color !== '' && v.color !== null) {
    if (typeof v.color !== 'string' || !COLOR.test(v.color)) throw new Invalid(`${at}.color must be a color such as "#7a3e00" or "darkred"`);
    out.color = v.color;
  }
  for (const k of ['bold', 'italic'] as const) {
    if (v[k] === undefined) continue;
    if (typeof v[k] !== 'boolean') throw new Invalid(`${at}.${k} must be true or false`);
    out[k] = v[k] as boolean;
  }
  return out;
}

function text(v: unknown, at: string, max: number, required = true): string {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string' || v.length > max) throw new Invalid(`${at} must be text (up to ${max} characters)`);
  const t = v.trim();
  if (required && !t) throw new Invalid(`${at} can't be blank`);
  return t;
}

function strings(v: unknown, at: string, max = 500): string[] {
  if (!Array.isArray(v) || v.length > max || v.some((n) => typeof n !== 'string' || n.length > 200)) throw new Invalid(`${at} must be a list of text`);
  return (v as string[]).map((n) => n.trim()).filter(Boolean);
}

/** A config from JSON, or an Error saying what's wrong with it. */
export function parseAeMenu(json: unknown): AeMenuConfig {
  const r = json as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || r.format !== 'electric-mc-ae-menu') throw new Invalid('This is not an Electric MC AE menu config ("format": "electric-mc-ae-menu").');
  if (r.version !== 1) throw new Invalid(`AE menu config version ${String(r.version)} is newer than this extension understands.`);
  if (r.enabled !== undefined && typeof r.enabled !== 'boolean') throw new Invalid('enabled must be true or false');
  const fontSize = r.fontSize === undefined ? 0 : Number(r.fontSize);
  if (!Number.isInteger(fontSize) || (fontSize !== 0 && (fontSize < 8 || fontSize > 30))) throw new Invalid("fontSize must be 0 (MC's own) or 8 to 30");
  const fontFamily = r.fontFamily === undefined ? '' : r.fontFamily;
  if (typeof fontFamily !== 'string' || !FONT.test(fontFamily)) throw new Invalid('fontFamily must be a plain font list, such as "Helvetica, Arial, sans-serif"');
  const sort = r.sort === undefined ? 'mc' : r.sort;
  if (sort !== 'mc' && sort !== 'name' && sort !== 'load') throw new Invalid('sort must be "mc", "name" or "load"');
  const label = text(r.label, 'label', 120, false);
  if (!Array.isArray(r.groups) || r.groups.length > 20) throw new Invalid('groups must be a list (up to 20)');
  const groups = r.groups.map((raw, i): AeMenuGroup => {
    const at = `groups[${i}]`;
    const g = raw as Record<string, unknown> | null;
    if (!g || typeof g !== 'object') throw new Invalid(`${at} must be an object`);
    const out: AeMenuGroup = { label: text(g.label, `${at}.label`, 80), ...style(g, at) };
    const take = new Set<TeamPart>();
    if (g.take !== undefined) {
      for (const t of strings(g.take, `${at}.take`, 4)) {
        if (!PARTS.has(t)) throw new Invalid(`${at}.take must list some of ${[...PARTS].join(', ')}`);
        take.add(t as TeamPart);
      }
    }
    if (typeof g.rosterGroup === 'string' && FROM_ROSTER[g.rosterGroup]) take.add(FROM_ROSTER[g.rosterGroup]!);
    if (g.fromTable === true) take.add('heads');
    if (take.size) out.take = TEAM_PARTS.map((p) => p.id).filter((p) => take.has(p));
    const sections = g.sections ?? (Array.isArray(g.fromTable) ? g.fromTable : undefined);
    if (sections !== undefined) out.sections = strings(sections, `${at}.sections`, 100);
    if (g.names !== undefined) out.names = strings(g.names, `${at}.names`);
    return out;
  });
  const rest = (r.rest ?? { label: 'Other AEs' }) as Record<string, unknown>;
  if (typeof rest !== 'object') throw new Invalid('rest must be an object');
  return {
    format: 'electric-mc-ae-menu',
    version: 1,
    profile: text(r.profile, 'profile', 80, false),
    enabled: r.enabled !== false,
    fontSize,
    fontFamily: fontFamily.trim(),
    sort,
    label,
    groups,
    rest: { label: text(rest.label, 'rest.label', 80), ...style(rest, 'rest') },
  };
}

/**
 * Whether two names written the way MC or a person might ("Editor, Pat",
 * "Pat Editor") are the same editor. Family names must agree; given names
 * agree when any word of one matches a word of the other or its initial
 * ("Editor, R. Pat" and "Pat Editor"). Nicknames are never guessed.
 */
export function sameName(a: string, b: string): boolean {
  let x = nameParts(a);
  let y = nameParts(b);
  // "Robin Van Reviewer" has no comma to say where the family name starts:
  // take as many final words as the other name's family name has.
  const split = (n: string, len: number) => {
    const all = [...nameParts(n).given, ...nameParts(n).surname];
    return { surname: all.slice(-len), given: all.slice(0, -len) };
  };
  if (!a.includes(',') && b.includes(',')) x = split(a, y.surname.length);
  else if (a.includes(',') && !b.includes(',')) y = split(b, x.surname.length);
  if (!x.surname.length || x.surname.join(' ') !== y.surname.join(' ')) return false;
  if (!x.given.length || !y.given.length) return true;
  const fits = (f: string, g: string) => f === g || (f.length === 1 && g.startsWith(f)) || (g.length === 1 && f.startsWith(g));
  return x.given.some((f) => y.given.some((g) => fits(f, g)));
}

/** Whether two names have the same family name, whatever their given names. */
function sameSurname(a: string, b: string): boolean {
  const x = nameParts(a);
  return x.surname.length > 0 && sameName(`${x.surname.join(' ')},`, b);
}

/**
 * The team member an editor MC names, if exactly one fits. When no given
 * name fits ("Menzies, Timothy" for a team's "Tim Menzies"), a nickname is
 * taken only when exactly one own team person has that family name and no
 * other editor in `menu` (the names in the same pull-down) shares it, so a
 * namesake from another section never lands in the team's groups.
 */
export function personFor(mcName: string, team: Team | null | undefined, menu?: readonly string[]): TeamPerson | undefined {
  const people = team?.people ?? [];
  // A role account ("Co-Chair, Opinions") is matched by the name MC gives it, and only by that.
  const byMc = people.filter((p) => p.mcName && sameEditor(p.mcName, mcName));
  if (byMc.length) return byMc.length === 1 ? byMc[0] : undefined;
  const all = people.filter((p) => !p.mcName && sameName(`${p.family}, ${p.given}`, mcName));
  // A person's own account wins over a shared one with the same name.
  const own = all.filter((p) => !p.shared);
  if (all.length) return own.length === 1 ? own[0] : all.length === 1 ? all[0] : undefined;
  const namesakes = people.filter((p) => !p.mcName && !p.shared && sameName(`${p.family},`, mcName));
  if (namesakes.length !== 1) return undefined;
  const others = (menu ?? []).filter((n) => n !== mcName && sameSurname(n, mcName));
  return others.length ? undefined : namesakes[0];
}

/** How a team member is shown: the config's label with its fields filled in. */
export function labelFor(fields: { section: string; given: string; family: string }, mcName: string, template: string): string {
  const all: Record<string, string> = { ...fields, mc: mcName };
  const out = template.replace(/\{(\w+)\}/g, (m, k: string) => all[k] ?? m).replace(/\s+/g, ' ').trim();
  // A blank section leaves a dangling separator ("- Pat Editor").
  return out.replace(/^[-–:,|·]\s*/, '').replace(/\s*[-–:,|·]$/, '');
}

/** Whether a group takes this team member. */
function takes(g: AeMenuGroup, team: Team, p: TeamPerson): boolean {
  if (!g.take?.length) return false;
  const at = placementOf(team, p.id);
  const wanted = g.sections?.map((s) => s.toLowerCase());
  const inSection = (name: string | undefined) => !wanted?.length || (!!name && wanted.includes(name.toLowerCase()));
  const sectionName = (id: string | undefined) => team.sections.find((s) => s.id === id)?.name;
  return g.take.some((t) =>
    t === 'leaders' ? at.leader.length > 0
      : t === 'heads' ? at.heads.some((s) => inSection(s.name))
        : t === 'aes' ? at.aeIn.some((s) => inSection(s.name)) || (!!p.ae && !wanted?.length)
          : at.columns.some((c) => inSection(sectionName(c.section)) || inSection(c.name)),
  );
}

/** Which group (an index into config.groups, or -1 for the rest) an editor falls in. */
export function groupOf(mcName: string, config: AeMenuConfig, team: Team | null | undefined, menu?: readonly string[]): number {
  const named = config.groups.findIndex((g) => g.names?.some((n) => sameName(n, mcName)));
  if (named >= 0) return named;
  const p = team ? personFor(mcName, team, menu) : undefined;
  return p ? config.groups.findIndex((g) => takes(g, team!, p)) : -1;
}

/** How many of these editors each group gets (the last number is the rest), for the preview. */
export function groupCounts(names: string[], config: AeMenuConfig, team: Team | null | undefined): number[] {
  const out = new Array<number>(config.groups.length + 1).fill(0);
  for (const n of names) {
    const g = groupOf(n, config, team, names);
    out[g < 0 ? config.groups.length : g]!++;
  }
  return out;
}

interface Item {
  option: HTMLOptionElement;
  name: string;
  count: number;
  mcIndex: number;
  /** The text to show, or MC's own. */
  shown: string;
}

const MENU = 'data-emc-aemenu';
const GROUP = 'data-emc-group';
const INDEX = 'data-emc-i';
const STYLE0 = 'data-emc-style0';
const STYLE_ID = 'emc-aemenu-style';

const CSS = `
select[${MENU}], select[${MENU}]::picker(select) { appearance: base-select; }
select[${MENU}]::picker(select) { max-height: min(75vh, 48em); overflow-y: auto; border: 1px solid #9ca3af; border-radius: 4px; padding: 2px 0; }
select[${MENU}] optgroup[${GROUP}] { font-weight: 700; font-style: normal; color: #4b5563; border-top: 1px solid #d1d5db; margin-top: 3px; padding-top: 2px; }
select[${MENU}] optgroup[${GROUP}]:first-of-type { border-top: 0; margin-top: 0; }
select[${MENU}] option { padding: 1px 10px; }
`;

/** Style an element, remembering its own style attribute the first time. */
function setStyle(el: HTMLElement, s: AeMenuStyle & { fontSize?: number; fontFamily?: string }) {
  if (!el.hasAttribute(STYLE0)) el.setAttribute(STYLE0, el.getAttribute('style') ?? '');
  const base = el.getAttribute(STYLE0)!;
  if (el.getAttribute('style') !== base) el.setAttribute('style', base);
  if (s.color) el.style.color = s.color;
  if (s.bold !== undefined) el.style.fontWeight = s.bold ? '700' : '400';
  if (s.italic !== undefined) el.style.fontStyle = s.italic ? 'italic' : 'normal';
  if (s.fontSize) el.style.fontSize = `${s.fontSize}px`;
  if (s.fontFamily) el.style.fontFamily = s.fontFamily;
}

function restoreStyle(el: Element) {
  if (!el.hasAttribute(STYLE0)) return;
  const base = el.getAttribute(STYLE0)!;
  if (base) el.setAttribute('style', base);
  else el.removeAttribute('style');
  el.removeAttribute(STYLE0);
}

/** Show this text on an option, keeping MC's own the first time. Only writes when it differs. */
function setText(o: HTMLOptionElement, shown: string) {
  const mc = o.getAttribute(MC_TEXT);
  if (shown === (mc ?? o.text)) {
    if (mc !== null) {
      o.text = mc;
      o.removeAttribute(MC_TEXT);
    }
    return;
  }
  if (mc === null) o.setAttribute(MC_TEXT, o.text);
  if (o.text !== shown) o.text = shown;
}

function keepSelection(select: HTMLSelectElement, change: () => void) {
  const chosen = select.selectedOptions[0] ?? null;
  const value = select.value;
  change();
  if (chosen) chosen.selected = true;
  else select.value = value;
}

/**
 * Regroup, relabel and restyle MC's AE pull-down on this page. Returns
 * whether there was one. Running it again with the same config changes
 * nothing, so the page's mutation observer doesn't loop. A select MC
 * already divides into its own optgroups is left alone.
 */
export function applyAeMenu(doc: Document, config: AeMenuConfig, team: Team | null | undefined, first?: FirstGroup): boolean {
  return aeMenuStatus(doc, config, team, first) === 'styled';
}

/**
 * Editors who go above every group, in this order: the AEs of the
 * manuscript's earlier versions, so a revision usually goes back to them.
 */
export interface FirstGroup {
  label: string;
  names: string[];
}

/** The style of the first group: bold E-MC brown, like everything else E-MC adds. */
export const FIRST_STYLE: AeMenuStyle = { color: '#b45309', bold: true };

/** A config that only puts the first group on top and leaves the rest as MC drew it. */
export function plainAeMenu(): AeMenuConfig {
  return { ...defaultAeMenu(), enabled: true, fontSize: 0, fontFamily: '', sort: 'mc', label: '', groups: [], rest: { label: 'All AEs' } };
}

function sameEditor(a: string, b: string): boolean {
  const norm = (x: string) => x.replace(/\s+/g, ' ').trim().toLowerCase();
  return norm(a) === norm(b) || sameName(a, b);
}

/** What applyAeMenu did, for the log: 'styled', or why not. */
export type AeMenuResult = 'styled' | 'no AE pull-down' | "MC's own groups";

export function aeMenuStatus(doc: Document, config: AeMenuConfig, team: Team | null | undefined, first?: FirstGroup): AeMenuResult {
  const found = findAeSelect(doc);
  if (!found) return 'no AE pull-down';
  const { select } = found;
  if (!select.hasAttribute(MENU) && select.querySelector('optgroup')) return "MC's own groups";
  if (!doc.getElementById(STYLE_ID)) {
    const s = doc.createElement('style');
    s.id = STYLE_ID;
    s.setAttribute('data-electric-mc', 'ae-menu');
    s.textContent = CSS;
    (doc.head ?? doc.documentElement).appendChild(s);
  }
  if (!select.hasAttribute(MENU)) Array.from(select.options).forEach((o, i) => o.setAttribute(INDEX, String(i)));
  select.setAttribute(MENU, '');
  setStyle(select, { fontSize: config.fontSize, fontFamily: config.fontFamily });

  const options = Array.from(select.options).sort((a, b) => Number(a.getAttribute(INDEX)) - Number(b.getAttribute(INDEX)));
  const top: HTMLOptionElement[] = [];
  const buckets: Item[][] = config.groups.map(() => []);
  const rest: Item[] = [];
  const firstNames = first?.names ?? [];
  const firsts: Array<Item & { rank: number }> = [];
  const pinned: Item[] = [];
  const pinnedTitles = new Set<string>();
  // Every editor's name in this pull-down, so a nickname match can check for namesakes.
  const menuNames = options.map((o) => mcText(o)).filter((t) => !PLACEHOLDER.test(t)).map((t) => parseOption(t)?.name ?? t);
  options.forEach((option, mcIndex) => {
    const mc = mcText(option);
    if (PLACEHOLDER.test(mc) || !option.value) return void top.push(option);
    const parsed = parseOption(mc);
    const name = parsed?.name ?? mc;
    const person = team ? personFor(name, team, menuNames) : undefined;
    const who = config.label ? person : undefined;
    // MC's count ("(3)") stays after the new label.
    const shown = who ? `${labelFor({ section: who.menuTitle ?? sectionLabel(team!, who.id), given: who.given, family: who.family }, name, config.label)}${mc.slice(name.length)}` : mc;
    const item: Item = { option, name, count: parsed?.count ?? 0, mcIndex, shown };
    if (person?.menuTop) {
      pinnedTitles.add(person.menuTitle ?? 'Pinned');
      return void pinned.push(item);
    }
    const rank = firstNames.findIndex((n) => sameEditor(n, name));
    if (rank >= 0) return void firsts.push({ ...item, rank });
    const g = groupOf(name, config, team, menuNames);
    (g < 0 ? rest : buckets[g]!).push(item);
  });
  const order = (list: Item[]) =>
    config.sort === 'name'
      ? list.sort((a, b) => a.shown.localeCompare(b.shown) || a.mcIndex - b.mcIndex)
      : config.sort === 'load'
        ? list.sort((a, b) => a.count - b.count || a.mcIndex - b.mcIndex)
        : list;
  const sections: Array<{ label: string; style: AeMenuStyle; items: Item[] }> = config.groups
    .map((g, i) => ({ label: g.label, style: g, items: order(buckets[i]!) }))
    .filter((s) => s.items.length);
  if (firsts.length) sections.unshift({ label: first!.label, style: FIRST_STYLE, items: firsts.sort((a, b) => a.rank - b.rank) });
  // People the team marks "always at the top" go above everything, in MC's order.
  if (pinned.length) sections.unshift({ label: pinnedTitles.size === 1 ? [...pinnedTitles][0]! : 'Pinned', style: FIRST_STYLE, items: pinned });
  // With no group used, the menu keeps MC's single list (styled as the rest).
  if (sections.length && rest.length) sections.push({ label: config.rest.label, style: config.rest, items: order(rest) });
  const plain = !sections.length;
  const all = plain ? order(rest) : sections.flatMap((s) => s.items);

  const wanted = [...top, ...all.map((i) => i.option)];
  const groupsNow = Array.from(select.querySelectorAll(`optgroup[${GROUP}]`)).map((g) => `${g.getAttribute('label')}:${g.children.length}`);
  const groupsWanted = plain ? [] : sections.map((s) => `${s.label}:${s.items.length}`);
  const same = wanted.length === select.options.length && wanted.every((o, i) => select.options[i] === o) && groupsNow.join('|') === groupsWanted.join('|');
  if (!same) {
    keepSelection(select, () => {
      for (const o of top) select.appendChild(o);
      if (plain) for (const i of rest) select.appendChild(i.option);
      for (const s of sections) {
        const og = doc.createElement('optgroup');
        og.setAttribute(GROUP, '');
        og.label = s.label;
        for (const i of s.items) og.appendChild(i.option);
        select.appendChild(og);
      }
      select.querySelectorAll(`optgroup[${GROUP}]`).forEach((g) => {
        if (!g.children.length) g.remove();
      });
    });
  }
  for (const i of all) setText(i.option, i.shown);
  for (const s of sections) for (const i of s.items) setStyle(i.option, s.style);
  if (plain) for (const i of rest) setStyle(i.option, config.rest);
  return 'styled';
}

/** Put MC's AE pull-down back as MC drew it. */
export function clearAeMenu(doc: Document): void {
  doc.getElementById(STYLE_ID)?.remove();
  for (const select of Array.from(doc.querySelectorAll<HTMLSelectElement>(`select[${MENU}]`))) {
    const options = Array.from(select.options).sort((a, b) => Number(a.getAttribute(INDEX)) - Number(b.getAttribute(INDEX)));
    keepSelection(select, () => {
      for (const o of options) select.appendChild(o);
      select.querySelectorAll(`optgroup[${GROUP}]`).forEach((g) => g.remove());
    });
    for (const o of options) {
      const mc = o.getAttribute(MC_TEXT);
      if (mc !== null) o.text = mc;
      o.removeAttribute(MC_TEXT);
      restoreStyle(o);
      o.removeAttribute(INDEX);
    }
    restoreStyle(select);
    select.removeAttribute(MENU);
  }
}

// ---- The shared store on the server (planned; doc/planning/AE menu config.md) ----

/** One config saved on the server, as its list shows it. */
export interface ServerConfigInfo {
  name: string;
  savedAt: string;
  savedBy: string;
  people: number;
}

const NOT_YET = "The server doesn't store AE menu configs yet. Save and load files for now.";
const needServer = (server: string) => {
  if (!server) throw new Error('Set a notes server in Settings first.');
};

/** The configs saved on the server. Anyone with a registered key may list them. */
export async function listServerConfigs(server: string): Promise<ServerConfigInfo[]> {
  needServer(server);
  throw new Error(NOT_YET);
}

/** Download one saved config. */
export async function getServerConfig(server: string, _name: string): Promise<AeMenuConfig> {
  needServer(server);
  throw new Error(NOT_YET);
}

/** Save a config under its profile name; the server accepts it only signed by the admin's key. */
export async function saveServerConfig(server: string, _config: AeMenuConfig): Promise<void> {
  needServer(server);
  throw new Error(NOT_YET);
}

/** Delete a saved config; admin only, like saving. */
export async function deleteServerConfig(server: string, _name: string): Promise<void> {
  needServer(server);
  throw new Error(NOT_YET);
}

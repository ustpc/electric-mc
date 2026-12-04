// Local-only adapter for rendering the real side panel with synthetic data.
// Chrome extension APIs are unavailable on localhost, so an in-memory adapter
// supplies the storage and tab events used by the panel, without any MC access.
// The production side-panel source and stylesheet are otherwise unchanged.
// No profile, embedding model or notes server is loaded by this fixture.
// Unsupported messages fail visibly instead of pretending an operation worked.
import { KEY, DEFAULT_SETTINGS } from '../../extension/lib/messages';
import { applyNoteOp } from '../../extension/lib/notes';

const id = 'TEST-2026-1001';
const title = 'A Synthetic Paper About Reliable Software';
const site = 'example.manuscriptcentral.com/test';
const url = `https://${site}`;
const at = '2026-01-15T12:00:00Z';
const event = () => { const listeners = new Set(); return { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f), emit: (...args) => listeners.forEach((f) => f(...args)) }; };
const changed = event();
const local = {
  [KEY.identity]: { [site]: { email: 'pat@example.org', firstName: 'Pat', lastName: 'Editor' } },
  [KEY.roles]: { [site]: { coChair: true } },
  [KEY.notes]: { [id]: [{ m: id, t: 1768478400, updated: 1768478400, email: 'pat@example.org', author: 'Pat Editor', text: 'Synthetic example: ask the AE to check whether the revision addresses the reproducibility concern.' }] },
  [KEY.seen]: Object.fromEntries([[id, title, 'Awaiting AE Assignment'], ['TEST-2026-1002.R1', 'A Synthetic Paper About Data Privacy', 'Awaiting Recommendation'], ['TEST-2026-1003', 'A Synthetic Paper About Computing Education', 'Awaiting Reviewer Selection']].map(([latestId, text, status]) => { const baseId = latestId.replace(/\.R\d+$/, ''); return [baseId, { baseId, latestId, site, title: text, status, firstSeen: at, lastSeen: at, seenOn: ['manuscript'] }]; })),
};
const area = (data, name) => ({
  async get(key) { return key === null ? structuredClone(data) : Object.fromEntries((Array.isArray(key) ? key : [key]).map((k) => [k, structuredClone(data[k])])); },
  async set(values) { const changes = {}; for (const [k, v] of Object.entries(values)) { changes[k] = { oldValue: data[k], newValue: v }; data[k] = structuredClone(v); } changed.emit(changes, name); },
  async remove(key) { for (const k of Array.isArray(key) ? key : [key]) { delete data[k]; changed.emit({ [k]: {} }, name); } },
});
const storage = { local: area(local, 'local'), sync: area({ [KEY.settings]: { ...DEFAULT_SETTINGS, displayName: 'Pat Editor' } }, 'sync'), session: area({ [KEY.tab(1)]: { result: { manuscript: { id, baseId: id, title, reviewers: [] }, manuscriptIds: [], site, warnings: [] }, reason: 'synthetic fixture' } }, 'session'), onChanged: changed };
globalThis.chrome = {
  storage,
  tabs: { query: async () => [{ id: 1, url }], get: async () => ({ id: 1, url }), onActivated: event(), onUpdated: event(), async sendMessage(_tab, message) { if (message.type === 'ping') return { version: __EMC_DEMO_VERSION__ }; throw new Error(`Navigation is unavailable in the synthetic panel: ${message.type}`); } },
  windows: { onFocusChanged: event() },
  runtime: {
    getManifest: () => ({ version: __EMC_DEMO_VERSION__, permissions: [] }),
    getURL: (path) => new URL(path, location.href).href,
    async sendMessage(message) { if (message.type !== 'notes') throw new Error(`Unsupported synthetic message: ${message.type}`); const notes = local[KEY.notes]; await storage.local.set({ [KEY.notes]: { ...notes, [message.m]: applyNoteOp(notes[message.m] ?? [], message.op) } }); return { ok: true }; },
  },
};
await import('../../extension/entrypoints/sidepanel/main');

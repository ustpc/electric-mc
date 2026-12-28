// What a parse, a version lookup or a PDF tells the manuscript database
// (lib/db.ts). Pure, so it can be tested on synthetic parses.

import type { ParseResult } from '../parsers/types';
import type { VersionInfo } from './milestones';
import type { Observation } from './db';

const realAe = (s: string | undefined) => (s && !/not assigned/i.test(s) ? s : undefined);
const trimTo = (s: string | undefined, n: number) => (s ? s.slice(0, n) : undefined);

const MC_DATE = /\b\d{1,2}-[A-Z][a-z]{2}-\d{4}\b/;

/** Type, authors and date submitted from a manuscript list's own columns, where it has them. */
function listColumns(cells: Record<string, string> | undefined): Observation['listFields'] {
  if (!cells) return undefined;
  const col = (re: RegExp) => Object.entries(cells).find(([h]) => re.test(h))?.[1]?.trim() || undefined;
  const type = col(/^(manuscript )?type$/i);
  // A list may show only the submitting author; it fills an empty Authors only.
  const authors = col(/^(authors?|author\(s\)|submitting author)$/i);
  const submitted = MC_DATE.exec(col(/^(date )?submitted$/i) ?? '')?.[0];
  const out = { type: type && !/[\r\n]/.test(type) ? type.slice(0, 200) : undefined, authors: trimTo(authors, 2000), submitted };
  return out.type || out.authors || out.submitted ? out : undefined;
}

/** One observation per manuscript the page shows: its details, or each row of a manuscript list. */
export function observationsFromParse(r: ParseResult, extras?: { abstract?: string; keywords?: string }): Observation[] {
  const out: Observation[] = [];
  const page = r.breadcrumb[r.breadcrumb.length - 1] ?? r.heading ?? '';
  if (r.manuscript) {
    const m = r.manuscript;
    out.push({
      site: r.site,
      baseId: m.baseId,
      id: m.id,
      fields: {
        title: m.title,
        type: m.type,
        authors: m.authors,
        status: m.status,
        submitted: m.submitted,
        ae: realAe(m.handlingEditor),
        reviewers: m.reviewers.length || undefined,
        abstract: trimTo(extras?.abstract, 6000),
        keywords: trimTo(extras?.keywords, 1000),
      },
      event: { kind: 'viewed', detail: page ? { page: page.slice(0, 80) } : undefined },
    });
  }
  // Only real manuscript lists: a Manuscript Details page's Notes table also lists IDs.
  if (r.pageType === 'queue-list') {
    for (const row of r.rows ?? []) {
      out.push({
        site: r.site,
        baseId: row.baseId,
        id: row.id,
        fields: { title: row.title, status: row.status, queue: r.heading ?? undefined },
        listFields: listColumns(row.cells),
        event: { kind: 'listed', detail: r.heading ? { list: r.heading.slice(0, 80) } : undefined },
      });
    }
  }
  return out;
}

/** An earlier version's AE, status and dates, read by the content script. */
export function observationFromVersion(site: string | null, baseId: string, id: string, ae?: string, status?: string, info?: VersionInfo): Observation {
  return {
    site,
    baseId,
    id,
    fields: { ae: realAe(ae ?? info?.ae), status, submitted: info?.submitted, decided: info?.responded, coChair: info?.coChair },
  };
}

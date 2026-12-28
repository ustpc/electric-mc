// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractRows } from '../parsers/extract';
import { observationsFromParse } from '../lib/dbobserve';

// Synthetic markup shaped like MC's queue lists, where each manuscript takes
// two rows under a two-line header (names and titles are made up).
const PAGE = `<table>
<tr><th>Manuscript ID</th><th>Manuscript Title</th><th rowspan="2">Date Submitted</th><th rowspan="2">Status</th></tr>
<tr><th>Manuscript Type</th><th>Submitting Author</th></tr>
<tr><td>TEST-26-01-1000</td><td>This is a test!</td><td rowspan="2">01-Dec-2026</td><td rowspan="2">In Review</td></tr>
<tr><td>Opinion</td><td>Example, Pat</td></tr>
<tr><td>TEST-26-01-1001</td><td>Another test</td><td rowspan="2">02-Dec-2026</td><td rowspan="2">In Review</td></tr>
<tr><td>Viewpoint</td><td>Sample, Lee</td></tr>
</table>`;

describe('two-row manuscript lists', () => {
  it('reads the type and submitting author from each manuscript\'s second row', () => {
    document.body.innerHTML = PAGE;
    const rows = extractRows(document).value;
    expect(rows.map((r) => [r.id, r.cells['manuscript type'], r.cells['submitting author'], r.cells['date submitted']])).toEqual([
      ['TEST-26-01-1000', 'Opinion', 'Example, Pat', '01-Dec-2026'],
      ['TEST-26-01-1001', 'Viewpoint', 'Sample, Lee', '02-Dec-2026'],
    ]);
    const obs = observationsFromParse({ site: 'testj', pageType: 'queue-list', breadcrumb: [], heading: null, rows } as unknown as Parameters<typeof observationsFromParse>[0]);
    expect(obs[0]!.listFields).toEqual({ type: 'Opinion', authors: 'Example, Pat', submitted: '01-Dec-2026' });
  });
});

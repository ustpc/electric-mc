// @vitest-environment node
// Check public XML extraction used by the local AE-profile builder.
// Synthetic records cover inline formatting, entities and optional years.
// Malformed XML and external entities must fail rather than be reinterpreted.
// Parsing is local and inert; tests perform no network or profile lookups.
// The extension test Makefile target runs these alongside the other regressions.
import { describe, expect, it } from 'vitest';
import { parseDblpWorks } from '../tools/ae-profiles/dblp';

describe('DBLP XML extraction', () => {
  it('reads inline title text and decodes XML entities once', () => {
    const xml = '<dblpperson><r><article><title>A Synthetic Paper About <i>n</i><sup>2</sup> &amp; &#x3b1;</title><year>2026</year></article></r>'
      + '<r><article><title>A Synthetic Paper About &amp;lt;script&amp;gt;</title></article></r></dblpperson>';
    expect(parseDblpWorks(xml)).toEqual([
      { title: 'A Synthetic Paper About n2 & α', year: 2026, source: 'DBLP' },
      { title: 'A Synthetic Paper About &lt;script&gt;', year: undefined, source: 'DBLP' },
    ]);
  });

  it('skips empty titles and leaves unknown years unset', () => {
    expect(parseDblpWorks('<dblpperson><r><title> </title></r><r><year>2026</year></r>'
      + '<r><title>A Synthetic Paper About Years</title><year>unknown</year></r></dblpperson>'))
      .toEqual([{ title: 'A Synthetic Paper About Years', year: undefined, source: 'DBLP' }]);
  });

  it.each([
    '<dblpperson><r><title>broken</r></dblpperson>',
    '<!DOCTYPE dblpperson [<!ENTITY external SYSTEM "https://example.org/never-fetch">]><dblpperson><r><title>&external;</title></r></dblpperson>',
  ])('rejects malformed XML and unresolved external entities', (xml) => {
    expect(() => parseDblpWorks(xml)).toThrow();
  });
});

// Extract public publication records for the local AE-profile builder.
// Parse DBLP XML with the existing jsdom dependency instead of stripping tags.
// textContent preserves inline title text and decodes XML entities once.
// Default jsdom settings execute no scripts and fetch no external resources.
// Return plain bibliographic data; malformed XML fails rather than being guessed.
import { JSDOM } from 'jsdom';

interface DblpWork {
  title: string;
  year?: number;
  source: 'DBLP';
}

export function parseDblpWorks(xml: string): DblpWork[] {
  const dom = new JSDOM(xml, { contentType: 'text/xml' });
  try {
    const works: DblpWork[] = [];
    for (const record of dom.window.document.querySelectorAll('r')) {
      const title = record.querySelector('title')?.textContent.trim();
      const year = record.querySelector('year')?.textContent.trim() ?? '';
      if (title) works.push({ title, year: /^\d{4}$/.test(year) ? Number(year) : undefined, source: 'DBLP' });
    }
    return works;
  } finally {
    dom.window.close();
  }
}

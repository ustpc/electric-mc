// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { countPdfWords, countWords, frontMatterEnd, type PageText } from '../lib/wordcount';
import { pdfPages } from '../lib/pdftext';
import { describeCount } from '../lib/pdfcount';
import { fakeManuscript, makePdf, type Run } from './makepdf';

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;

const read = (runs: Run[][]) => pdfPages(pdfjs, makePdf(runs));

describe('countWords', () => {
  it('counts tokens with letters or digits and joins words hyphenated across lines', () => {
    expect(countWords(['The quick — brown fox, 2024.', 'jumps over the manu-', 'script and the Non-', 'Western dog'])).toBe(14);
  });
});

describe('countPdfWords on a made-up proof PDF', () => {
  it('skips the cover page, line numbers, headers, footers and references', async () => {
    const { runs, bodyWords } = fakeManuscript();
    const r = countPdfWords(await read(runs));
    expect(r.pages).toBe(4);
    expect(r.lineNumbers).toBe(40 + 40 + 20);
    expect(r.versions).toHaveLength(1);
    expect(r.versions[0]).toMatchObject({ from: 2, to: 4, endsAt: { page: 4, heading: 'references' } });
    expect(r.words).toBe(bodyWords);
    expect(r.versions[0]!.allWords).toBeGreaterThan(bodyWords);
  });

  it('counts only the first copy when the PDF holds the article twice', async () => {
    const { runs, bodyWords } = fakeManuscript({ copies: 2 });
    const r = countPdfWords(await read(runs));
    expect(r.versions.map((v) => [v.from, v.to, v.words])).toEqual([[2, 4, bodyWords], [5, 7, bodyWords]]);
    expect(r.words).toBe(bodyWords);
  });

  it('finds a marked-up second copy that differs a little from the first', async () => {
    const { runs, bodyWords } = fakeManuscript({ copies: 2 });
    // The second copy's first page: every fourth line changed.
    const changed = runs[4]!.map((run, k) => (run.x === 60 && k % 8 === 3 ? { ...run, text: 'inserted words replace this line here now' } : run));
    runs[4] = changed;
    const r = countPdfWords(await read(runs));
    expect(r.versions).toHaveLength(2);
    expect(r.versions[1]!.from).toBe(5);
    expect(r.words).toBe(bodyWords);
  });

  it('keeps a column of figures inside the text', async () => {
    const { runs, bodyWords } = fakeManuscript({ bodyPages: 2 });
    const figures = [7, 3, 12, 5, 9, 1, 8];
    figures.forEach((n, k) => runs[1]!.push({ x: 300, y: 300 - k * 17 + 8, text: String(n) }));
    const r = countPdfWords(await read(runs));
    expect(r.words).toBe(bodyWords + figures.length);
  });

  it('drops line numbers in a gutter between two columns', () => {
    const items = [];
    for (let l = 0; l < 30; l++) {
      const y = 700 - l * 14;
      items.push({ str: 'left column words here', x: 50, y, w: 240, h: 10 });
      items.push({ str: String(l + 1), x: 300, y, w: 10, h: 10 });
      items.push({ str: 'right column words too', x: 320, y, w: 240, h: 10 });
    }
    const pages: PageText[] = [{ width: 612, height: 792, items: [] }, { width: 612, height: 792, items }];
    const r = countPdfWords(pages);
    expect(r.lineNumbers).toBe(30);
    expect(r.words).toBe(30 * 8);
  });

  it('says so when there is no text', async () => {
    const r = countPdfWords(await read([[], [], []]));
    expect(r.words).toBe(0);
    expect(describeCount(r).head).toBe('No text to count');
  });
});

describe('describeCount', () => {
  it('gives the count and where it came from', () => {
    const d = describeCount({ words: 2898, pages: 6, lineNumbers: 280, emptyPages: 0, versions: [{ from: 2, to: 6, words: 2898, allWords: 3285, endsAt: { page: 6, heading: 'references' } }] });
    expect(d.head).toBe('2,898 words');
    expect(d.detail).toContain('up to "references" on page 6');
    expect(d.detail).toContain('3,285 including references.');
    expect(d.detail).toContain('(Cover page and marginal line numbers excluded from count.)');
  });
  it('mentions a second copy', () => {
    const v = { words: 2488, allWords: 2706 };
    const d = describeCount({ words: 2488, pages: 9, lineNumbers: 480, emptyPages: 0, versions: [{ from: 2, to: 5, ...v }, { from: 6, to: 9, ...v }] });
    expect(d.detail).toContain('2 copies of the article; only the first is counted (pages 6-9: 2,488)');
  });
});

describe('countPdfWords on text whose fonts hide the letters', () => {
  // A made-up layout like a proof whose fonts map every letter to another and
  // the space to U+0001: one item per line, so the gaps are in the text itself.
  const code = (s: string) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c === 'z' || c === 'Z' ? -25 : 1)));
  const WORDS = 'the quick brown fox jumps over a lazy dog while editors read this test manuscript about synthetic examples'.split(' ');
  const line = (n: number) => Array.from({ length: 12 }, (_, i) => WORDS[(n * 7 + i) % WORDS.length]).join(' ');
  const page = (lines: string[]): PageText => ({
    width: 612,
    height: 792,
    items: lines.map((t, n) => ({ str: code(t).replace(/ /g, '\u0001'), x: 72, y: 720 - n * 14, w: 400, h: 10 })),
  });
  const cover: PageText = { width: 612, height: 792, items: [{ str: 'Cover', x: 72, y: 700, w: 50, h: 10 }] };

  it('counts the words between U+0001 gaps and stops at a heading found by its letter pattern', () => {
    const body = Array.from({ length: 40 }, (_, n) => line(n));
    const more = Array.from({ length: 25 }, (_, n) => line(n * 3 + 1).split(' ').reverse().join(' '));
    const r = countPdfWords([cover, page(body), page([...more.slice(0, 20), 'Acknowledgments', ...more.slice(20)])]);
    expect(r.garbled).toBe(true);
    expect(r.words).toBe(60 * 12);
    expect(r.versions[0]!.endsAt).toEqual({ page: 3, heading: 'acknowledgments' });
    expect(describeCount(r).detail).toMatch(/fonts hide its letters/);
  });

  it('leaves readable text alone', () => {
    const readable = (lines: string[]): PageText => ({ ...page([]), items: lines.map((t, n) => ({ str: t, x: 72, y: 720 - n * 14, w: 400, h: 10 })) });
    const body = Array.from({ length: 40 }, (_, n) => line(n));
    const r = countPdfWords([cover, readable(body), readable(body.map((l) => l.split(' ').reverse().join(' ')))]);
    expect(r.garbled).toBeUndefined();
    expect(r.words).toBe(80 * 12);
  });
});

describe('countPdfWords on a made-up ACM-style proof', () => {
  // A small journal page (486 x 720) like ACM's: a diagonal watermark on
  // every page, running heads that alternate (authors on even pages, title on
  // odd ones) set lower than the usual header band, title/authors/abstract
  // closed by "ACM Reference Format", and the author addresses and copyright
  // at the foot of the first page.
  const W = 486;
  const H = 720;
  const vocab = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'theta', 'kappa', 'lambda', 'sigma'];
  const line = (n: number) => Array.from({ length: 10 }, (_, k) => vocab[(n * 3 + k) % vocab.length]! + String.fromCharCode(97 + ((n + k) % 26))).join(' ');
  function proof(): { runs: Run[][]; bodyWords: number; frontWords: number } {
    let body = 0;
    let n = 0;
    const page = (p: number, top: Run[], lines: number, bottom: Run[] = []): Run[] => {
      const runs: Run[] = [{ x: 140, y: 490, text: 'Not For Circulation', size: 48, angle: -55 }, { x: 8, y: 701, text: `Folio ${p} of 3` }, ...top];
      let y = 625;
      for (let l = 0; l < lines; l++, y -= 13) {
        runs.push({ x: 2, y, text: String(l + 1) }, { x: 40, y, text: line(n++) });
        body += 10;
      }
      return [...runs, ...bottom];
    };
    const frontMatter = [
      'A Made-Up Title About Synthetic Tests',
      'PAT EXAMPLE and SAM SAMPLE, Example University',
      'This made-up abstract says what the article argues in a few words.',
      'ACM Reference Format:',
      'Pat Example and Sam Sample. 2026. A Made-Up Title. 3 pages. https://doi.org/10.1145/nnnnnnn.',
      'nnnnnnn',
    ];
    const frontWords = countWords(frontMatter);
    const first = page(1, frontMatter.map((text, k) => ({ x: 40, y: 690 - k * 10, text })), 20, [
      { x: 40, y: 200, text: "Authors' Contact Information: Pat Example, pat@example.org; Sam Sample, sam@example.org." },
      { x: 40, y: 190, text: 'Permission to make digital or hard copies of all or part of this work is granted without fee.' },
      { x: 40, y: 180, text: 'Copyright 2026 held by the owner/author(s).' },
    ]);
    const second = page(2, [{ x: 40, y: 652, text: '2 Pat Example and Sam Sample' }], 40);
    const third = page(3, [{ x: 40, y: 652, text: 'A Made-Up Title About Synthetic Tests 3' }], 15, [
      { x: 40, y: 380, text: 'References', size: 12 },
      { x: 40, y: 366, text: '[1] A. Author. A made-up reference. 2020.' },
    ]);
    const cover: Run[] = [{ x: 100, y: 700, text: 'Made-up cover sheet' }];
    return { runs: [cover, first, second, third], bodyWords: body, frontWords };
  }

  it('drops the watermark, the alternating running heads, the front matter and the copyright notes', async () => {
    const { runs, bodyWords, frontWords } = proof();
    const pages = await pdfPages(pdfjs, makePdf(runs, W, H));
    expect(pages[1]!.items.find((i) => i.str === 'Not For Circulation')?.rotated).toBe(true);
    const r = countPdfWords(pages);
    expect(r.versions[0]!.frontMatter).toBe(frontWords);
    expect(r.notes).toBe(9 + 18 + 6);
    expect(r.words).toBe(bodyWords);
    expect(describeCount(r).detail).toContain(`title, authors and abstract (${frontWords} words)`);
  });

  it('leaves the front matter in when there is no ACM Reference Format', async () => {
    const { runs, bodyWords, frontWords } = proof();
    runs[1] = runs[1]!.filter((r) => !/^ACM Reference Format|^Pat Example and Sam Sample\. 2026|^nnnnnnn$/.test(r.text));
    const r = countPdfWords(await pdfPages(pdfjs, makePdf(runs, W, H)));
    expect(r.versions[0]!.frontMatter).toBeUndefined();
    expect(r.words).toBe(bodyWords + frontWords - countWords(['ACM Reference Format:', 'Pat Example and Sam Sample. 2026. A Made-Up Title. 3 pages. https://doi.org/10.1145/nnnnnnn.', 'nnnnnnn']));
  });
});

describe('frontMatterEnd', () => {
  it('ends after the citation and a DOI broken across lines', () => {
    expect(frontMatterEnd(['Title', 'ACM Reference Format:', 'A. Author. 2026. Title. https://doi.org/10.1145/nnn.', 'nnn', 'Body'])).toBe(4);
    expect(frontMatterEnd(['Title', 'ACM Reference Format:', 'A. Author. 2026. Title. https://doi.org/10.1145/nnn', 'Body starts here'])).toBe(3);
    expect(frontMatterEnd(['Title', 'Body without a citation'])).toBe(0);
  });
});

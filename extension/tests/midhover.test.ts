// @vitest-environment jsdom
// MID hover cards: the card's lines and the right-click context. Synthetic IDs only.
import { describe, expect, it, vi } from 'vitest';
import { cardLines, installMidHover, midAt, siteFromAttribute } from '../lib/midhover';
import type { Summary } from '../lib/db';

const S: Summary = { site: 'mc.manuscriptcentral.com', baseId: 'CACM-24-04-1000', latestId: 'CACM-24-04-1000.R2', title: 'This is a test!', authors: 'A. Author; B. Writer', words: 1234, wordsFor: 'CACM-24-04-1000.R1', status: 'Under review', lastSeen: '2026-12-18T00:00:00Z' };

/** jsdom has no layout: give the text one box covering the whole window, and a caret at `offset`. */
function stubCaret(doc: Document, node: Text, offset: number) {
  (doc as unknown as { caretRangeFromPoint: () => Range }).caretRangeFromPoint = () => {
    const r = doc.createRange();
    r.setStart(node, offset);
    return r;
  };
  Range.prototype.getClientRects = function () {
    return [{ left: 0, right: 1000, top: 0, bottom: 1000 }] as unknown as DOMRectList;
  };
}

describe('MID hover cards', () => {
  it('lists title, authors, words (naming the counted version) and status', () => {
    const lines = cardLines('CACM-24-04-1000.R2', S).map((l) => l.text);
    expect(lines).toEqual(['CACM-24-04-1000.R2', 'This is a test!', 'A. Author; B. Writer', '1,234 words (CACM-24-04-1000.R1)', 'Under review', 'Right-click for Electric MC: Audit']);
  });

  it('names the journals, and nothing else, when several use the ID', () => {
    const lines = cardLines('CACM-24-04-1000', { site: '', baseId: 'CACM-24-04-1000', latestId: 'CACM-24-04-1000', lastSeen: '', ambiguous: ['onej', 'twoj'] }).map((l) => l.text);
    expect(lines[1]).toMatch(/onej, twoj/);
    expect(lines).toHaveLength(3);
  });

  it('reads the journal of an MID on an extension page from data-site', () => {
    document.body.innerHTML = '<table><tr data-site="twoj"><td><a>CACM-24-04-1000</a></td></tr></table><p>CACM-24-04-1000</p>';
    const text = document.querySelector('a')!.firstChild as Text;
    stubCaret(document, text, 2);
    const context = vi.fn();
    const off = installMidHover(document, { siteOf: siteFromAttribute, lookup: () => Promise.resolve({}), context });
    document.querySelector('a')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }));
    expect(context).toHaveBeenLastCalledWith('CACM-24-04-1000', 'twoj');
    stubCaret(document, document.querySelector('p')!.firstChild as Text, 2);
    document.querySelector('p')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }));
    expect(context).toHaveBeenLastCalledWith('CACM-24-04-1000', null);
    off();
  });

  it('says so when the database knows nothing yet', () => {
    expect(cardLines('CACM-24-04-1001', undefined)[1]?.text).toMatch(/Not in the manuscript database yet/);
  });

  it('finds the MID, with its revision, under the pointer', () => {
    document.body.innerHTML = '<p>See CACM-24-04-1000.R2 today</p>';
    const text = document.querySelector('p')!.firstChild as Text;
    stubCaret(document, text, 8);
    expect(midAt(document, 10, 10)).toBe('CACM-24-04-1000.R2');
    stubCaret(document, text, 1);
    expect(midAt(document, 10, 10)).toBeNull();
  });

  it('tells the background which MID was right-clicked, and nothing once removed', () => {
    document.body.innerHTML = '<p>CACM-24-04-1000</p>';
    stubCaret(document, document.querySelector('p')!.firstChild as Text, 3);
    const context = vi.fn();
    const off = installMidHover(document, { lookup: () => Promise.resolve({}), context });
    document.querySelector('p')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }));
    expect(context).toHaveBeenCalledWith('CACM-24-04-1000', undefined);
    off();
    document.querySelector('p')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }));
    expect(context).toHaveBeenCalledTimes(1);
  });
});

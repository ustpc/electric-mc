// Exercise the trust boundary when Electric MC restores MC's navigation images.
// Page-owned marker attributes can be replaced after the extension saves them.
// Both document and queue arrows must reject active or malformed saved URLs.
// Real DOM elements exercise each on/off path without replacing browser APIs.
// Synthetic URLs only; no Manuscript Central pages or network requests are used.
import { describe, expect, it } from 'vitest';
import { enlargeNavArrows, enlargePagerArrows } from '../lib/restyle';

describe.each([
  ['document', 'data-emc-src', enlargeNavArrows],
  ['queue', 'data-emc-pager-src', enlargePagerArrows],
] as const)('%s image restoration', (_kind, attribute, apply) => {
  const page = () => {
    document.body.innerHTML = '<table><tr><td>Manuscripts 1-10 of 19 <a><img alt="Next Document" src="/images/en_US/icons/right_arrow.gif"></a></td></tr></table>';
    return document.querySelector('img')!;
  };

  it.each(['javascript:alert(1)', ' \nJaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>',
    'file:///private/tmp/example.gif', 'http://[invalid', ''])('discards the saved URL %s', (url) => {
    const img = page();
    apply(document, true);
    expect(img.hasAttribute(attribute)).toBe(true);
    img.setAttribute(attribute, url);
    apply(document, false);
    expect(img.hasAttribute('src')).toBe(false);
    expect(img.hasAttribute(attribute)).toBe(false);
    expect(img.style.width).toBe('');
    expect(img.style.height).toBe('');
  });

  it.each(['/images/en_US/icons/right_arrow.gif?x=1&y=2', 'https://example.org/arrow.gif'])('restores a normal image at %s', (url) => {
    const img = page();
    img.setAttribute('src', url);
    apply(document, true);
    apply(document, false);
    expect(img.src).toBe(new URL(url, document.baseURI).href);
  });
});

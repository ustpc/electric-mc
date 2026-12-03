// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyRestyle, clearRestyle, findColumn } from '../lib/restyle';

function page(): Document {
  // The live document, since parsed documents have no window for computed styles.
  const d = document;
  clearRestyle(d);
  d.documentElement.innerHTML = `<head></head><body style="font-size:11px">
      <div id="top">MC</div>
      <table id="col" width="850" align="center"><tr><td>
        <table id="inner" width="850"><tr><td id="cell">${'Manuscript text '.repeat(40)}</td>
        <td id="small" style="font-size:9px">small</td></tr></table>
      </td></tr></table></body>`;
  Object.defineProperty(d.documentElement, 'clientWidth', { value: 1600, configurable: true });
  const widths: Record<string, number> = { col: 850, inner: 850 };
  for (const el of Array.from(d.body.querySelectorAll('*'))) {
    (el as HTMLElement).getBoundingClientRect = () => ({ width: widths[el.id] ?? 100 }) as DOMRect;
  }
  return d;
}

describe('restyle', () => {
  it('finds the fixed, centered column and widens it with its inner tables', () => {
    const d = page();
    expect(findColumn(d)?.id).toBe('col');
    applyRestyle(d, { fullWidth: true, fontSize: 0 });
    expect(d.getElementById('col')!.getAttribute('data-emc-wide')).toBe('outer');
    expect(d.getElementById('inner')!.getAttribute('data-emc-wide')).toBe('inner');
    expect(d.getElementById('emc-restyle-style')!.textContent).toContain('calc(100vw - 1in)');
    applyRestyle(d, { fullWidth: false, fontSize: 0 });
    expect(d.querySelector('[data-emc-wide]')).toBeNull();
    expect(d.getElementById('emc-restyle-style')).toBeNull();
  });

  it('scales text sizes without compounding and undoes it', () => {
    const d = page();
    applyRestyle(d, { fullWidth: false, fontSize: 14 });
    expect(d.body.style.fontSize).toBe('14px');
    const small = d.getElementById('small')!;
    expect(parseFloat(small.style.fontSize)).toBeCloseTo((9 * 14) / 11, 1);
    applyRestyle(d, { fullWidth: false, fontSize: 14 });
    applyRestyle(d, { fullWidth: false, fontSize: 16 });
    expect(d.body.style.fontSize).toBe('16px');
    expect(parseFloat(small.style.fontSize)).toBeCloseTo((9 * 16) / 11, 1);
    clearRestyle(d);
    expect(small.style.fontSize).toBe('');
    expect(d.querySelector('[data-emc-fs]')).toBeNull();
  });
});

describe('restyle on a captured page shape', () => {
  it('picks the centered 760px table, not the hidden dialog or scripts', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const html = readFileSync(join(__dirname, 'fixtures', 'queue-status-tables.html'), 'utf8');
    document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html>/, '').replace(/<\/html>\s*$/, '');
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const w = el.getAttribute('width');
      (el as HTMLElement).getBoundingClientRect = () => ({ width: w === '760' ? 760 : w === '350' ? 350 : 100 }) as DOMRect;
    }
    expect(findColumn(document)?.getAttribute('width')).toBe('760');
  });
});

describe('hide the page title column', () => {
  it('hides the title image row and the empty spacer cell, and brings them back', async () => {
    const { hidePageHeader } = await import('../lib/restyle');
    // Shaped like MC's layout (2026-10-18 capture); text is made up.
    document.body.innerHTML = `<table width="760"><tr><td><table width="100%"><tr>
        <td width="8%"><img src="/images/en_US/page_headers/search_results_header.gif"></td>
        <td width="75%" class="instructions">&nbsp;</td></tr></table></td></tr>
      <tr><td width="15%"></td><td width="85%"><p>${'Results table text '.repeat(20)}</p></td></tr></table>`;
    hidePageHeader(document, true);
    const header = document.querySelector('img')!.closest('tr')!;
    const spacer = document.querySelector('td[width="15%"]')!;
    expect(header.getAttribute('data-emc-hide')).toBe('header');
    expect(spacer.getAttribute('data-emc-hide')).toBe('spacer');
    expect(document.documentElement.hasAttribute('data-emc-hide-headers')).toBe(true);
    hidePageHeader(document, false);
    expect(document.documentElement.hasAttribute('data-emc-hide-headers')).toBe(false);
  });
});

describe('page header message written after load', () => {
  it('shows the header row again when MC writes a message beside the title image', async () => {
    const { hidePageHeader } = await import('../lib/restyle');
    // Shaped like MC's Create Account On The Fly popup; text is made up.
    document.body.innerHTML = `<table width="100%"><tr>
        <td width="8%"><img src="/images/en_US/page_headers/create_account_on_the_fly.gif"></td>
        <td width="75%" class="instructions">&nbsp;</td></tr></table>`;
    hidePageHeader(document, true);
    const row = document.querySelector('img')!.closest('tr')!;
    expect(row.getAttribute('data-emc-hide')).toBe('header');
    document.querySelector('td.instructions')!.textContent = 'This is a test message.';
    hidePageHeader(document, true);
    expect(row.hasAttribute('data-emc-hide')).toBe(false);
    expect(document.querySelector('img')!.closest('td')!.getAttribute('data-emc-hide')).toBe('header');
  });
});

describe('title column found by markup, not text length', () => {
  it('leaves a text-only left cell alone when the page has no title image', async () => {
    const { hidePageHeader } = await import('../lib/restyle');
    document.body.innerHTML = `<table width="760"><tr><td width="15%">View Manuscripts</td>
      <td width="85%"><p>${'Queue table text '.repeat(20)}</p></td></tr></table>`;
    hidePageHeader(document, true);
    expect(document.querySelector('[data-emc-hide]')).toBeNull();
  });
  it('never takes a form label beside a long comment box for the title column', async () => {
    const { hidePageHeader } = await import('../lib/restyle');
    // Shaped like another journal's decision form (2026-11-30 report); text is made up.
    document.body.innerHTML = `<table width="760"><tr><td><table width="100%"><tr>
        <td width="8%"><img src="/images/en_US/page_headers/manuscript_details_header.gif"></td>
        <td width="75%" class="instructions">&nbsp;</td></tr></table></td></tr>
      <tr><td width="15%"></td><td width="85%"><form><table>
        <tr><td width="30%">Reviewer 1 comments</td><td width="70%"><textarea name="R1">${'This is a test review. '.repeat(20)}</textarea></td></tr>
        <tr><td width="30%">Reviewer 2 comments</td><td width="70%"><textarea name="R2">Short.</textarea></td></tr>
      </table></form></td></tr></table>`;
    hidePageHeader(document, true);
    const labels = Array.from(document.querySelectorAll('td[width="30%"]'));
    expect(labels.every((td) => !td.hasAttribute('data-emc-hide'))).toBe(true);
    expect(document.querySelector('textarea')!.closest('td')!.firstElementChild!.tagName).toBe('TEXTAREA');
    // The real spacer is still found, and the title goes on top of the content cell.
    expect(document.querySelector('td[width="15%"]')!.getAttribute('data-emc-hide')).toBe('spacer');
    expect(document.querySelector('[data-electric-mc="page-title"]')!.parentElement!.getAttribute('width')).toBe('85%');
  });
});

describe('page title on top', () => {
  it('shows an image title as a heading at the top of the content, and takes it away when off', async () => {
    const { hidePageHeader } = await import('../lib/restyle');
    document.body.innerHTML = `<table width="760"><tr><td><table width="100%"><tr>
        <td width="8%"><img src="/images/en_US/page_headers/search_results_header.gif"></td>
        <td width="75%">&nbsp;</td></tr></table></td></tr>
      <tr><td width="15%"></td><td width="85%"><p>${'Results table text '.repeat(20)}</p></td></tr></table>`;
    hidePageHeader(document, true);
    hidePageHeader(document, true);
    const titles = document.querySelectorAll('[data-electric-mc="page-title"]');
    expect(titles.length).toBe(1);
    expect(titles[0]!.textContent).toBe('Search Results');
    expect(titles[0]!.parentElement!.getAttribute('width')).toBe('85%');
    hidePageHeader(document, false);
    expect(document.querySelector('[data-electric-mc="page-title"]')).toBeNull();
  });
  it('uses the image alt text when MC gives one', async () => {
    const { headerImageTitle } = await import('../lib/restyle');
    const img = document.createElement('img');
    img.src = '/images/en_US/page_headers/view_mss_header.gif';
    expect(headerImageTitle(img)).toBe('View Manuscripts');
    img.alt = 'Manuscripts Awaiting Decision';
    expect(headerImageTitle(img)).toBe('Manuscripts Awaiting Decision');
  });
});

describe('enlargeNavArrows', () => {
  it('redraws the previous/next document arrows twice as big, and puts MC\'s back when off', async () => {
    const { enlargeNavArrows, arrowImage } = await import('../lib/restyle');
    document.body.innerHTML = '<a href="#"><img src="/images/en_US/icons/prev_mss.gif" alt="Previous Document"></a> 7 / 8 <a href="#"><img src="/images/en_US/icons/next_mss.gif" alt="Next Document"></a><img src="/images/other.gif" id="other">';
    const [prev, next, other] = Array.from(document.querySelectorAll('img'));
    enlargeNavArrows(document, true);
    enlargeNavArrows(document, true);
    expect(prev!.getAttribute('src')).toBe(arrowImage('prev'));
    expect(next!.getAttribute('src')).toBe(arrowImage('next'));
    expect(next!.style.width).toBe('32px');
    expect(other!.getAttribute('src')).toBe('/images/other.gif');
    expect(decodeURIComponent(arrowImage('next'))).toContain('<svg');
    enlargeNavArrows(document, false);
    expect(next!.getAttribute('src')).toBe(new URL('/images/en_US/icons/next_mss.gif', document.baseURI).href);
    expect(prev!.getAttribute('src')).toBe(new URL('/images/en_US/icons/prev_mss.gif', document.baseURI).href);
    expect(next!.style.width).toBe('');
  });
});

describe('emphasizeVersionHistory', () => {
  const html = `<body style="font-size:11px"><div class="side">
      <div class="panel"><div class="panel-heading" id="head">Version History</div>
        <ul id="list"><li>XYZJ-26-07-1234.R1 <span id="date" style="font-size:10px">Submitted on 10-Oct-2026</span></li>
        <li><a href="#">XYZJ-26-07-1234</a> <a href="#" id="details">View Review Details</a></li></ul></div>
      <div id="other">Set My Search Preferences</div></div></body>`;

  it('makes the heading bold and the box one point larger, without compounding', async () => {
    const { emphasizeVersionHistory, applyRestyle, clearRestyle } = await import('../lib/restyle');
    clearRestyle(document);
    document.documentElement.innerHTML = html;
    const $ = (id: string) => document.getElementById(id)!;
    emphasizeVersionHistory(document, true);
    emphasizeVersionHistory(document, true);
    expect($('head').style.fontWeight).toBe('bold');
    expect($('head').style.fontSize).toBe('12.3px');
    expect($('date').style.fontSize).toBe('11.3px');
    expect($('details').style.fontSize).toBe('12.3px');
    expect($('other').style.fontSize).toBe('');
    // With the text-size preference, still one point above the scaled size.
    applyRestyle(document, { fullWidth: false, fontSize: 14 });
    emphasizeVersionHistory(document, true, 14);
    expect($('head').style.fontSize).toBe('15.3px');
    expect($('other').style.fontSize).toBe('');
    expect(document.body.style.fontSize).toBe('14px');
    applyRestyle(document, { fullWidth: false, fontSize: 14 });
    emphasizeVersionHistory(document, true, 14);
    expect($('head').style.fontSize).toBe('15.3px');
    emphasizeVersionHistory(document, false);
    expect($('head').style.fontWeight).toBe('');
    expect($('head').style.fontSize).toBe('');
  });

  it('leaves pages without a Version History box alone', async () => {
    const { emphasizeVersionHistory } = await import('../lib/restyle');
    document.documentElement.innerHTML = '<body><p id="p">Version History is explained in the help.</p></body>';
    emphasizeVersionHistory(document, true);
    expect(document.getElementById('p')!.style.fontSize).toBe('');
  });
});

describe('enlargePagerArrows', () => {
  it('redraws the grid page arrows twice as big, leaving the page picker alone', async () => {
    const { enlargePagerArrows, pagerImage } = await import('../lib/restyle');
    document.body.innerHTML = `<table><tr><td>Awaiting AE Assignment</td><td id="range">Manuscripts <select><option>11-12</option></select> of 12
      <a href="#" id="back"><img src="/images/en_US/icons/arrow_left.gif"></a> <a href="#" id="fwd"><img src="/images/en_US/icons/arrow_right.gif"></a></td></tr></table>
      <a href="#" id="other"><img src="/images/en_US/icons/arrow_left.gif"></a>`;
    enlargePagerArrows(document, true);
    enlargePagerArrows(document, true);
    expect(document.querySelector('#back img')!.getAttribute('src')).toBe(pagerImage('prev'));
    expect(document.querySelector('#fwd img')!.getAttribute('src')).toBe(pagerImage('next'));
    expect((document.querySelector('#fwd img') as HTMLElement).style.width).toBe('16px');
    expect(document.querySelector('#other img')!.getAttribute('src')).toBe('/images/en_US/icons/arrow_left.gif');
    enlargePagerArrows(document, false);
    expect(document.querySelector('#fwd img')!.getAttribute('src')).toBe(new URL('/images/en_US/icons/arrow_right.gif', document.baseURI).href);
  });

  it("enlarges MC's left_arrow.gif and right_arrow.gif even when the range is spread over cells", async () => {
    const { enlargePagerArrows, pagerImage } = await import('../lib/restyle');
    document.body.innerHTML = `<table><tr><td>Manuscripts</td><td><select><option>1-10</option></select></td><td>of 19</td>
      <td><a href="#" id="back"><img src="https://mc.example.org/images/en_US/icons/left_arrow.gif" width="5" height="9"></a></td>
      <td><a href="#" id="fwd"><img src="/images/en_US/icons/right_arrow.gif" width="5" height="9"></a></td></tr></table>`;
    const r = enlargePagerArrows(document, true);
    expect(r.arrows).toBe(2);
    expect(document.querySelector('#back img')!.getAttribute('src')).toBe(pagerImage('prev'));
    expect(document.querySelector('#fwd img')!.getAttribute('src')).toBe(pagerImage('next'));
    expect((document.querySelector('#fwd img') as HTMLElement).style.height).toBe('18px');
    enlargePagerArrows(document, false);
    expect(document.querySelector('#fwd img')!.getAttribute('src')).toBe(new URL('/images/en_US/icons/right_arrow.gif', document.baseURI).href);
  });

  it('draws arrowheads over icon-font arrows, in the same cell or the next one', async () => {
    const { enlargePagerArrows, pagerImage } = await import('../lib/restyle');
    document.body.innerHTML = `<table><tr><td>Manuscripts <select><option>1-10</option><option>11-19</option></select> of 19</td>
      <td><a href="#" id="back"><i class="fa fa-caret-left"></i></a><a href="#" id="fwd"><i class="fa fa-caret-right"></i></a></td></tr></table>`;
    const r = enlargePagerArrows(document, true);
    enlargePagerArrows(document, true);
    expect(r).toMatchObject({ holders: 1, arrows: 2 });
    expect(r.shapes[0]).toBe('a>i.fa.fa-caret-left');
    expect(document.querySelectorAll('#back img').length).toBe(1);
    expect(document.querySelector('#back img')!.getAttribute('src')).toBe(pagerImage('prev'));
    expect(document.querySelector('#fwd img')!.getAttribute('src')).toBe(pagerImage('next'));
    expect((document.querySelector('#fwd i') as HTMLElement).style.display).toBe('none');
    enlargePagerArrows(document, false);
    expect(document.querySelector('#fwd img')).toBeNull();
    expect((document.querySelector('#fwd i') as HTMLElement).style.display).toBe('');
  });
});

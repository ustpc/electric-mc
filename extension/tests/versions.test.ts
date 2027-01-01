// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { annotateVersionRow } from '../lib/versions';

describe('annotateVersionRow', () => {
  const row = () => {
    document.body.innerHTML = `<table><tr><td>XYZJ-26-01-1000</td><td><a href="#" id="switch">open</a></td></tr></table>`;
    return document.querySelector('tr')!;
  };

  it('shows a known AE as plain text', () => {
    annotateVersionRow(row(), 0, 'AE: Editor, Pat');
    const note = document.querySelector('[data-electric-mc="version-ae"]')!;
    expect(note.textContent).toBe('AE: Editor, Pat');
    expect(note.querySelector('a')).toBeNull();
  });

  it('makes an unknown AE a link that clicks the row\'s Switch Details link', () => {
    const tr = row();
    let clicked = 0;
    document.getElementById('switch')!.addEventListener('click', () => clicked++);
    annotateVersionRow(tr, 0, 'AE: open this version once to record it', document.getElementById('switch')!);
    const a = document.querySelector<HTMLAnchorElement>('[data-electric-mc="version-ae"] a')!;
    expect(a.textContent).toBe('AE: open this version once to record it');
    a.click();
    expect(clicked).toBe(1);
  });
});

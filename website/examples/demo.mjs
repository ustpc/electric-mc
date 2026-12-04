// Website screenshot fixture: invented manuscripts, people and journal chrome.
// Before states use MC-like controls without enhancements; radio and arrow
// geometry follows the user's generic UI references, with no real page data.
// After states call the actual extension functions, not reimplementations.
// MC navigation is represented by a local link to another synthetic fixture.
// Decorative cursor markers record clicks for the static radio screenshots.
// This module is bundled only for localhost previews, outside the extension
// and the published Zola site. Never replace its data with real MC captures.
import { applyRestyle, enlargeNavArrows } from '../../extension/lib/restyle';
import { textButtons } from '../../extension/lib/textbuttons';
import { watchRadioRows } from '../../extension/lib/radiorow';
import { singleResultAction } from '../../extension/lib/search';
import { pageClick } from '../../extension/lib/click';
import { applyAeMenu, defaultAeMenu } from '../../extension/lib/aemenu';
import { annotateEicRows } from '../../extension/lib/recommend';

const params = new URLSearchParams(location.search);
const feature = params.get('feature') ?? 'fonts';
const after = params.get('after') === '1';
const page = document.getElementById('page');
const title = 'A Synthetic Paper About Reliable Software';
const detail = `<h1>Manuscript Details</h1><table><tr><th>Manuscript ID</th><td>TEST-2026-1001</td></tr><tr><th>Title</th><td>${title}</td></tr><tr><th>Abstract</th><td>This invented example describes a method for checking software behavior. The authors compare repeatable experiments, record limitations, and report the results using synthetic data.</td></tr><tr><th>Status</th><td>Awaiting AE Assignment</td></tr></table>`;
const grid = `<h1>Awaiting AE Assignment</h1><table><tr><th>ID</th><th>Title</th><th>Status</th><th>Take Action</th></tr><tr><td>TEST-2026-1001</td><td>${title}</td><td>AE: Not Assigned</td><td><a href="?feature=opened">Take Action</a></td></tr></table>`;
const panel = (view) => `<iframe title="Electric MC ${view} — synthetic data" src="panel.html?view=${view}"></iframe>`;

switch (feature) {
  case 'fonts':
  case 'width':
  case 'opened':
    page.innerHTML = detail;
    if (after) applyRestyle(document, { fullWidth: feature === 'width', fontSize: feature === 'fonts' ? 16 : 0 });
    break;
  case 'buttons':
    page.innerHTML = `<h1>Manuscript Tools</h1><p>${title}</p><div class="toolbar"><a href="#edit"><img src="/images/en_US/buttons/edit.gif" width="18" height="18" alt="Edit"></a><a href="#note"><img src="/images/en_US/buttons/add_a_note.gif" width="18" height="18" alt="Add a Note"></a><a href="#save"><img src="/images/en_US/buttons/save.gif" width="18" height="18" alt="Save"></a></div>`;
    if (after) textButtons(document, true, 16);
    break;
  case 'arrows':
    page.classList.add('mc-arrow-example');
    page.innerHTML = `<div class="mc-page-bottom" aria-hidden="true"><div></div></div><nav class="mc-pagination" aria-label="Manuscript navigation"><a href="#previous"><img src="/images/en_US/icons/prev_mss.gif" width="24" height="24" alt="Previous Document"></a><span>1 / 20</span><a href="#next"><img src="/images/en_US/icons/next_mss.gif" width="24" height="24" alt="Next Document"></a></nav>`;
    await Promise.all(Array.from(page.querySelectorAll('img')).map((img) => img.decode()));
    if (after) enlargeNavArrows(document, true);
    break;
  case 'radio':
    page.classList.add('mc-radio-example');
    // Keep option text outside <label>: MC's missing label association is the
    // behavior this comparison demonstrates. aria-labelledby names each radio.
    page.innerHTML = `<fieldset><legend><span class="mc-collapse" aria-hidden="true">−</span>Co-Chair Recommends</legend><table>${['Accept', 'Minor Revision', 'Major Revision', 'Reject & Resubmit', 'Reject'].map((choice, index) => `<tr><td><input type="radio" name="decision" value="${index}" aria-labelledby="choice-${index}"></td><td id="choice-${index}">${choice.replaceAll('&', '&amp;')}</td></tr>`).join('')}</table></fieldset><h2 class="mc-comments">Comments</h2><label class="mc-comment-label" for="comments">Confidential Comments to the EIC</label><textarea id="comments" name="comments"></textarea>`;
    if (after) watchRadioRows(document, () => true);
    page.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('tr')?.querySelector('input[type="radio"]')) return;
      const rect = target.getBoundingClientRect();
      const frame = page.getBoundingClientRect();
      const cursor = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      cursor.setAttribute('class', 'mc-click-cursor');
      cursor.setAttribute('viewBox', '0 0 32 40');
      cursor.setAttribute('aria-hidden', 'true');
      cursor.setAttribute('focusable', 'false');
      cursor.style.setProperty('--click-x', `${(event.clientX || rect.left + rect.width / 2) - frame.left - page.clientLeft}px`);
      cursor.style.setProperty('--click-y', `${(event.clientY || rect.top + rect.height / 2) - frame.top - page.clientTop}px`);
      cursor.innerHTML = '<path class="click-rays" d="M-7 -6l-4 -4M3 -10v-6M-9 3h-6"/><path class="click-pointer" d="M3 2v27l7-7 6 13 6-3-6-12h12Z"/>';
      page.querySelector('.mc-click-cursor')?.remove();
      page.appendChild(cursor);
    });
    break;
  case 'notes':
    if (after) page.classList.add('panel-layout');
    page.innerHTML = `<div>${detail}</div>${after ? panel('notes') : '<div></div>'}`;
    break;
  case 'seen':
    page.classList.add('seen-docked');
    page.innerHTML = `<div class="mc-docked-page"><div class="mc-docked-content">${detail}</div></div><aside class="mc-docked-sidebar" aria-label="Electric MC side panel">${panel('seen')}</aside>`;
    page.querySelector('.mc-docked-page').prepend(document.querySelector('.journal'));
    break;
  case 'search': {
    page.innerHTML = `<h1>Manuscript Search</h1><p>1 manuscript found for TEST-2026-1001</p>${grid.replace('<h1>Awaiting AE Assignment</h1>', '')}`;
    if (after) {
      const result = singleResultAction(document);
      if (!result) throw new Error('Synthetic search fixture no longer matches the extension');
      pageClick(result.action);
    }
    break;
  }
  case 'team': {
    page.innerHTML = `${detail}<h2>Assign Associate Editor</h2><label for="ae">Associate Editor</label><br><select id="ae"><option value="">Select an AE (# Current Assignments)</option><option value="1">Editor, Pat (3)</option><option value="2">Editor, Robin (1)</option><option value="3">Editor, Taylor (2)</option><option value="4">Columnist, Morgan (2)</option><option value="5">Columnist, Casey (1)</option></select><br><button type="button">Assign</button>`;
    const person = (id, given, family, ae = true) => ({ id, given, family, ae, affiliations: [], expertise: '', links: [] });
    const team = { format: 'electric-mc-team', version: 1, name: 'Example Journal', updatedAt: '2026-01-15', leaders: [], sections: [{ id: 's1', name: 'Software systems', heads: ['pat'], aes: ['robin'] }, { id: 's2', name: 'Computing education', heads: [], aes: ['taylor'] }], columns: [{ id: 'c1', name: 'Data privacy', columnists: ['morgan'] }, { id: 'c2', name: 'Computing practice', columnists: ['casey'] }], people: [person('pat', 'Pat', 'Editor'), person('robin', 'Robin', 'Editor'), person('taylor', 'Taylor', 'Editor'), person('morgan', 'Morgan', 'Columnist', false), person('casey', 'Casey', 'Columnist', false)] };
    if (after && !applyAeMenu(document, { ...defaultAeMenu(), fontSize: 15, label: '{section} — {given} {family}', groups: [{ label: 'Section heads', take: ['heads'], bold: true }, { label: 'Associate Editors', take: ['aes'] }, { label: 'Columnists', take: ['columnists'] }] }, team)) throw new Error('Synthetic AE fixture no longer matches the extension');
    break;
  }
  case 'actions':
    page.innerHTML = grid;
    if (after) annotateEicRows(document, { 'TEST-2026-1001': { id: 'TEST-2026-1001', baseId: 'TEST-2026-1001', site: null, title, recommendation: 'Minor Revision', seen: '2026-01-15', kind: 'recommendation', role: 'cc' } });
    break;
  default: throw new Error(`Unknown synthetic feature: ${feature}`);
}

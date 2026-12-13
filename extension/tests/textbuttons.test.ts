import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEXT_BUTTONS, buttonFontPx, buttonName, textButtons } from '../lib/textbuttons';

const btns = () => Array.from(document.querySelectorAll<HTMLElement>('[data-electric-mc="textbtn"]'));

afterEach(() => {
  textButtons(document, false);
  document.body.innerHTML = '';
});

describe('text buttons', () => {
  it('reads the button name from the image src', () => {
    expect(buttonName('/images/en_US/buttons/commit_decision.gif')).toBe('commit_decision');
    expect(buttonName('https://mc.example/images/en_US/buttons/save.gif?x=1')).toBe('save');
    expect(buttonName('/images/en_US/icons/save.gif')).toBeNull();
    expect(buttonName(null)).toBeNull();
  });

  it('adds a labelled button beside known images and leaves unknown ones', () => {
    document.body.innerHTML = `
      <a href="#"><img src="/images/en_US/buttons/save.gif"></a>
      <a href="#"><img src="/images/en_US/buttons/commit_decision.gif"></a>
      <img src="/images/en_US/buttons/create_draft_email_done.gif">`;
    expect(textButtons(document, true).buttons).toBe(2);
    expect(btns().map((b) => b.textContent)).toEqual(['Save', 'Commit Decision']);
    expect(btns()[1]?.hasAttribute('data-primary')).toBe(true);
    expect(document.documentElement.hasAttribute('data-emc-textbtn-on')).toBe(true);
    // Running again adds nothing more.
    textButtons(document, true);
    expect(btns()).toHaveLength(2);
  });

  it('gives every button one size from the text size setting', () => {
    expect(buttonFontPx(0)).toBe(13);
    expect(buttonFontPx(16)).toBe(18);
    document.body.innerHTML = '<a href="#"><img src="/images/en_US/buttons/save.gif"></a>';
    textButtons(document, true, 16);
    expect(document.documentElement.style.getPropertyValue('--emc-textbtn-size')).toBe('18px');
  });

  it('passes a click on the text button to the image', () => {
    document.body.innerHTML = '<a href="#"><img src="/images/en_US/buttons/print.gif"></a>';
    const img = document.querySelector('img')!;
    const onImg = vi.fn();
    img.addEventListener('click', onImg);
    textButtons(document, true);
    btns()[0]?.click();
    expect(onImg).toHaveBeenCalledTimes(1);
  });

  it('gives the picture back when the src turns into one it does not know', async () => {
    document.body.innerHTML = '<a><img src="/images/en_US/buttons/create_draft_email.gif"></a>';
    textButtons(document, true);
    expect(btns()).toHaveLength(1);
    document.querySelector('img')!.setAttribute('src', '/images/en_US/buttons/create_draft_email_done.gif');
    await Promise.resolve();
    expect(btns()).toHaveLength(0);
    expect(document.querySelector('img')!.hasAttribute('data-emc-textbtn')).toBe(false);
  });

  it('turning it off removes the buttons', () => {
    document.body.innerHTML = '<a href="#"><img src="/images/en_US/buttons/edit.gif"></a>';
    textButtons(document, true);
    textButtons(document, false);
    expect(btns()).toHaveLength(0);
    expect(document.documentElement.hasAttribute('data-emc-textbtn-on')).toBe(false);
  });

  it('turns the "Invite All" checkbox beside Save into a text button that shows its state', () => {
    document.body.innerHTML = '<div id="cell"><input type="checkbox" name="all" checked> Invite All <img src="/images/en_US/buttons/save.gif"></div>';
    const box = document.querySelector('input')!;
    const onBox = vi.fn();
    box.addEventListener('click', onBox);
    expect(textButtons(document, true).buttons).toBe(2);
    const invite = btns()[0]!;
    expect(invite.textContent).toBe('☑ Invite All');
    expect(invite.getAttribute('aria-checked')).toBe('true');
    expect(box.hasAttribute('data-emc-textbtn')).toBe(true);
    expect(document.querySelector('[data-emc-textbtn-text]')!.textContent).toBe(' Invite All ');
    invite.click();
    expect(onBox).toHaveBeenCalledTimes(1);
    expect(box.checked).toBe(false);
    textButtons(document, true); // a later run keeps one button, with the new state
    expect(btns().filter((b) => b.textContent?.includes('Invite'))).toHaveLength(1);
    expect(invite.textContent).toBe('☐ Invite All');
    textButtons(document, false);
    expect(btns()).toHaveLength(0);
    expect(document.querySelector('[data-emc-textbtn-text]')).toBeNull();
    expect(document.getElementById('cell')!.textContent).toContain('Invite All');
  });

  it('finds the words in a label, and leaves other checkboxes alone', () => {
    document.body.innerHTML = '<input type="checkbox" id="a"><label for="a">Invite All</label><label><input type="checkbox"> Something else</label>';
    textButtons(document, true);
    expect(btns().map((b) => b.textContent)).toEqual(['☐ Invite All']);
    expect(document.querySelector('label[for]')!.hasAttribute('data-emc-textbtn-text')).toBe(true);
  });

  it('rescans a wrapping label after changing the native checkbox state', () => {
    document.body.innerHTML = '<label><input type="checkbox"> Invite All</label>';
    expect(textButtons(document, true).buttons).toBe(1);
    document.querySelector('input')!.checked = true;
    expect(textButtons(document, true).buttons).toBe(1);
    expect(btns().map((button) => button.textContent)).toEqual(['☑ Invite All']);
  });

  it('keeps an explicitly labelled checkbox distinct from the checkbox in the preceding cell', () => {
    document.body.innerHTML = '<table><tr><td><input type="checkbox" id="other"></td><td><label for="all">Invite All</label><input type="checkbox" id="all"></td></tr></table>';
    textButtons(document, true);
    expect(btns()).toHaveLength(1);
    expect(btns()[0]?.previousElementSibling?.id).toBe('all');
    document.body.innerHTML = '<table><tr><td><label for="other">Other</label><input type="checkbox" id="other"></td><td>Invite All</td></tr></table>';
    expect(textButtons(document, true).buttons).toBe(0);
    expect(document.getElementById('other')?.hasAttribute('data-emc-textbtn')).toBe(false);
  });

  it('finds "Invite All" in the next table cell or inside other markup', () => {
    document.body.innerHTML =
      '<table><tr id="row"><td><input type="checkbox" name="EN_MASSE_X"></td><td>&nbsp;<font><b>Invite All</b></font></td>' +
      '<td><img src="/images/en_US/buttons/save.gif"></td></tr>' +
      '<tr><td><input type="checkbox" name="r1"></td><td><input type="checkbox" name="r2"></td><td>Invite All</td></tr></table>';
    // r1 is passed over: r2 stands between it and the words, which are r2's.
    expect(textButtons(document, true).buttons).toBe(3);
    expect(btns().map((b) => b.textContent)).toEqual(['☐ Invite All', 'Save', '☐ Invite All']);
    expect(document.querySelector('[name=r1]')!.hasAttribute('data-emc-textbtn')).toBe(false);
    expect(document.querySelectorAll('[data-emc-textbtn-text]')).toHaveLength(2);
    textButtons(document, true);
    expect(btns()).toHaveLength(3);
    expect(document.querySelectorAll('[data-emc-textbtn-text]')).toHaveLength(2);
    textButtons(document, false);
    expect(document.querySelector('[data-emc-textbtn-text]')).toBeNull();
    expect(document.getElementById('row')!.textContent).toContain('Invite All');
  });

  it('follows a link whose words change after its button was made', () => {
    document.body.innerHTML = '<a href="#" id="l">Cancel and Close Window</a>';
    textButtons(document, true);
    expect(btns().map((b) => b.textContent)).toEqual(['Cancel and Close Window']);
    document.getElementById('l')!.textContent = 'Save and Send';
    textButtons(document, true);
    expect(btns().map((b) => b.textContent)).toEqual(['Save and Send']);
    expect(btns()[0]!.hasAttribute('data-primary')).toBe(true);
    document.getElementById('l')!.textContent = 'Something else';
    textButtons(document, true);
    expect(btns()).toHaveLength(0);
    expect(document.getElementById('l')!.hasAttribute('data-emc-textbtn')).toBe(false);
  });

  it('turns "Save and Send" and "Cancel and Close Window" links into text buttons', () => {
    document.body.innerHTML =
      '<div id="foot"><a href="#" id="send"><img src="/images/icons/check.gif"> Save and Send</a> ' +
      '<a href="/help" id="iconlink"><img src="/images/icons/help.gif" alt="Help"></a> <a href="#" id="cancel">Cancel and Close Window</a></div>';
    const onSend = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('send')!.addEventListener('click', onSend);
    expect(textButtons(document, true).buttons).toBe(2);
    expect(btns().map((b) => b.textContent)).toEqual(['Save and Send', 'Cancel and Close Window']);
    expect(btns()[0]!.hasAttribute('data-primary')).toBe(true);
    expect(document.getElementById('iconlink')!.hasAttribute('data-emc-textbtn')).toBe(false);
    btns()[0]!.click();
    expect(onSend).toHaveBeenCalledTimes(1);
    textButtons(document, true);
    expect(btns()).toHaveLength(2);
    textButtons(document, false);
    expect(btns()).toHaveLength(0);
    expect(document.querySelectorAll('[data-emc-textbtn]')).toHaveLength(0);
  });

  it('has one table entry per control, with no duplicates', () => {
    const keys = TEXT_BUTTONS.map((b) => `${b.kind}:${b.match}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const b of TEXT_BUTTONS) if (b.kind !== 'image') expect(b.match).toBe(b.match.toLowerCase());
  });
});

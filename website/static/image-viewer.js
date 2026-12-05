// Enlarge the public site's synthetic screenshots without navigating away.
// Original image links remain usable without JavaScript or native dialogs.
// Supported browsers replace those links with accessible preview buttons.
// One modal reuses the linked image, dimensions, alternative text and caption.
// Native dialog focus, Escape and form-based closing stay with the browser.
// A bounds-checked fallback supplies light dismiss where closedby is absent.
// This same-origin module stores no visitor data and loads no remote code.
const viewer = document.querySelector('#image-viewer');
if (viewer && typeof viewer.showModal === 'function') {
  const caption = viewer.querySelector('figcaption');
  const image = document.createElement('img');
  caption.before(image);
  for (const link of document.querySelectorAll('a[data-screenshot]')) {
    const thumbnail = link.querySelector('img');
    const source = new URL(link.href);
    if (!thumbnail || source.origin !== location.origin) continue;
    const description = link.closest('figure')?.querySelector('figcaption')?.textContent.trim() || thumbnail.alt;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'screenshot-trigger';
    button.dataset.screenshot = '';
    button.setAttribute('aria-label', `Enlarge screenshot: ${thumbnail.alt}`);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', viewer.id);
    button.append(...link.childNodes);
    button.addEventListener('click', () => {
      image.src = source.href;
      image.alt = thumbnail.alt;
      image.width = Number(thumbnail.getAttribute('width'));
      image.height = Number(thumbnail.getAttribute('height'));
      caption.textContent = description;
      button.focus({ preventScroll: true });
      viewer.showModal();
    });
    link.replaceWith(button);
  }
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (event) => {
      const r = viewer.getBoundingClientRect();
      return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
    };
    let pressedOutside = false;
    viewer.addEventListener('pointerdown', (event) => { pressedOutside = outside(event); });
    viewer.addEventListener('click', (event) => {
      if (pressedOutside && event.target === viewer && outside(event)) viewer.close();
      pressedOutside = false;
    });
  }
}

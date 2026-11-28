// Language switch. French lives in the HTML; English sits next to it in data-en* attributes:
//   data-en            → replaces the element's text (or the page <title>)
//   data-en-split      → replaces data-split (animated titles) and the text
//   data-en-phrases    → replaces data-phrases (rotating home headline)
//   data-en-text       → replaces data-text (menu hover label)
//   data-en-label      → replaces aria-label
//   data-en-content    → replaces content (meta description)
// The choice is remembered; switching reloads so every animation re-splits the new text.
// Must run before main.js / page.js.
(() => {
  let lang = 'fr';
  try { if (localStorage.getItem('indy-lang') === 'en') lang = 'en'; } catch (e) { /* storage off: French */ }

  document.querySelectorAll('.lang a[data-lang]').forEach(a => {
    if (a.dataset.lang === lang) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    a.addEventListener('click', e => {
      e.preventDefault();
      if (a.dataset.lang === lang) return;
      try { localStorage.setItem('indy-lang', a.dataset.lang); } catch (err) { /* ignore */ }
      location.reload();
    });
  });
  if (lang !== 'en') return;

  document.documentElement.lang = 'en';
  const each = (attr, fn) => document.querySelectorAll(`[${attr}]`).forEach(el => fn(el, el.getAttribute(attr)));
  each('data-en', (el, v) => { if (el.tagName === 'TITLE') document.title = v; else el.textContent = v; });
  each('data-en-split', (el, v) => { el.dataset.split = v; el.textContent = v.replace(/[[\]]/g, ''); });
  each('data-en-phrases', (el, v) => { el.dataset.phrases = v; });
  each('data-en-text', (el, v) => { el.dataset.text = v; });
  each('data-en-label', (el, v) => { el.setAttribute('aria-label', v); });
  each('data-en-content', (el, v) => { el.setAttribute('content', v); });
  each('data-en-placeholder', (el, v) => { el.setAttribute('placeholder', v); });
})();

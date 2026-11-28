(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  gsap.registerPlugin(ScrollTrigger);

  /* ---------- Menu: slides away while reading down, comes back as soon as you scroll up ---------- */
  const nav = document.querySelector('.nav');
  let lastY = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY, dy = y - lastY;
    if (Math.abs(dy) < 6) return; // ignore tiny jitters (trackpads)
    nav.classList.toggle('nav--hidden', dy > 0 && y > 140);
    lastY = y;
  }, { passive: true });

  /* ---------- Méthode: the pinned counter follows the step in view (also without motion) ---------- */
  const steps = $$('.mstep');
  if (steps.length) {
    const num = document.querySelector('.steps-num > span');
    let current = 0;
    const show = i => {
      if (i === current) return;
      const dir = i > current ? 1 : -1;
      current = i;
      steps.forEach((s, k) => s.classList.toggle('is-active', k === i));
      const label = String(i + 1).padStart(2, '0');
      if (reduce) { num.textContent = label; return; }
      gsap.killTweensOf(num);
      gsap.timeline()
        .to(num, { yPercent: -110 * dir, duration: 0.3, ease: 'expo.in' })
        .add(() => { num.textContent = label; })
        .fromTo(num, { yPercent: 110 * dir }, { yPercent: 0, duration: 0.7, ease: 'expo.out' });
    };
    steps[0].classList.add('is-active');
    steps.forEach((s, i) => ScrollTrigger.create({ trigger: s, start: 'top 55%', end: 'bottom 55%', onToggle: self => { if (self.isActive) show(i); } }));
    gsap.to('.steps-bar span', { scaleX: 1, ease: 'none', scrollTrigger: { trigger: '.steps-list', start: 'top 55%', end: 'bottom 55%', scrub: true } });
  }

  /* ---------- Contact form: no server, it opens the visitor's mail app with the message ready ---------- */
  const form = document.querySelector('.contact-form');
  if (form) {
    const en = document.documentElement.lang === 'en';
    const err = form.querySelector('.form-error');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const bad = [...form.querySelectorAll('[required]')].filter(el => !el.value.trim() || (el.type === 'email' && !el.checkValidity()));
      form.querySelectorAll('input, textarea').forEach(el => el.classList.toggle('is-invalid', bad.includes(el)));
      if (bad.length) {
        err.textContent = en ? 'Please fill in your name, a valid email and your message.' : 'Merci d\'indiquer votre nom, un e-mail valide et votre message.';
        bad[0].focus();
        return;
      }
      err.textContent = '';
      const subject = (en ? 'Website project — ' : 'Projet de site — ') + (f.commerce || f.nom);
      const body = `${f.message}\n\n— ${f.nom}${f.commerce ? ' · ' + f.commerce : ''}\n${f.email}`;
      location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    });
  }

  if (reduce) return;

  // empty project slots rise one after the other
  gsap.from('.slot', { y: 60, autoAlpha: 0, stagger: 0.12, duration: 1.4, scrollTrigger: { trigger: '.slots', start: 'top 85%' } });

  // step contents slide up as they arrive (transform only: their opacity belongs to the CSS active state)
  steps.forEach(s => gsap.from(s.querySelectorAll('.mstep-tag, .mstep-text, .mstep-out'), { y: 40, stagger: 0.1, duration: 1.25,
    scrollTrigger: { trigger: s, start: 'top 80%' } }));
  $$('.role').forEach(r => gsap.from(r.querySelectorAll('h3, li'), { autoAlpha: 0, y: 20, stagger: 0.08,
    scrollTrigger: { trigger: r, start: 'top 85%' } }));

  /* ---------- Reveals ---------- */
  $$('[data-split]').forEach(el => {
    const chars = window.splitText(el, el.dataset.split);
    gsap.from(chars, { yPercent: 115, rotate: 6, stagger: 0.03, duration: 1.4,
      scrollTrigger: { trigger: el, start: 'top 88%' } });
  });

  $$('[data-fade]').forEach(el => {
    gsap.from(el, { autoAlpha: 0, y: 30, duration: 1.25, delay: 0.2, scrollTrigger: { trigger: el, start: 'top 92%' } });
  });

  /* ---------- Manifeste: the lead sentence lights up word by word with the scroll ---------- */
  $$('[data-words]').forEach(el => {
    // split on normal spaces only, so "&nbsp;:" stays glued to its word
    el.innerHTML = el.textContent.trim().split(/[ \n\t]+/).map(w => `<span class="word">${w}</span>`).join(' ');
    gsap.fromTo(el.querySelectorAll('.word'), { opacity: 0.14 }, { opacity: 1, stagger: 0.1, ease: 'none',
      scrollTrigger: { trigger: el, start: 'top 80%', end: 'bottom 45%', scrub: true } });
  });
  $$('.principle').forEach(p => gsap.from(p.querySelectorAll('.principle-num, p'), { autoAlpha: 0, y: 24, stagger: 0.1, delay: 0.4,
    scrollTrigger: { trigger: p, start: 'top 85%' } }));

  /* ---------- Founders: names (the names themselves rise via data-split) ---------- */
  const fig = document.querySelector('.duo-figure');
  if (fig) {
    gsap.from(fig.querySelectorAll('.duo-person p'), { autoAlpha: 0, y: 20, stagger: 0.12, delay: 0.5,
      scrollTrigger: { trigger: fig, start: 'top 88%' } });
    // hovering a name fades the other one
    $$('.duo-person', fig).forEach(p => {
      p.addEventListener('pointerenter', () => { fig.dataset.focus = ''; p.classList.add('is-on'); });
      p.addEventListener('pointerleave', () => { delete fig.dataset.focus; p.classList.remove('is-on'); });
    });
  }

  $$('.trait').forEach(t => {
    gsap.timeline({ scrollTrigger: { trigger: t, start: 'top 88%' } })
      .from(t.querySelector('.trait-line'), { scaleX: 0, duration: 1.6, ease: 'expo.inOut' })
      .from(t.querySelectorAll('.trait-num, h3, p'), { autoAlpha: 0, y: 24, stagger: 0.08 }, 0.3);
  });
})();

(() => {
  const INTERVAL = 4; // secondes d'affichage de chaque phrase
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];

  // expo.out is the style guide's cubic-bezier(0.19, 1, 0.22, 1)
  gsap.defaults({ ease: 'expo.out', duration: 1.25 });

  /* ---------- Pointer physics, in shader space (height units, origin at centre, y up) ---------- */
  const P = { tx: 0, ty: 0, x: 0, y: 0, vx: 0, vy: 0, svx: 0, svy: 0, str: 0, ang: 0, seen: false, touch: false, last: 0 };
  const toP = (cx, cy) => [(cx / innerWidth - 0.5) * innerWidth / innerHeight, 0.5 - cy / innerHeight];

  /* ---------- Background: liquid glass drops over a flowing field, plus the small glass logo ---------- */
  const logoSlot = $('.logo-mark');
  const bg = (canvas => {
    // reveal: field fades in from night · blur: loader out-of-focus · intro: drops form
    const skip = reduce || !$('.loader');
    const state = { reveal: skip ? 1 : 0, blur: skip ? 0 : 1, intro: skip ? 1 : 0, kick: 0,
      big: document.body.dataset.drops === 'pointer' ? 0 : 1, dim: +(document.body.dataset.dim || 0), time: 20, press: 1, hover: false, logo: skip ? 1 : 0, rip: 20, rx: 0, ry: 0, mx: 0, my: 0 };
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) { canvas.classList.add('is-fallback'); return state; }

    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fs = `
      precision highp float;
      uniform vec2 uR, uM, uD, uDv, uRipP, uL;
      uniform float uT, uI, uAng, uStr, uPress, uRip, uLs, uLa, uRv, uBl, uBig, uDim;
      const vec3 NIGHT = vec3(.09,.125,.18);      // #17202E
      const vec3 ABYSS = vec3(.05,.072,.11);
      const vec3 DEEP  = vec3(.1,.135,.2);
      const vec3 ORANGE= vec3(.93,.55,.2);        // warm orange, bridges blue and yellow
      const vec3 SUN   = vec3(1.,.84,.33);        // Jaune soleil #FFD84A, softened

      float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }

      vec3 field(vec2 p){
        float t = uT*.07;
        vec2 q = p;
        q += .6*vec2(noise(p*.7+vec2(t,0.)), noise(p*.7+vec2(3.1,-t))) - .3;
        q += .4*vec2(noise(q*1.3+vec2(-t*.8,7.)), noise(q*1.3+vec2(1.3,t*.7))) - .2;
        float f = q.x*.9 + q.y*.55 + .35*sin(q.y*2.4+t*2.) + .25*sin(q.x*1.7-t*1.3);
        float b = sin(f*3.4 - t*2.5);
        float g = sin(f*1.7 + q.y*1.6 + t*1.1);
        vec3 warm = mix(ORANGE, SUN, smoothstep(.15,.85,g));
        vec3 hue = mix(NIGHT, warm, smoothstep(-.2,.2,g));   // night blue + warm bands only
        vec3 c = mix(ABYSS, DEEP, smoothstep(-.85,-.1,b));
        return mix(c, hue, smoothstep(-.2,.9,b)*.95);
      }
      // the liquid behind the glass: dragged by the pointer's motion, rippled by clicks
      vec3 F(vec2 p){
        vec2 dp = p-uD;
        p -= uDv*.1*exp(-dot(dp,dp)*6.);
        float rd = length(p-uRipP), r0 = uRip*.55;
        float w = sin((rd-r0)*34.)*exp(-pow((rd-r0)*7.,2.))*exp(-uRip*.9);
        p += (p-uRipP)/max(rd,1e-3)*w*.035;
        return mix(field(p*2.1 + uM*.15), ABYSS, uDim);
      }

      float sdCapsule(vec2 p, vec2 a, vec2 b, float r){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-r; }
      float smin(float a, float b, float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
      // the Indi mark from the logo's SVG (head + two capsule legs, logo 1.svg units), centred, spans y in [-1,1]
      float logoSD(vec2 p){
        vec2 q = vec2(p.x, -p.y)*61.7 + vec2(72.2,77.2);
        float d = smin(length(q-vec2(71.66,34.16)) - 16.46, sdCapsule(q, vec2(72.19,72.35), vec2(47.36,123.65), 13.54), 2.2);
        return smin(d, sdCapsule(q, vec2(72.19,72.35), vec2(97.02,123.71), 13.54), 2.2)/61.7;
      }

      float S, RA, RB; vec2 A, B;   // set once per pixel in main()
      float dropsSD(vec2 p, out vec2 ctr){
        float da = length(p-A) - RA, db = length(p-B) - RB;
        // the pointer drop: squashes and stretches along its velocity
        vec2 q = p-uD; float c = cos(uAng), s = sin(uAng);
        q = vec2(c*q.x + s*q.y, -s*q.x + c*q.y);
        vec2 ab = vec2(1.+uStr, 1./(1.+uStr*.5));
        float dc = (length(q/ab) - S*.27*uPress)*min(ab.x, ab.y);
        float wa = exp(-da*12./S), wb = exp(-db*12./S), wc = exp(-dc*12./S);
        ctr = (A*wa + B*wb + uD*wc)/(wa+wb+wc);   // smooth "centre" so merged drops refract without seams
        float k = S*.42;
        return smin(smin(da, db, k), dc, k);
      }
      float logoScaled(vec2 p){ float s = uLs*max(uLa,.001); return logoSD((p-uL)/s)*s; }
      float scene(vec2 p){ vec2 c; return min(dropsSD(p, c), logoScaled(p)); }

      void main(){
        vec2 uv = gl_FragCoord.xy/uR;
        float a = uR.x/uR.y;
        vec2 p = (uv-.5)*vec2(a,1.);
        float e = 1.-pow(1.-uI, 3.);

        S = .42*clamp(a,.45,1.);
        float t = uT*.22;
        A = S*vec2(.85*sin(t), .42*cos(t*1.3));
        B = S*vec2(-.9*cos(t*.8), .45*sin(t*1.1+1.));
        A += (uD-A)*.28*exp(-dot(uD-A,uD-A)*5.);   // big drops lean toward the pointer
        B += (uD-B)*.28*exp(-dot(uD-B,uD-B)*5.);
        float wob = sin(uRip*13.)*exp(-uRip*2.5)*.05*S;  // clicks make them wobble
        RA = (S*.46*e + wob)*uBig - (1.-uBig); RB = (S*.36*e + wob)*uBig - (1.-uBig);   // uBig 0: pointer drop only

        vec2 ctr;
        float dD = dropsSD(p, ctr) + (1.-e)*.03;   // before the intro, no drop at all (not even a dot)
        float dL = logoScaled(p);
        float isL = step(dL, dD);
        float s = min(dD, dL);
        if (isL > .5) ctr = uL;

        vec2 h = vec2(isL > .5 ? .0004 : .0015, 0.);
        vec2 g = vec2(scene(p+h.xy)-scene(p-h.xy), scene(p+h.yx)-scene(p-h.yx));
        g /= max(length(g), 1e-5);

        float bev = isL > .5 ? .3*uLs : .45*S;
        float tt = clamp(-s/bev, 0., 1.);
        vec2 nxy = g*(1.-tt);
        float z = sqrt(max(1.-dot(nxy,nxy)*.98, 0.));
        float rim = pow(1.-z, 1.6);

        // thick glass: inverted view, split per colour channel toward the rim
        vec2 base = ctr - (p-ctr)*.7;
        vec2 off = nxy*bev*2.*rim;
        vec3 inner = vec3(F(base-off*.9).r, F(base-off).g, F(base-off*1.12).b);

        // the light lives just above-left of the pointer, so highlights chase the mouse
        vec3 n = normalize(vec3(nxy, z));
        vec3 L = normalize(vec3(uD + vec2(-.12,.18) - p, .3));
        float spec = pow(max(dot(reflect(-L,n), vec3(0.,0.,1.)), 0.), 40.);
        inner = inner*.95 + pow(1.-z,4.)*vec3(.85,.88,.98)*.45 + spec*.4 + isL*(.12 + pow(1.-z,2.)*.35);
        inner *= 1. - .6*(1.-smoothstep(0.,.07,tt));
        float px = 1./uR.y;
        inner += vec3(.95,.93,.85)*smoothstep(px*.6,px*1.6,-s)*(1.-smoothstep(px*1.6,px*3.2,-s))*.6;

        vec3 outc = F(p);
        if (uBl > .001) {   // loader: the liquid seen out of focus, larger and darker
          vec2 q = p*(1.-.4*uBl);
          float r = .14*uBl;
          vec3 soft = (F(q) + F(q+vec2(r,r)) + F(q+vec2(-r,r)) + F(q+vec2(r,-r)) + F(q+vec2(-r,-r)))/5.;
          outc = mix(outc, mix(soft*soft*1.5, ABYSS, .2), uBl);
        }
        outc = mix(outc, ABYSS,.45*exp(-max(s,0.)*40.)*step(0.,s)*e);   // contact shadow
        vec3 col = mix(inner, outc, smoothstep(-px*1.2, px*1.2, s));

        col *= 1.12;
        col = mix(NIGHT*.75, col, .4 + .6*smoothstep(0.,.2,uv.y));       // bottom sinks into night blue
        col = mix(col, NIGHT*.8, .35*length((uv-.5)*vec2(.9,1.1)));
        col += (hash(gl_FragCoord.xy + fract(uT*7.)*91.) - .5)*.04;      // film grain
        gl_FragColor = vec4(mix(NIGHT, col, uRv), 1.);
      }`;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    try {
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
    } catch (e) { console.warn(e); canvas.classList.add('is-fallback'); return state; }
    document.documentElement.classList.add('has-gl');
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['uR', 'uM', 'uD', 'uDv', 'uRipP', 'uL', 'uT', 'uI', 'uAng', 'uStr', 'uPress', 'uRip', 'uLs', 'uLa', 'uRv', 'uBl', 'uBig', 'uDim']
      .forEach(n => { U[n] = gl.getUniformLocation(prog, n); });

    new ResizeObserver(() => {
      // the liquid is soft, so render it below native resolution; phones and tablets get a lighter buffer (battery, heat)
      const k = Math.min(devicePixelRatio, 2) * (fine ? 0.75 : 0.55);
      canvas.width = Math.round(canvas.clientWidth * k);
      canvas.height = Math.round(canvas.clientHeight * k);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }).observe(canvas);

    gsap.ticker.add((_, dtMs) => {
      const dt = Math.min(dtMs / 1000, 1 / 30);
      if (!reduce) state.time += dt * (1 + state.kick * 5);

      // no mouse (touch idle or never moved): the pointer drop wanders on its own
      if (!P.seen || (P.touch && performance.now() - P.last > 3000)) {
        const w = state.time * 0.35, a = Math.min(innerWidth / innerHeight, 1);
        P.tx = 0.32 * a * Math.sin(w); P.ty = -0.16 + 0.1 * Math.cos(w * 1.3);
      }
      // spring toward the pointer: slight overshoot reads as liquid inertia
      P.vx += ((P.tx - P.x) * 110 - P.vx * 13) * dt;
      P.vy += ((P.ty - P.y) * 110 - P.vy * 13) * dt;
      P.x += P.vx * dt; P.y += P.vy * dt;
      const speed = Math.hypot(P.vx, P.vy);
      P.str += (Math.min(speed * 0.22, 0.85) - P.str) * 0.18;
      if (speed > 0.08) P.ang = Math.atan2(P.vy, P.vx);
      P.svx += (P.vx - P.svx) * 0.08; P.svy += (P.vy - P.svy) * 0.08;
      state.mx += (P.tx - state.mx) * 0.03; state.my += (P.ty - state.my) * 0.03;

      // the glass logo sits exactly on the .logo-mark slot in the nav
      const r = logoSlot.getBoundingClientRect();
      const [lx, ly] = toP(r.left + r.width / 2, r.top + r.height / 2);

      gl.uniform2f(U.uR, canvas.width, canvas.height);
      gl.uniform2f(U.uM, state.mx, state.my);
      gl.uniform2f(U.uD, P.x, P.y);
      gl.uniform2f(U.uDv, Math.max(-3, Math.min(3, P.svx)), Math.max(-3, Math.min(3, P.svy)));
      gl.uniform2f(U.uRipP, state.rx, state.ry);
      gl.uniform2f(U.uL, lx, ly);
      gl.uniform1f(U.uT, state.time);
      gl.uniform1f(U.uI, state.intro);
      gl.uniform1f(U.uAng, P.ang);
      gl.uniform1f(U.uStr, P.str);
      gl.uniform1f(U.uPress, state.press * state.intro);
      gl.uniform1f(U.uRip, state.rip);
      gl.uniform1f(U.uLs, r.height / innerHeight / 2);
      gl.uniform1f(U.uLa, state.logo);
      gl.uniform1f(U.uRv, state.reveal);
      gl.uniform1f(U.uBl, state.blur);
      gl.uniform1f(U.uBig, state.big);
      gl.uniform1f(U.uDim, state.dim);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    return state;
  })($('.bg'));

  /* ---------- Mobile & tablet menu: a burger opens a full-screen glass panel (like the reference site).
     It is built from the header's own links, so the four pages need no extra markup. ---------- */
  const navEl = $('.nav');
  if (navEl) {
    const labels = document.documentElement.lang === 'en' ? ['Open menu', 'Close menu'] : ['Ouvrir le menu', 'Fermer le menu'];
    const burger = document.createElement('button');
    burger.type = 'button'; burger.className = 'burger';
    burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-controls', 'mmenu'); burger.setAttribute('aria-label', labels[0]);
    burger.innerHTML = '<span></span><span></span>';
    navEl.appendChild(burger);

    const panel = document.createElement('div');
    panel.className = 'mmenu'; panel.id = 'mmenu'; panel.setAttribute('aria-hidden', 'true');
    // FR / EN: clones that hand the click to the header's links (they hold the switching logic)
    const langBox = document.createElement('div'); langBox.className = 'mmenu-lang';
    $$('.lang a[data-lang]', navEl).forEach(a => {
      const c = a.cloneNode(true);
      c.addEventListener('click', e => { e.preventDefault(); a.click(); });
      langBox.appendChild(c);
    });
    // the sections, big, with one italic letter like the headlines
    const list = document.createElement('nav'); list.className = 'mmenu-links'; list.setAttribute('aria-label', 'Menu');
    $$('.menu a', navEl).forEach(a => {
      const c = document.createElement('a');
      c.href = a.getAttribute('href');
      if (a.hasAttribute('aria-current')) c.setAttribute('aria-current', 'page');
      const word = a.textContent.trim();
      const k = [...word].findIndex((ch, i) => i > 0 && /[aeiouéè]/i.test(ch));
      const span = document.createElement('span');
      if (k > 0) {
        const it = document.createElement('i'); it.textContent = word[k];
        span.append(word.slice(0, k), it, word.slice(k + 1));
      } else span.textContent = word;
      c.appendChild(span);
      list.appendChild(c);
    });
    const mail = ($('.menu', navEl) || {}).dataset?.email; // data-email on the header menu
    const foot = document.createElement('a'); foot.className = 'mmenu-foot';
    if (mail) { foot.href = 'mailto:' + mail; foot.textContent = mail; }
    panel.append(langBox, list, foot);
    navEl.parentNode.insertBefore(panel, navEl); // same stacking context as the header, right under it

    const tl = gsap.timeline({ paused: true })
      .set(panel, { visibility: 'visible' })
      .fromTo(panel, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'expo.inOut' })
      .fromTo($$('.mmenu-links a span', panel), { yPercent: 110 }, { yPercent: 0, stagger: 0.06, duration: 1 }, 0.4)
      .fromTo([langBox, foot], { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, stagger: 0.1, duration: 0.8 }, 0.55);
    let open = false;
    const setMenu = v => {
      if (v === open) return;
      open = v;
      burger.setAttribute('aria-expanded', String(v));
      burger.setAttribute('aria-label', labels[v ? 1 : 0]);
      panel.setAttribute('aria-hidden', String(!v));
      navEl.classList.toggle('is-open', v);
      document.documentElement.classList.toggle('menu-open', v); // locks the page scroll
      v ? tl.timeScale(1).play() : tl.timeScale(1.6).reverse();
    };
    burger.addEventListener('click', () => setMenu(!open));
    list.addEventListener('click', () => setMenu(false));
    addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
    matchMedia('(min-width: 901px)').addEventListener('change', e => { if (e.matches) setMenu(false); });
  }

  /* ---------- Pointer interactions ---------- */
  const cursor = $('.cursor');
  const showCursor = fine && !reduce;
  const cx = showCursor && gsap.quickTo(cursor, 'x', { duration: 0.3, ease: 'power3' });
  const cy = showCursor && gsap.quickTo(cursor, 'y', { duration: 0.3, ease: 'power3' });
  // phones and tablets, inner pages: the drop only appears where you tap, then melts away (it got in the way of reading)
  const tapOnly = !fine && document.body.classList.contains('page');
  const HIDDEN = -1; // negative size: the drop's edge (and its contact shadow) is pushed well away from every pixel
  if (tapOnly) bg.press = HIDDEN;
  const restPress = () => (tapOnly ? HIDDEN : bg.hover ? 1.45 : 1);

  // across pages, the drop and the dot start under the mouse: the browser gives no pointer position
  // until the mouse moves, so remember where it was when the previous page was left
  const KEY = 'indy-pointer';
  let lastClient = null;
  try { lastClient = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { /* storage unavailable: start without it */ }
  if (lastClient && fine) {
    [P.tx, P.ty] = toP(lastClient.x, lastClient.y);
    P.x = P.tx; P.y = P.ty; P.seen = true; P.last = performance.now();
    bg.mx = P.tx; bg.my = P.ty;
    if (showCursor) gsap.set(cursor, { x: lastClient.x, y: lastClient.y });
  }
  addEventListener('pagehide', () => { try { if (lastClient) sessionStorage.setItem(KEY, JSON.stringify(lastClient)); } catch (e) { /* ignore */ } });

  addEventListener('pointermove', e => {
    lastClient = { x: e.clientX, y: e.clientY };
    [P.tx, P.ty] = toP(e.clientX, e.clientY);
    if (!P.seen) { P.x = P.tx; P.y = P.ty; P.seen = true; }   // no fly-in from the wander position
    P.touch = e.pointerType === 'touch';
    P.last = performance.now();
    if (showCursor) { cx(e.clientX); cy(e.clientY); }
  });
  // press: the drop inflates; release: it springs back and sends a ripple through the liquid
  addEventListener('pointerdown', e => {
    lastClient = { x: e.clientX, y: e.clientY };
    [P.tx, P.ty] = toP(e.clientX, e.clientY);
    P.seen = true; P.touch = e.pointerType === 'touch'; P.last = performance.now();
    if (tapOnly) { P.x = P.tx; P.y = P.ty; P.vx = P.vy = 0; } // born under the finger, no fly-in
    gsap.to(bg, { press: tapOnly ? 1.4 : 1.8, duration: tapOnly ? 0.6 : 0.9, ease: 'expo.out', overwrite: 'auto' });
  });
  // a touch that turns into a scroll is cancelled: the drop just fades, no ripple
  addEventListener('pointercancel', () => {
    gsap.to(bg, { press: restPress(), duration: 0.5, ease: 'power2.in', overwrite: 'auto' });
  });
  addEventListener('pointerup', () => {
    if (tapOnly) gsap.timeline({ overwrite: 'auto' })
      .to(bg, { press: 1.15, duration: 0.9, ease: 'elastic.out(1, 0.32)' })
      .to(bg, { press: HIDDEN, duration: 1.1, ease: 'power2.in' }, 0.9);
    else gsap.to(bg, { press: restPress(), duration: 1.6, ease: 'elastic.out(1, 0.32)', overwrite: 'auto' });
    bg.rx = P.x; bg.ry = P.y;
    gsap.fromTo(bg, { rip: 0 }, { rip: 10, duration: 10, ease: 'none' });
    gsap.fromTo(bg, { kick: 0.7 }, { kick: 0, duration: 1.8, ease: 'power2.out' });
  });
  // over links the drop swells, like a lens hovering the word
  $$('a').forEach(a => {
    a.addEventListener('pointerenter', e => { if (e.pointerType === 'touch') return; bg.hover = true; cursor.classList.add('is-hover'); gsap.to(bg, { press: 1.45, duration: 1, overwrite: 'auto' }); });
    a.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; bg.hover = false; cursor.classList.remove('is-hover'); gsap.to(bg, { press: 1, duration: 1.2, ease: 'elastic.out(1, 0.4)', overwrite: 'auto' }); });
  });

  /* ---------- Split text ---------- */
  // "[x]" marks an italic letter; chars are grouped per word so lines break between words only
  const build = (el, phrase) => {
    el.setAttribute('aria-label', phrase.replace(/[[\]]/g, ''));
    el.textContent = '';
    phrase.split(' ').forEach((word, i, words) => {
      const wd = document.createElement('span');
      wd.className = 'wd';
      wd.setAttribute('aria-hidden', 'true');
      for (const [, it, ch] of word.matchAll(/\[(.)\]|(.)/gu)) {
        const s = document.createElement('span');
        s.className = it ? 'ch it' : 'ch';
        s.textContent = it || ch;
        wd.appendChild(s);
      }
      el.appendChild(wd);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
    return $$('.ch', el);
  };
  window.splitText = build; // inner pages reuse it

  /* ---------- Rotating headline (home only) ---------- */
  const headline = $('.headline');
  let nextPhrase = () => {};
  let showPhrase = () => {};
  let chars = [];
  if (headline) {
    const phrases = JSON.parse(headline.dataset.phrases);
    let index = 0;
    chars = build(headline, phrases[0]);

    showPhrase = () => gsap.fromTo(chars, { yPercent: 115, rotate: 6 }, { yPercent: 0, rotate: 0, stagger: 0.028, duration: 1.3 });
    nextPhrase = () => {
      const swap = () => {
        index = (index + 1) % phrases.length;
        chars = build(headline, phrases[index]);
        if (!reduce) {
          showPhrase();
          gsap.fromTo(bg, { kick: 1 }, { kick: 0, duration: 2.2, ease: 'power2.out' }); // the flow surges with each phrase
        }
        gsap.delayedCall(INTERVAL, nextPhrase);
      };
      reduce ? swap() : gsap.to(chars, { yPercent: -115, rotate: -4, stagger: 0.016, duration: 0.7, ease: 'expo.in', onComplete: swap });
    };

    if (fine && !reduce) {
      const hx = gsap.quickTo(headline, 'x', { duration: 1.8 });
      const hy = gsap.quickTo(headline, 'y', { duration: 1.8 });
      addEventListener('pointermove', e => { hx((e.clientX / innerWidth - 0.5) * -24); hy((e.clientY / innerHeight - 0.5) * -14); });
    }
  }

  /* ---------- Intro: one word over out-of-focus liquid, then focus pulls and the drops form ---------- */
  const loaderWord = $('.loader-word');
  if (!loaderWord) {
    // inner pages: no loader
  } else if (reduce) {
    $('.loader').remove();
    gsap.delayedCall(INTERVAL, nextPhrase);
  } else {
    const hey = build(loaderWord, loaderWord.dataset.phrase);
    gsap.set([...hey, ...chars], { yPercent: 115 });
    gsap.set('.logo, .lang, .menu a', { autoAlpha: 0, y: 14 });

    gsap.timeline()
      .to(bg, { reveal: 1, duration: 1.8, ease: 'power2.out' }, 0)
      .to(hey, { yPercent: 0, rotate: 0, stagger: 0.07, duration: 1.4 }, 0.35)
      .to(hey, { yPercent: -115, stagger: 0.05, duration: 0.7, ease: 'expo.in' }, 2.4)
      .to(bg, { blur: 0, duration: 1.8, ease: 'power2.inOut' }, 2.8)
      .to(bg, { intro: 1, duration: 2.4, ease: 'power3.out' }, 3.2)
      .add(showPhrase, 3.5)
      .to('.logo, .lang, .menu a', { autoAlpha: 1, y: 0, stagger: 0.06 }, 3.7)
      .to(bg, { logo: 1, duration: 1.6, ease: 'elastic.out(1, 0.5)' }, 3.8)
      .add(() => { $('.loader').remove(); gsap.delayedCall(INTERVAL, nextPhrase); }, 4.4);
  }
})();

/* =========================================================
   Travaux: one small 3D piece per project, under its title (<div class="project-3d" data-model="…">).
   - chef:   the pizzeria's chef (the owner as a character), same model and moves as on
             pizzerialabelleepoque.com (js/chef.js there): click = pizza toss + wink
   - aurore: Aurore's sun: click = it spins and its rays burst out
   - tour:   À tour de rôle's looping arrow around the "à": click = the arrow goes round once
   Each one arrives (pop + spin + elastic drop) when it scrolls into view and leans toward the pointer.
   Three.js is loaded only when the first canvas gets close to the screen.
   ========================================================= */
const MODELS = { chef: chefModel, aurore: sunModel, tour: tourModel };
let three = null;
const io = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return;
  io.unobserve(e.target);
  const wrap = e.target.parentElement, model = MODELS[wrap.dataset.model];
  three ||= import('/vendor/three.module.min.js');
  three.then(THREE => stage(THREE, e.target, model)).catch(err => { console.warn(err); wrap.hidden = true; });
}), { rootMargin: '400px 0px' });
document.querySelectorAll('.project-3d canvas').forEach(c => io.observe(c));

/* ---------- Shared stage: renderer, light, arrival, pointer, click, loop ---------- */
function stage(THREE, canvas, model) {
  const { gsap } = window;
  const mobile = matchMedia('(max-width: 860px)').matches;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SEG = mobile ? 20 : 36;

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
  catch (e) { canvas.parentElement.hidden = true; return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  // framed on the chef from his feet (y -1.9) to the top of his toque (y ~4); the logos sit in the same frame
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 1.05, 13.2);
  camera.lookAt(0, 1.05, 0);

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a5a3c, 1.15));
  const rim = new THREE.DirectionalLight(0xffb36b, 2.4); rim.position.set(-5, 4, -6); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xd5e6ff, 0.45); fill.position.set(-6, 0, 5); scene.add(fill);

  /* root (arrival scale) > spinner (arrival spin) > inner (sway/squash) > parts */
  const root = new THREE.Group(), spinner = new THREE.Group(), inner = new THREE.Group();
  root.add(spinner); spinner.add(inner); scene.add(root);
  root.scale.setScalar(0.0001);

  const key = new THREE.DirectionalLight(0xffd6a0, 2.7);
  key.position.set(4, 6, 8);
  key.castShadow = !mobile;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 8;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4.5, bottom: -4, near: 1, far: 30 });
  root.add(key, key.target);

  const Mat = mobile ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
  const strip = o => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('clearcoat')));
  const mat = (color, o = {}) => new Mat({ color, roughness: 0.55, ...(mobile ? {} : { clearcoat: 0.35, clearcoatRoughness: 0.4 }), ...(mobile ? strip(o) : o) });
  const unit = new THREE.SphereGeometry(1, SEG, Math.round(SEG * 0.75));
  function add(geo, m, parent, pos = [0, 0, 0], scale, rot) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(...pos);
    if (scale) typeof scale === 'number' ? o.scale.setScalar(scale) : o.scale.set(...scale);
    if (rot) o.rotation.set(...rot);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  const ball = (m, parent, pos, r, s = [1, 1, 1]) => add(unit, m, parent, pos, s.map(v => v * r));
  // the round medallion every piece stands on (the chef's cream disc with its red ring)
  const medallion = (face, ring, y = 0.6, r = 2.35) => {
    add(new THREE.CircleGeometry(r, 72), new THREE.MeshStandardMaterial({ color: face, roughness: 1 }), inner, [0, y, -1.1]).castShadow = false;
    add(new THREE.TorusGeometry(r, 0.09, 12, 96), mat(ring, { roughness: 0.35, clearcoat: 0.8 }), inner, [0, y, -1.1]);
  };

  const ctx = { THREE, gsap, inner, mat, add, ball, unit, medallion, SEG, busy: false };
  const piece = model(ctx);
  if (piece.camZ) camera.position.z = piece.camZ;   // the round logos get a closer camera than the standing chef

  /* ---------- Arrival ---------- */
  function arrive() {
    if (reduce) { root.scale.setScalar(1); return; }
    gsap.to(root.scale, { x: 1, y: 1, z: 1, duration: 0.9, ease: 'back.out(1.7)' });
    spinner.rotation.y = -Math.PI;
    gsap.to(spinner.rotation, { y: 0, duration: 1, ease: 'expo.out' });
    gsap.fromTo(inner.position, { y: -3 }, { y: 0, duration: 1.4, ease: 'elastic.out(1, 0.55)' });
  }
  new IntersectionObserver((entries, obs) => {
    if (entries[0].isIntersecting) { obs.disconnect(); arrive(); }
  }, { threshold: 0.45 }).observe(canvas);

  /* ---------- Pointer: lean toward it; click or tap on the piece = its little show ---------- */
  const mouse = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const hits = e => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObject(root, true).length > 0;
  };
  addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = THREE.MathUtils.clamp((e.clientX - r.left - r.width / 2) / (innerWidth / 2) * 1.6, -1, 1);
    mouse.y = THREE.MathUtils.clamp(-(e.clientY - r.top - r.height / 2) / (innerHeight / 2) * 1.6, -1, 1);
    if (e.pointerType === 'mouse' && e.target === canvas) canvas.style.cursor = hits(e) ? 'pointer' : '';
  }, { passive: true });
  canvas.addEventListener('click', e => {
    if (ctx.busy || !hits(e)) return;
    ctx.busy = true;
    piece.celebrate().eventCallback('onComplete', () => (ctx.busy = false));
  });

  /* ---------- Loop (only while on screen) ---------- */
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize(); addEventListener('resize', resize);
  let onScreen = true;
  new IntersectionObserver(entries => { onScreen = entries[0].isIntersecting; }).observe(canvas);

  const clock = new THREE.Clock(), lerp = THREE.MathUtils.lerp;
  gsap.ticker.add(() => {
    const t = (clock.getDelta(), clock.elapsedTime);
    if (!onScreen) return;
    look.x = lerp(look.x, mouse.x, 0.08);
    look.y = lerp(look.y, mouse.y, 0.08);
    inner.rotation.y = Math.sin(t * 0.7) * 0.06 + look.x * 0.18;
    piece.update(t, look);
    renderer.render(scene, camera);
  });
}

/* =========================================================
   Chef (identical build to the pizzeria site)
   ========================================================= */
function chefModel({ THREE, gsap, inner, mat, add, ball, unit, medallion, SEG }) {
  const M = {
    skin: mat(0xf2b39a, { roughness: 0.6, clearcoat: 0.2 }),
    blush: mat(0xee8b80, { roughness: 0.7, clearcoat: 0 }),
    nose: mat(0xf09c86, { roughness: 0.45 }),
    white: mat(0xfbf6ec, { roughness: 0.75, clearcoat: 0.1 }),
    toque: mat(0xffffff, { roughness: 0.85, clearcoat: 0 }),
    hair: mat(0x3b2418, { roughness: 0.5, clearcoat: 0.5 }),
    stache: mat(0x33200f, { roughness: 0.45, clearcoat: 0.6 }),
    dark: mat(0x22252b, { roughness: 0.3, clearcoat: 0.8 }),
    eye: mat(0xffffff, { roughness: 0.15, clearcoat: 1 }),
    pupil: mat(0x1a1410, { roughness: 0.1, clearcoat: 1 }),
    mouth: mat(0x5e1418, { roughness: 0.6 }),
    red: mat(0xc8202f, { roughness: 0.35, clearcoat: 0.8 }),
    cheese: mat(0xf5c03a, { roughness: 0.35, clearcoat: 0.7 }),
    crust: mat(0xd8994a, { roughness: 0.7, clearcoat: 0.1 }),
    pep: mat(0xb8302a, { roughness: 0.45, clearcoat: 0.5 }),
  };
  function beads(points, radii, m, parent) {
    const im = new THREE.InstancedMesh(unit, m, points.length);
    const q = new THREE.Quaternion(), mtx = new THREE.Matrix4();
    points.forEach((p, i) => im.setMatrixAt(i, mtx.compose(p, q, new THREE.Vector3().setScalar(radii[i]))));
    im.castShadow = true;
    parent.add(im);
    return im;
  }

  const r = { headY: 1.22 };
  medallion(0xfffaf1, 0xc8202f);

  const body = r.body = new THREE.Group(); inner.add(body);
  const prof = [[0, -1.9], [0.5, -1.88], [0.8, -1.7], [0.9, -1.2], [0.88, -0.5], [0.82, -0.08], [0.66, 0.2], [0.4, 0.34], [0.2, 0.4], [0, 0.42]].map(([x, y]) => new THREE.Vector2(x, y));
  add(new THREE.LatheGeometry(prof, SEG), M.white, body, [0, 0, 0], [1, 1, 0.8]);
  for (const y of [-0.25, -0.75]) for (const x of [-0.22, 0.26]) ball(M.red, body, [x, y, 0.7], 0.07, [1, 1, 0.5]);
  add(new THREE.CylinderGeometry(0.27, 0.3, 0.2, SEG), M.white, body, [0, 0.45, 0.02]);
  add(new THREE.CylinderGeometry(0.15, 0.17, 0.35, SEG), M.skin, body, [0, 0.6, 0]);

  const head = r.head = new THREE.Group(); head.position.set(0, r.headY, 0.05); head.scale.setScalar(1.3); body.add(head);
  ball(M.skin, head, [0, -0.04, 0], 0.62, [0.9, 1.12, 0.95]);
  for (const s of [-1, 1]) {
    ball(M.skin, head, [s * 0.56, 0.02, -0.04], 0.13, [0.5, 1, 0.8]);
    ball(M.blush, head, [s * 0.33, -0.2, 0.44], 0.11, [1, 0.75, 0.5]);
  }
  ball(M.nose, head, [0, -0.06, 0.62], 0.21, [1, 0.95, 1]);

  r.pupils = []; r.lids = [];
  const hemi = new THREE.SphereGeometry(0.215, SEG, SEG / 2, 0, Math.PI * 2, 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    const shell = new THREE.Group(); shell.position.set(s * 0.22, 0.18, 0.47); shell.scale.set(1, 1.3, 0.62); head.add(shell);
    ball(M.eye, shell, [0, 0, 0], 0.19);
    const pivot = new THREE.Group(); shell.add(pivot); r.pupils.push(pivot);
    ball(M.pupil, pivot, [0.02, 0, 0.1], 0.105);
    ball(M.eye, pivot, [0.05, 0.05, 0.19], 0.025);
    const lid = add(hemi, M.skin, shell); lid.rotation.x = -0.7; r.lids.push(lid);
    add(new THREE.TorusGeometry(0.27, 0.022, 8, 40), M.dark, head, [s * 0.22, 0.18, 0.62]).scale.set(0.95, 1.12, 1);
    add(new THREE.BoxGeometry(0.025, 0.025, 0.55), M.dark, head, [s * 0.5, 0.2, 0.36], null, [0, -s * 0.3, 0]);
  }
  add(new THREE.TorusGeometry(0.06, 0.02, 8, 16, Math.PI), M.dark, head, [0, 0.22, 0.66]);
  r.brows = [-1, 1].map(s => add(new THREE.TorusGeometry(0.14, 0.03, 6, 20, 1.6), M.hair, head, [s * 0.22, 0.38, 0.55], null, [0, 0, Math.PI / 2 - 0.8]));

  const mLine = new THREE.CatmullRomCurve3([[-0.02, 0], [0.12, -0.045], [0.26, -0.055], [0.37, -0.02], [0.46, 0.05],
    [0.5, 0.13], [0.46, 0.2], [0.39, 0.18], [0.38, 0.115], [0.435, 0.1]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const N = 70, up = [], down = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N, p = mLine.getPoint(t), d = mLine.getTangent(t);
    const w = t < 0.2 ? 0.065 + 0.015 * Math.sin(t / 0.2 * Math.PI / 2) : 0.01 + 0.07 * Math.pow(1 - (t - 0.2) / 0.8, 2);
    up.push(new THREE.Vector2(p.x - d.y * w, p.y + d.x * w));
    down.push(new THREE.Vector2(p.x + d.y * w, p.y - d.x * w));
  }
  const mGeo = new THREE.ExtrudeGeometry(new THREE.Shape([...up, ...down.reverse()]), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.01, bevelSegments: 3 });
  const pos = mGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - 1.1 * pos.getX(i) ** 2);
  mGeo.computeVertexNormals();
  r.stache = [-1, 1].map(s => {
    const pivot = new THREE.Group(); pivot.position.set(0, -0.28, 0.66); pivot.scale.set(1.15 * s, 1.15, 1); head.add(pivot);
    add(mGeo, M.stache, pivot);
    return pivot;
  });

  ball(M.eye, head, [0, -0.48, 0.45], 0.17, [1.1, 0.3, 0.42]);
  add(new THREE.TorusGeometry(0.19, 0.016, 6, 28, Math.PI * 0.8), M.mouth, head, [0, -0.37, 0.47], null, [-0.25, 0, Math.PI * 1.1]);
  for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.05, 0.012, 6, 12, 1.6), M.dark, head, [s * 0.27, -0.5, 0.42], null, [0, s * 0.5, s > 0 ? -0.6 : Math.PI - 1]);

  ball(M.hair, head, [0, 0.26, -0.12], 0.62, [0.95, 0.8, 0.9]);
  const cp = [], cr = [];
  for (let i = 0; i < 14; i++) { const a = Math.PI * 0.45 + (i / 13) * Math.PI * 1.1; cp.push(new THREE.Vector3(Math.sin(a) * 0.6, 0.38 + (i % 2) * 0.08, Math.cos(a) * 0.55)); cr.push(0.1 + (i % 3) * 0.02); }
  [[-0.52, 0.36, 0.3, 0.11], [-0.42, 0.48, 0.4, 0.11], [-0.25, 0.54, 0.47, 0.1], [0.48, 0.38, 0.3, 0.09], [-0.56, 0.2, 0.18, 0.08]].forEach(([x, y, z, rr]) => { cp.push(new THREE.Vector3(x, y, z)); cr.push(rr); });
  beads(cp, cr, M.hair, head);

  const toque = r.toque = new THREE.Group(); toque.position.set(0.02, 0.5, -0.05); toque.rotation.set(-0.22, 0, -0.16); head.add(toque);
  add(new THREE.CylinderGeometry(0.56, 0.6, 0.32, SEG), M.toque, toque);
  for (const [x, y, z, rad] of [[0, 0.5, 0, 0.5], [0.28, 0.95, -0.05, 0.48], [-0.22, 0.85, 0, 0.42], [0.08, 1.25, -0.08, 0.38]]) ball(M.toque, toque, [x, y, z], rad);

  const arm = s => {
    const shoulder = new THREE.Group(); shoulder.position.set(s * 0.78, -0.02, 0); body.add(shoulder);
    ball(M.white, shoulder, [0, 0, 0], 0.22);
    add(new THREE.CapsuleGeometry(0.19, 0.55, 6, SEG / 2), M.white, shoulder, [0, -0.42, 0]);
    const elbow = new THREE.Group(); elbow.position.y = -0.84; shoulder.add(elbow);
    add(new THREE.CapsuleGeometry(0.17, 0.5, 6, SEG / 2), M.white, elbow, [0, -0.38, 0]);
    const hand = new THREE.Group(); hand.position.y = -0.86; elbow.add(hand);
    ball(M.skin, hand, [0, 0, 0], 0.18, [1, 0.95, 0.8]);
    ball(M.skin, hand, [-s * 0.13, 0.06, 0.1], 0.075, [1, 1.3, 1]);
    return { shoulder, elbow, hand };
  };
  r.R = arm(1); r.L = arm(-1);

  const holder = r.holder = new THREE.Group(); holder.position.set(0, -0.1, 0.2); r.R.hand.add(holder);
  const slice = r.slice = new THREE.Group(); slice.scale.setScalar(1.15); holder.add(slice);
  const shape = new THREE.Shape(); shape.moveTo(-0.5, 0); shape.lineTo(0, 1.15); shape.lineTo(0.5, 0); shape.quadraticCurveTo(0, -0.18, -0.5, 0);
  add(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }), M.cheese, slice);
  add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.53, 0, 0.05), new THREE.Vector3(0, -0.21, 0.05), new THREE.Vector3(0.53, 0, 0.05)), 20, 0.09, 10), M.crust, slice);
  const pep = new THREE.CylinderGeometry(0.12, 0.12, 0.035, 20);
  for (const [x, y] of [[-0.17, 0.28], [0.13, 0.42], [0, 0.72], [0.24, 0.13]]) add(pep, M.pep, slice, [x, y, 0.13], null, [Math.PI / 2, 0, 0]);

  // the "hold" pose of the pizzeria hero: [shoulder.x, shoulder.z, elbow.x, elbow.z] per arm
  const POSE = { R: [-0.25, 0.45, -2.1, 0.15], L: [0.1, -0.18, -0.35, 0] };
  const ctxRef = arguments[0];
  (function blink() {
    if (!ctxRef.busy) {
      const tl = gsap.timeline();
      tl.to(r.lids.map(l => l.rotation), { x: 1.5, duration: 0.07, ease: 'power1.in' }).to(r.lids.map(l => l.rotation), { x: -0.7, duration: 0.12 });
      if (Math.random() < 0.2) tl.to(r.lids.map(l => l.rotation), { x: 1.5, duration: 0.07 }).to(r.lids.map(l => l.rotation), { x: -0.7, duration: 0.12 });
    }
    gsap.delayedCall(2 + Math.random() * 3, blink);
  })();

  const qArm = new THREE.Quaternion(), SLICE_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -0.25, -0.45));
  return {
    celebrate() {
      const homeP = slice.position.clone(), homeQ = slice.quaternion.clone();
      inner.attach(slice);
      const y0 = slice.position.y;
      return gsap.timeline()
        .to(inner.scale, { y: 0.88, x: 1.08, duration: 0.12, ease: 'power2.out' })
        .to(inner.scale, { y: 1, x: 1, duration: 0.6, ease: 'elastic.out(1.2, 0.4)' })
        .to(slice.position, { y: y0 + 2.8, duration: 0.5, ease: 'power2.out' }, 0.1)
        .to(slice.rotation, { z: '+=' + Math.PI * 4, duration: 1, ease: 'none' }, 0.1)
        .to(slice.position, { y: y0, duration: 0.5, ease: 'power2.in' }, 0.6)
        .add(() => { holder.attach(slice); slice.position.copy(homeP); slice.quaternion.copy(homeQ); })
        .to(inner.scale, { y: 0.92, x: 1.05, duration: 0.08 })
        .to(inner.scale, { y: 1, x: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' })
        .to(r.lids[1].rotation, { x: 1.5, duration: 0.1 }, 0.15)
        .to(r.lids[1].rotation, { x: -0.7, duration: 0.15 }, 0.75)
        .to(r.brows.map(b => b.position), { y: 0.55, duration: 0.15, yoyo: true, repeat: 1, repeatDelay: 0.5 }, 0.1);
    },
    update(t, look) {
      for (const side of ['R', 'L']) {
        const [sx, sz, ex, ez] = POSE[side], a = r[side];
        a.shoulder.rotation.set(sx, 0, sz + Math.sin(t * 2.2) * 0.03 * (side === 'R' ? 1 : -1));
        a.elbow.rotation.set(ex, 0, ez);
      }
      r.body.scale.set(1 + Math.sin(t * 2.2) * 0.008, 1 + Math.sin(t * 2.2) * 0.014, 1);
      r.head.rotation.set(-look.y * 0.28, look.x * 0.5, Math.sin(t * 1.3) * 0.03);
      r.head.position.y = r.headY + Math.sin(t * 2.2 - 0.6) * 0.015;
      r.pupils.forEach(p => p.rotation.set(-look.y * 0.35, look.x * 0.45, 0));
      const w = Math.sin(t * 3.1) * 0.05 + Math.sin(t * 7.3) * 0.015;
      r.stache[0].rotation.z = w; r.stache[1].rotation.z = -w;
      r.toque.rotation.z = 0.08 + Math.sin(t * 1.7) * 0.02;
      // keep the slice facing the viewer whatever the arm pose
      qArm.copy(r.R.shoulder.quaternion).multiply(r.R.elbow.quaternion).invert();
      r.holder.quaternion.copy(qArm.multiply(SLICE_Q));
    },
  };
}

/* =========================================================
   Aurore: the app's white sun (ring + 12 rounded rays) on its soft yellow
   ========================================================= */
function sunModel({ THREE, gsap, inner, mat, add, medallion, SEG }) {
  const Y = 1.05;                                   // centre of the frame
  medallion(0xf8de7f, 0xf2c94c, Y, 2.5);
  const white = mat(0xffffff, { roughness: 0.3, clearcoat: 0.9 });
  const sun = new THREE.Group(); sun.position.set(0, Y, -0.72); inner.add(sun);   // close to the disc: a short, soft shadow
  add(new THREE.TorusGeometry(0.78, 0.17, 24, 72), white, sun);
  const rays = new THREE.Group(); sun.add(rays);
  const rayGeo = new THREE.CapsuleGeometry(0.12, 0.42, 8, SEG / 2);
  const list = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, arm = new THREE.Group();
    arm.rotation.z = a; rays.add(arm);
    list.push(add(rayGeo, white, arm, [0, 1.48, 0]));
  }
  return {
    camZ: 11,
    celebrate() {
      return gsap.timeline()
        .to(inner.scale, { y: 0.9, x: 1.06, duration: 0.12, ease: 'power2.out' })
        .to(inner.scale, { y: 1, x: 1, duration: 0.6, ease: 'elastic.out(1.2, 0.4)' })
        .to(sun.rotation, { z: '-=' + Math.PI * 2, duration: 1.3, ease: 'power3.inOut' }, 0)
        .to(list.map(m => m.position), { y: 1.85, duration: 0.35, ease: 'power2.out', stagger: 0.03 }, 0.15)
        .to(list.map(m => m.scale), { y: 1.5, duration: 0.35, ease: 'power2.out', stagger: 0.03 }, 0.15)
        .to(list.map(m => m.position), { y: 1.48, duration: 0.7, ease: 'elastic.out(1, 0.45)', stagger: 0.03 }, 0.6)
        .to(list.map(m => m.scale), { y: 1, duration: 0.7, ease: 'elastic.out(1, 0.45)', stagger: 0.03 }, 0.6);
    },
    update(t, look) {
      rays.rotation.z = -t * 0.12;                           // a slow, calm turn
      sun.position.y = Y + Math.sin(t * 1.6) * 0.06;
      inner.rotation.x = -look.y * 0.15;
    },
  };
}

/* =========================================================
   À tour de rôle: the hand-drawn loop arrow around a slanted "à", cream on brick red
   ========================================================= */
function tourModel({ THREE, gsap, inner, mat, add, medallion }) {
  const Y = 1.05;
  medallion(0xa4432a, 0x7d2f1c, Y, 2.5);
  const cream = mat(0xfffcf7, { roughness: 0.45, clearcoat: 0.5 });
  const V = (x, y) => new THREE.Vector3(x, y, 0);

  // the loop: starts at the top, goes clockwise almost all the way round, a little wobbly like a pen stroke
  const loop = new THREE.Group(); loop.position.set(0, Y, -0.72); inner.add(loop);
  const pts = [];
  for (let k = 0; k <= 40; k++) {
    const a = THREE.MathUtils.degToRad(92 - k * (305 / 40));
    const r = 1.55 * (1 + 0.07 * Math.sin(a * 2 + 0.6) + (Math.cos(a) > 0 ? 0.06 * Math.cos(a) : 0));
    pts.push(V(Math.cos(a) * r, Math.sin(a) * r - 0.05));
  }
  const path = new THREE.CatmullRomCurve3(pts);
  add(new THREE.TubeGeometry(path, 160, 0.13, 14), cream, loop);
  const end = path.getPoint(1), dir = path.getTangent(1);
  const head = add(new THREE.ConeGeometry(0.3, 0.46, 20), cream, loop, [end.x + dir.x * 0.12, end.y + dir.y * 0.12, 0]);
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  for (const p of [pts[0], end]) add(new THREE.SphereGeometry(0.13, 16, 12), cream, loop, [p.x, p.y, 0]);   // round pen ends

  // the "à": bowl + stem as one pen stroke, slanted, and its accent
  const letter = new THREE.Group(); letter.position.set(0.05, Y - 0.05, -0.68); inner.add(letter);
  const slant = ([x, y]) => V(x + y * 0.28, y);
  const a = new THREE.CatmullRomCurve3([[0.3, 0.2], [0.05, 0.36], [-0.25, 0.18], [-0.38, -0.15], [-0.26, -0.42], [0, -0.38], [0.22, -0.12], [0.33, 0.28],
    [0.3, 0.05], [0.29, -0.28], [0.36, -0.44], [0.5, -0.42]].map(slant));
  add(new THREE.TubeGeometry(a, 120, 0.1, 12), cream, letter);
  for (const p of [a.getPoint(0), a.getPoint(1)]) add(new THREE.SphereGeometry(0.1, 14, 10), cream, letter, [p.x, p.y, 0]);
  const acc = new THREE.LineCurve3(slant([-0.2, 0.78]), slant([0.02, 0.56]));
  add(new THREE.TubeGeometry(acc, 8, 0.09, 12), cream, letter);
  for (const p of [acc.v1, acc.v2]) add(new THREE.SphereGeometry(0.09, 14, 10), cream, letter, [p.x, p.y, 0]);

  return {
    camZ: 11,
    celebrate() {
      return gsap.timeline()
        .to(inner.scale, { y: 0.9, x: 1.06, duration: 0.12, ease: 'power2.out' })
        .to(inner.scale, { y: 1, x: 1, duration: 0.6, ease: 'elastic.out(1.2, 0.4)' })
        .to(loop.rotation, { z: '-=' + Math.PI * 2, duration: 1.2, ease: 'power3.inOut' }, 0)     // one turn: "à tour de rôle"
        .to(letter.position, { y: Y + 0.55, duration: 0.35, ease: 'power2.out' }, 0.2)
        .to(letter.rotation, { z: '+=' + Math.PI * 2, duration: 0.7, ease: 'power2.inOut' }, 0.2)
        .to(letter.position, { y: Y - 0.05, duration: 0.6, ease: 'bounce.out' }, 0.55);
    },
    update(t, look) {
      loop.rotation.y = Math.sin(t * 0.9) * 0.08;
      letter.position.z = -0.68 + Math.sin(t * 1.8) * 0.04;
      inner.rotation.x = -look.y * 0.15;
    },
  };
}

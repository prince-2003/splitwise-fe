import HL from '@/components/hairline/kernel.js';
/**
 * Signpost: a square post on a small base with three blank arrow boards at
 * different heights. The board nearest the pointer swings round the post to
 * point at it, clicking through detents; the others stay put, and it swings
 * back at rest. The slider is the detent, in degrees. Arms never move out of
 * their own height, so the hit test uses each arm's rest height and the
 * pointer's angle on that plane, never the pose on screen.
 */
const {
  Cam, fillet, fit, hull, poly, proj, facing, prism, put, rad, rings, solid, unproj,
  tdone, tset, tval, tween, disposer, mk, pointer, reflect, register,
} = HL;

const PW = 4.5, BW = 14, BH = 3, TOP = 70, TK = 2, OFF = PW + TK / 2, BH2 = 11, STEP = 5;
// z is the board's centre height, L its length from the post, rest its angle (0 runs down-right on screen, 90 down-left)
const ARMS = [{ z: 58, L: 40, rest: 300 }, { z: 42, L: 36, rest: 110 }, { z: 26, L: 38, rest: 345 }];
const REST_HI = 1;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let det = value;

  const C = Cam(45, 0.5, 2.7);
  fit(C, [[-BW, -BW, 0], [BW, BW, 0], [0, 0, TOP], [-40, 40, 42], [40, -40, 42]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const [bRing, bIn] = rings(-BW, -BW, BW, BW, 3, 1.2);
  const [pRing, pIn] = rings(-PW, -PW, PW, PW, 1.6, 0.8);
  reflect(svg, g, P, front, bRing, 0, 14);
  put(solid(g), prism(P, front, bRing, bIn, 0, BH));
  const post = { el: solid(g), d: 0 };
  put(post.el, prism(P, front, pRing, pIn, BH, TOP));
  post.el = post.el.g;

  // a pentagon board, filleted, in its own (along, up) plane
  const shape = (L) => fillet([[-7, -BH2 / 2], [L - 10, -BH2 / 2], [L, 0], [L - 10, BH2 / 2], [-7, BH2 / 2]], [1.2, 1.2, 2, 1.2, 1.2]);
  const arms = ARMS.map((m, i) => {
    const el = mk("g", {}, g);
    return { ...m, i, el, shape: shape(m.L), hull: mk("path", { class: "sil" }, el), face: mk("path", { class: "nf lo" }, el),
      a: tween(m.rest, 450), tgt: m.rest, last: NaN, d: 0 };
  });

  function draw(m, th) {
    m.last = th;
    const c = Math.cos(rad(th)), s = Math.sin(rad(th));
    const q = (sd) => m.shape.map(([u, v]) => { const o = OFF + sd * TK / 2; return P(u * c - o * s, u * s + o * c, m.z + v); });
    const A = q(-1), B = q(1);
    m.hull.setAttribute("d", poly(hull([...A, ...B])));
    m.face.setAttribute("d", poly(c - s > 0 ? B : A));
    m.d = (m.L / 2 - 3) * (c + s) + OFF * (c - s);
  }

  let order = "";
  const B = register(stage, (_dt, now) => {
    let moving = false;
    for (const m of arms) {
      const th = Math.round(tval(m.a, now) / STEP) * STEP;
      if (th !== m.last) draw(m, th);
      if (!tdone(m.a, now)) moving = true;
    }
    // back to front: a board in front of the post covers it, one behind is covered
    const parts = [post, ...arms].sort((p, q) => p.d - q.d), key = parts.map((p) => p.i ?? "p").join();
    if (key !== order) { order = key; parts.forEach((p) => g.appendChild(p.el)); }
    return moving;
  });
  bag.add(B.unregister);

  // nearest arm by its rest height, then the pointer's bearing on that arm's plane
  function hit([x, y]) {
    let best = -1, bd = 75;
    arms.forEach((m, i) => {
      const [cx, cy] = P(0, 0, m.z), e = Math.hypot((x - cx) * 0.35, y - cy);
      if (e < bd) { bd = e; best = i; }
    });
    if (best < 0) return [-1, 0];
    const [wx, wy] = unproj(C, x, y, arms[best].z);
    if (Math.hypot(wx, wy) < 9) return null; // too close to the axis to have a bearing
    const deg = (Math.atan2(wy, wx) * 180) / Math.PI;
    return [best, ((Math.round(deg / det) * det) % 360 + 360) % 360];
  }

  let key = "";
  function setActive(a, ang) {
    if (a + ":" + ang === key) return;
    key = a + ":" + ang;
    const now = performance.now();
    arms.forEach((m, i) => {
      const want = i === a ? ang : m.rest, t = m.tgt + ((((want - m.tgt) % 360) + 540) % 360) - 180; // shortest way round
      if (t !== m.tgt) { m.tgt = t; tset(m.a, t, now, 0); }
      m.hull.classList.toggle("hi", a < 0 ? i === REST_HI : i === a);
    });
    read.textContent = a < 0 ? "rest" : "arm " + (a + 1) + " \u00b7 " + ang + "\u00b0";
    B.wake();
  }
  arms.forEach((m) => draw(m, m.rest));
  setActive(-1, 0);
  B.wake();

  bag.add(pointer(stage, { move: (p) => { const h = hit(p); if (h) setActive(h[0], h[1]); }, leave: () => setActive(-1, 0) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { det = v; }, destroy: bag.dispose };
}

export default ({
  name: "signpost",
  means: "A wooden signpost with three blank arrow boards: the one nearest the pointer swings round the post, clicking, to point at it.",
  rules: [1, 4, 5, 8],
  range: [15, 30, 45],
  tour: [[300, 100], [100, 215], null],
  mount,
});

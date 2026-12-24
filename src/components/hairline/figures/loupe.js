import HL from '@/components/hairline/kernel.js';
/**
 * Loupe over a blank receipt: a long paper receipt with a torn bottom edge lies
 * flat, holding a header and a total and no items. A magnifying glass rests on
 * it and glides after the pointer on a near-critically damped spring; the
 * read-out counts the item line under it, and finds none. The lens rim is the
 * one bright stroke. The slider is the spring's stiffness. The paper never
 * moves, so the hit test reads the pointer on its plane and the target line.
 */
const {
  Cam, clamp, facing, fillet, fit, hull, open, poly, proj, prism, put, rings, ringAt, run, seg, solid, unproj,
  spring, stepS, flatDot, place, circ, mk, pointer, register, disposer,
} = HL;

const W = 64, D = 128, TOOTH = 6, T = 1.6, H = T + 3.2, LR_ = 14, HL_ = 34, HW = 2.6;
const ROWS = [34, 46, 58, 70, 82], DIR = [0.5, 0.866];
const LX = [20, 34], LY = [28, 82], REST = [27, 56];

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 2.2);
  fit(C, [[0, 0, 0], [W, 0, H], [0, D + TOOTH, 0], [W, D + TOOTH, 0], [W + 8, 100, H]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  // paper: a thin plate, base outline peeking below the top gives the thickness
  const teeth = [];
  for (let i = 0, n = 8; i <= n; i++) teeth.push([W - (W * i) / n, D + (i % 2 ? TOOTH : 0)]);
  const outline = [[0, 0], [W, 0], ...teeth];
  const rad = outline.map((_, i) => (i < 2 ? 4 : 0.7));
  const shape = fillet(outline, rad, 3).map(([u, v]) => ({ u, v }));
  mk("path", { d: poly(ringAt(P, shape, 0)), class: "lo" }, g);
  mk("path", { d: poly(ringAt(P, shape, T)), class: "sil" }, g);
  const ln = (a, b, y, cls) => mk("path", { d: seg(P(a, y, T), P(b, y, T)), class: cls }, g);
  ln(16, 48, 11, "nf"); ln(22, 42, 18, "nf lo");
  ln(8, 56, 108, "nf dash"); ln(10, 26, 117, "nf"); ln(42, 54, 117, "nf");
  // the empty item slots: one dim dot per line, lit while the loupe reads it
  const dots = ROWS.map((y) => {
    const d = flatDot(g, C, 0.8, "dot off");
    place(d, P(5, y, T));
    return d;
  });

  // loupe: a handle lying flat, then the rim as three strokes (top ring, near underside, inner edge)
  const [dx, dy] = DIR, a0 = LR_ + 0.2, a1 = LR_ + HL_;
  const loc = (a, b) => ({ u: a * dx - b * dy, v: a * dy + b * dx });
  const cap = [loc(a0, -HW), loc(a0, HW)];
  for (let k = 0; k <= 6; k++) { const t = Math.PI * (0.5 - k / 6); cap.push(loc(a1 + HW * Math.cos(t), HW * Math.sin(t))); }
  const loupe = mk("g", {}, g);
  const hsil = mk("path", { class: "sil" }, loupe), hcr = mk("path", { class: "nf lo" }, loupe);
  const rim = mk("path", { class: "nf sil hi" }, loupe), under = mk("path", { class: "nf sil hi" }, loupe);
  const edge = mk("path", { class: "nf sil hi" }, loupe), inn = mk("path", { class: "nf lo" }, loupe);
  const ring = circ(LR_, 32), ring2 = circ(LR_ - 2.6, 32), Z0 = T;
  const off = (r, x, y) => r.map((q) => ({ ...q, u: q.u + x, v: q.v + y }));

  const damp = (k) => ({ k, c: 1.9 * Math.sqrt(k) }); // near-critical: ratio 0.95, one small settle
  const sx = spring(REST[0], damp(value)), sy = spring(REST[1], damp(value));
  let last = "";
  function draw() {
    const x = sx.x, y = sy.x, k = x + "," + y;
    if (k === last) return;
    last = k;
    const rg = off(ring, x, y), ri = off(ring2, x, y), hd = off(cap, x, y);
    hsil.setAttribute("d", poly(hull(ringAt(P, hd, H - 1.8).concat(ringAt(P, hd, Z0)))));
    const c0 = loc(a0 + 3, 0), c1 = loc(a1 - 1, 0);
    hcr.setAttribute("d", seg(P(c0.u + x, c0.v + y, H - 1.8), P(c1.u + x, c1.v + y, H - 1.8)));
    rim.setAttribute("d", poly(ringAt(P, rg, H)));
    inn.setAttribute("d", poly(ringAt(P, ri, H)));
    const fr = run(rg, front);
    under.setAttribute("d", open(ringAt(P, fr, Z0)));
    const e = [-1, 1].map((s) => ends(rg, s));
    edge.setAttribute("d", e.map(([u, v]) => seg(P(u, v, H), P(u, v, Z0))).join(""));
  }
  const ends = (rg, s) => { const q = rg.reduce((a, b) => (s * P(b.u, b.v, 0)[0] > s * P(a.u, a.v, 0)[0] ? b : a)); return [q.u, q.v]; };

  const B = register(stage, (dt) => {
    const m = stepS(sx, dt) | stepS(sy, dt);
    draw();
    return !!m;
  });
  bag.add(B.unregister);
  draw();

  let act = -2;
  function aim(p) {
    if (!p) { sx.t = REST[0]; sy.t = REST[1]; read.textContent = "rest"; act = -1; }
    else {
      const [wx, wy] = unproj(C, p[0], p[1], T);
      sx.t = clamp(wx - 0, LX[0], LX[1]); sy.t = clamp(wy, LY[0], LY[1]);
      act = ROWS.reduce((b, y, i) => (Math.abs(y - sy.t) < Math.abs(ROWS[b] - sy.t) ? i : b), 0);
      read.textContent = `line ${act + 1} \u00b7 0 found`;
    }
    dots.forEach((d, i) => d.setAttribute("class", i === act ? "dot m" : "dot off"));
    B.wake();
  }
  aim(null);

  bag.add(pointer(stage, { move: aim, leave: () => aim(null) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { Object.assign(sx, damp(v)); Object.assign(sy, damp(v)); }, destroy: bag.dispose };
}

export default ({
  name: "loupe",
  means: "A loupe rests on a torn receipt with a header and a total but no items; it follows the pointer and finds nothing on any line.",
  rules: [1, 5, 8],
  range: [60, 100, 160],
  tour: [[236, 128], [176, 176], null],
  mount,
});

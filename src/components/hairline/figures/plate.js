import HL from '@/components/hairline/kernel.js';
/**
 * Empty plate: a laid place setting on a table mat, a fork on the left and a
 * spoon on the right, nothing served. The plate's empty well is the bright
 * mark. The piece nearer the pointer turns a few degrees toward it, one detent
 * per band, and settles back. The slider is the degrees per detent.
 */
const {
  Cam, clamp, facing, fillet, fit, poly, proj, put, rad, rings, rrect, ringAt, hull, prism, solid, unproj,
  tdone, tset, tval, tween, disposer, mk, register, pointer, reflect,
} = HL;

const W = 132, D = 92, MT = 2.5, CX = 66, CY = 46, R = 28, PH = 6, FT = 2, ZL = 0.8;
const CUT = [[19, 46, -2], [113, 46, 1.5]]; // fork, spoon: x, y, rest angle in degrees
const NAMES = ["fork", "spoon"];

// outlines in local units, tip at -y, centred on the piece; fillet rounds every corner
const lc = (pts) => pts.map(([x, y]) => [x, 30 - y]);
const FORK = [[-1.8, 0], [1.8, 0], [1.6, 34], [5, 40], [5, 60], [3.4, 60], [3.4, 48], [1.7, 48], [1.7, 60], [-1.7, 60], [-1.7, 48], [-3.4, 48], [-3.4, 60], [-5, 60], [-5, 40], [-1.6, 34]];
const bowl = (k) => { const o = []; for (let t = 15; t <= 345; t += 15) o.push([6.5 * k * Math.sin(rad(t)), 48 - 12 * k * Math.cos(rad(t))]); return o; };
const SPOON = [[-1.5, 0], [1.5, 0], ...bowl(1)];
const shapes = [
  fillet(lc(FORK), FORK.map((_, i) => (i === 2 || i === 15 ? 2.5 : 0.7)), 3),
  fillet(lc(SPOON), SPOON.map((_, i) => (i < 2 ? 0.8 : 1.6)), 3),
];
const inner = fillet(lc(bowl(0.62)), bowl(0.62).map(() => 1), 1);

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let step = value, key = -1;

  const C = Cam(45, 0.5, 1.85);
  fit(C, [[0, 0, 0], [W, 0, MT], [0, D, MT], [W, D, 0], [CX, CY, MT + PH]], 200, 166);
  const P = proj(C), front = facing(C);
  const [mat, matIn] = rings(0, 0, W, D, 4, 0.9);
  const circle = (r, n = 14) => rrect(CX - r, CY - r, CX + r, CY + r, r, n);

  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, mat, 0, 14);
  put(solid(g), prism(P, front, mat, matIn, 0, MT));
  mk("path", { d: poly(ringAt(P, rrect(6, 6, W - 6, D - 6, 2, 4), MT)), class: "nf lo" }, g);

  // plate: foot ring, then the flared body with its rim crease, then the well
  const foot = circle(21), top = circle(R), rimIn = circle(R - 1.8);
  put(solid(g), prism(P, front, foot, circle(20), MT, MT + FT));
  const body = solid(g);
  put(body, {
    sil: poly(hull(ringAt(P, foot, MT + FT).concat(ringAt(P, top, MT + PH)))),
    crease: poly(ringAt(P, rimIn, MT + PH)),
  });
  const well = mk("path", { d: poly(ringAt(P, circle(18), MT + PH - 1.4)), class: "nf hi" }, g);

  const set = CUT.map((c, i) => {
    const grp = mk("g", {}, g);
    return { back: mk("path", { class: "lo" }, grp), face: mk("path", { class: "sil" }, grp), mid: mk("path", { class: "nf lo" }, grp), a: tween(c[2]), last: NaN };
  });

  function draw(i, a) {
    const s = set[i];
    if (a === s.last) return;
    s.last = a;
    const [cx, cy] = CUT[i], sa = Math.sin(rad(a)), ca = Math.cos(rad(a));
    const at = (pts, z) => pts.map(([x, y]) => P(cx + x * ca - y * sa, cy + x * sa + y * ca, z));
    s.back.setAttribute("d", poly(at(shapes[i], MT)));
    s.face.setAttribute("d", poly(at(shapes[i], MT + ZL)));
    s.mid.setAttribute("d", i ? poly(at(inner, MT + ZL)) : "M" + at([[0, 8], [0, -6]], MT + ZL).map((p) => p.join(" ")).join("L"));
  }

  const B = register(stage, (_dt, now) => {
    let moving = false;
    set.forEach((s, i) => { draw(i, Math.round(tval(s.a, now) * 100) / 100); if (!tdone(s.a, now)) moving = true; });
    return moving;
  });
  bag.add(B.unregister);

  // hit: the pointer on the mat's plane, which never moves; the pieces' rest x is the reference
  function hit([x, y]) {
    const [wx, wy] = unproj(C, x, y, MT);
    if (wx < -4 || wx > W + 4 || wy < -4 || wy > D + 4) return -1;
    const i = wx < CX ? 0 : 1;
    return i * 10 + clamp(Math.round((wx - CUT[i][0]) / 15), -3, 3) + 3;
  }

  function apply() {
    const now = performance.now(), i = key < 0 ? -1 : Math.floor(key / 10), lvl = key % 10 - 3;
    set.forEach((s, j) => {
      tset(s.a, CUT[j][2] + (j === i ? lvl * step : 0), now, 0);
      s.face.classList.toggle("hi", j === i);
    });
    well.classList.toggle("hi", i < 0);
    read.textContent = i < 0 ? "rest" : NAMES[i] + " \u00b7 0";
    B.wake();
  }
  const setKey = (k) => { if (k !== key) { key = k; apply(); } };
  apply();
  set.forEach((s, i) => draw(i, CUT[i][2]));

  bag.add(pointer(stage, { move: (p) => setKey(hit(p)), leave: () => setKey(-1) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { step = v; apply(); }, destroy: bag.dispose };
}

export default ({
  name: "plate",
  means: "An empty place setting: a bare plate on a mat between a fork and a spoon; the one nearer the pointer turns toward it.",
  rules: [1, 3, 5, 8],
  range: [2, 4, 7],
  tour: [[139, 130], [262, 192], null],
  mount,
});

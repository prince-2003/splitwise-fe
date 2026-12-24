import HL from '@/components/hairline/kernel.js';
/**
 * Coin tray: a shared change tray with six round wells of different sizes, all
 * empty. The well under the pointer sinks and lights; its neighbours settle a
 * little, staggered outwards from it. The slider is the stagger, in ms per 30
 * units of distance. Wells never move, so the hit test uses their rest rims.
 */
const {
  Cam, circ, clamp, facing, fit, open, poly, proj, prism, put, rings, ringAt, run, solid, unproj,
  tdone, tset, tval, tween, disposer, mk, pointer, reflect, register,
} = HL;

const W = 104, D = 74, T = 9, REST_D = 3.5, DEEP = 8;
// well centres and radii: back row 1-3, front row 4-6; uneven on purpose, like denominations
const WELLS = [[21, 22, 13], [54, 22, 10], [85, 22, 12], [17, 52, 9], [46, 52, 11], [80, 52, 12]];
const REST_LIT = 0;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let stag = value;

  const C = Cam(45, 0.5, 2.3);
  fit(C, [[0, 0, 0], [W, 0, T], [0, D, T], [W, D, 0]], 200, 166);
  const P = proj(C), front = facing(C);
  const [ring, inner] = rings(0, 0, W, D, 9, 1.6);

  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, ring, 0, 14);
  put(solid(g), prism(P, front, ring, inner, 0, T));

  const wells = WELLS.map(([cx, cy, r]) => {
    const rg = circ(r, 24).map((q) => ({ ...q, u: q.u + cx, v: q.v + cy }));
    const far = run(rg, (q) => !front(q)).slice(3, -3); // trimmed so the deep floor stays inside the rim
    const rim = mk("path", { d: poly(ringAt(P, rg, T)), class: "nf sil" }, g);
    const floor = mk("path", { class: "nf" }, g);
    return { cx, cy, r, far, rim, floor, d: tween(REST_D), last: -1 };
  });

  const draw = (w, d) => {
    if (d === w.last) return;
    w.last = d;
    w.floor.setAttribute("d", open(ringAt(P, w.far, T - d)));
  };

  const B = register(stage, (_dt, now) => {
    let moving = false;
    for (const w of wells) { draw(w, Math.round(tval(w.d, now) * 100) / 100); if (!tdone(w.d, now)) moving = true; }
    return moving;
  });
  bag.add(B.unregister);

  // hit: the pointer on the tray's top plane (which never moves), the well whose rim is nearest
  function hit([x, y]) {
    const [wx, wy] = unproj(C, x, y, T);
    let best = -1, bd = 7;
    wells.forEach((w, i) => { const e = Math.hypot(wx - w.cx, wy - w.cy) - w.r; if (e < bd) { bd = e; best = i; } });
    return best;
  }

  let act = -2;
  function setActive(a) {
    if (a === act) return;
    const now = performance.now(), from = a >= 0 ? a : act >= 0 ? act : REST_LIT;
    act = a;
    wells.forEach((w, i) => {
      const dist = Math.hypot(w.cx - wells[from].cx, w.cy - wells[from].cy);
      const near = a < 0 ? 0 : clamp(1 - dist / 60, 0, 1) * 0.45;
      const d = a === i ? DEEP : REST_D + (DEEP - REST_D) * near;
      tset(w.d, d, now, (dist / 30) * stag);
      w.rim.classList.toggle("hi", a < 0 ? i === REST_LIT : i === a);
    });
    read.textContent = a < 0 ? "rest" : "well " + (a + 1) + " \u00b7 0";
    B.wake();
  }
  // rest pose: drawn once, composed, with one bright rim
  act = -2; setActive(-1);
  wells.forEach((w) => draw(w, REST_D));

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { stag = v; }, destroy: bag.dispose };
}

export default ({
  name: "cointray",
  means: "A change tray of six empty coin wells: the one under the pointer sinks and lights, its neighbours settle in turn.",
  rules: [1, 2, 5, 8],
  range: [0, 60, 140],
  tour: [[228, 138], [221, 183], null],
  mount,
});

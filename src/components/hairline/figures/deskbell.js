import HL from '@/components/hairline/kernel.js';
/**
 * Service bell: a counter bell, a domed bell on a round base with a plunger
 * button on top, with nothing to announce. As the pointer nears, the plunger
 * presses down through detents. At the bottom, a few faint ring arcs spread
 * from the bell once and shrink away (one "ding", drawn in geometry), then the
 * plunger springs back up. The slider is the press depth. The bell never
 * moves, so the hit test uses its rest position on screen.
 */
const {
  Cam, circ, clamp, facing, fit, hull, mk, open, poly, proj, prism, put, reflect, ringAt, run, solid,
  tdone, tset, tval, tween, disposer, pointer, register,
} = HL;

const UP = 29, BTN = 3, COLLAR = 23; // button bottom at rest, button thickness, collar top
const STEPS = [0, 0.3, 0.65, 1]; // detents as fractions of the press
const RINGS = 3, ARCS = 4;
const cyl = (r, n = 28) => circ(r, n);

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let thr = value;

  const C = Cam(45, 0.5, 4.5);
  fit(C, [[-34, -34, 0], [34, 34, 0], [-34, 34, 0], [34, -34, 0], [0, 0, 33]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, cyl(19), 0, 14);

  // ripples lie on the counter, painted first so the bell covers their far sides
  const rip = Array.from({ length: RINGS }, () => ({ tw: tween(0), el: mk("path", { class: "nf lo" }, g), last: -1 }));
  const ripple = (i, t) => {
    const r = 21.5 + i * 3 + t * 9, w = (Math.PI / 6.5) * (1 - t);
    let d = "";
    for (let k = 0; k < ARCS; k++) {
      const c = Math.PI / 4 + (k * Math.PI) / 2 + i * 0.12;
      d += open(Array.from({ length: 7 }, (_, j) => { const a = c - w + (2 * w * j) / 6; return P(r * Math.cos(a), r * Math.sin(a), 0); }));
    }
    return d;
  };

  put(solid(g), prism(P, front, cyl(19), cyl(17.4), 0, 3)); // base
  put(solid(g), prism(P, front, cyl(15.6), cyl(14.2), 3, 5.5)); // flared lip
  const dome = [[14.2, 5.5], [14, 9], [12.6, 13], [10, 16.8], [6.4, 19.6], [3.4, 21]];
  mk("path", { d: poly(hull(dome.flatMap(([r, z]) => ringAt(P, cyl(r, 24), z)))), class: "sil" }, g);
  mk("path", { d: open(ringAt(P, run(cyl(14.2), front), 6)), class: "nf lo" }, g);
  mk("path", { d: open(ringAt(P, run(cyl(13.4), front), 11)), class: "nf lo" }, g);
  put(solid(g), prism(P, front, cyl(3.4), cyl(2.4), 20.4, COLLAR)); // collar the plunger sits in
  const stem = solid(g), btn = solid(g);
  btn.sil.classList.add("hi"); // the plunger: the one bright mark
  let last = -1;
  const draw = (d) => {
    if (d === last) return;
    last = d;
    const z = UP - d;
    put(stem, prism(P, front, cyl(1.3, 12), null, COLLAR, z));
    put(btn, prism(P, front, cyl(5.6, 20), cyl(4.2, 20), z, z + BTN));
  };

  const pl = tween(0);
  let det = 0, latched = false;
  const B = register(stage, (_dt, now) => {
    const d = tval(pl, now);
    draw(Math.round(d * 20) / 20);
    // bottom of the press: ring once, hold a beat, spring back up
    if (det === 3 && !latched && d >= 0.97 * thr) {
      latched = true;
      rip.forEach((r, i) => tset(r.tw, 1, now, i * 120));
      tset(pl, STEPS[1] * thr, now, 140); // settles half-sprung under the hand
    }
    let moving = !tdone(pl, now);
    rip.forEach((r) => {
      let t = tval(r.tw, now);
      if (t >= 1) { r.tw = tween(0); t = 0; }
      t = Math.round(t * 50) / 50;
      if (t !== r.last) { r.last = t; r.el.setAttribute("d", t > 0 ? ripple(rip.indexOf(r), t) : ""); }
      if (!tdone(r.tw, now)) moving = true;
    });
    return moving;
  });
  bag.add(B.unregister);
  draw(0);

  const c = P(0, 0, 14);
  const near = ([x, y]) => { const d = Math.hypot(x - c[0], y - c[1]); return d < 34 ? 3 : d < 66 ? 2 : d < 105 ? 1 : 0; };
  function setDet(n) {
    if (n === det) return;
    det = n;
    if (n <= 1) latched = false;
    tset(pl, latched && n === 3 ? STEPS[1] * thr : STEPS[n] * thr, performance.now(), 0);
    read.textContent = n ? "ding \u00b7 0 new" : "rest";
    B.wake();
  }
  bag.add(pointer(stage, { move: (p) => setDet(near(p)), leave: () => setDet(0) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { thr = v; tset(pl, latched && det === 3 ? STEPS[1] * v : STEPS[det] * v, performance.now(), 0); B.wake(); }, destroy: bag.dispose };
}

export default ({
  name: "deskbell",
  means: "A counter service bell with nothing to announce: the plunger presses through detents as the pointer nears, rings once, and springs back.",
  rules: [1, 5, 8, 9],
  range: [3, 4.5, 6],
  tour: [[320, 140], [250, 128], [200, 122], null],
  mount,
});

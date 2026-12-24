import HL from '@/components/hairline/kernel.js';
/**
 * Unplugged: an Indian wall socket (Type D: three round holes in a triangle,
 * a rocker switch beside them) and a 3-pin plug lying a short gap from it,
 * cable trailing. The plug's pins are the bright mark: they are the gap. As
 * the pointer nears the socket the plug edges toward it on a spring, and stops
 * short. The slider is the rest gap, in mm (2 world units to the mm).
 */
const {
  Cam, clamp, facing, fit, hull, lerp, mk, open, poly, proj, prism, put, rings, rrect, solid, unproj,
  disposer, pointer, register, spring, stepS, fade,
} = HL;

const T = 4, PW = 64, PH = 50, YC = 43, PIN = 16, BW = 28, BH = 34, BY = 14, MM = 2.5;
// pins and holes: [y, z, radius of pin, radius of hole]; the earth pin is the upper, larger one
const PINS = [[YC - 7, 15, 1.9, 2.6], [YC + 7, 15, 1.9, 2.6], [YC, 28, 2.4, 3.2]];
const REACH = 90, MIN = 0.3, ANCHOR = [130, 84];

/** A circle in the yz plane at x, projected. */
const disc = (P, x, y, z, r, n = 14) => Array.from({ length: n }, (_, k) => P(x, y + r * Math.cos((k / n) * 6.2832), z + r * Math.sin((k / n) * 6.2832)));
/** A round pin lying along x from x0 to x1. */
const pin = (P, x0, x1, y, z, r) => poly(hull(disc(P, x0, y, z, r).concat(disc(P, x1, y, z, r))));

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let rest = value * MM, wx = null;

  const C = Cam(45, 0.5, 2.05);
  fit(C, [[0, 0, 0], [0, PW, PH], [T + PIN + 20 * MM + BW + 12, YC + 14, 0], [ANCHOR[0], ANCHOR[1], 0], [T, 0, 0]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  // the socket plate and what is set into its face; it never moves
  const [pr, pi] = rings(0, 0, T, PW, 1.6, 0.9);
  put(solid(g), prism(P, front, pr, pi, 0, PH));
  const face = (ring) => poly(ring.map((q) => P(T, q.u, q.v)));
  mk("path", { d: face(rrect(6, 11, 22, 39, 3.5, 5)), class: "nf" }, g);
  mk("path", { d: face(rrect(8, 13, 20, 37, 2, 5)), class: "nf lo" }, g);
  mk("path", { d: open([P(T, 8, 25, 0), P(T, 20, 25, 0)]), class: "nf lo" }, g);
  for (const [y, z, , hr] of PINS) mk("path", { d: poly(disc(P, T, y, z, hr)), class: "nf" }, g);

  // the plug: pins (far), body, boot, cable. All of it slides on x with the gap.
  const pins = PINS.map(() => mk("path", { class: "sil hi" }, g));
  const body = solid(g), boot = solid(g);
  const cable = mk("path", { class: "nf sil", mask: fade(svg, 175, 270, 1) }, g);

  const gap = spring(rest, { c: 20 });
  let last = -1;
  function draw() {
    const x0 = T + gap.x + PIN, x1 = x0 + BW;
    if (Math.abs(x0 - last) < 0.02) return;
    last = x0;
    PINS.forEach(([y, z, r], i) => pins[i].setAttribute("d", pin(P, x0 - PIN, x0 + 1, y, z, r)));
    const [br, bi] = rings(x0, YC - BY, x1, YC + BY, 9, 1.6);
    put(body, prism(P, front, br, bi, 0, BH));
    const [kr, ki] = rings(x1, YC - 6, x1 + 9, YC + 6, 3, 1);
    put(boot, prism(P, front, kr, ki, 6, 22));
    // cable: from the boot to a fixed anchor, an S that lies down on the floor
    const a = [x1 + 9, YC], b = ANCHOR, pts = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24, s = t * t * (3 - 2 * t);
      pts.push(P(lerp(a[0], b[0], t), lerp(a[1], b[1], s), 2 + 12 * (1 - t) ** 3));
    }
    cable.setAttribute("d", open(pts));
  }
  draw();

  const B = register(stage, (dt) => { const m = stepS(gap, dt); draw(); return m; });
  bag.add(B.unregister);

  function aim() {
    const near = wx === null ? 1 : clamp((wx - T) / REACH, 0, 1);
    gap.t = lerp(rest * MIN, rest, near);
    read.textContent = wx === null ? "rest" : "gap " + Math.round(gap.t / MM) + " mm";
    B.wake();
  }
  // hit: the pointer on the ground plane, which never moves
  bag.add(pointer(stage, { move: (p) => { wx = unproj(C, p[0], p[1], 0)[0]; aim(); }, leave: () => { wx = null; aim(); } }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { rest = v * MM; aim(); }, destroy: bag.dispose };
}

export default ({
  name: "plug",
  means: "A plug lying just short of an Indian wall socket: the pointer coaxes it closer on a spring, but it never plugs in.",
  rules: [1, 3, 5, 8],
  range: [8, 12, 20],
  tour: [[176, 137], [280, 262], null],
  mount,
});

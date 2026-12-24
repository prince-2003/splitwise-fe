import HL from '@/components/hairline/kernel.js';
/**
 * Coin stacks: three stacks of rupee coins, all the same height. The stack under
 * the pointer lifts its top coin and seats it back with a critically damped
 * spring, no bounce. At rest the three top rims are the one bright line: a level.
 * The slider is how far the top coin lifts. Hit tests use the rest height only.
 */
const {
  Cam, circ, clamp, facing, fit, proj, prism, put, ringAt, solid, unproj,
  spring, stepS, disposer, mk, pointer, reflect, register,
} = HL;

const R = 10, T = 3, N = 5, H = N * T, A = 17, B = 1.5;
// centres run along the screen's horizontal (x up, y down), so level tops sit on one level line
const XS = [-A, 0, A];

const at = (cx, r) => circ(r, 20).map((q) => ({ ...q, u: q.u + cx, v: q.v - cx }));

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let lift = value;

  const C = Cam(45, 0.5, 4.4);
  const pts = [];
  for (const x of [-A - R, A + R]) for (const y of [-A - R, A + R]) for (const z of [0, H + 12]) pts.push([x, y, z]);
  fit(C, pts, 200, 160);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const stacks = XS.map((cx) => {
    reflect(svg, g, P, front, at(cx, R), 0, 14);
    const coins = [];
    for (let k = 0; k < N; k++) coins.push(solid(g));
    const draw = (z) => coins.forEach((s, k) => put(s, prism(P, front, at(cx, R), at(cx, R - B), k * T + (k === N - 1 ? z : 0), (k + 1) * T + (k === N - 1 ? z : 0))));
    draw(0);
    return { cx, top: coins[N - 1], sp: spring(0, { k: 100, c: 20, m: 1 }), draw, last: 0 };
  });
  const lvl = (on) => stacks.forEach((s) => s.top.sil.classList.toggle("hi", on));
  lvl(true);

  const loop = register(stage, (dt) => {
    let moving = false;
    for (const s of stacks) {
      if (stepS(s.sp, dt)) moving = true;
      const z = Math.round(s.sp.x * 100) / 100;
      if (z !== s.last) { s.last = z; s.draw(z); }
    }
    return moving;
  });
  bag.add(loop.unregister);

  // hit: the pointer on the rest plane of the tops, which never moves
  const hit = ([x, y]) => {
    const [wx, wy] = unproj(C, x, y, H);
    let best = -1, bd = R + 2;
    stacks.forEach((s, i) => { const d = Math.hypot(wx - s.cx, wy + s.cx); if (d < bd) { bd = d; best = i; } });
    return best;
  };

  let act = -2;
  function setActive(a) {
    if (a === act) return;
    act = a;
    stacks.forEach((s, i) => { s.sp.t = i === a ? lift : 0; s.top.sil.classList.toggle("hi", a < 0 || i === a); });
    if (a >= 0) stacks.forEach((s, i) => { if (i !== a) s.top.sil.classList.remove("hi"); });
    read.textContent = a < 0 ? "rest" : "stack " + (a + 1) + " \u00b7 even";
    loop.wake();
  }
  setActive(-1);

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { lift = v; if (act >= 0) { stacks[act].sp.t = v; loop.wake(); } }, destroy: bag.dispose };
}

export default ({
  name: "coinstacks",
  means: "Three stacks of rupee coins, level with each other: the stack under the pointer lifts its top coin and seats it back.",
  rules: [1, 3, 5, 8],
  range: [5, 8, 12],
  tour: [[306, 150], [94, 150], null],
  mount,
});

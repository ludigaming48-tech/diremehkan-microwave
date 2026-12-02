// Timeline of the microwave short (serial "Yang Diremehkan, Ternyata…" #11): shots timed to audio/words.json
// (164 kinetic words after number collapsing, 63.61 s), camera grammar from the Kentang v3 template:
// continuous slow push-ins; symmetric ease-in-out glides ~23 f; big reframes are cuts; impacts are 7-frame
// kicks that flip sign every frame; no hand-held float.
// Year shown on screen: 1945 (STUDY.md — never a day date). Price beat: "5000" (Radarange, $5.000).
// Places (bridge world coords, ground y = D0 = 6): the Raytheon lab bench re-uses the FIELD zone around
// [180, D0, 70] (bench top D0+1.04, magnetron on top, wall + window behind at z 78, v3); characters stand behind
// the bench at z ~71.5 like behind a counter. The Radarange (2 m tall) stands on the bench at x ~186;
// the tiny modern oven sits on the bench at x ~182. The bridge/town/river geometry stays in the world
// but no camera ever looks at it.
export const FPS = 30;
export const TOTAL = 1909; // ceil(63.61 * 30) — VO v2 (Edge ArdiNeural, mix 63.61 s)
export const D0 = 6.0; // ground height (m)
export const HALF = 27;
export const FILES = [-1.65, -0.55, 0.55, 1.65];
export const ROW_GAP = 1.3;
export const COUNT = 74;
export const PARK: V3 = [70, D0, -75];
export const FIELD: V3 = [180, D0, 70]; // lab bench centre (re-uses the Kentang field zone)
export const GATE: V3 = [150, D0, 48]; // field gate (unused by the microwave staging)
export const SQUARE: V3 = [0, D0, 44]; // town square (unused by the microwave staging)
export const BENCH: V3 = [180, D0, 70]; // lab bench centre
export const DISH_X = [174, 176.2, 178.4, 180.6, 182.8, 185]; // kept (unused): penisilin dish row
export const MOLD_DISH = 180.6; // kept (unused): penisilin mouldy dish
export const MAGNETRON: V3 = [177.6, D0, 70]; // magnetron box centre on the bench (world.ts)
export const MAG_X = 177.6;
export const RADARANGE: V3 = [186.1, D0, 70]; // Radarange giant oven centre, on the bench (world.ts)
export const OVEN_TINY: V3 = [182.2, D0, 70]; // tiny modern oven centre, on the bench (world.ts)
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lin = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};

// ---------------- story physics (kept from the bridge template; microwave uses no deck physics) ----------------
export const front = (tau: number) => 26 - 1.6 * (tau - 4.4);
export const marchPhase = (tau: number) => ((tau % 1) + 1) % 1;
export const SNAP = 55.36; // "5000" — the Radarange price twist beat; also the impact kick time
export const DROP0 = 36.35, DROP1 = 36.95;
export const amp = (tau: number) =>
  lin([[14.85, 0], [17.8, 0.07], [21.4, 0.13], [27.4, 0.26], [33.0, 0.46], [SNAP, 0.55], [SNAP + 0.35, 0.0]], tau);
export const stomp = (tau: number) => lin([[21.4, 1.0], [27.4, 1.35], [33, 1.5]], tau);
export const shapeZ = (z: number) => (Math.abs(z) < HALF ? Math.cos((Math.PI * z) / (2 * HALF)) : 0);
export const dropW = (z: number) => smooth((20 - z) / 26);
export const dropU = (tau: number) => (tau < DROP0 ? 0 : Math.min(1, ((tau - DROP0) / (DROP1 - DROP0)) ** 2));
export const DROP_H = 6.6;

export type BridgeState = { bounce: number; drop: number; snap: number; collapsed: boolean };
export const deckY = (z: number, b: BridgeState) => D0 + b.bounce * shapeZ(z) - b.drop * DROP_H * dropW(z);

// ---------------- shots (frames from words.json v2; sentence ends: 166/344/431/561/613/654/692/770/838/892/1139/1264/1683/1778/1905) ----------------
// v2 has 15 sentences for 10 shots: shot 2 holds S2+S3+S4 (taruhan), shot 6 is the reveal,
// shot 8 holds S13 (paten + Radarange, 13.2 s — the longest shot).
// Reveal "magnetron" (33.16 s, f 994) lands 101 f into shot 6 — the diagram-dunia shot.
// Big cards: "1945" (f 201-228, hook year + f 1369-1392, patent date) and "5000" (f 1660-1674).
export type Light = "day" | "golden" | "night";
export type Crowd = "field" | "square" | "garden" | "nightfield" | "none";
export type ShotDef = { id: number; a: number; b: number; light: Light; crowd: Crowd; tau: (t: number) => number; towns?: boolean };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 167, light: "golden", crowd: "field", tau: (t) => t }, // HOOK: golden bench, Spencer + Rekan, chocolate in the pocket — "tidak ada api sama sekali"
  { id: 2, a: 167, b: 562, light: "day", crowd: "field", tau: (t) => t }, // TARUHAN: 1945 flash -> Spencer before the magnetron, colleagues laugh, the lunch bet
  { id: 3, a: 562, b: 655, light: "day", crowd: "field", tau: (t) => t }, // ESKALASI 1: corn kernels -> POPCORN on "meletup" (f 630)
  { id: 4, a: 655, b: 771, light: "day", crowd: "field", tau: (t) => t }, // ESKALASI 2: egg -> EXPLODES in the colleague's face on "meledak" (f 705)
  { id: 5, a: 771, b: 893, light: "day", crowd: "field", tau: (t) => t }, // PUTARAN: room still cold — CU on the magnetron, "panasnya dari mesin itu sendiri"
  { id: 6, a: 893, b: 1140, light: "day", crowd: "field", tau: (t) => t }, // REVEAL: diagram-dunia — waves + vibrating water molecules, "magnetron" (f 994)
  { id: 7, a: 1140, b: 1265, light: "day", crowd: "field", tau: (t) => t }, // BIO: Spencer never finished elementary school, self-taught in the Navy
  { id: 8, a: 1265, b: 1684, light: "day", crowd: "field", tau: (t) => t }, // PATEN + RADARANGE: patent paper, giant Radarange, "1945" (f 1369) / "340" (f 1600) / "5000" (f 1660)
  { id: 9, a: 1684, b: 1779, light: "day", crowd: "field", tau: (t) => t }, // KINI: modern kitchen, the tiny oven on the bench
  { id: 10, a: 1779, b: TOTAL, light: "golden", crowd: "field", tau: (t) => t }, // PUNCHLINE: golden wide, chocolate callback + "oven tercepat di dunia" (f 1879)
];
/** crossfades (frames) at place/time changes; a white 4-frame flash at the start of shot 2 (the 1945 card) */
export const XFADE: Record<number, number> = { 2: 8, 4: 8, 6: 8, 8: 8, 9: 8, 10: 8 };
export const FLASH_AT = 167;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
/** layers to draw at frame f: base shot, plus the next shot fading in during a crossfade */
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

/** microwave world is static: no deck bounce, no collapse, no snap */
export const bridgeState = (id: number, t: number): BridgeState => ({ bounce: 0, drop: 0, snap: 0, collapsed: false });

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
/** reference camera ease: symmetric smootherstep (attack = release, ~10 f each on a 23 f move) */
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
const T = (f: number) => f / FPS;
const Fz = (id: number, f: number) => front(SHOTS[id - 1].tau(T(f)));
/** push-in factor since f0: the subject grows ~rate per frame; `punch` raises it (with 8 f soft edges) for the first n frames */
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
/** dolly push: camera slides toward the look point by factor k */
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
/** zoom push (camera stays put, for lenses next to walls/houses): tan(fov/2) shrinks by k */
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });
/** a roll-only move on top of an existing framing */
const rolled = (s: (f: number) => Shot, roll: number) => (f: number): Shot => ({ ...s(f), roll });

// near-left anchorage where the bolt lives (kept for world.ts; inert in the microwave world)
export const ANCHOR: V3 = [-2.7, D0 + 0.62, -37];
export const snapEnd = (snap: number): V3 => {
  const u = easeOut(snap);
  return [ANCHOR[0] - 0.6 * u, ANCHOR[1] + 5.5 * u - 2.0 * u * u, ANCHOR[2] + 4.5 * u];
};

// ---- framings v3 (f -> camera); each pushes in from the frame its key starts ----
// Bench top is D0+1.04, magnetron top D0+1.54, characters behind the bench at z ~71.5.
// 18 framings, 10 shots (REBUILD-V3-DESIGN.md §3, revisi 05:2x + §2b setup-beda).
// DEVIATIONS from the design (geometry-forced, see REBUILD-V3-CHECKPOINT.md):
//  S1a: design cam sat INSIDE the magnetron box + choc below the bench top -> moved east of the
//    magnetron, look raised so the face joins the hand in frame.
//  S5: design frame too tight (gauge 19 deg off-axis, Spencer out) -> pulled back, fov 32 -> 36.
//  S6b: design cam kept exactly; molecules cluster in cast.ts (design spread 2.2 m vs 0.76 m frame).
//  S8c: design frame exactly filled by the Radarange (dial top cut) -> pulled back 0.8 m.
//  S10a: design frame too narrow for 4 people -> pulled back, fov 40 -> 42, group bunched.
//  S10b: design look missed the tiny oven by 1.7 m -> re-aimed at the oven, choc moved with it.
//  S4a: design cam kept exactly; Spencer (x 179) is 37 deg off-axis so S4a is Rekan solo + egg.
// shot 1 (hook, golden bench): ECU hand + chocolate -> MS of the two
const S1a = (f: number) => dolly([179.9, D0 + 1.6, 69.3], [179.1, D0 + 1.4, 71.3], pushK(f, 0, 0.0025), { fov: 30 }); // v3 TEST fix: was cam x 180.3 / look x 179 — the look ray drifted west with depth, so the head (x 179, deeper than the choc) sat ~190px left of centre, cut at the frame edge; cam 179.9 + look 179.1 put camera, choc (179.2,71.0) and head (179,71.5) on one line
const S1b = (f: number) => dolly([176.5, D0 + 1.9, 64.5], [180, D0 + 1.5, 71], pushK(f, 40, 0.002), { fov: 38, roll: -0.03 });
// shot 2 (1945 lab): wide 3/4 from the south-east -> MS Spencer + magnetron -> PROFILE 3/4 from the WEST
// (v3 §2b: S2c is a different setup by content, not a push-in of S2b)
const S2a = (f: number) => dolly([196, D0 + 2.5, 60], [179, D0 + 1.4, 71], pushK(f, 167, 0.0016), { fov: 44 });
const S2b = (f: number) => dolly([176, D0 + 1.9, 64], [179, D0 + 1.4, 70.5], pushK(f, 300, 0.002), { fov: 38 });
const S2c = (f: number) => dolly([172, D0 + 2.2, 68], [179.5, D0 + 1.5, 71.5], pushK(f, 446, 0.002), { fov: 34 });
// shot 3 (popcorn): TOP-DOWN kernels (no characters) -> CU on "meletup" (f 630) -> MS + kernel gag
const S3a = (f: number) => dolly([180, D0 + 8, 70], [179, D0 + 1.05, 70], pushK(f, 562, 0.0025), { fov: 40 });
const S3b = (f: number) => dolly([178, D0 + 1.6, 67], [179, D0 + 1.4, 70], pushK(f, 625, 0.002), { fov: 32 });
const S3c = (f: number) => dolly([176.5, D0 + 1.9, 64.5], [179.5, D0 + 1.5, 71], pushK(f, 640, 0.002), { fov: 38 });
// shot 4 (egg): LOW ANGLE colleague + egg like a bomb -> CU face on "meledak" (f 705) -> MS Spencer -> wide + smoke
const S4a = (f: number) => dolly([181, D0 + 1.2, 67.5], [181.8, D0 + 1.7, 71.5], pushK(f, 655, 0.0025), { fov: 36 });
const S4b = (f: number) => dolly([181.8, D0 + 1.7, 69.5], [181.8, D0 + 1.65, 71.5], pushK(f, 705, 0.002), { fov: 30 });
const S4c = (f: number) => dolly([177, D0 + 1.9, 65], [179.5, D0 + 1.5, 71], pushK(f, 712, 0.002), { fov: 38 });
const S4d = (f: number) => dolly([175, D0 + 2.4, 60], [180, D0 + 1.4, 71], pushK(f, 720, 0.0016), { fov: 42 });
// shot 5 (cold room): magnetron CU + Spencer leaning in, punch push on "sendiri" (f 892)
const S5a = (f: number) => dolly([174.5, D0 + 1.9, 64.5], [178.3, D0 + 1.4, 70.3], pushK(f, 771, 0.002, 0.006, 35), { fov: 36 });
// shot 6 (reveal): magnetron + waves wide -> ECU H2O MOLECULES (v3 §2b: different content, not a push-in)
const S6a = (f: number) => dolly([176.5, D0 + 2.0, 62], [178.5, D0 + 1.5, 70], pushK(f, 893, 0.002), { fov: 42 });
const S6b = (f: number) => dolly([179.5, D0 + 1.6, 68], [178.2, D0 + 1.6, 70.2], pushK(f, 990, 0.002), { fov: 30 });
// shot 7 (bio): Spencer MS, REVERSE from the north (camera inside the room, z 76), steady
const S7a = (f: number) => dolly([180, D0 + 2.0, 76], [180, D0 + 1.5, 71.5], pushK(f, 1140, 0.0025), { fov: 38 });
// shot 8 (patent + Radarange): MS patent paper -> LOW ANGLE heroic Radarange -> cut to CU dial + price (f 1661)
const S8a = (f: number) => dolly([177, D0 + 1.9, 64.5], [179.5, D0 + 1.5, 71], pushK(f, 1265, 0.0016), { fov: 38 });
const S8b = (f: number) => dolly([182, D0 + 0.7, 63], [186.1, D0 + 2.2, 70], pushK(f, 1460, 0.002), { fov: 40 });
const S8c = (f: number) => dolly([184.2, D0 + 1.9, 65.8], [186.1, D0 + 2.1, 69.8], pushK(f, 1661, 0.002), { fov: 30 });
// shot 9 (kitchen): MS of the tiny oven + modern cook, from the south-east
const S9a = (f: number) => dolly([192, D0 + 2.0, 62], [182, D0 + 1.3, 70.5], pushK(f, 1684, 0.0025), { fov: 40 });
// shot 10 (punchline): MS of all four laughing (eye-level, NOT the v2 high wide) -> cut to CU choc + tiny oven
const S10a = (f: number) => dolly([176, D0 + 1.9, 63.5], [179.8, D0 + 1.5, 71], pushK(f, 1779, 0.0016), { fov: 42 });
const S10b = (f: number) => dolly([180.8, D0 + 1.6, 67.8], [182.2, D0 + 1.3, 69.8], pushK(f, 1879, 0.002), { fov: 30 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 40, dur: 30, s: S1b },
  ],
  2: [
    { f: 167, s: S2a },
    { f: 300, dur: 18, s: S2b },
    { f: 446, dur: 20, s: S2c }, // glide to the west profile (different setup, §2b)
  ],
  3: [
    { f: 562, s: S3a },
    { f: 625, cut: true, s: S3b }, // cut on "meletup"
    { f: 640, cut: true, s: S3c }, // cut to the laughing MS + kernel gag
  ],
  4: [
    { f: 655, s: S4a },
    { f: 705, cut: true, s: S4b }, // cut on "meledak"
    { f: 712, cut: true, s: S4c }, // cut to Spencer laughing
    { f: 720, cut: true, s: S4d }, // cut to the wide + smoke
  ],
  5: [{ f: 771, s: S5a }],
  6: [
    { f: 893, s: S6a },
    { f: 990, dur: 20, s: S6b }, // glide onto the molecule ECU
  ],
  7: [{ f: 1140, s: S7a }],
  8: [
    { f: 1265, s: S8a },
    { f: 1460, dur: 20, s: S8b }, // glide onto "Radarange"
    { f: 1661, cut: true, s: S8c }, // cut on "5000"
  ],
  9: [{ f: 1684, s: S9a }],
  10: [
    { f: 1779, s: S10a },
    { f: 1879, cut: true, s: S10b }, // cut on "tercepat"
  ],
};

// impact kicks: the image offset flips sign every frame, decays to 0 in 7 f; they start on the first frame
// at/after the event. Three kicks: popcorn pop (21.02 s, f 630), egg explosion (23.52 s, f 705),
// "5000" (55.36 s, f 1661) — the camera shakes as the price lands.
const KICKS: [number, number][] = [[21.02, 1.0], [23.52, 1.0], [SNAP, 1.0]];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};
/** frame at which the current key's move has finished (for picking billboard views per key, not per frame) */
export const keyEnd = (id: number, f: number) => {
  let e = 0;
  for (const k of CAMS[id]) if (f >= k.f) e = k.f + (k.cut ? 0 : k.dur ?? 24);
  return Math.max(f, e);
};

// ---------------- lens: depth of field + foreground framing ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const eyesAt = (x: number, z: number) => (f: number): V3 => [x, D0 + 1.6, z];
const magAt = (x: number, z: number) => (f: number): V3 => [x, D0 + 1.3, z];
const ovenAt = (x: number, z: number) => (f: number): V3 => [x, D0 + 1.8, z];
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: magAt(179, 71) }, // hook ECU: the chocolate in Spencer's hand, sharp
  { f: 40, dur: 30, cInf: 14, focus: eyesAt(180, 71) },
  { f: 167, cInf: 0 }, // lab establishing (wide 3/4 from the south-east)
  { f: 300, dur: 18, cInf: 10, focus: eyesAt(179.5, 71.5) }, // Spencer + magnetron MS
  { f: 446, dur: 20, cInf: 12, focus: eyesAt(179.5, 71.5) }, // "bertaruh" west profile (Spencer's face)
  { f: 562, cInf: 12, focus: magAt(179, 70.2) }, // corn on the cutting board (top-down)
  { f: 625, dur: 20, cInf: 14, focus: magAt(179, 70.5) }, // "meletup" CU
  { f: 640, cInf: 12, focus: eyesAt(179.5, 71.5) }, // laughing MS + kernel gag
  { f: 655, cInf: 12, focus: eyesAt(181.8, 72) }, // egg held like a bomb
  { f: 705, cInf: 14, focus: eyesAt(181.8, 72) }, // colleague's face, egg explodes
  { f: 712, cInf: 12, focus: eyesAt(179, 71.5) }, // Spencer laughing MS
  { f: 720, cInf: 0 }, // wide lab + smoke
  { f: 771, cInf: 14, focus: magAt(177.6, 70) }, // magnetron CU, cold room (gauge on its face)
  { f: 893, cInf: 10, focus: magAt(178.5, 70) }, // reveal wide
  { f: 990, dur: 20, cInf: 14, focus: () => [178.2, D0 + 1.6, 70.2] }, // molecule ECU (v3 §3: focus = molecules)
  { f: 1140, cInf: 12, focus: eyesAt(180, 71.5) }, // bio MS (reverse from the north)
  { f: 1265, cInf: 0 }, // patent + Radarange wide
  { f: 1460, dur: 20, cInf: 10, focus: ovenAt(186.1, 70) }, // "Radarange" low-angle hero
  { f: 1661, cInf: 12, focus: () => [186.1, D0 + 2.9, 69.44] }, // "5000" beat: the dial itself
  { f: 1684, cInf: 10, focus: ovenAt(182.2, 70) }, // kitchen MS: the tiny oven
  { f: 1779, cInf: 10, focus: eyesAt(179.8, 71.5) }, // punchline MS: the laughing group
  { f: 1879, cInf: 10, focus: magAt(182.2, 70) }, // "tercepat" CU: chocolate + tiny oven
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
/** what the lens focuses on (DOF): the DOF table's focus point, else the camera look point */
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

/** near framing objects: none in v1 (bench framings are kept clear of the lens) */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];

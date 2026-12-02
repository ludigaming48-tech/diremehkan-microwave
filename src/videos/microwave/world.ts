// The whole place as one three.js scene: sky, river, banks, town, the chain bridge (deck, rails, hangers, chains,
// backstays, anchors, bunting, flags) deformed every frame from the story physics, the park swing, smoke, clouds
// and the cast. update(id, f, camera) poses everything for shot `id` at frame f (pure function of id + f).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { staticFile } from "remotion";
import { Batch, Strand, boxGeo, V, lam, buildTown, house, flagTex, Kit, Ray, kitClone } from "./build";
import { beam, bed, rep, ctex, planksHD, beamHD, stoneHD, cobbleHD, grassHD, furrowHD, chainHD, waterNear, waterFar, cloudHD } from "./paint";
import { Pen, fxSign, fxApothecary } from "./toon";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, LFB, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage, snapFx, splashFx, creakFx, SIGN_AT, SU_SWING } from "./cast";
import { FPS, D0, SHOTS, PARK, FIELD, GATE, ANCHOR, SNAP, camAt, bridgeState, deckY, dropW, shapeZ, snapEnd, front, BridgeState, V3, smooth, FOREGROUND, ShotDef } from "./story";

// ---------------- assets ----------------
const KENNEY = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree_cone", "tree-high-round", "tree", "plant_bushLarge", "plant_bushDetailed",
  "plant_bush", "hedge", "flower_redA", "flower_yellowA", "flower_purpleA", "grass_large", "grass", "lily_large", "lantern", "cart", "stall-red",
  "stall-green", "stall-bench", "banner-red", "banner-green", "windmill", "canoe"];
let kitP: Promise<Kit> | null = null;
export const loadKit = () => {
  if (!kitP) {
    const loader = new GLTFLoader();
    kitP = Promise.all(KENNEY.map((n) => loader.loadAsync(staticFile(`bridge/kenney/${n}.glb`)).then((g) => [n, g.scene] as const).catch(() => [n, null] as const)))
      .then((list) => Object.fromEntries(list.filter((e) => e[1]).map(([n, s]) => [n, s!])) as Kit);
  }
  return kitP;
};

// ---------------- bridge geometry constants ----------------
const NZ = 121; // deck samples every 0.5 m from z = -30 to 30
const ZS = Array.from({ length: NZ }, (_, j) => -30 + j * 0.5);
const POSTS = Array.from({ length: 41 }, (_, k) => -30 + k * 1.5);
const HANG = Array.from({ length: 35 }, (_, k) => -25.5 + k * 1.5);
const CZ = Array.from({ length: 73 }, (_, k) => -27 + k * 0.75);
const FLAGS = Array.from({ length: 47 }, (_, k) => -25.3 + k * 1.1);
const catY = (z: number) => 8.5 + 8.1 * (z / 27) ** 2; // lowest link 2.5 m over the planks, clear of the faces
export const chainY = (z: number, b: BridgeState) => {
  const intact = catY(z) + b.bounce * shapeZ(z) * 0.85, k = b.drop * dropW(z);
  return intact + (deckY(z, b) + 0.3 - intact) * k;
};
export const BOLT: V3 = [ANCHOR[0], ANCHOR[1] + 0.24, ANCHOR[2]];
const TOP = 16.6;

const beamBetween = (a: THREE.Vector3, b: THREE.Vector3, th: number) => {
  const g = new THREE.BoxGeometry(th, a.distanceTo(b), th);
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1));
  return g.applyMatrix4(m);
};
/** sun disc (solid, soft rim) and the flat golden halo (lighting.md 6 / depth.md 6.4: r50 13-26 % of the frame width) */
const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
/** per-shot sun override (lighting.md 9.1 notes: front-light the town wide); story.ts ShotDef sunAz/sunEl win if present */
// shot 12: the park is ringed by trees and houses, so a low sun ahead-right puts the whole lawn in their shadow
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 2: { az: 120 }, 11: { az: -70, el: 8 }, 12: { az: -30, el: 18 } };
const smokeTex = () => ctex("smoke", 256, 256, (g) => {
  const p = new Pen(g);
  for (const [x, y, r, c] of [[90, 150, 60, "#8f8d96"], [150, 120, 70, "#a3a1aa"], [170, 165, 55, "#8f8d96"], [120, 100, 50, "#b4b2ba"]] as const) p.ell(x, y, r, r * 0.85, c, 0);
});

/** v3 density (§4b): bench wood with visible grain + knots + stains + cup rings (not flat M.wood) */
const benchWoodTex = () => ctex("benchWoodMW", 512, 512, (g, r) => {
  g.fillStyle = "#8a5a34"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12; i++) {
    const y = i * 43;
    g.fillStyle = ["#96683c", "#7d5028", "#8f6136", "#855631", "#9a6c40", "#7a4e26"][i % 6];
    g.fillRect(0, y, 512, 43);
    g.fillStyle = "rgba(40,20,10,0.55)"; g.fillRect(0, y, 512, 2);
    for (let k = 0; k < 6; k++) {
      g.strokeStyle = `rgba(60,32,12,${0.25 + r() * 0.3})`; g.lineWidth = 1 + r() * 2;
      g.beginPath();
      const gy = y + 5 + r() * 33;
      g.moveTo(0, gy); g.bezierCurveTo(170, gy + (r() - 0.5) * 8, 340, gy + (r() - 0.5) * 8, 512, gy + (r() - 0.5) * 6);
      g.stroke();
    }
    if (r() < 0.6) {
      const kx = 40 + r() * 430, ky = y + 8 + r() * 27;
      g.strokeStyle = "rgba(50,26,10,0.6)"; g.lineWidth = 2;
      g.beginPath(); g.ellipse(kx, ky, 8 + r() * 5, 4 + r() * 3, 0, 0, Math.PI * 2); g.stroke();
    }
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = `rgba(40,24,10,${0.08 + r() * 0.12})`;
    g.beginPath(); g.ellipse(r() * 512, r() * 512, 20 + r() * 50, 12 + r() * 30, r() * 3, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 3; i++) {
    g.strokeStyle = "rgba(50,28,12,0.35)"; g.lineWidth = 3;
    g.beginPath(); g.arc(60 + r() * 390, 60 + r() * 390, 14 + r() * 8, 0, Math.PI * 2); g.stroke();
  }
});
/** chalkboard: dark green + chalk wave lines + "2.45 GHz" */
const chalkTex = () => ctex("mwChalk", 700, 200, (g) => {
  g.fillStyle = "#2e4a38"; g.fillRect(0, 0, 700, 200);
  g.strokeStyle = "#3d5c48"; g.lineWidth = 6; g.strokeRect(4, 4, 692, 192);
  g.strokeStyle = "rgba(240,240,230,0.9)"; g.lineWidth = 3;
  for (let rw = 0; rw < 2; rw++) {
    g.beginPath();
    for (let x = 0; x <= 380; x += 10) { const y = 60 + rw * 55 + 16 * Math.sin((x / 380) * Math.PI * 4 + rw); x === 0 ? g.moveTo(x + 20, y) : g.lineTo(x + 20, y); }
    g.stroke();
  }
  g.fillStyle = "rgba(240,240,230,0.95)"; g.font = "bold 44px serif"; g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText("2.45 GHz", 440, 100);
  g.font = "28px serif"; g.fillStyle = "rgba(240,240,230,0.75)";
  g.fillText("~ ~ ~", 440, 150);
});
/** wall plaque: cream + dark border + "RAYTHEON • 1945" (ST MARY'S sign pattern) */
const rayPlaqueTex = () => ctex("mwRayPlaque", 700, 200, (g) => {
  g.fillStyle = "#8a5a3a"; g.fillRect(0, 0, 700, 200);
  g.fillStyle = "#f6ecd2"; g.fillRect(12, 12, 676, 176);
  g.fillStyle = "#2e2a36"; g.font = "bold 58px serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("RAYTHEON • 1945", 350, 100);
});
/** wall clock face */
const mwClockTex = () => ctex("mwClock", 256, 256, (g) => {
  g.fillStyle = "#f7f3e8"; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#2e2a36"; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke();
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    g.lineWidth = h % 3 === 0 ? 6 : 3;
    g.beginPath(); g.moveTo(128 + 88 * Math.sin(a), 128 - 88 * Math.cos(a)); g.lineTo(128 + 100 * Math.sin(a), 128 - 100 * Math.cos(a)); g.stroke();
  }
  g.lineWidth = 7; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 42 * Math.sin(-2.2), 128 - 42 * Math.cos(-2.2)); g.stroke();
  g.lineWidth = 5; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 72 * Math.sin(0.9), 128 - 72 * Math.cos(0.9)); g.stroke();
  g.fillStyle = "#2e2a36"; g.beginPath(); g.arc(128, 128, 8, 0, Math.PI * 2); g.fill();
});
/** poster: RAYTHEON + RADAR + wave diagram */
const posterTex = () => ctex("mwPoster", 400, 350, (g) => {
  g.fillStyle = "#e8ddc0"; g.fillRect(0, 0, 400, 350);
  g.strokeStyle = "#8a5a3a"; g.lineWidth = 8; g.strokeRect(6, 6, 388, 338);
  g.fillStyle = "#2e2a36"; g.font = "bold 44px serif"; g.textAlign = "center";
  g.fillText("RAYTHEON", 200, 58); g.font = "bold 30px serif"; g.fillText("R A D A R", 200, 100);
  g.strokeStyle = "#4a6a8a"; g.lineWidth = 4;
  for (let rw = 0; rw < 3; rw++) {
    g.beginPath();
    for (let x = 0; x <= 340; x += 10) { const y = 170 + rw * 45 + 14 * Math.sin((x / 340) * Math.PI * 4 + rw); x === 0 ? g.moveTo(x + 30, y) : g.lineTo(x + 30, y); }
    g.stroke();
  }
  g.fillStyle = "#6a5a3a"; g.font = "24px serif"; g.fillText("2.45 GHz • 1945", 200, 320);
});
/** kitchen tile panel: white tiles + grey grout */
const tileTexMW = () => ctex("mwTile", 512, 256, (g) => {
  g.fillStyle = "#f2f2ee"; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = "#b9bcb8"; g.lineWidth = 3;
  for (let x = 0; x <= 512; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  for (let y = 0; y <= 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.fillStyle = "rgba(120,140,160,0.16)";
  for (let i = 0; i < 8; i++) g.fillRect((i * 67) % 512, (i * 53) % 256, 60, 60);
});
/** watt gauge face: ticks + numbers + red needle + "WATT" */
const gaugeTex = () => ctex("mwGauge", 128, 128, (g) => {
  g.fillStyle = "#f7f3e8"; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#2e2a36"; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (0.75 + (i / 10) * 1.5);
    g.lineWidth = i % 5 === 0 ? 4 : 2;
    g.beginPath(); g.moveTo(64 + 48 * Math.cos(a), 64 + 48 * Math.sin(a)); g.lineTo(64 + 58 * Math.cos(a), 64 + 58 * Math.sin(a)); g.stroke();
  }
  g.fillStyle = "#2e2a36"; g.font = "bold 13px sans-serif"; g.textAlign = "center";
  g.fillText("0", 22, 96); g.fillText("500", 64, 116); g.fillText("1000", 106, 96);
  g.font = "bold 12px sans-serif"; g.fillText("WATT", 64, 42);
  g.strokeStyle = "#c23a3a"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 40 * Math.cos(Math.PI * 1.05), 64 + 40 * Math.sin(Math.PI * 1.05)); g.stroke();
  g.fillStyle = "#2e2a36"; g.beginPath(); g.arc(64, 64, 5, 0, Math.PI * 2); g.fill();
});
/** Radarange door plaque: dark brass + "RADARANGE" */
const radarPlaqueTex = () => ctex("mwRadarPlaque", 256, 64, (g) => {
  g.fillStyle = "#6a5a2a"; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = "#d9c27a"; g.lineWidth = 3; g.strokeRect(3, 3, 250, 58);
  g.fillStyle = "#f2e2a0"; g.font = "bold 30px serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("RADARANGE", 128, 34);
});
/** small bottle label: cream + text lines */
const labelTex = () => ctex("mwLabel", 128, 96, (g) => {
  g.fillStyle = "#f6ecd2"; g.fillRect(0, 0, 128, 96);
  g.fillStyle = "#2e2a36"; g.font = "bold 20px serif"; g.textAlign = "center"; g.fillText("H2O", 64, 26);
  g.fillStyle = "#8a94a6";
  for (let i = 0; i < 3; i++) g.fillRect(20, 44 + i * 14, 88, 5);
});
/** magnetron name plate */
const magLabelTex = () => ctex("mwMagLabel", 256, 64, (g) => {
  g.fillStyle = "#3a4048"; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = "#c9ccd2"; g.lineWidth = 3; g.strokeRect(3, 3, 250, 58);
  g.fillStyle = "#e8ecf0"; g.font = "bold 28px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("MAGNETRON", 128, 34);
});
/** warm oven glow (radial gradient, revealed when the Radarange door opens) */
const ovenGlowTex = () => ctex("mwOvenGlow", 128, 256, (g) => {
  const gr = g.createRadialGradient(64, 128, 8, 64, 128, 120);
  gr.addColorStop(0, "rgba(255,240,200,1)"); gr.addColorStop(0.5, "rgba(255,170,60,0.9)"); gr.addColorStop(1, "rgba(180,60,10,0.55)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
});

/** every lens position of the film looking at its subject: centre, sides and top of frame (houses there are left out) */
const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 2) {
    const c = camAt(s.id, Math.max(0, f)), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

type Mats = Record<string, THREE.Material>;

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private swing: Actor;
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden" | "night", THREE.Texture[]>;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];
  private deckTop: THREE.BufferGeometry; private deckSide: THREE.BufferGeometry;
  private posts: THREE.InstancedMesh; private hangers: THREE.InstancedMesh; private ribs: THREE.InstancedMesh; private bunting: THREE.InstancedMesh;
  private rails: Strand[] = []; private chains: Strand[] = []; private stays: Strand[] = [];
  private boltA: THREE.Mesh; private boltB: THREE.Mesh; private eye: THREE.Mesh;
  private flags: THREE.Mesh[] = [];
  private smoke: { m: THREE.Mesh; mat: THREE.MeshLambertMaterial; top: V3; k: number }[] = [];
  private clouds: THREE.Mesh[] = [];
  private sign = new THREE.Group();
  private fieldBushes: THREE.Object3D[] = [];
  private sprouts: THREE.Object3D[] = [];
  private radDoor: THREE.Mesh; private radGlow: THREE.Mesh; private kitchen = new THREE.Group();
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root, M: Mats = {};
    // ---- sky + light ----
    // sky: 5 colour stops by elevation (textures.md 5.2 #5 + depth.md 2/6.5), written as tone-map-inverted linear values
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)), night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud)) };
    // 9 far ring clouds (bridge) + 5 nearer, lower, larger ones so the field/garden/square skies actually show
    // cumulus instead of empty blue — the near ones sit east/south, in the field cameras' view (Lichères photo:
    // big volumetric clouds fill the upper frame). [azimuth rad, distance m, height m, width m]
    const CLOUDS: [number, number, number, number][] = [
      ...Array.from({ length: 9 }, (_, i) => [(i / 9) * Math.PI * 2 + 0.3, 620 + (i % 3) * 60, 120 + (i % 4) * 38, 130 + (i % 4) * 30] as [number, number, number, number]),
      [0.15, 560, 180, 220], [0.5, 520, 200, 240], [0.85, 520, 160, 190], [1.57, 600, 190, 240], [2.6, 560, 180, 220],
    ];
    for (let i = 0; i < CLOUDS.length; i++) {
      const [a, d, y, w] = CLOUDS[i];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      m.position.set(Math.cos(a) * d, y, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground, river, quays (static batch) ----
    const b = new Batch();
    // HD painted textures (textures.md 5.1/5.2); every material is two-tone via lam() (shade.ts)
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD() }));
    M.wall = lam("wallHD", () => ({ map: stoneHD("wallHD", ["#c9bcaa", "#bfb19f", "#d1c5b4", "#b8aa97"], "#958776") }));
    M.cope = lam("copeHD", () => ({ map: stoneHD("copeHD", ["#e6dccd", "#ddd3c3", "#ece4d6", "#d6cbba"], "#aea293") }));
    M.tower = lam("towerHD", () => ({ map: stoneHD("towerHD") }));
    // iron: a coloured dark (navy, L* 16-22 in shade, never black) with one soft metal highlight (lighting.md 9.3)
    M.iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    M.steel = twoTone(new THREE.MeshPhongMaterial({ color: "#7d8088", specular: "#b0b0b0", shininess: 45 }), 0.15); // bolts + eyes
    M.wood = lam("wood", () => ({ map: beam() }));
    M.benchWood = lam("benchWoodMW", () => ({ map: benchWoodTex() }));
    M.bed = lam("bed", () => ({ map: bed() }));
    M.sand = lam("sand", () => ({ color: "#e2c992" }));
    for (const s of [-1, 1]) {
      const zn = s * 30, zf = s * 900;
      b.add(s < 0 ? quadUp(-900, 900, zf, zn, 450, 217.5) : quadUp(-900, 900, zn, zf, 450, 217.5), M.grass);
      b.add(s < 0 ? quadUp(-160, 160, -36.5, -30, 80, 1.625, 0.012) : quadUp(-160, 160, 30, 36.5, 80, 1.625, 0.012), M.cobble);
      b.add(s < 0 ? quadUp(-6, 6, -170, -36.5, 3, 33.375, 0.012) : quadUp(-6, 6, 36.5, 170, 3, 33.375, 0.012), M.cobble);
      // embankment wall facing the river, parapet with a gap for the bridge
      b.add(s < 0 ? wallQuad(-900, 900, -30, 1) : wallQuad(900, -900, 30, -1), M.wall);
      for (const [x0, x1] of [[-600, -4.6], [4.6, 600]]) b.add(boxGeo(V(x0, D0, s < 0 ? -30.5 : 30), V(x1, D0 + 0.75, s < 0 ? -30 : 30.5), 2), M.cope);
      b.add(boxGeo(V(-600, D0 - 0.05, s < 0 ? -30.6 : 29.4), V(600, D0 + 0.02, s < 0 ? -29.4 : 30.6), 2), M.cope);
    }
    b.add(quadUp(-900, 900, -30, 30, 225, 7.5, -0.6 - D0), M.bed);
    // towers: twin stone columns on plinths, lintel, cornice, pyramid caps, iron saddles; flag poles
    for (const zc of [-27, 27]) {
      for (const xc of [-3.35, 3.35]) {
        b.add(boxGeo(V(xc - 0.7, -0.6, zc - 0.8), V(xc + 0.7, 15.6, zc + 0.8), 2), M.tower);
        b.add(boxGeo(V(xc - 0.95, -0.6, zc - 1.05), V(xc + 0.95, 1.1, zc + 1.05), 2), M.tower);
        // string course nearly flush (1 cm): an 8 cm ledge top aliased into a lit dashed line in the low golden sun (f1350)
        b.add(boxGeo(V(xc - 0.71, D0 + 3.0, zc - 0.81), V(xc + 0.71, D0 + 3.45, zc + 0.81), 2), M.cope);
        const cap = new THREE.ConeGeometry(0.98, 1.5, 4); cap.rotateY(Math.PI / 4);
        b.add(cap, M.tower, new THREE.Matrix4().makeTranslation(xc, 17.9 + 0.75, zc));
      }
      b.add(boxGeo(V(-4.05, 15.6, zc - 0.8), V(4.05, 17.4, zc + 0.8), 2, true), M.tower);
      b.add(boxGeo(V(-4.3, 17.4, zc - 1.0), V(4.3, 17.9, zc + 1.0), 2, true), M.cope);
      for (const x of [-2.7, 2.7]) b.add(boxGeo(V(x - 0.22, 16.25, zc - 0.92), V(x + 0.22, 16.95, zc + 0.92), 0, true), M.iron);
      b.add(boxGeo(V(-0.07, 17.9, zc - 0.07), V(0.07, 21.4, zc + 0.07)), M.wood);
      // anchorages on the bank behind each tower
      for (const x of [-2.7, 2.7]) {
        const za = Math.sign(zc) * 37;
        b.add(boxGeo(V(x - 1.0, D0 - 0.4, za - 1.3), V(x + 1.0, D0 + 0.5, za + 1.3), 2), M.cope);
        b.add(boxGeo(V(x - 0.45, D0 + 0.5, za - 0.6), V(x + 0.45, D0 + 0.58, za + 0.6)), M.iron);
        for (const s of [-1, 1]) b.add(boxGeo(V(x + s * 0.15 - 0.045, D0 + 0.58, za - 0.22), V(x + s * 0.15 + 0.045, D0 + 1.02, za + 0.22)), M.iron);
        if (!(x < 0 && za < 0)) {
          const bolt = new THREE.CylinderGeometry(0.075, 0.075, 0.62, 10); bolt.rotateZ(Math.PI / 2);
          b.add(bolt, M.steel, new THREE.Matrix4().makeTranslation(x, D0 + 0.86, za));
          const eye = new THREE.TorusGeometry(0.17, 0.05, 8, 18); eye.rotateY(Math.PI / 2);
          b.add(eye, M.steel, new THREE.Matrix4().makeTranslation(x, D0 + 0.86, za));
        }
      }
    }
    // park swing set (frame only; the swing itself is a sprite hanging from the bar at PARK, travelling in x):
    // top bar along z, one A-frame at each end (legs spread in x, wide enough that the arc stays inside both A's
    // on screen), the seat midway between them
    // (A's at z +-2.2 with legs +-3.0: the near A is close enough to the lens that the parent and the arc stay inside it)
    for (const zz of [-2.2, 2.2]) for (const s of [-1, 1])
      b.add(beamBetween(V(PARK[0], D0 + 3.0, PARK[2] + zz), V(PARK[0] + s * 3.0, D0, PARK[2] + zz), 0.15), M.wood);
    b.add(beamBetween(V(PARK[0], D0 + 3.0, PARK[2] - 2.35), V(PARK[0], D0 + 3.0, PARK[2] + 2.35), 0.17), M.wood);
    const sandG = new THREE.CircleGeometry(3.4, 32); sandG.rotateX(-Math.PI / 2);
    b.add(sandG, M.sand, new THREE.Matrix4().makeTranslation(PARK[0], D0 + 0.012, PARK[2]));
    b.build(R);
    buildTown(R, kit, sightLines());

    // ---- potato field east of town (Kentang Parmentier): furrow strips + potato bushes in rows,
    // cypress row behind, PARIS sign at the gate; garden patch for the nobles' feast; sprouts near the
    // square houses (visible only in shot 10, the twist). Bushes hide in shot 9 (the field is looted empty).
    const fb = new Batch();
    // plowed soil with real clod/ridge texture (furrowHD: #bb935f crowns, #3b2d27 grooves) — was flat #6b4a2f
    const Mfur = lam("furrowHD", () => ({ map: furrowHD() }));
    for (let i = 0; i < 12; i++) {
      const x = FIELD[0] - 24 + i * 4.5;
      // flat quads, NOT boxes: a box's vertical side faces away from the low golden sun and renders as a
      // blue-violet stripe along every furrow (v1 frame 120; still visible with 0.04-high boxes). The ridge
      // profile lives in the texture now. +0.012 m sits above the ground but below the blob shadows (0.018).
      fb.add(quadUp(x - 1.25, x + 1.25, 48, 92, 1.25, 22, 0.012), Mfur);
    }
    fb.build(R);
    const jit = (i: number, j: number) => ((((i * 37 + j * 17) % 10) / 10) - 0.5) * 0.6;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) {
      const o = kitClone(kit, "plant_bush", 0.55);
      if (!o) continue;
      o.position.set(FIELD[0] - 24 + i * 4.5 + jit(i, j), D0 + 0.1, 52 + j * 5);
      o.rotation.y = (i * 7 + j * 3) % 6;
      this.fieldBushes.push(o); R.add(o);
    }
    for (const [x, z] of [[152, 94], [164, 94], [176, 94], [188, 94], [200, 94], [144, 46], [208, 46]] as const) {
      const o = kitClone(kit, "tree_cone", 6);
      if (!o) continue;
      o.position.set(x, D0, z); R.add(o); // trees, not potato plants: they stay in shot 9 (was: hid with the bushes)
    }
    // ---- field dressing (realism pass, Dec 2026): the 27 s frame was empty flat green + lollipops. Deterministic
    // jitter so every render matches. Hedgerow trees/bushes stay in shot 9 (only the potato bushes are looted).
    const dj = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
    // cypress row along the field's east edge (frames the S6 wide)
    for (let k = 0; k < 6; k++) {
      const o = kitClone(kit, "tree_cone", 5 + dj(k + 40) * 2.5);
      if (!o) continue;
      o.position.set(214 + dj(k + 9) * 2, D0, 50 + k * 8); o.rotation.y = dj(k + 21) * 6; R.add(o);
    }
    // oak variety cluster north of the field (breaks the identical-lollipop row)
    for (const [nm, x, z, h] of [["tree_oak", 140, 104, 8], ["tree_detailed", 156, 108, 9], ["tree_fat", 172, 104, 7.5],
      ["tree_oak", 196, 108, 8.5], ["tree_detailed", 210, 102, 7], ["tree_oak", 228, 106, 9]] as const) {
      const o = kitClone(kit, nm as string, h as number);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); o.rotation.y = dj(x as number) * 6; R.add(o);
    }
    // dense dark treeline closing the east + north horizons (Aisne photo: a solid dark tree wall at the horizon,
    // not empty pale hills) — cypress + oak alternating, tall
    for (let k = 0; k < 11; k++) {
      const o = kitClone(kit, k % 2 ? "tree_oak" : "tree_cone", (k % 2 ? 8 : 9) + dj(k + 100) * 3);
      if (!o) continue;
      o.position.set(250 + dj(k + 100) * 8, D0, 58 + k * 7); o.rotation.y = dj(k + 55) * 6; R.add(o);
    }
    for (let k = 0; k < 5; k++) {
      const o = kitClone(kit, "tree_cone", 8 + dj(k + 200) * 2);
      if (!o) continue;
      o.position.set(155 + k * 11, D0, 122 + dj(k + 77) * 3); o.rotation.y = dj(k + 31) * 6; R.add(o);
    }
    // hedgerow bushes along the fence + field corners
    for (const [nm, x, z, h] of [["plant_bushDetailed", 147, 52, 1.3], ["plant_bushLarge", 147, 70, 1.5], ["plant_bush", 147, 88, 1.2],
      ["plant_bushDetailed", 212, 50, 1.4], ["plant_bushLarge", 212, 92, 1.6], ["plant_bush", 148, 98, 1.3], ["plant_bushDetailed", 206, 100, 1.2]] as const) {
      const o = kitClone(kit, nm as string, h as number);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); o.rotation.y = dj(x as number + z as number) * 6; R.add(o);
    }
    // wooden fence along the field's west + south edges (ref-kentang-490): posts every ~3.25 m, two rails
    {
      const fence = new Batch();
      const post = (x: number, z: number) => fence.add(boxGeo(V(x - 0.06, D0, z - 0.06), V(x + 0.06, D0 + 1.1, z + 0.06), 1), M.wood);
      for (let z = 48; z <= 94; z += 3.25) {
        post(149.5, z);
        if (z + 3.25 <= 94.01) for (const [y0, y1] of [[0.55, 0.67], [0.9, 1.02]] as const)
          fence.add(boxGeo(V(149.45, D0 + y0, z), V(149.55, D0 + y1, z + 3.25), 1), M.wood);
      }
      for (let x = 150; x <= 208; x += 3.25) {
        post(x, 47.5);
        if (x + 3.25 <= 208.01) for (const [y0, y1] of [[0.55, 0.67], [0.9, 1.02]] as const)
          fence.add(boxGeo(V(x, D0 + y0, 47.45), V(x + 3.25, D0 + y1, 47.55), 1), M.wood);
      }
      fence.build(R);
    }
    // farmhouse with a red roof far south-east (~11 deg off the S10 wide axis: visible at the frame edge,
    // clear of the sampled sight lines so house() keeps it)
    {
      const fhb = new Batch();
      house(fhb, 254, 143, -Math.PI / 2, 9, 8, 7, 0);
      fhb.build(R);
    }
    // nobles' garden patch at the field's west edge (shot 4): hedges + flowers
    for (const [x, z] of [[156, 54], [164, 54]] as const) {
      const o = kitClone(kit, "hedge", 0.9);
      if (!o) continue;
      o.position.set(x, D0, z); R.add(o);
    }
    for (const [nm, x, z] of [["flower_redA", 158, 58], ["flower_yellowA", 161, 59], ["flower_purpleA", 163, 57.5], ["flower_redA", 159.5, 60]] as const) {
      const o = kitClone(kit, nm as string, 0.5);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); R.add(o);
    }
    // sprouted gardens near the square houses (shot 10 only)
    for (const [x, z] of [[-8, 46], [8, 47], [-12, 52], [12, 50], [6, 54], [-6, 55]] as const) {
      const o = kitClone(kit, "plant_bush", 0.45);
      if (!o) continue;
      o.position.set(x, D0, z); o.visible = false; this.sprouts.push(o); R.add(o);
    }
    // ST MARY'S sign at the field gate (faces west, toward town) — re-labelled from the Kentang PARIS sign
    const parisTex = ctex("parisSign", 700, 300, (g) => {
      g.fillStyle = "#8a5a3a"; g.fillRect(0, 0, 700, 300);
      g.fillStyle = "#f6ecd2"; g.fillRect(14, 14, 672, 272);
      g.fillStyle = "#2e2a36"; g.font = "bold 104px serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("ST MARY'S", 350, 158);
    });
    const parisBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.73),
      new THREE.MeshBasicMaterial({ map: parisTex, color: 0xe6e6e6 }));
    parisBoard.layers.set(NOINK);
    parisBoard.position.set(GATE[0], D0 + 1.9, GATE[2]); parisBoard.rotation.y = -Math.PI / 2;
    const parisBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.79, 1.76), M.wood);
    parisBack.position.set(GATE[0] + 0.04, D0 + 1.9, GATE[2]);
    const parisPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), M.wood);
    parisPost.position.set(GATE[0], D0 + 1.15, GATE[2]);
    R.add(parisBoard, parisBack, parisPost);
    // apothecary (mortar) sign in the square, on posts at the street side (faces -z, toward street cameras)
    const apothBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.04),
      new THREE.MeshBasicMaterial({ map: ctex("apothecary", 700, 520, (g) => fxApothecary(new Pen(g))), alphaTest: 0.5, color: 0xe6e6e6 }));
    apothBoard.layers.set(NOINK);
    apothBoard.position.set(-4.5, D0 + 2.1, 52);
    apothBoard.rotation.y = Math.PI;
    const apothBack = new THREE.Mesh(new THREE.BoxGeometry(1.46, 1.1, 0.06), M.wood);
    apothBack.position.set(-4.5, D0 + 2.1, 52.04);
    for (const s of [-1, 1]) {
      const pp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), M.wood);
      pp.position.set(-4.5 + s * 0.52, D0 + 1.1, 52); R.add(pp);
    }
    R.add(apothBoard, apothBack);
    // wooden cupboard in the square (the child's cookie jar sits on top, shot 8) — west edge of the street, under the apothecary sign
    const cup = new THREE.Mesh(boxGeo(V(-5.2, D0, 52.6), V(-4.0, D0 + 1.8, 53.1), 2), M.wood);
    cup.castShadow = true; cup.receiveShadow = true; R.add(cup);

    // ---- Raytheon lab bench 1945 (Microwave): bench, magnetron, Radarange, tiny oven, bottles, back wall + window ----
    // The bench re-uses the FIELD zone; the furrow strips underneath read as worn wooden floorboards.
    {
      const lb = new Batch();
      // bench top (v3: grained benchWood, not flat M.wood) + legs + lower shelf (dark wood)
      lb.add(boxGeo(V(170, D0 + 0.92, 66), V(190, D0 + 1.04, 74), 2), M.benchWood);
      for (const [x, z] of [[170.6, 66.6], [189.4, 66.6], [170.6, 73.4], [189.4, 73.4]] as const)
        lb.add(boxGeo(V(x - 0.09, D0, z - 0.09), V(x + 0.09, D0 + 0.92, z + 0.09), 1), M.wood);
      lb.add(boxGeo(V(171, D0 + 0.3, 67), V(189, D0 + 0.42, 73), 2), M.wood);
      // front apron + 4 raised drawer panels + knobs (v3: the bench front is in the low-angle frames)
      lb.add(boxGeo(V(171, D0 + 0.30, 65.95), V(189, D0 + 0.92, 66.05), 2), M.benchWood);
      for (let d = 0; d < 4; d++) {
        const cx = 173.8 + d * 4.2;
        lb.add(boxGeo(V(cx - 1.8, D0 + 0.42, 65.90), V(cx + 1.8, D0 + 0.82, 65.97), 1), M.wood);
        lb.add(new THREE.SphereGeometry(0.05, 10, 8), M.iron, new THREE.Matrix4().makeTranslation(cx, D0 + 0.62, 65.88));
      }
      // back wall with a window opening (bright panes = the window light), behind the bench at z 78 (v3: was 92)
      lb.add(boxGeo(V(168, D0, 77.8), V(176, D0 + 6, 78.2), 2), M.wall);
      lb.add(boxGeo(V(184, D0, 77.8), V(192, D0 + 6, 78.2), 2), M.wall);
      lb.add(boxGeo(V(176, D0 + 5, 77.8), V(184, D0 + 6, 78.2), 2), M.wall);
      lb.add(boxGeo(V(176, D0, 77.8), V(184, D0 + 1.2, 78.2), 2), M.wall);
      // window frame + mullions around the opening
      lb.add(boxGeo(V(175.9, D0 + 1.1, 77.7), V(184.1, D0 + 1.25, 78.3), 1), M.wood);
      lb.add(boxGeo(V(175.9, D0 + 4.95, 77.7), V(184.1, D0 + 5.1, 78.3), 1), M.wood);
      lb.add(boxGeo(V(175.9, D0 + 1.2, 77.7), V(176.1, D0 + 5, 78.3), 1), M.wood);
      lb.add(boxGeo(V(183.9, D0 + 1.2, 77.7), V(184.1, D0 + 5, 78.3), 1), M.wood);
      lb.add(boxGeo(V(179.9, D0 + 1.2, 77.75), V(180.1, D0 + 5, 78.25), 1), M.wood);
      lb.add(boxGeo(V(176, D0 + 3.05, 77.75), V(184, D0 + 3.2, 78.25), 1), M.wood);
      // side walls: warm wood (v3 — NOT grey stone: stone goes blue-violet in the golden light, v2 t=2 defect)
      lb.add(boxGeo(V(167.9, D0, 66), V(168.1, D0 + 4, 78), 2), M.wood);
      lb.add(boxGeo(V(191.9, D0, 66), V(192.1, D0 + 4, 78), 2), M.wood);
      // shelves: 2 levels x 2 spans (v3)
      for (const sy of [2.6, 3.4]) for (const [x0, x1] of [[170, 176], [186, 191]] as const)
        lb.add(boxGeo(V(x0, D0 + sy, 77.55), V(x1, D0 + sy + 0.06, 77.9), 1), M.wood);
      lb.build(R);
      // bright window panes (unlit: the window light itself)
      const win = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.8), new THREE.MeshBasicMaterial({ color: "#eaf4ff" }));
      win.position.set(180, D0 + 3.1, 77.9); win.rotation.y = Math.PI; win.layers.set(NOINK);
      R.add(win);
      // magnetron on the bench: grey steel box + dark front panel + amber glow slot + waveguide tube on top
      const steelM = new THREE.MeshLambertMaterial({ color: "#8a94a0" });
      const darkM = new THREE.MeshLambertMaterial({ color: "#3a4048" });
      const glowM = new THREE.MeshBasicMaterial({ color: "#ffb84d" });
      const mag = new THREE.Mesh(boxGeo(V(176.8, D0 + 1.04, 69.2), V(178.6, D0 + 1.54, 70.8), 2), steelM);
      mag.castShadow = true; mag.receiveShadow = true; R.add(mag);
      const magDoor = new THREE.Mesh(boxGeo(V(176.9, D0 + 1.10, 69.15), V(178.5, D0 + 1.48, 69.28), 1), darkM);
      R.add(magDoor);
      const magGlow = new THREE.Mesh(boxGeo(V(177.4, D0 + 1.28, 69.14), V(178.0, D0 + 1.40, 69.26), 0), glowM);
      R.add(magGlow);
      const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 12), steelM);
      magTube.position.set(177.7, D0 + 1.79, 70.0); magTube.castShadow = true; R.add(magTube);
      // watt gauge + MAGNETRON name plate on the door face (v3 density)
      const magGaugeRim = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 16), darkM);
      magGaugeRim.rotation.x = Math.PI / 2; magGaugeRim.position.set(178.2, D0 + 1.35, 69.12); R.add(magGaugeRim);
      const magGauge = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), new THREE.MeshBasicMaterial({ map: gaugeTex(), color: 0xe6e6e6 }));
      magGauge.position.set(178.2, D0 + 1.35, 69.10); magGauge.rotation.y = Math.PI; magGauge.layers.set(NOINK); R.add(magGauge);
      const magLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.13), new THREE.MeshBasicMaterial({ map: magLabelTex(), color: 0xe6e6e6 }));
      magLabel.position.set(177.2, D0 + 1.16, 69.13); magLabel.rotation.y = Math.PI; magLabel.layers.set(NOINK); R.add(magLabel);
      // Radarange giant oven (2 m tall) on the bench: cream cabinet + dark door + handle + round dial
      const creamM = new THREE.MeshLambertMaterial({ color: "#ddd5b8" });
      const rad = new THREE.Mesh(boxGeo(V(185.5, D0 + 1.04, 69.5), V(186.7, D0 + 3.04, 70.7), 2), creamM);
      rad.castShadow = true; rad.receiveShadow = true; R.add(rad);
      // 5 vent slats on the west face (v3)
      for (let v = 0; v < 5; v++)
        R.add(new THREE.Mesh(boxGeo(V(185.46, D0 + 1.37 + v * 0.2, 69.7), V(185.50, D0 + 1.43 + v * 0.2, 70.2), 0), darkM));
      // 2 amber dials + RADARANGE plaque above the door (v3)
      for (const dx of [185.75, 186.45]) {
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 16), glowM);
        dial.rotation.x = Math.PI / 2; dial.position.set(dx, D0 + 2.92, 69.44); R.add(dial);
      }
      const radPlaque = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.16), new THREE.MeshBasicMaterial({ map: radarPlaqueTex(), color: 0xe6e6e6 }));
      radPlaque.position.set(186.1, D0 + 2.92, 69.44); radPlaque.rotation.y = Math.PI; radPlaque.layers.set(NOINK); R.add(radPlaque);
      // 3 dark buttons below the door (v3)
      for (const bx of [185.75, 186.1, 186.45])
        R.add(new THREE.Mesh(boxGeo(V(bx - 0.04, D0 + 1.09, 69.465), V(bx + 0.04, D0 + 1.15, 69.495), 0), darkM));
      // power cable down the east side + coil on the bench (v3)
      const radCable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 8), darkM);
      radCable.position.set(186.75, D0 + 1.04, 70.5); R.add(radCable);
      const radCoil = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 8, 20), darkM);
      radCoil.rotation.x = Math.PI / 2; radCoil.position.set(187.0, D0 + 1.06, 70.9); R.add(radCoil);
      // hinged door (left hinge x 185.6) + handle child + warm glow revealed when open (v3)
      const doorGeo = new THREE.BoxGeometry(1.0, 1.6, 0.13); doorGeo.translate(0.5, 0, 0);
      this.radDoor = new THREE.Mesh(doorGeo, darkM);
      this.radDoor.position.set(185.6, D0 + 2.0, 69.515); this.radDoor.castShadow = true; R.add(this.radDoor);
      const radHandle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.12), steelM);
      radHandle.position.set(0.8, 0, -0.06); this.radDoor.add(radHandle);
      this.radGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.55), new THREE.MeshBasicMaterial({ map: ovenGlowTex(), color: 0xffffff }));
      this.radGlow.position.set(186.1, D0 + 2.0, 69.48); this.radGlow.rotation.y = Math.PI; this.radGlow.layers.set(NOINK); this.radGlow.visible = false; R.add(this.radGlow);
      // tiny modern oven on the bench: white box + dark door window
      const whiteM = new THREE.MeshLambertMaterial({ color: "#f2f2f2" });
      const tiny = new THREE.Mesh(boxGeo(V(181.8, D0 + 1.04, 69.6), V(182.6, D0 + 1.44, 70.4), 2), whiteM);
      tiny.castShadow = true; tiny.receiveShadow = true; R.add(tiny);
      const tinyDoor = new THREE.Mesh(boxGeo(V(181.85, D0 + 1.12, 69.55), V(182.55, D0 + 1.38, 69.66), 0), darkM);
      R.add(tinyDoor);
      // reagent bottles + flasks on the bench back edge
      const botCols = ["#7a9a5a", "#4a6a8a", "#8a6a3a", "#5a4a6a", "#3a7a6a"];
      botCols.forEach((c, i) => {
        const bm = new THREE.MeshLambertMaterial({ color: c });
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.5, 12), bm);
        b.position.set(172.5 + i * 0.55, D0 + 1.3, 73.2); b.castShadow = true; R.add(b);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 10), bm);
        neck.position.set(172.5 + i * 0.55, D0 + 1.62, 73.2); R.add(neck);
      });
      for (const [x, h] of [[186.5, 0.42], [187.6, 0.55]] as const) {
        const fm = new THREE.MeshLambertMaterial({ color: "#cfe0e8", transparent: true, opacity: 0.7 });
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, h, 14), fm);
        cone.position.set(x, D0 + 1.04 + h / 2, 73.2); R.add(cone);
        const liq = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.1, 12),
          new THREE.MeshLambertMaterial({ color: "#d8b45a" }));
        liq.position.set(x, D0 + 1.1, 73.2); R.add(liq);
      }
      // bottle labels on the first 3 bottles (v3: writing on objects)
      for (let i = 0; i < 3; i++) {
        const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.07), new THREE.MeshBasicMaterial({ map: labelTex(), color: 0xe6e6e6 }));
        lab.position.set(172.5 + i * 0.55, D0 + 1.3, 73.07); lab.rotation.y = Math.PI; lab.layers.set(NOINK); R.add(lab);
      }
      // wall dressing on the back wall (v3): chalkboard / plaque / clock / poster / cable
      const wallSign = (tex: THREE.Texture, w: number, h: number, x: number, y: number) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: 0xe6e6e6 }));
        m.position.set(x, y, 77.85); m.rotation.y = Math.PI; m.layers.set(NOINK); R.add(m);
      };
      wallSign(chalkTex(), 4, 1.14, 172.5, D0 + 1.75);
      wallSign(rayPlaqueTex(), 3, 0.8, 189.5, D0 + 4.5);
      wallSign(posterTex(), 1.6, 1.4, 185.5, D0 + 4.6);
      const clockRim = new THREE.Mesh(new THREE.CircleGeometry(0.44, 32), new THREE.MeshLambertMaterial({ color: "#2e2a36" }));
      clockRim.position.set(174.5, D0 + 4.2, 77.84); clockRim.rotation.y = Math.PI; R.add(clockRim);
      const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), new THREE.MeshBasicMaterial({ map: mwClockTex(), color: 0xe6e6e6 }));
      clockFace.position.set(174.5, D0 + 4.2, 77.83); clockFace.rotation.y = Math.PI; clockFace.layers.set(NOINK); R.add(clockFace);
      const wallCable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3, 8), darkM);
      wallCable.position.set(191.5, D0 + 2.5, 77.82); R.add(wallCable);
      // shelf dressing (v3): small bottles + a lying book per shelf span
      const shelfCols = ["#7a9a5a", "#4a6a8a", "#c23a3a", "#d8b45a", "#5a4a6a", "#3a7a6a"];
      for (const sy of [2.66, 3.46]) for (const [x0, x1] of [[170, 176], [186, 191]] as const) {
        for (let i = 0; i < 4; i++) {
          const h = [0.32, 0.42, 0.28, 0.38][i], r = 0.06 + (i % 3) * 0.0075;
          const bm = new THREE.MeshLambertMaterial({ color: shelfCols[(i + (x0 === 186 ? 2 : 0) + (sy > 3 ? 1 : 0)) % 6] });
          const btl = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, h, 10), bm);
          btl.position.set(x0 + 0.6 + i * 1.2, D0 + sy + h / 2, 77.7); R.add(btl);
        }
        const sbook = new THREE.Mesh(boxGeo(V(x1 - 0.65, D0 + sy, 77.55), V(x1 - 0.15, D0 + sy + 0.05, 77.85), 0),
          new THREE.MeshLambertMaterial({ color: "#c23a3a" }));
        R.add(sbook);
      }
      // table props (v3, all low so faces stay clear): cutting board, cup, bowl, kernels, bowl, cable coil, books
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.45), M.benchWood);
      board.position.set(179, D0 + 1.05, 70.2); R.add(board);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.1, 12), new THREE.MeshLambertMaterial({ color: "#e8e2d2" }));
      cup.position.set(180.3, D0 + 1.09, 69.8); R.add(cup);
      const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 12), new THREE.MeshLambertMaterial({ color: "#3a2410" }));
      coffee.position.set(180.3, D0 + 1.14, 69.8); R.add(coffee);
      const bowlS = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.07, 14), new THREE.MeshLambertMaterial({ color: "#4a6a8a" }));
      bowlS.position.set(180.2, D0 + 1.075, 70.9); R.add(bowlS);
      for (const [kx, kz] of [[178.4, 70.8], [179.8, 69.6], [179.1, 71.0], [180.0, 71.0]] as const) { // v3 TEST fix: kernel was (178.9,70.9) = 8.1 deg off-axis in S1a, half-cut at the right frame edge; (179.1,71.0) sits ~2 deg off-axis, fully in frame
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshLambertMaterial({ color: "#f2c230" }));
        k.scale.y = 0.7; k.position.set(kx, D0 + 1.065, kz); R.add(k);
      }
      const bowlB = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.08, 14), new THREE.MeshLambertMaterial({ color: "#7a9a5a" }));
      bowlB.position.set(188, D0 + 1.08, 72.8); R.add(bowlB);
      const cableCoil = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 20), darkM);
      cableCoil.rotation.x = Math.PI / 2; cableCoil.position.set(172, D0 + 1.06, 72.8); R.add(cableCoil);
      const bookCols = ["#c23a3a", "#3f6fb5", "#2f8a4f"];
      for (let i = 0; i < 3; i++) {
        const bk = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.25), new THREE.MeshLambertMaterial({ color: bookCols[i] }));
        bk.position.set(189, D0 + 1.06 + i * 0.045, 72.5); R.add(bk);
      }
      // kitchen set, shots 9-10 only (v3): tile backsplash + plate + food + kettle
      const tile = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.8), new THREE.MeshBasicMaterial({ map: tileTexMW(), color: 0xe6e6e6 }));
      tile.position.set(182, D0 + 2.1, 77.88); tile.rotation.y = Math.PI; tile.layers.set(NOINK); this.kitchen.add(tile);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 20), new THREE.MeshLambertMaterial({ color: "#f2f2ee" }));
      plate.position.set(183.8, D0 + 1.06, 70.8); this.kitchen.add(plate);
      const foodCols = ["#d8b45a", "#7a9a5a", "#c25a3a"];
      for (let i = 0; i < 3; i++) {
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshLambertMaterial({ color: foodCols[i] }));
        mound.scale.y = 0.55; mound.position.set(183.65 + i * 0.15, D0 + 1.1, 70.75 + (i % 2) * 0.12); this.kitchen.add(mound);
      }
      const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.2, 14), steelM);
      kettle.position.set(184.5, D0 + 1.14, 72.5); this.kitchen.add(kettle);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.25, 8), steelM);
      spout.rotation.z = 0.7; spout.position.set(184.35, D0 + 1.18, 72.5); this.kitchen.add(spout);
      this.kitchen.visible = false; R.add(this.kitchen);
    }

    // water: its own mesh so the ripples can drift
    // river: depression-angle gradient + sparse marks (textures.md 5.2 #4), sun visibility captured for the bridge shadow
    const wNear = waterNear(), wFar = waterFar();
    for (const t of [wNear, wFar]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.needsUpdate = true; }
    this.WU = {
      wNearC: { value: new THREE.Color() }, wMidC: { value: new THREE.Color() }, wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() }, wTrough: { value: new THREE.Color() }, wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.5, 0.56, 0.72) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
    };
    const waterM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    waterM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.WU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", WATER_DECL)
        .replace("#include <map_fragment>", WATER_COL)
        .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB)
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis);\n  reflectedLight.indirectDiffuse = vec3(0.0);");
    };
    waterM.customProgramCacheKey = () => "river1";
    const wm = new THREE.Mesh(quadUp(-900, 900, -30, 30, 1, 1, -D0), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- bridge (dynamic) ----
    this.deckTop = new THREE.BufferGeometry();
    this.deckTop.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NZ * 2 * 3), 3));
    this.deckTop.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(NZ * 2 * 3), 3));
    this.deckTop.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ZS.flatMap((z) => [0, z / 2, 2.5, z / 2])), 2));
    const ti: number[] = [];
    for (let j = 0; j < NZ - 1; j++) { const a = j * 2, c = j * 2 + 1, d = (j + 1) * 2, e = (j + 1) * 2 + 1; ti.push(a, d, e, a, e, c); }
    this.deckTop.setIndex(ti);
    this.deckSide = new THREE.BufferGeometry();
    this.deckSide.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NZ * 6 * 3), 3));
    const sn: number[] = [], su: number[] = [], si: number[] = [];
    ZS.forEach((z) => { sn.push(-1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, -1, 0); su.push(z / 3, 0, z / 3, 0.3, z / 3, 0, z / 3, 0.3, z / 3, 0, z / 3, 1.2); });
    for (let j = 0; j < NZ - 1; j++) {
      const A = (k: number) => j * 6 + k, B = (k: number) => (j + 1) * 6 + k;
      si.push(A(0), A(1), B(1), A(0), B(1), B(0), A(2), B(2), B(3), A(2), B(3), A(3), A(4), A(5), B(5), A(4), B(5), B(4));
    }
    this.deckSide.setAttribute("normal", new THREE.Float32BufferAttribute(sn, 3));
    this.deckSide.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2));
    this.deckSide.setIndex(si);
    const deckM = lam("planksHD", () => ({ map: planksHD() })), sideM = lam("deckSide", () => ({ map: beamHD() }));
    for (const mm of [deckM, sideM]) if (mm.map) { mm.map.anisotropy = 16; mm.map.needsUpdate = true; }
    for (const [g, m] of [[this.deckTop, deckM], [this.deckSide, sideM]] as const) {
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; R.add(mesh);
    }
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const im = new THREE.InstancedMesh(g, m, n); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; R.add(im); return im;
    };
    this.posts = inst(new THREE.BoxGeometry(0.11, 1.12, 0.11).translate(0, 0.56, 0), M.wood, POSTS.length * 2);
    this.ribs = inst(new THREE.BoxGeometry(5.7, 0.26, 0.24), M.wood, POSTS.length);
    const chainM = twoTone(lam("chainHD", () => ({ map: rep(chainHD(), 1, 1), side: THREE.DoubleSide })) as THREE.MeshLambertMaterial, 0.15);
    chainM.color.set("#8c847c"); // dark iron: darker, warm-greyed multiplier on the painted links
    this.hangers = inst(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), M.iron, HANG.length * 2);
    const pen = new THREE.BufferGeometry();
    pen.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.17, 0, 0, 0.17, 0, -0.42, 0], 3));
    pen.computeVertexNormals();
    this.bunting = inst(pen, lam("pennant", () => ({ side: THREE.DoubleSide })), FLAGS.length * 2);
    const cols = ["#d23b3b", "#f3d35a", "#3f6fb5", "#f7f1e1", "#2f8a4f"].map((c) => new THREE.Color(c));
    for (let i = 0; i < FLAGS.length * 2; i++) this.bunting.setColorAt(i, cols[i % 5]);
    for (const [w, h] of [[0.1, 0.1], [0.07, 0.07], [0.1, 0.1], [0.07, 0.07]]) { const s = new Strand(NZ, w, h, M.wood, 3); this.rails.push(s); R.add(s.mesh); }
    for (let i = 0; i < 2; i++) { const s = new Strand(CZ.length, 0.14, 0.3, chainM, 2); this.chains.push(s); R.add(s.mesh); }
    for (let i = 0; i < 4; i++) { const s = new Strand(18, 0.14, 0.3, chainM, 2); this.stays.push(s); R.add(s.mesh); }
    const half = new THREE.CylinderGeometry(0.075, 0.075, 0.31, 10); half.rotateZ(Math.PI / 2);
    this.boltA = new THREE.Mesh(half, M.steel); this.boltB = new THREE.Mesh(half, M.steel);
    const eyeG = new THREE.TorusGeometry(0.17, 0.05, 8, 18); eyeG.rotateY(Math.PI / 2);
    this.eye = new THREE.Mesh(eyeG, M.steel);
    for (const m of [this.boltA, this.boltB, this.eye]) { m.castShadow = true; R.add(m); }
    const flagM = lam("flagM", () => ({ map: flagTex(), side: THREE.DoubleSide }));
    for (const zc of [-27, 27]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0, 12, 1), flagM);
      f.position.set(0, 20.75, zc); f.castShadow = true; f.frustumCulled = false;
      this.flags.push(f); R.add(f);
    }
    // chimney smoke
    const smokeT = smokeTex();
    for (const [top, n] of [[[-22, D0 + 30.6, -77], 7], [[-80, D0 + 24.6, 93], 6]] as const)
      for (let k = 0; k < n; k++) {
        const mat = new THREE.MeshLambertMaterial({ map: smokeT, transparent: true, depthWrite: false });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        m.layers.set(NOINK);
        this.smoke.push({ m, mat, top: top as unknown as V3, k: k / n }); R.add(m);
      }
    // the new rule's sign (shots 14-15)
    // unlit painted face: lit by the side sun it went grey-blue and the pictogram could not be read
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.04), new THREE.MeshBasicMaterial({ map: ctex("sign", 700, 520, (g) => fxSign(new Pen(g))), alphaTest: 0.5, color: 0xe6e6e6 }));
    board.layers.set(NOINK);
    board.position.set(SIGN_AT[0], D0 + 1.62, SIGN_AT[2] - 0.04); board.rotation.y = Math.PI;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.46, 1.1, 0.06), M.wood); back.position.set(SIGN_AT[0], D0 + 1.62, SIGN_AT[2] + 0.0);
    this.sign.add(board, back);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.15, 0.12), M.wood); p.position.set(SIGN_AT[0] + s * 0.52, D0 + 1.07, SIGN_AT[2] + 0.07); this.sign.add(p); }
    this.sign.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.sign);
    this.swing = new Actor(R, swingGeo);
    // the CAM agent's near framing objects: built once, never passed through the sight-line filter, toggled per frame
    for (const fg of FOREGROUND) {
      const o = kitClone(kit, fg.kit, fg.s ?? 1);
      if (!o) continue;
      o.position.set(...fg.pos); o.rotation.y = fg.yaw ?? 0; o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b }); R.add(o);
    }
  }

  /** camera-relative sun, frozen per shot: the shot's mean view direction turned by az toward screen right, lifted by el */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const ss = s as ShotDef & { sunAz?: number; sunEl?: number };
    const az = THREE.MathUtils.degToRad(ss.sunAz ?? SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(ss.sunEl ?? SUN_SHOT[id]?.el ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az); // screen right = (-fz, fx)
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], tau = s.tau(t), b = bridgeState(id, t), L = LIGHTS[s.light];
    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK); // sky, clouds, smoke and sun sprites live on the no-ink layer but are still rendered
    // ---- light rig (lighting.md 9.4): camera-relative sun frozen per shot, two-tone uniforms, shadow fit ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30); // el 7: 2 m cards throw ~16 m shadows, houses much longer
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0; // not used by the two-tone shading
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog (colour = horizon colour, linear fogNear -> fogFar), sun disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.visible = s.light !== "night";
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    // ---- river colours (on-screen targets, tone-map-inverted) ----
    const W = this.WU, wc = K.water;
    untone(wc.near, W.wNearC.value); untone(wc.mid, W.wMidC.value); untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value); untone(wc.trough, W.wTrough.value); untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade); W.wTime.value = t;
    // ---- foreground framing objects: inside their frames AND their own shot (so a crossfade layer never shows them) ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;
    // ---- bridge ----
    this.poseBridge(b, t, tau, id);
    this.sign.visible = id >= 14;
    // potato field: bushes vanish in shot 9 (looted empty), sprouts appear only in shot 10 (the twist)
    // (Microwave: the potato bushes + sprouts are hidden for every shot — this is a lab, not a field; see update())
    // Microwave: no potato rows / sprouted gardens in the lab — hidden in every shot
    for (const o of this.fieldBushes) o.visible = false;
    for (const o of this.sprouts) o.visible = false;
    // ---- Microwave v3: Radarange door opens f1600-1660, glow + kitchen only in shots 9-10 ----
    const openK = f < 1600 ? 0 : f > 1660 ? 1 : smooth((f - 1600) / 60);
    this.radDoor.rotation.y = 1.9 * openK;
    this.radGlow.visible = openK > 0.05;
    this.kitchen.visible = id === 9 || id === 10;
    for (const sm of this.smoke) {
      const u = (t * 0.11 + sm.k) % 1, sz = 3 + u * 9;
      sm.m.position.set(sm.top[0] - u * 18, sm.top[1] + u * 13 + u * u * 4, sm.top[2] + u * 3);
      sm.m.scale.set(sz, sz, 1); sm.m.quaternion.copy(cam.quaternion);
      sm.mat.opacity = 0.85 * (1 - u) ** 1.2;
    }
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, b, { pos: cam.position, right });
    if (id === 8) {
      snapFx(tau, BOLT, st); splashFx(tau, st);
      if (tau > 33.1 && tau < SNAP) creakFx(t, [[BOLT[0] + 0.3, BOLT[1] + 0.14, BOLT[2] - 0.12], [BOLT[0] - 0.32, BOLT[1] + 0.08, BOLT[2] - 0.12]], st, 0.3);
    }
    if (id === 7 && t > 28.9) {
      const F = front(tau);
      creakFx(t, [3, 5.5, 8].map((dz) => [-2.7, chainY(F + dz, b) + 0.35, F + dz] as V3), st);
    }
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = s.light === "golden" ? "#ffcf9e" : "#ffffff";
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (p.geo !== "swing" && !this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = p.geo === "swing" ? this.swing : this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      if (a.mat.emissiveMap) a.mat.emissive.set(tint); // legacy emissive card until the CHAR agent's cardShade lands
      a.mesh.castShadow = p.geo === "swing" ? true : L.actorShadow; // day: soft contact blobs instead (CHAR agent)
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    if (!used.includes(this.swing)) this.swing.mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e = this.fx(fi++);
      e.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e.use(!!p.soft);
      e.mesh.visible = true;
      e.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e.mesh.quaternion.copy(cam.quaternion); e.mesh.rotateZ(p.rot ?? 0); }
      e.mesh.scale.set(p.w, p.h, 1);
      fused.push(e);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e of fused) e.bind();
    return focus;
  }

  private poseBridge(b: BridgeState, t: number, tau: number, id: number) {
    const dy = ZS.map((z) => deckY(z, b));
    const top = this.deckTop.attributes.position.array as Float32Array, tn = this.deckTop.attributes.normal.array as Float32Array;
    const side = this.deckSide.attributes.position.array as Float32Array;
    for (let j = 0; j < NZ; j++) {
      const z = ZS[j], y = dy[j], slope = (dy[Math.min(NZ - 1, j + 1)] - dy[Math.max(0, j - 1)]) / ((Math.min(NZ - 1, j + 1) - Math.max(0, j - 1)) * 0.5);
      const nl = Math.hypot(1, slope);
      top.set([-2.5, y, z, 2.5, y, z], j * 6);
      tn.set([0, 1 / nl, -slope / nl, 0, 1 / nl, -slope / nl], j * 6);
      side.set([-2.5, y, z, -2.5, y - 0.45, z, 2.5, y, z, 2.5, y - 0.45, z, -2.5, y - 0.45, z, 2.5, y - 0.45, z], j * 18);
    }
    this.deckTop.attributes.position.needsUpdate = true; this.deckTop.attributes.normal.needsUpdate = true;
    this.deckSide.attributes.position.needsUpdate = true;
    const q = new THREE.Quaternion(), one = V(1, 1, 1), pos = V(0, 0, 0), scl = V(1, 1, 1);
    POSTS.forEach((z, k) => {
      const y = deckY(z, b);
      for (const [i, x] of [[0, -2.42], [1, 2.42]] as const) this.posts.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x, y, z), q, one));
      this.ribs.setMatrixAt(k, this.m4.compose(pos.set(0, y - 0.58, z), q, one));
    });
    this.posts.instanceMatrix.needsUpdate = true; this.ribs.instanceMatrix.needsUpdate = true;
    [[-2.42, 1.08], [-2.42, 0.6], [2.42, 1.08], [2.42, 0.6]].forEach(([x, h], i) => this.rails[i].set(ZS.map((z, j) => V(x, dy[j] + h, z))));
    [-2.7, 2.7].forEach((x, i) => this.chains[i].set(CZ.map((z) => V(x, chainY(z, b), z))));
    HANG.forEach((z, k) => {
      const base = deckY(z, b), up = Math.max(0.01, chainY(z, b) - base);
      for (const [i, x] of [[0, -2.62], [1, 2.62]] as const) this.hangers.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x, base, z), q, scl.set(1, up, 1)));
    });
    this.hangers.instanceMatrix.needsUpdate = true;
    // no pennants where the intact chain hangs below 3.3 m over the planks (mid-span): from the side cameras they
    // cover the shakos. Decided on the intact catenary so none pop in or out while the chain falls.
    FLAGS.forEach((z, k) => {
      const s = catY(z) - D0 > 3.3 ? 1 : 0;
      for (const [i, x] of [[0, -2.78], [1, 2.78]] as const) this.bunting.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x, chainY(z, b) - 0.1, z), q, scl.set(s, s, s)));
    });
    this.bunting.instanceMatrix.needsUpdate = true;
    // backstays: far pair intact; near pair drapes over the wall when the end drops; near-left one snaps first
    const sag = (a: THREE.Vector3, e: THREE.Vector3, n: number, dip: number) =>
      Array.from({ length: n }, (_, i) => { const u = i / (n - 1); return a.clone().lerp(e, u).add(V(0, -dip * 4 * u * (1 - u), 0)); });
    const drape = (a: THREE.Vector3, x: number, e: THREE.Vector3, n: number) => {
      const w = V(x, D0 + 0.12, -30.1), h = Math.floor(n / 2);
      return Array.from({ length: n }, (_, i) => {
        if (i < h) { const u = i / h; return V(a.x + (w.x - a.x) * u, a.y + (w.y - a.y) * u * u, a.z + (w.z - a.z) * u); }
        const u = (i - h) / (n - 1 - h);
        return V(w.x + (e.x - w.x) * u, D0 + 0.12 + (e.y - D0 - 0.12) * u ** 3, w.z + (e.z - w.z) * u);
      });
    };
    const blend = (a: THREE.Vector3[], c: THREE.Vector3[], k: number) => a.map((p, i) => p.clone().lerp(c[i], k));
    const n = 18, kd = smooth(b.drop);
    this.stays[2].set(sag(V(-2.7, TOP, 27), V(-2.7, D0 + 0.86, 37), n, 0.5));
    this.stays[3].set(sag(V(2.7, TOP, 27), V(2.7, D0 + 0.86, 37), n, 0.5));
    const endR = V(2.7, D0 + 0.86, -37);
    this.stays[1].set(blend(sag(V(2.7, TOP, -27), endR, n, 0.5), drape(V(2.7, chainY(-27, b), -27), 2.7, endR, n), kd));
    const jerk = id === 8 && b.snap === 0 ? 0.06 * b.bounce : 0; // the bolt jerks with every footfall before it goes
    const e = V(...snapEnd(b.snap)).add(V(0, 0.24 + 0.4 * jerk, jerk));
    const whip = sag(V(-2.7, TOP, -27), e, n, b.snap > 0 ? 0.25 + 0.6 * Math.sin(Math.min(1, b.snap) * Math.PI) : 0.5);
    const fallenEnd = e.clone().lerp(V(-3.3, D0 + 0.12, -33.2), kd);
    this.stays[0].set(blend(whip, drape(V(-2.7, chainY(-27, b), -27), -2.9, fallenEnd, n), kd));
    this.eye.position.copy(b.drop > 0 ? fallenEnd : e);
    // the bolt: whole until it snaps, then two halves fly off and land on the bank
    const ts = id === 15 || b.snap === 0 ? -1 : Math.max(0, (id >= 9 ? 9 : tau - SNAP));
    if (ts < 0) {
      this.boltA.position.set(BOLT[0] - 0.155, BOLT[1] + 0.4 * jerk, BOLT[2] + jerk); this.boltB.position.set(BOLT[0] + 0.155, BOLT[1] + 0.4 * jerk, BOLT[2] + jerk);
      this.boltA.rotation.set(0, 0, 0); this.boltB.rotation.set(0, 0, 0);
      this.eye.position.copy(e);
    } else {
      for (const [m, vx, vy, vz, sp] of [[this.boltA, -2.4, 4.4, 1.1, 17], [this.boltB, 2.1, 3.7, -0.9, -14]] as const) {
        const tl = Math.min(ts, (vy + Math.sqrt(vy * vy + 2 * 9.8 * (BOLT[1] - D0 - 0.08))) / 9.8);
        m.position.set(BOLT[0] + vx * tl + (vx > 0 ? 0.155 : -0.155), BOLT[1] + vy * tl - 4.9 * tl * tl, BOLT[2] + vz * tl);
        m.rotation.set(sp * tl * 0.4, sp * tl, 0);
      }
    }
    // tower flags waving
    for (const fl of this.flags) {
      const p = fl.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const u = (i % 13) / 12, y = i < 13 ? 0.5 : -0.5;
        p.setXYZ(i, -u * 1.7, y + 0.05 * u * Math.sin(t * 4 - u * 3), 0.24 * u * Math.sin(t * 5.5 - u * 5 + fl.position.z));
      }
      p.needsUpdate = true;
    }
  }
}

const WATER_DECL = `#include <common>
varying vec3 vWP;
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime;`;
const WATER_COL = `
  vec3 wV = vWP - cameraPosition;
  float wd = length(wV);
  float wDep = asin(clamp(-wV.y / wd, 0.0, 1.0));       // depression angle of the view ray
  float wf = 1.0 - smoothstep(0.0, 0.42, wDep);         // 1 at the horizon .. 0 at 24 deg down
  vec3 wc = mix(mix(wNearC, wMidC, smoothstep(0.0, 0.55, wf)), wFarC, smoothstep(0.55, 1.0, wf));
  vec2 wp = vWP.xz + vec2(0.35 * wTime, 0.0);           // slow river along +x
  vec4 mk = mix(texture2D(wNearTex, wp / 8.0), texture2D(wFarTex, wp / 40.0 + 0.37), smoothstep(25.0, 90.0, wd));
  wc = mix(wc, wTrough, mk.g * 0.6);
  wc = mix(wc, wCrest, mk.r * 0.7);
  wc = mix(wc, wGlint, mk.b * (0.3 + 0.5 * wf));
  diffuseColor.rgb = wc;`;

const swingGeo = (() => { const g = new THREE.PlaneGeometry(700 * SU_SWING, 2300 * SU_SWING); g.translate(0, -(1150 - 20) * SU_SWING, 0); return g; })();
/** horizontal quad facing up at height D0 + dy covering x0..x1, z0..z1 (z0 < z1) */
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
/** embankment wall from the river bed to the bank top at z, facing +z (dir 1) or -z (dir -1) */
function wallQuad(x0: number, x1: number, z: number, dir: number) {
  const g = new THREE.BufferGeometry(), y0 = -0.6, y1 = D0;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4, v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}

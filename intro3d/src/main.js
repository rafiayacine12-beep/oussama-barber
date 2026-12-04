/* THE FUTURE BARBER — cinematic 3D intro (Three.js, 100% procedural: no external asset, no model file).
   Black & gold luxury barbershop: golden portal -> glossy room with a barber chair -> floating barber tools -> brand reveal.
   Timeline (seconds): 0-1 awakening, 1-3 enter the future, 3-4.5 barber technology, 4.5-6 brand reveal, then hold.
   Public API: window.__intro3d.start({canvas, mob, manual, onTime, onReady}) -> {seek(t), dispose(), lowMode()} */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, Group, Mesh, Points, Vector2, Vector3,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointsMaterial,
  BoxGeometry, CylinderGeometry, PlaneGeometry, TorusGeometry, ConeGeometry, BufferGeometry, Float32BufferAttribute,
  Shape, Path, ExtrudeGeometry, CanvasTexture, SpotLight, PointLight, AmbientLight,
  AdditiveBlending, DoubleSide, RingGeometry, SphereGeometry, ACESFilmicToneMapping, SRGBColorSpace, PMREMGenerator, RepeatWrapping
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GOLD = 0xD4AF37, BRIGHT = 0xFFD978, DARKGOLD = 0x8F6828;
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const seg = (t, a, b) => cl((t - a) / (b - a));
const sm = x => x * x * (3 - 2 * x);
const eo = x => 1 - Math.pow(1 - x, 3);
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647, (seed - 1) / 2147483646);

/* ---------- small canvas textures (generated, nothing downloaded) ---------- */
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; }
const gold = (a = 1) => `rgba(255,217,120,${a})`;
function hudTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.translate(w / 2, h / 2); g.lineCap = 'round';
    const ring = (r, lw, a, dash) => { g.beginPath(); g.setLineDash(dash || []); g.lineWidth = lw; g.strokeStyle = gold(a); g.arc(0, 0, r, 0, 7); g.stroke(); };
    ring(240, 3, .9); ring(222, 1.5, .5, [2, 7]); ring(190, 5, .85, [90, 30, 8, 30]); ring(150, 1.5, .55); ring(112, 10, .7, [40, 14]);
    for (let i = 0; i < 72; i++) { const a = i / 72 * 6.2832, l = i % 6 === 0 ? 22 : 10; g.beginPath(); g.setLineDash([]); g.lineWidth = i % 6 === 0 ? 3 : 1.4; g.strokeStyle = gold(.8); g.moveTo(Math.cos(a) * 240, Math.sin(a) * 240); g.lineTo(Math.cos(a) * (240 - l), Math.sin(a) * (240 - l)); g.stroke(); }
    g.beginPath(); g.fillStyle = gold(.9); g.arc(0, 0, 6, 0, 7); g.fill();
  });
}
function uiTex() {
  return canvasTex(512, 320, (g, w, h) => {
    g.lineWidth = 3; g.strokeStyle = gold(.9); g.fillStyle = 'rgba(40,28,6,.35)';
    const rr = (x, y, ww, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
    rr(8, 8, w - 16, h - 16, 26); g.fill(); g.stroke();
    g.fillStyle = gold(.9); rr(34, 36, 120, 14, 7); g.fill();
    g.fillStyle = gold(.45); [80, 112, 144].forEach((y, i) => { rr(34, y, 250 - i * 40, 10, 5); g.fill(); });
    g.lineWidth = 6; g.strokeStyle = gold(.95); g.beginPath(); g.arc(w - 120, 150, 70, -1.5, 3.2); g.stroke();
    g.lineWidth = 2; g.strokeStyle = gold(.5); g.beginPath(); g.arc(w - 120, 150, 52, 0, 7); g.stroke();
    g.fillStyle = gold(.7); for (let i = 0; i < 9; i++) { const bh = 14 + ((i * 37) % 54); g.fillRect(34 + i * 26, h - 40 - bh, 14, bh); }
  });
}
function spriteTex() { return canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,230,160,1)'); r.addColorStop(.35, 'rgba(255,200,80,.45)'); r.addColorStop(1, 'rgba(255,200,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }); }
function rayTex() { return canvasTex(8, 128, (g) => { const r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 8, 128); }); }
function knurlTex() { const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 3; for (let i = -h; i < w + h; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } }); t.colorSpace = ''; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(2, 6); return t; }

/* ---------- shapes ---------- */
function rrShape(w, h, r) { const s = new Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
function rrRing(w, h, r, th) { const s = rrShape(w, h, r), p = new Path(), i = rrShape(w - th * 2, h - th * 2, Math.max(r - th, .01)); p.curves = i.curves; p.currentPoint = i.currentPoint; s.holes.push(p); return s; }

/* ---------- world ---------- */
function createWorld(mob) {
  const scene = new Scene(); scene.background = new Color(0x020203); scene.fog = new Fog(0x030304, 14, 44);
  const M = {
    leather: new MeshPhysicalMaterial({ color: 0x030304, roughness: .42, metalness: 0, clearcoat: .18, clearcoatRoughness: .5, envMapIntensity: .25, specularIntensity: .5, sheen: .3, sheenColor: new Color(0x1a1a1e) }),
    gold: new MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: .22, envMapIntensity: 1.5 }),
    brushed: new MeshStandardMaterial({ color: DARKGOLD, metalness: 1, roughness: .42, envMapIntensity: 1.2 }),
    chrome: new MeshStandardMaterial({ color: 0xd2d5da, metalness: 1, roughness: .12, envMapIntensity: 1.4 }),
    carbon: new MeshStandardMaterial({ color: 0x0b0b0f, metalness: .75, roughness: .34, envMapIntensity: .9 }),
    glass: new MeshStandardMaterial({ color: 0x040406, metalness: 1, roughness: .06, envMapIntensity: 1.2 }),
    led: new MeshBasicMaterial({ color: new Color(BRIGHT).multiplyScalar(1.25), toneMapped: false })
  };
  const world = { scene, M, lights: [], rev: [], tools: [], huds: [], uis: [], toDispose: [] };
  const add = (m, parent = scene) => (parent.add(m), m);
  const box = (w, h, d, mat, x, y, z, p) => { const m = new Mesh(new BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return add(m, p); };
  const rbox = (w, h, d, r, mat, x, y, z, p) => { const m = new Mesh(new RoundedBoxGeometry(w, h, d, mob ? 3 : 5, r), mat); m.position.set(x, y, z); return add(m, p); };
  const cyl = (rt, rb, h, mat, x, y, z, p, seg = 32) => { const m = new Mesh(new CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); return add(m, p); };

  /* lights (ramped up by the "reveal") */
  scene.add(new AmbientLight(0x20180a, .25));
  const spot = new SpotLight(0xffe3b0, 38, 16, .5, .9, 1.6); spot.position.set(0, 5.6, -.2); spot.target.position.set(0, .8, -1.6); scene.add(spot, spot.target);
  if (!mob) { spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0004; spot.shadow.radius = 4; }
  const pl = (c, i, d, x, y, z) => { const l = new PointLight(c, i, d, 1.6); l.position.set(x, y, z); scene.add(l); return l; };
  world.lights = [{ l: spot, i: 38 }, { l: pl(GOLD, 5, 12, -4.2, 2.2, -2), i: 5 }, { l: pl(GOLD, 5, 12, 4.2, 2.2, -2), i: 5 }, { l: pl(BRIGHT, 6, 10, 0, 2.4, -5), i: 6 }, { l: pl(0xfff1cf, 4, 9, 0, 1.8, 3.2), i: 4 }];

  /* floor: real mirror + glossy black tile over it */
  if (!mob) { const rf = new Reflector(new PlaneGeometry(40, 40), { textureWidth: 512, textureHeight: 512, color: 0x5a5a60, clipBias: .003 }); rf.rotation.x = -Math.PI / 2; scene.add(rf); world.reflector = rf; }
  const fl = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ color: 0x040405, metalness: .55, roughness: .2, transparent: !mob, opacity: mob ? 1 : .8, envMapIntensity: .8 }));
  fl.rotation.x = -Math.PI / 2; fl.position.y = .004; fl.receiveShadow = true; scene.add(fl);
  // tile joints
  const joints = new Group(); for (let i = -10; i <= 10; i++) { box(.012, .004, 40, M.carbon, i * 1.6, .007, 0, joints); box(40, .004, .012, M.carbon, 0, .007, i * 1.6, joints); } scene.add(joints);

  /* stage platform with gold light bands */
  const plat = new Mesh(new ExtrudeGeometry(rrShape(7.2, 5.2, .9), { depth: .22, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: 14 }), M.carbon);
  plat.rotation.x = -Math.PI / 2; plat.position.set(0, 0, -1.5); plat.castShadow = plat.receiveShadow = true; scene.add(plat);
  [[7.3, 5.3, .9, .07, .245], [6.2, 4.2, .75, .035, .245]].forEach(([w, h, r, th, y]) => { const b = new Mesh(new ExtrudeGeometry(rrRing(w, h, r, th), { depth: .012, bevelEnabled: false, curveSegments: 14 }), M.led); b.rotation.x = -Math.PI / 2; b.position.set(0, y, -1.5); scene.add(b); });

  /* back wall: carbon panels + gold seams + big mirror frame */
  const back = new Group(); back.position.z = -6; scene.add(back);
  for (let i = -3; i <= 3; i++) { box(2.1, 6, .3, M.carbon, i * 2.2, 3, 0, back); box(.045, 6, .06, M.led, i * 2.2 + 1.1, 3, .18, back); }
  const mir = new Mesh(new ExtrudeGeometry(rrRing(3.7, 4.6, .5, .07), { depth: .05, bevelEnabled: false, curveSegments: 14 }), M.led); mir.position.set(0, 3, .2); back.add(mir);
  const glass = new Mesh(new PlaneGeometry(3.55, 4.45), M.glass); glass.position.set(0, 3, .17); back.add(glass);
  /* side walls */
  [-1, 1].forEach(s => {
    const w = new Group(); w.position.x = s * 7.4; w.rotation.y = -s * Math.PI / 2; scene.add(w);
    for (let i = -3; i <= 3; i++) { box(2.1, 6, .3, M.carbon, i * 2.2, 3, 0, w); box(.045, 6, .06, M.led, i * 2.2 + 1.1, 3, .18, w); }
    const fr = new Mesh(new ExtrudeGeometry(rrRing(2.4, 3.2, .4, .05), { depth: .04, bevelEnabled: false }), M.led); fr.position.set(-2.2 * s * 0 + (s > 0 ? -2.2 : 2.2) * 0, 2.9, .2); w.add(fr);
    const gl = new Mesh(new PlaneGeometry(2.3, 3.1), M.glass); gl.position.set(0, 2.9, .17); w.add(gl);
  });
  /* ceiling: gold nested frames + hanging light lines */
  box(16, .3, 14, M.carbon, 0, 6.1, -1, scene);
  [[10, 8, 1.2, .08], [7, 5.4, .9, .06], [4, 3, .6, .05]].forEach(([w, h, r, th]) => { const c = new Mesh(new ExtrudeGeometry(rrRing(w, h, r, th), { depth: .03, bevelEnabled: false, curveSegments: 12 }), M.led); c.rotation.x = Math.PI / 2; c.position.set(0, 5.93, -1.5); scene.add(c); });
  for (let i = 0; i < (mob ? 14 : 26); i++) { const len = 1 + rnd() * 3.2; box(.018, len, .018, M.led, (rnd() - .5) * 12, 5.93 - len / 2, -6 + rnd() * 10, scene); }

  /* ---- barber chair (facing +z) ---- */
  const chair = new Group(); chair.position.set(0, .245, -1.5); chair.rotation.y = .12; scene.add(chair); world.chair = chair;
  cyl(.62, .7, .1, M.chrome, 0, .05, 0, chair, 48); cyl(.5, .6, .08, M.gold, 0, .13, 0, chair, 48);
  cyl(.11, .15, .52, M.chrome, 0, .43, 0, chair); cyl(.19, .19, .1, M.chrome, 0, .72, 0, chair);
  const seat = rbox(.98, .2, .92, .09, M.leather, 0, .86, 0, chair); seat.castShadow = true;
  box(.62, .012, .012, M.led, 0, .965, .46, chair);
  const bk = new Group(); bk.position.set(0, .9, -.4); bk.rotation.x = -.22; chair.add(bk);
  const back2 = rbox(.92, 1.2, .2, .09, M.leather, 0, .64, 0, bk); back2.castShadow = true;
  for (let i = -1; i <= 1; i += 2) rbox(.05, .96, .02, .01, M.leather, i * .18, .64, .11, bk);
  box(.012, 1, .012, M.led, 0, .64, .125, bk); box(.012, 1, .012, M.led, -.38, .64, .12, bk); box(.012, 1, .012, M.led, .38, .64, .12, bk);
  const head = new Group(); head.position.set(0, 1.46, 0); bk.add(head);
  rbox(.5, .3, .15, .07, M.leather, 0, .2, 0, head).castShadow = true; cyl(.02, .02, .25, M.chrome, -.14, 0, 0, head); cyl(.02, .02, .25, M.chrome, .14, 0, 0, head);
  [-1, 1].forEach(s => { rbox(.15, .1, .74, .045, M.leather, s * .6, 1.2, .0, chair).castShadow = true; box(.07, .34, .16, M.gold, s * .6, .98, -.18, chair); box(.012, .014, .6, M.led, s * .6, 1.255, .0, chair); });
  const foot = new Group(); foot.position.set(0, .66, .82); foot.rotation.x = .42; chair.add(foot);
  rbox(.64, .12, .56, .05, M.leather, 0, 0, 0, foot).castShadow = true; box(.5, .014, .014, M.led, 0, .065, .27, foot);
  cyl(.04, .04, .66, M.chrome, 0, -.15, -.18, chair).rotation.z = Math.PI / 2; cyl(.035, .035, .44, M.chrome, 0, .5, .42, chair).rotation.x = .52;
  // gold trim along the base
  box(.9, .02, .02, M.gold, 0, .7, .0, chair); 

  /* ---- barber tools (floating, appear in scene 3) ---- */
  const kn = knurlTex();
  const clipper = new Group(); {
    const body = new Mesh(new RoundedBoxGeometry(.17, .46, .11, 4, .035), new MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: .18, envMapIntensity: 1.6, bumpMap: kn, bumpScale: 1.5 })); body.position.y = -.05; clipper.add(body);
    const head = new Mesh(new RoundedBoxGeometry(.21, .13, .13, 4, .03), M.chrome); head.position.y = .24; clipper.add(head);
    const blades = []; for (let i = 0; i < 24; i++) { const g = new BoxGeometry(.0065, .05, .022); g.translate(-.1 + i * .0087, .335, 0); blades.push(g); }
    clipper.add(new Mesh(mergeGeometries(blades), M.chrome)); box(.2, .014, .024, M.brushed, 0, .305, 0, clipper);
    box(.06, .005, .005, M.led, 0, -.07, .056, clipper); const btn = cyl(.018, .018, .02, M.chrome, 0, .12, .07, clipper, 16); btn.rotation.x = Math.PI / 2;
  }
  const scissors = new Group(); {
    const blade = (flip) => { const s = new Shape(); s.moveTo(0, 0); s.lineTo(.026 * flip, .04); s.lineTo(.012 * flip, .46); s.lineTo(0, .5); s.lineTo(-.008 * flip, .38); s.lineTo(-.014 * flip, .05); s.closePath(); const m = new Mesh(new ExtrudeGeometry(s, { depth: .008, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 1 }), M.chrome); return m; };
    const a = new Group(), b = new Group(); a.add(blade(1)); b.add(blade(-1)); a.rotation.z = -.16; b.rotation.z = .16; b.position.z = .012;
    [a, b].forEach((g, i) => { const t = new Mesh(new TorusGeometry(.065, .011, 10, 36), i ? M.gold : M.brushed); t.position.set(i ? .06 : -.06, -.2, 0); t.rotation.z = 0; g.add(t); const arm = box(.012, .2, .01, M.chrome, i ? .035 : -.035, -.1, 0, g); arm.rotation.z = i ? -.35 : .35; scissors.add(g); });
    scissors.userData.a = a; scissors.userData.b = b; box(.02, .02, .03, M.gold, 0, 0, .006, scissors);
  }
  const comb = new Group(); {
    comb.add(new Mesh(new RoundedBoxGeometry(.56, .075, .02, 3, .008), M.gold));
    const t = []; for (let i = 0; i < 34; i++) { const g = new BoxGeometry(.0085, .13 - (i % 2) * .0, .012); g.translate(-.27 + i * .0165, -.1, 0); t.push(g); }
    comb.add(new Mesh(mergeGeometries(t), M.chrome));
  }
  const holoTex = hudTex(), uiT = uiTex(), spr = spriteTex();
  const mkHud = (size, op) => { const m = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: holoTex, transparent: true, opacity: op, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false })); return m; };
  const toolDefs = [{ g: clipper, a: 2.55, r: 1.9, y: 1.45, s: 1.25, d: 0 }, { g: scissors, a: 0.55, r: 1.9, y: 1.55, s: 1.25, d: .18 }, { g: comb, a: 1.58, r: 1.35, y: 2.45, s: 1.35, d: .36 }];
  toolDefs.forEach(td => { const grp = new Group(); grp.add(td.g); const ring = new Mesh(new TorusGeometry(.46, .0045, 8, 90), M.led); ring.rotation.x = 1.2; grp.add(ring); const hud = mkHud(1.15, .55); grp.add(hud); grp.scale.setScalar(0); grp.visible = false; scene.add(grp); world.tools.push({ ...td, grp, ring, hud }); world.huds.push(hud); });
  [[-3.3, 2.2, -1.2, .7], [3.3, 2.0, -1.2, -.7]].forEach(([x, y, z, ry], i) => { const p = new Mesh(new PlaneGeometry(1.6, 1), new MeshBasicMaterial({ map: uiT, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false })); p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); world.uis.push(p); });


  /* barber poles (gold / black / white) — scrolling stripes, left & right of the mirror */
  const poleTex = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, w, h); for (let i = -4; i < 10; i++) { g.save(); g.translate(0, i * 64); g.transform(1, 0, 0, 1, 0, 0); g.fillStyle = i % 2 ? '#D4AF37' : '#f4efe2'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 22); g.lineTo(w, 46); g.lineTo(0, 24); g.closePath(); g.fill(); g.restore(); } });
  poleTex.wrapS = poleTex.wrapT = RepeatWrapping; poleTex.repeat.set(1, 2.4); world.poleTex = poleTex;
  [-1, 1].forEach(sx => { const pg = new Group(); pg.position.set(sx * 5.2, 0, -5.4); scene.add(pg);
    const body = new Mesh(new CylinderGeometry(.2, .2, 3.4, 28), new MeshBasicMaterial({ map: poleTex, color: 0xcccccc, toneMapped: false })); body.position.y = 2.3; pg.add(body);
    const glass2 = new Mesh(new CylinderGeometry(.27, .27, 3.5, 28, 1, true), new MeshStandardMaterial({ color: 0x111114, metalness: .3, roughness: .05, transparent: true, opacity: .22, envMapIntensity: 1.2, side: DoubleSide })); glass2.position.y = 2.3; pg.add(glass2);
    cyl(.3, .3, .12, M.gold, 0, .6, 0, pg, 28); cyl(.3, .3, .12, M.gold, 0, 4.0, 0, pg, 28); const bl = new Mesh(new SphereGeometry(.2, 20, 14), M.gold); bl.position.y = 4.25; pg.add(bl); });
  /* shockwave rings on the floor */
  world.rings = [1.25, 4.45].map(t0 => { const r = new Mesh(new RingGeometry(.96, 1, 96), new MeshBasicMaterial({ color: 0xFFD978, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false })); r.rotation.x = -Math.PI / 2; r.position.set(0, .26, -1.5); r.visible = false; scene.add(r); return { m: r, t0 }; });
  /* comet trails behind each tool */
  world.trails = world.tools.map(() => { const n = 14, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3));
    const pt = new Points(g, new PointsMaterial({ map: spr, size: mob ? .22 : .2, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false })); pt.frustumCulled = false; pt.visible = false; scene.add(pt); return { pt, n }; });
  /* rim light behind the chair so the silhouette pops */
  { const rim = new PointLight(0xffc860, 14, 8, 1.6); rim.position.set(0, 2.2, -3.6); scene.add(rim); world.lights.push({ l: rim, i: 14 }); }

  /* god ray + dust */
  const ray = new Mesh(new ConeGeometry(2.1, 5.6, 40, 1, true), new MeshBasicMaterial({ color: 0xffd98a, map: null, alphaMap: rayTex(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }));
  ray.position.set(0, 3.1, -1.5); scene.add(ray); world.ray = ray;
  const N = mob ? 90 : 240, pos = new Float32Array(N * 3), vel = []; for (let i = 0; i < N; i++) { pos.set([(rnd() - .5) * 14, rnd() * 5.5, -7 + rnd() * 20], i * 3); vel.push(.02 + rnd() * .06); }
  const pg = new BufferGeometry(); pg.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const dust = new Points(pg, new PointsMaterial({ map: spr, size: mob ? .1 : .085, transparent: true, opacity: .8, blending: AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false })); scene.add(dust); world.dust = { pts: dust, vel, N };

  /* golden portal (scene 1) */
  const portal = new Group(); portal.position.z = 9; scene.add(portal); world.portal = portal;
  const pe = (w, h) => { const m = new Mesh(new BoxGeometry(w, h, .1), M.led); portal.add(m); return m; };
  world.pe = { t: pe(1, .07), b: pe(1, .07), l: pe(.07, 1), r: pe(.07, 1) };
  const mem = new Mesh(new PlaneGeometry(6.4, 4.4), new MeshBasicMaterial({ map: spr, color: 0xffcf6a, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false })); portal.add(mem); world.mem = mem;
  const line = new Mesh(new BoxGeometry(.03, 1, .03), M.led); line.position.set(0, 0, 0); portal.add(line); world.line = line;
  const halo = new Mesh(new PlaneGeometry(9, 9), new MeshBasicMaterial({ map: spr, color: 0xffb640, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false })); portal.add(halo); world.halo = halo;
  return world;
}

/* ---------- camera path (Catmull-Rom through keyframes, per component) ---------- */
const KEYS = [
  { t: 0,   p: [0, 1.75, 24],   l: [0, 1.9, 0],     f: 42 },
  { t: 1.0, p: [0, 1.7, 13.2],  l: [0, 1.7, 0],     f: 44 },
  { t: 1.6, p: [.3, 1.75, 8.3], l: [0, 1.5, -1.5],  f: 46 },
  { t: 2.2, p: [1.8, 1.5, 5.4], l: [0, 1.3, -1.5],  f: 44 },
  { t: 3.0, p: [-2.6, .95, 3.3],l: [0, 1.35, -1.5], f: 40 },
  { t: 3.8, p: [-.2, 1.05, 3.0],l: [.1, 1.5, -1.5], f: 38 },
  { t: 4.5, p: [2.5, 1.45, 3.7],l: [0, 1.5, -1.5],  f: 40 },
  { t: 5.3, p: [1.0, 1.9, 6.2], l: [0, 1.45, -1.5], f: 42 },
  { t: 6.0, p: [0, 2.3, 8.6],   l: [0, 1.2, -1.5],  f: 42 },
  { t: 9.5, p: [0, 2.45, 9.6],  l: [0, 1.2, -1.5],  f: 42 }
];
function hermite(p0, p1, p2, p3, t0, t1, t2, t3, t) {
  const u = (t - t1) / (t2 - t1), d = t2 - t1;
  const m1 = (p2 - p0) / (t2 - t0) * d, m2 = (p3 - p1) / (t3 - t1) * d;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
}
function sample(t) {
  t = cl(t, 0, KEYS[KEYS.length - 1].t);
  let i = 0; while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
  const a = KEYS[Math.max(i - 1, 0)], b = KEYS[i], c = KEYS[i + 1], d = KEYS[Math.min(i + 2, KEYS.length - 1)];
  const ta = a === b ? b.t - 1 : a.t, td = d === c ? c.t + 1 : d.t;
  const h = (k, j) => hermite(a[k][j], b[k][j], c[k][j], d[k][j], ta, b.t, c.t, td, t);
  return { p: [h('p', 0), h('p', 1), h('p', 2)], l: [h('l', 0), h('l', 1), h('l', 2)], f: hermite(a.f, b.f, c.f, d.f, ta, b.t, c.t, td, t) };
}

/* ---------- controller ---------- */
function start(o) {
  const canvas = o.canvas, mob = !!o.mob;
  const renderer = new WebGLRenderer({ canvas, antialias: !mob, powerPreference: 'high-performance', alpha: false });
  const dpr = Math.min(window.devicePixelRatio || 1, mob ? 1.25 : 1.75);
  renderer.setPixelRatio(dpr); renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = .9; renderer.outputColorSpace = SRGBColorSpace;
  if (!mob) { renderer.shadowMap.enabled = true; }
  const W = () => (canvas.clientWidth || innerWidth), H = () => (canvas.clientHeight || innerHeight);
  renderer.setSize(W(), H(), false);
  const world = createWorld(mob), scene = world.scene;
  const pm = new PMREMGenerator(renderer); const envRT = pm.fromScene(new RoomEnvironment(), .04); scene.environment = envRT.texture; if ('environmentIntensity' in scene) scene.environmentIntensity = 0;
  const cam = new PerspectiveCamera(42, W() / H(), .1, 80);
  let composer = null, bloom = null, low = false;
  if (!mob) {
    composer = new EffectComposer(renderer); composer.setPixelRatio(dpr); composer.setSize(W(), H());
    composer.addPass(new RenderPass(scene, cam)); bloom = new UnrealBloomPass(new Vector2(W(), H()), .4, .45, .92); composer.addPass(bloom); composer.addPass(new OutputPass());
  }
  const look = new Vector3(), tmp = new Vector3();
  function resize() { const w = W(), h = H(); renderer.setSize(w, h, false); composer && (composer.setSize(w, h), composer.setPixelRatio(dpr)); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();

  function frame(t, dt) {
    const asp = W() / H(), R = sm(seg(t, .35, 1.7));
    world.lights.forEach(x => x.l.intensity = x.i * R);
    if ('environmentIntensity' in scene) scene.environmentIntensity = .22 * R;
    world.ray.material.opacity = .05 * sm(seg(t, 1.0, 2.2));
    /* portal */
    const P = world.pe, lw = 6.4, lh = 4.4, a = eo(seg(t, .15, .5)), b = eo(seg(t, .5, 1.05));
    world.line.scale.set(1, lh * a * (1 - b * 0), 1); world.line.visible = b < 1 && t < 1.3; world.line.position.x = 0;
    const W2 = lw * b, H2 = lh * a;
    P.t.scale.set(W2, 1, 1); P.t.position.set(0, H2 / 2, 0); P.b.scale.set(W2, 1, 1); P.b.position.set(0, -H2 / 2, 0);
    P.l.scale.set(1, H2, 1); P.l.position.set(-W2 / 2, 0, 0); P.r.scale.set(1, H2, 1); P.r.position.set(W2 / 2, 0, 0);
    const pf = 1 - sm(seg(t, 1.5, 2.4));
    world.portal.visible = pf > 0.01; world.mem.material.opacity = .38 * b * (1 - sm(seg(t, 1.0, 1.45))); world.halo.material.opacity = .5 * a * (1 - b * .5) * (1 - sm(seg(t, 1.1, 1.6)));
    world.mem.scale.set(b, a, 1);
    Object.values(P).forEach(m => m.visible = true);
    /* chair breath + tools */
    world.chair.rotation.y = .12 + Math.sin(t * .5) * .05;
    world.tools.forEach((tool, i) => {
      const s = eo(seg(t, 3.0 + tool.d, 3.65 + tool.d)); tool.grp.visible = s > .001; tool.grp.scale.setScalar(Math.max(s * tool.s, .0001));
      const ang = tool.a + (t - 3) * .42, cx = 0, cz = -1.5;
      tool.grp.position.set(cx + Math.cos(ang) * tool.r, tool.y + Math.sin(t * 1.4 + i * 2) * .06, cz + Math.sin(ang) * tool.r * .55);
      tool.grp.children[0].rotation.y = t * .9 + i; tool.grp.children[0].rotation.z = Math.sin(t * .7 + i) * .25;
      tool.ring.rotation.z = t * .8 + i; tool.hud.rotation.z = -t * .35; tool.hud.lookAt(cam.position);
      tool.hud.material.opacity = .55 * s * (1 - sm(seg(t, 5.3, 6.0)) * .6);
    });
    const sc = world.tools[1].grp.children[0]; if (sc.userData.a) { const o2 = (Math.sin(t * 4.2) * .5 + .5) * .38; sc.userData.a.rotation.z = -.04 - o2; sc.userData.b.rotation.z = .04 + o2; }
    world.uis.forEach((p, i) => { const s = sm(seg(t, 3.5 + i * .25, 4.2 + i * .25)); p.material.opacity = .85 * s * (1 - sm(seg(t, 5.4, 6.2)) * .7); p.position.y = (i ? 2.0 : 2.2) + Math.sin(t * 1.1 + i) * .05; p.visible = s > .001; });

    world.poleTex.offset.y = -t * .35;
    world.rings.forEach(r => { const u = (t - r.t0) / 1.5; r.m.visible = u > 0 && u < 1; if (r.m.visible) { const sc2 = .6 + eo(u) * 13; r.m.scale.set(sc2, sc2, 1); r.m.material.opacity = .85 * (1 - u) * (1 - u); } });
    world.tools.forEach((tool, i) => { const T = world.trails[i], pa2 = T.pt.geometry.attributes.position, ca = T.pt.geometry.attributes.color, vis = tool.grp.visible; T.pt.visible = vis; if (!vis) return;
      for (let k = 0; k < T.n; k++) { const ang = tool.a + (t - 3 - k * .075) * .42, f = 1 - k / T.n; pa2.setXYZ(k, Math.cos(ang) * tool.r, tool.y + Math.sin((t - k * .075) * 1.4 + i * 2) * .06, -1.5 + Math.sin(ang) * tool.r * .55); const b = f * f * .9 * Math.min(1, tool.grp.scale.x / tool.s); ca.setXYZ(k, b, b * .8, b * .35); }
      pa2.needsUpdate = true; ca.needsUpdate = true; });
    /* dust */
    const D = world.dust, pa = D.pts.geometry.attributes.position; for (let i = 0; i < D.N; i++) { let y = pa.getY(i) + D.vel[i] * dt; if (y > 5.6) y = 0; pa.setY(i, y); pa.setX(i, pa.getX(i) + Math.sin(t * .6 + i) * .0016); } pa.needsUpdate = true;
    D.pts.material.opacity = .8 * sm(seg(t, .2, 1.0));
    /* camera */
    const k = sample(t); let [px, py, pz] = k.p, [lx, ly, lz] = k.l;
    if (asp < 1) { const f = 1 + (1 / asp - 1) * .62; px = lx + (px - lx) * f; py = ly + (py - ly) * (1 + (f - 1) * .55); pz = lz + (pz - lz) * f; }
    px += Math.sin(t * 1.3) * .012; py += Math.cos(t * 1.7) * .01;
    cam.position.set(px, py, pz); look.set(lx, ly, lz); cam.lookAt(look); cam.rotateZ(Math.sin(t * .9) * .012 + (t > 2.9 && t < 4.6 ? Math.sin((t - 2.9) / 1.7 * Math.PI) * -.035 : 0)); cam.fov = k.f + (asp < 1 ? 12 : 0); cam.updateProjectionMatrix();
    renderer.toneMappingExposure = .9 * (1 - .15 * sm(seg(t, 4.6, 6)));
    bloom && (bloom.strength = (low ? 0 : .4 + .18 * sm(seg(t, 4.4, 5.4))));
    o.onTime && o.onTime(t);
    if (composer && !low) composer.render(dt); else renderer.render(scene, cam);
  }

  let raf = 0, t0 = 0, last = 0, done = false, slow = 0, n = 0, tNow = 0;
  function loop(now) {
    if (done) return;
    if (!t0) { t0 = now; last = now; }
    const t = (now - t0) / 1000, dt = Math.min((now - last) / 1000, .1); last = now; tNow = t;
    frame(t, dt);
    if (t > 1.2 && n++ < 40) { slow += now - (loop.p || now); if (n === 40 && slow / 40 > 48) ctl.lowMode(); } loop.p = now;
    raf = requestAnimationFrame(loop);
  }
  const ctl = {
    seek(t) { frame(t, .016); },
    lowMode() { if (low) return; low = true; if (world.reflector) world.reflector.visible = false; renderer.setPixelRatio(1); renderer.shadowMap.enabled = false; },
    get t() { return tNow; },
    dispose() {
      done = true; cancelAnimationFrame(raf); removeEventListener('resize', resize);
      scene.traverse(ob => { if (ob.geometry) ob.geometry.dispose(); const ms = ob.material ? (Array.isArray(ob.material) ? ob.material : [ob.material]) : []; ms.forEach(m => { ['map', 'alphaMap', 'bumpMap'].forEach(k => m[k] && m[k].dispose && m[k].dispose()); m.dispose(); }); });
      world.reflector && world.reflector.getRenderTarget && world.reflector.getRenderTarget().dispose();
      composer && composer.dispose(); envRT.dispose(); pm.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
  };
  frame(0, .016);                                   // first frame is drawn before we hand over (no flash)
  o.onReady && o.onReady();
  if (!o.manual) raf = requestAnimationFrame(loop);
  return ctl;
}
window.__intro3d = { start };

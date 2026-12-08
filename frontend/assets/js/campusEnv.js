// Provisional, illustrative scenery modelled on the supplied Woliso photos (ochre block, balcony corridors,
// brick courtyard, asphalt roads, hedges, trees, bus, cars, students, cream gate). Not surveyed geometry.
import * as THREE from '../vendor/three/three.module.js';

let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const T = (c, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
const speck = (x, w, h, n, cols, s = 2) => { for (let i = 0; i < n; i++) { x.fillStyle = cols[(rnd() * cols.length) | 0]; x.fillRect(rnd() * w, rnd() * h, s, s); } };
const rect = (x, c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
const re = (t, rx, ry) => { const n = t.clone(); n.needsUpdate = true; n.repeat.set(rx, ry); return n; };
let _T;
const tx = () => (_T ??= {
  plaster: T(mk(256, 256, (x, w, h) => { rect(x, '#c8b25a', 0, 0, w, h); speck(x, w, h, 5000, ['#c1aa50', '#cfba64', '#bda64c', '#d4c070']); x.fillStyle = 'rgba(80,60,20,.07)'; for (let i = 0; i < 14; i++) x.fillRect(rnd() * w, 0, 2 + rnd() * 4, h); })),
  grass: T(mk(256, 256, (x, w, h) => { rect(x, '#3f7a42', 0, 0, w, h); speck(x, w, h, 7000, ['#386f3b', '#488a4b', '#3a7340', '#51904f']); })),
  road: T(mk(256, 256, (x, w, h) => { rect(x, '#3a3c41', 0, 0, w, h); speck(x, w, h, 6000, ['#33353a', '#44464c', '#2f3135', '#4a4c52']); rect(x, 'rgba(235,235,230,.85)', 10, 0, 5, h); rect(x, 'rgba(235,235,230,.85)', 241, 0, 5, h); rect(x, '#e8e8e2', 125, 0, 6, 100); })),
  brick: T(mk(256, 256, (x, w, h) => { rect(x, '#b4624a', 0, 0, w, h); speck(x, w, h, 3000, ['#a95a43', '#bf6c52', '#a35340'], 4); x.strokeStyle = '#8a4632'; x.lineWidth = 2; for (let r = 0; r < 16; r++) { x.beginPath(); x.moveTo(0, r * 16); x.lineTo(w, r * 16); x.stroke(); for (let c = (r % 2) * 16; c < w; c += 32) { x.beginPath(); x.moveTo(c, r * 16); x.lineTo(c, r * 16 + 16); x.stroke(); } } })),
  bal: T(mk(256, 256, (x, w, h) => { rect(x, '#2a2923', 0, 0, w, h); rect(x, '#4a4940', 0, 0, w, 150); rect(x, '#f0eee5', 0, 0, 14, h); rect(x, '#f0eee5', 0, 168, w, 10); for (let i = 20; i < w; i += 14) rect(x, '#f0eee5', i, 178, 3, 72); rect(x, '#f0eee5', 0, 246, w, 10); })),
  pan: T(mk(256, 256, (x, w, h) => { rect(x, '#c8b25a', 0, 0, w, h); speck(x, w, h, 4000, ['#c1aa50', '#cfba64', '#bda64c']); rect(x, '#f1efe6', 0, 0, 12, h); rect(x, '#f1efe6', 64, 60, 128, 100); rect(x, '#3c4d61', 70, 66, 116, 88); rect(x, '#f1efe6', 126, 66, 4, 88); rect(x, '#f1efe6', 58, 160, 140, 10); })),
  win: T(mk(256, 256, (x, w, h) => { rect(x, '#e4e1d6', 0, 0, w, h); for (let i = 0; i < 4; i++) [40, 150].forEach((y) => rect(x, '#475669', 24 + i * 64, y, 36, 60)); })),
  sky: (() => { const t = new THREE.CanvasTexture(mk(8, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6f9bd1'); g.addColorStop(.55, '#b9d2ea'); g.addColorStop(1, '#e7eef3'); x.fillStyle = g; x.fillRect(0, 0, w, h); })); return t; })(),
});

export function signTex(lines) {
  const c = mk(1024, 256, (x) => { rect(x, '#0f2942', 0, 0, 1024, 256); x.strokeStyle = '#7fd3a8'; x.lineWidth = 6; x.strokeRect(8, 8, 1008, 240); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; lines.forEach(([t, s, y]) => { x.font = `700 ${s}px Inter, system-ui, sans-serif`; x.fillText(t, 512, y); }); });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

// One storey: textured ochre wings, white slab band, balcony corridors on courtyard faces, windowed outer faces, roof.
export function buildFloor(g, f, n, H, wings) {
  const t = tx(), reg = (m) => { m.transparent = true; g.userData.mats.push(m); return m; };
  const wall = reg(new THREE.MeshLambertMaterial({ map: t.plaster })), white = reg(new THREE.MeshLambertMaterial({ color: 0xf1efe6 })), roof = reg(new THREE.MeshLambertMaterial({ color: 0x8c9fb3 }));
  const put = (geo, mat, x, y, z, pick) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; if (pick) m.userData.floor = f; g.add(m); return m; };
  const court = [[0, 1], [1, 0], [-1, 0]];
  wings.forEach((w, wi) => {
    put(new THREE.BoxGeometry(w.w, H - 0.35, w.d), wall, w.x, H / 2, w.z, true);
    put(new THREE.BoxGeometry(w.w + 0.3, 0.35, w.d + 0.3), white, w.x, H - 0.17, w.z, true);
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([nx, nz]) => {
      const len = nx ? w.d : w.w, isC = court[wi] && nx === court[wi][0] && nz === court[wi][1];
      const p = new THREE.Mesh(new THREE.PlaneGeometry(len, H - 0.35), reg(new THREE.MeshLambertMaterial({ map: re(isC ? t.bal : t.pan, len / 3.2, 1) })));
      p.position.set(w.x + nx * (w.w / 2 + 0.02), H / 2, w.z + nz * (w.d / 2 + 0.02)); p.rotation.y = Math.atan2(nx, nz); g.add(p);
    });
    if (f === n - 1) { // parapet + recessed blue-grey roof
      put(new THREE.BoxGeometry(w.w + 0.2, 0.6, w.d + 0.2), white, w.x, H + 0.3, w.z, true);
      put(new THREE.BoxGeometry(w.w - 0.4, 0.2, w.d - 0.4), roof, w.x, H + 0.35, w.z);
    }
  });
  if (f === n - 1) [[-6, 4], [6, 4]].forEach(([x, z]) => put(new THREE.SphereGeometry(0.8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, x, H + 0.45, z));
}

export function buildEnvironment(scene) {
  const t = tx(), L = (c) => new THREE.MeshLambertMaterial(typeof c === 'number' ? { color: c } : { map: c });
  scene.background = t.sky; scene.fog = new THREE.Fog(0xdfe9f2, 90, 260);
  const box = (w, h, d, mat, x, y, z, p = scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
  const flat = (w, d, map, x, y, z, rot = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), typeof map === 'number' ? L(map) : new THREE.MeshLambertMaterial({ map })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m); scene.add(g); };
  flat(400, 400, re(t.grass, 90, 90), 0, -0.02, 0);
  const road = (x, z, w, len, rot, y) => flat(w, len, re(t.road, 1, len / 7), x, y, z, rot);
  road(0, 65, 7, 110, 0, 0.01); road(-14, 40, 6, 160, 0, 0.01); road(0, 20, 6, 28, Math.PI / 2, 0.012);
  [-4.3, 4.3].forEach((x) => flat(1.4, 110, 0xa9a9a1, x, 0.02, 65)); flat(1.4, 160, 0xa9a9a1, -10.6, 0.02, 40);
  flat(8, 10, re(t.brick, 2, 2.5), 0, 0.03, 2); flat(8, 6, re(t.brick, 2, 1.5), 0, 0.03, 10);
  for (let z = 24; z <= 60; z += 8) [-5.4, 5.4].forEach((x) => box(0.9, 0.8, 6, L(0x2f6b34), x, 0.4, z));
  [-2.6, 2.6].forEach((x) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), L(0x2f7a3a)); b.scale.y = 0.8; b.position.set(x, 0.7, 5.5); b.castShadow = true; scene.add(b); });
  // trees (instanced) + cypress
  const free = (x, z) => !(Math.abs(x) < 5.5 && z > 8) && !(Math.abs(x + 14) < 5) && !(Math.abs(z - 20) < 4.5 && x > -17 && x < 17) && !(Math.abs(x) < 11 && z > -10 && z < 14) && !(Math.abs(x) < 10 && Math.abs(z - 66) < 5);
  const spots = []; for (let i = 0; i < 900 && spots.length < 75; i++) { const x = -42 + rnd() * 92, z = -40 + rnd() * 150; if (free(x, z) && !spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 4.5)) spots.push([x, z, 0.8 + rnd() * 0.7]); }
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
  const tr = inst(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6), L(0x5a4330), spots.length), fo = inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), spots.length * 3);
  const d = new THREE.Object3D(), cols = [0x2f6b34, 0x3d7d3a, 0x2a5f30, 0x4a8a3f].map((c) => new THREE.Color(c));
  spots.forEach(([x, z, s], i) => {
    d.position.set(x, 1.2 * s, z); d.scale.set(s, s, s); d.rotation.set(0, 0, 0); d.updateMatrix(); tr.setMatrixAt(i, d.matrix);
    for (let k = 0; k < 3; k++) { d.position.set(x + (rnd() - 0.5) * 1.6 * s, 3.2 * s + k * 0.5 * s, z + (rnd() - 0.5) * 1.6 * s); const r = (1.5 + rnd() * 0.8) * s; d.scale.set(r, r * 0.85, r); d.rotation.y = rnd() * 6; d.updateMatrix(); fo.setMatrixAt(i * 3 + k, d.matrix); fo.setColorAt(i * 3 + k, cols[(rnd() * 4) | 0]); }
  });
  const cy = [[-12, -2], [-12, 8], [11, -6], [12, 4], [14, -8], [-16, -8], [16, 10], [-10, -12], [10, -12], [20, 0], [-20, 2], [0, -14]], cm = inst(new THREE.ConeGeometry(0.8, 7, 8), L(0x214d2b), cy.length);
  cy.forEach(([x, z], i) => { d.position.set(x, 3.5, z); d.scale.set(1, 1, 1); d.updateMatrix(); cm.setMatrixAt(i, d.matrix); });
  // street lamps
  const lamps = []; for (let z = -20; z <= 100; z += 14) lamps.push([-10.9, z]); for (let z = 22; z <= 100; z += 14) if (Math.abs(z - 66) > 9) lamps.push([5, z], [-5, z]);
  const lp = inst(new THREE.CylinderGeometry(0.07, 0.1, 6.2, 6), L(0x4a4f57), lamps.length), lh = inst(new THREE.BoxGeometry(0.9, 0.14, 0.34), L(0xdedbd0), lamps.length);
  lamps.forEach(([x, z], i) => { d.scale.set(1, 1, 1); d.position.set(x, 3.1, z); d.updateMatrix(); lp.setMatrixAt(i, d.matrix); d.position.set(x + (x < 0 ? 0.4 : -0.4), 6.25, z); d.updateMatrix(); lh.setMatrixAt(i, d.matrix); });
  // vehicles
  const wheel = (p, x, z, r) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 12), L(0x1a1a1a)); w.rotation.z = Math.PI / 2; w.position.set(x, r, z); w.castShadow = true; p.add(w); };
  const place = (g, x, z, ry) => { g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g); };
  { const g = new THREE.Group(); box(2.6, 2.5, 9, L(0xf2f2ee), 0, 1.75, 0, g); box(2.64, 0.95, 7.9, L(0x1f2b36), 0, 2.2, -0.2, g); box(2.0, 0.14, 8.6, L(0xa8352d), 0, 3.05, 0, g); box(2.62, 0.12, 9.02, L(0xa8352d), 0, 1.15, 0, g); [-3, 3].forEach((z) => [-1.2, 1.2].forEach((x) => wheel(g, x, z, 0.55))); place(g, -15.2, 48, 0); }
  [[-5, 21.4, Math.PI / 2, 0xf3f3f0], [5, 18.6, -Math.PI / 2, 0x6d1f26], [1.8, 40, Math.PI, 0xf3f3f0]].forEach(([x, z, ry, c]) => { const g = new THREE.Group(); box(1.9, 0.8, 4.3, L(c), 0, 0.75, 0, g); box(1.65, 0.7, 2.0, L(c), 0, 1.5, -0.2, g); box(1.67, 0.5, 1.8, L(0x20303c), 0, 1.52, -0.2, g); [-1.4, 1.4].forEach((z2) => [-0.95, 0.95].forEach((x2) => wheel(g, x2, z2, 0.38))); place(g, x, z, ry); });
  // students
  const person = (x, z, shirt, s = 1) => { const g = new THREE.Group(), skin = [0x7a4b2e, 0x5a3720, 0x946037][(rnd() * 3) | 0], part = (geo, c, px, py, pz = 0) => { const m = new THREE.Mesh(geo, L(c)); m.position.set(px, py, pz); m.castShadow = true; g.add(m); };
    [-0.07, 0.07].forEach((lx) => part(new THREE.CylinderGeometry(0.06, 0.055, 0.85, 8), 0x23262d, lx, 0.43)); [-0.22, 0.22].forEach((ax) => part(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 6), shirt, ax, 1.15));
    part(new THREE.CylinderGeometry(0.17, 0.14, 0.62, 8), shirt, 0, 1.15); part(new THREE.SphereGeometry(0.13, 10, 8), skin, 0, 1.6); g.scale.setScalar(s); g.position.set(x, 0, z); g.rotation.y = rnd() * 6.28; scene.add(g); };
  [[-1.5, 3, 0x2d6cdf], [-0.8, 4, 0xe8e8e8], [1.2, 2.5, 0xd95b3c], [1.8, 4.2, 0x3f9e5f], [0, 6.5, 0x6b4bb5], [3.9, 32, 0xe0b53a], [4.3, 33, 0x2a2a2a], [-4, 48, 0xd8d8d8], [-3.8, 49, 0x3b76c4], [-2, 62, 0xc4423c], [2.5, 60, 0x3a8c6a], [-9, 18, 0x4b4b8c], [-8.2, 18.8, 0xd9a0b0], [-11.3, 35, 0xeeeeee]].forEach(([x, z, c]) => person(x, z, c));
  // cream main gate (extruded arch) with perimeter wall and kiosks
  { const sh = new THREE.Shape(); sh.moveTo(-8, 0); sh.lineTo(8, 0); sh.lineTo(8, 11); sh.lineTo(-8, 11); sh.lineTo(-8, 0);
    const h = new THREE.Path(); h.moveTo(-3.6, 0); h.lineTo(3.6, 0); h.lineTo(3.6, 4.6); h.absarc(0, 4.6, 3.6, 0, Math.PI, false); h.lineTo(-3.6, 0); sh.holes.push(h);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false }); geo.translate(0, 0, -1.2);
    const arch = new THREE.Mesh(geo, L(0xdcc1a0)); arch.castShadow = arch.receiveShadow = true; arch.position.set(0, 0, 66); scene.add(arch);
    const gs = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.2), new THREE.MeshBasicMaterial({ map: signTex([['AMBO UNIVERSITY', 92, 90], ['WOLISO CAMPUS', 70, 190]]) })); gs.position.set(0, 9.6, 67.25); scene.add(gs);
    [-1, 1].forEach((s) => { box(12, 2.6, 0.6, L(0xe8dcc8), s * 14, 1.3, 66); box(2.6, 3.2, 2.6, L(0xdcc1a0), s * 10, 1.6, 64); }); }
  // distant hills and neighbouring blocks (context only)
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, m = new THREE.Mesh(new THREE.SphereGeometry(40 + rnd() * 25, 16, 8), L(0x6f8c86)); m.scale.y = 0.32; m.position.set(Math.cos(a) * 185, -2, Math.sin(a) * 185); scene.add(m); }
  [[38, -18, 22, 8, 9.6], [-32, -26, 18, 8, 9.6]].forEach(([x, z, w, dd, hh]) => { const s = (rx) => new THREE.MeshLambertMaterial({ map: re(t.win, rx, hh / 3.2) }), r = L(0xb9bfc7); const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), [s(dd / 3.5), s(dd / 3.5), r, r, s(w / 3.5), s(w / 3.5)]); m.position.set(x, hh / 2, z); m.castShadow = m.receiveShadow = true; scene.add(m); });
}

// Provisional interior built from the two supplied classroom photos (one shared template for all rooms).
// Contents follow the CATS record: chairs, computers, projector and board are shown or hidden from the real data.
import * as THREE from '../vendor/three/three.module.js';

const W = 8, LEN = 12, H = 3.4, MAX_CHAIRS = 54, MAX_PCS = 12;
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const R = (x, c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
const sp = (x, w, h, n, cols, s = 2) => { for (let i = 0; i < n; i++) { x.fillStyle = cols[(rnd() * cols.length) | 0]; x.fillRect(rnd() * w, rnd() * h, s, s); } };
const TX = (c, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
const rep = (t, rx, ry) => { const n = t.clone(); n.needsUpdate = true; n.repeat.set(rx, ry); return n; };
const M = (c) => new THREE.MeshLambertMaterial(typeof c === 'number' ? { color: c } : { map: c });
const B = (c) => new THREE.MeshBasicMaterial(typeof c === 'number' ? { color: c } : { map: c });

function glassGrid(w, h, cols, rows, base, frost) { // wooden frame grid with green (or frosted white) glazing
  return new THREE.CanvasTexture(mk(w, h, (x) => {
    R(x, '#6b4a2b', 0, 0, w, h); const cw = w / cols; let y = 0;
    rows.forEach((rh, r) => { for (let c = 0; c < cols; c++) { const a = c * cw + 5, b = y + 5, cwid = cw - 10, ch = rh - 10;
      const g = x.createLinearGradient(0, b, 0, b + ch); if (frost) { g.addColorStop(0, '#f7f9f9'); g.addColorStop(1, '#dfe6e8'); } else { g.addColorStop(0, '#63d63c'); g.addColorStop(1, '#2d8a2a'); }
      x.fillStyle = g; x.fillRect(a, b, cwid, ch);
      for (let k = 0; k < 7; k++) { x.fillStyle = frost ? 'rgba(200,210,214,.5)' : (rnd() > 0.5 ? 'rgba(170,245,110,.55)' : 'rgba(20,90,30,.45)'); x.beginPath(); x.ellipse(a + rnd() * cwid, b + rnd() * ch, 8 + rnd() * 26, 6 + rnd() * 16, 0, 0, 7); x.fill(); }
      if (!frost && r === 1 && c === 3) R(x, '#d3e5f2', a, b, cwid, ch); } y += rh; });
  }));
}

export function buildInterior() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x141c24);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55)); scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b39a, 0.3));
  [[0, 3, -3], [0, 3, 2.5]].forEach((p) => { const l = new THREE.PointLight(0xfff4dc, 0.35, 14); l.decay = 1; l.position.set(...p); scene.add(l); });
  const gl = new THREE.PointLight(0x84e06a, 0.3, 9); gl.decay = 1; gl.position.set(-3.4, 2, 0); scene.add(gl);
  const t = {
    wall: TX(mk(256, 256, (x, w, h) => { R(x, '#e9e6d3', 0, 0, w, h); sp(x, w, h, 3000, ['#e2dfca', '#efecd9', '#dcd8c1']); R(x, 'rgba(120,110,80,.10)', 0, h - 50, w, 50); x.fillStyle = 'rgba(110,100,70,.06)'; for (let i = 0; i < 10; i++) x.fillRect(rnd() * w, 0, 3 + rnd() * 5, h); })),
    floor: TX(mk(256, 256, (x, w, h) => { R(x, '#cdc4a6', 0, 0, w, h); sp(x, w, h, 3500, ['#bfb597', '#d8cfb2', '#c4baa0', '#e0d8bd'], 3); x.strokeStyle = 'rgba(120,110,85,.28)'; x.lineWidth = 2; x.strokeRect(0, 0, w, h); }), W / 0.6, LEN / 0.6),
    tile: TX(mk(128, 128, (x, w, h) => { R(x, '#f4f4f0', 0, 0, w, h); sp(x, w, h, 900, ['#e8e8e3', '#fafaf6'], 2); x.strokeStyle = '#cfcfca'; x.lineWidth = 3; x.strokeRect(0, 0, w, h); }), W / 0.6, LEN / 0.6),
    wood: TX(mk(128, 128, (x, w, h) => { R(x, '#6a4126', 0, 0, w, h); x.strokeStyle = 'rgba(40,20,10,.28)'; for (let i = 0; i < 22; i++) { x.beginPath(); x.moveTo(0, rnd() * h); x.lineTo(w, rnd() * h); x.stroke(); } })),
    win: glassGrid(1024, 256, 8, [110, 70, 76], 0, false), frost: glassGrid(1024, 128, 4, [128], 0, true),
    louvre: TX(mk(64, 16, (x, w, h) => { R(x, '#f2f2ee', 0, 0, w, h); for (let i = 0; i < 64; i += 4) R(x, '#bdbdb8', i, 0, 2, h); })),
    slide: new THREE.CanvasTexture(mk(512, 384, (x, w, h) => { R(x, '#fbfbfb', 0, 0, w, h); R(x, '#7a1f2e', 0, h - 40, w, 40); x.fillStyle = '#34506b'; x.font = '700 22px Inter, sans-serif'; x.fillText('Lecture slide (illustrative)', 24, 40); [[24, 70], [24, 170], [264, 70], [264, 170]].forEach(([a, b]) => { R(x, '#e5ecf3', a, b, 224, 80); R(x, '#8aa3bd', a + 12, b + 14, 120, 8); R(x, '#b9c9d8', a + 12, b + 34, 180, 6); R(x, '#b9c9d8', a + 12, b + 48, 150, 6); }); })),
  };
  const box = (w, h, d, mat, x, y, z, p = scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); p.add(m); return m; };
  const plane = (w, h, mat, x, y, z, rx = 0, ry = 0, p = scene) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); p.add(m); return m; };
  const ceil = new THREE.Group(); scene.add(ceil);
  const wm = (len) => M(rep(t.wall, len / 2.4, H / 2.4));
  plane(W, LEN, M(t.floor), 0, 0, 0, -Math.PI / 2); plane(W, LEN, M(t.tile), 0, H, 0, Math.PI / 2, 0, ceil);
  plane(W, H, wm(W), 0, H / 2, -LEN / 2); plane(W, H, wm(W), 0, H / 2, LEN / 2, 0, Math.PI);
  plane(LEN, H, wm(LEN), -W / 2, H / 2, 0, 0, Math.PI / 2); plane(LEN, H, wm(LEN), W / 2, H / 2, 0, 0, -Math.PI / 2);
  plane(11.2, 2.1, B(t.win), -W / 2 + 0.01, 2.1, 0, 0, Math.PI / 2); plane(10.4, 1, B(t.frost), W / 2 - 0.01, 2.75, 0, 0, -Math.PI / 2);
  box(0.12, 0.05, 11.2, M(0xf1efe6), -W / 2 + 0.05, 1.03, 0);
  // ceiling: surface-mounted fluorescent fixtures (two louvre type) and loose cables
  [-2, 2].forEach((x, xi) => [-4, -1.4, 1.2, 3.8].forEach((z, zi) => { box(0.26, 0.07, 1.25, xi && zi % 2 ? B(t.louvre) : M(0xf3f3ef), x, H - 0.04, z, ceil); box(0.16, 0.02, 1.15, B(0xfff8e6), x, H - 0.09, z, ceil); }));
  for (let i = 0; i < 6; i++) { const pts = [], x0 = -3 + rnd() * 6, z0 = -5 + rnd() * 10; for (let k = 0; k < 8; k++) pts.push(new THREE.Vector3(x0 + k * 0.25 * (i % 2 ? 1 : -1), H - 0.1 - Math.sin(k / 7 * Math.PI) * 0.12, z0 + k * 0.5)); ceil.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x15151a }))); }
  // front wall: whiteboard, projected slide, ceiling projector + RGB (VGA) cable to the teacher PC
  const board = new THREE.Group(); scene.add(board); box(2.4, 1.3, 0.05, M(0x9a9a98), 2.1, 1.7, -LEN / 2 + 0.03, board); box(2.3, 1.2, 0.02, M(0xf4f6f6), 2.1, 1.7, -LEN / 2 + 0.06, board); box(2.2, 0.04, 0.1, M(0x777775), 2.1, 1.05, -LEN / 2 + 0.08, board);
  const proj = new THREE.Group(); scene.add(proj);
  plane(2.6, 1.95, B(t.slide), -1.2, 1.85, -LEN / 2 + 0.015, 0, 0, proj);
  box(0.34, 0.11, 0.28, M(0xe9e9e6), -1.2, 2.85, -2.4, proj); box(0.07, 0.07, 0.08, M(0x111111), -1.2, 2.85, -2.58, proj);
  box(0.05, 0.5, 0.05, M(0x444444), -1.2, H - 0.28, -2.4, proj);
  const path = new THREE.CatmullRomCurve3([[-1.2, 2.82, -2.25], [-1.2, 3.2, -2.4], [-0.5, 3.3, -4.2], [1.3, 3.3, -5.6], [1.5, 2.2, -5.85], [1.5, 0.95, -5.75]].map((p) => new THREE.Vector3(...p)));
  proj.add(new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.012, 6), M(0x1a1a1a))); box(0.05, 0.03, 0.07, M(0x2f6fd0), -1.2, 2.82, -2.22, proj); box(0.05, 0.03, 0.07, M(0x2f6fd0), 1.5, 0.95, -5.72, proj);
  // teacher table + PC
  box(1.6, 0.05, 0.75, M(t.wood), 1.9, 0.75, -5.45); [[-0.7, -0.3], [0.7, -0.3], [-0.7, 0.3], [0.7, 0.3]].forEach(([a, b]) => box(0.04, 0.72, 0.04, M(0x1c1c1c), 1.9 + a, 0.36, -5.45 + b));
  box(0.2, 0.42, 0.45, M(0x141414), 1.5, 0.99, -5.55); box(0.46, 0.34, 0.06, M(0x111111), 2.2, 1.05, -5.6); box(0.42, 0.02, 0.15, M(0x222222), 2.2, 0.79, -5.25);
  // back wall: door, number plate, wall-mounted CRT on a bracket
  box(0.95, 2.1, 0.06, M(t.wood), -2.4, 1.05, LEN / 2 - 0.03);
  const plate = document.createElement('canvas'); plate.width = 256; plate.height = 80; const pt = new THREE.CanvasTexture(plate); plane(0.7, 0.22, B(pt), -2.4, 2.35, LEN / 2 - 0.02, 0, Math.PI);
  const crt = new THREE.Group(); crt.position.set(2.2, 2.55, LEN / 2 - 0.32); scene.add(crt); box(0.62, 0.5, 0.5, M(0x151515), 0, 0, 0, crt); plane(0.5, 0.38, B(0x222a2e), 0, 0, -0.255, 0, Math.PI, crt); box(0.05, 0.05, 0.3, M(0x333333), 0, 0.1, 0.35, crt);
  // computer stations: right = one long wooden desk, left = short desks
  const stations = [];
  const desk = (x, z, len) => { box(0.75, 0.045, len, M(t.wood), x, 0.75, z); for (let k = -1; k <= 1; k += 2) box(0.04, 0.72, 0.6, M(0x1c1c1c), x, 0.36, z + k * (len / 2 - 0.3)); };
  desk(3.6, 0, 9.2); for (let i = 0; i < 6; i++) desk(-3.55, -3.75 + i * 1.5, 1.4);
  const zs = [-3.75, -2.25, -0.75, 0.75, 2.25, 3.75];
  const station = (x, z, ry, i) => { const g = new THREE.Group(); g.position.set(x, 0.775, z); g.rotation.y = ry; scene.add(g);
    box(0.5, 0.36, 0.07, M(0x101010), 0, 0.22, 0, g); box(0.1, 0.05, 0.1, M(0x1a1a1a), 0, 0.02, 0, g); plane(0.44, 0.3, B(i % 3 ? 0x0e0f14 : 0x3d6bb5), 0, 0.22, 0.036, 0, 0, g);
    box(0.2, 0.42, 0.45, M(0x141414), 0.42, 0.21, -0.05, g); box(0.42, 0.02, 0.15, M(0x222222), 0, 0.01, 0.32, g); stations.push(g); };
  zs.forEach((z, i) => station(3.6, z, -Math.PI / 2, i)); zs.forEach((z, i) => station(-3.55, z, Math.PI / 2, i));
  // chairs (orange plastic seat, grey metal frame), instanced
  const slots = []; for (let r = 0; r < 7; r++) for (let c = 0; c < 6; c++) slots.push([-1.75 + c * 0.7, -2.6 + r * 0.85, 0]);
  zs.forEach((z) => slots.push([2.85, z, -Math.PI / 2])); zs.forEach((z) => slots.push([-2.8, z, Math.PI / 2]));
  const IM = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; scene.add(m); return m; };
  const seats = IM(new THREE.BoxGeometry(0.42, 0.04, 0.42), M(0xe08a2c), MAX_CHAIRS), backs = IM(new THREE.BoxGeometry(0.42, 0.28, 0.03), M(0xe08a2c), MAX_CHAIRS), legs = IM(new THREE.CylinderGeometry(0.016, 0.016, 0.45, 6), M(0x6e7176), MAX_CHAIRS * 4);
  const base = new THREE.Matrix4(), loc = new THREE.Matrix4(), put = (im, i, b, x, y, z) => im.setMatrixAt(i, loc.multiplyMatrices(b, base.makeTranslation(x, y, z)));
  slots.forEach(([x, z, ry], i) => { const b = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z); put(seats, i, b, 0, 0.45, 0); put(backs, i, b, 0, 0.64, 0.2); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, c], k) => put(legs, i * 4 + k, b, a * 0.18, 0.225, c * 0.18)); });
  const presets = { default: [new THREE.Vector3(0, 1.7, 4.4), new THREE.Vector3(0, 1.4, -1)], front: [new THREE.Vector3(0, 1.6, 5.3), new THREE.Vector3(0, 1.4, -6)], back: [new THREE.Vector3(0, 1.6, -5.2), new THREE.Vector3(0, 1.3, 6)], windows: [new THREE.Vector3(3, 1.6, 0), new THREE.Vector3(-4, 1.8, 0)], computers: [new THREE.Vector3(-2.6, 1.7, 0), new THREE.Vector3(4, 1, 0)], projector: [new THREE.Vector3(-2.8, 1.5, 1), new THREE.Vector3(-1.2, 2.8, -2.4)] };
  return {
    scene, presets, setCutaway: (on) => { ceil.visible = !on; },
    setRoom(rec) {
      const n = Math.min(Math.max(0, rec.chairsCount | 0), MAX_CHAIRS), pcs = Math.min(Math.max(0, rec.computersCount | 0), MAX_PCS);
      seats.count = backs.count = n; legs.count = n * 4; seats.instanceMatrix.needsUpdate = backs.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true;
      stations.forEach((s, i) => s.children.forEach((m) => { m.visible = i < pcs; }));
      proj.visible = !!rec.hasProjector; board.visible = !!rec.hasBlackboard;
      const x = plate.getContext('2d'); R(x, '#0f2942', 0, 0, 256, 80); x.fillStyle = '#fff'; x.font = '700 40px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(rec.roomNumber), 128, 42); pt.needsUpdate = true;
      return { chairsShown: n, chairsMax: MAX_CHAIRS, pcShown: pcs, pcMax: MAX_PCS };
    },
  };
}

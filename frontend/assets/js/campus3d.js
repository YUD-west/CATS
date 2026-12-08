// Provisional Three.js campus scene. Geometry is illustrative (see campusLayout.js).
import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { LAYOUT } from './campusLayout.js';
import { buildEnvironment, buildFloor, signTex } from './campusEnv.js';

export const STATUS_COLOR = { AVAILABLE: 0x1b6b4a, RESERVED: 0xc58b14, UNDER_MAINTENANCE: 0xd9731a, OUT_OF_SERVICE: 0x8b2e3b };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export class CampusScene {
  constructor(canvas, { onPickRoom, onPickFloor }) {
    this.cb = { onPickRoom, onPickFloor };
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    // Same look on r128 (preview) and r160 (project): legacy lights, no colour management.
    if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;
    if ('useLegacyLights' in this.r) this.r.useLegacyLights = true;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = canvas;
    this.s = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.ctl = new OrbitControls(this.cam, canvas);
    Object.assign(this.ctl, { enableDamping: true, minDistance: 6, maxDistance: 90, maxPolarAngle: Math.PI / 2.02 });
    this.ctl.addEventListener('start', () => { this.goal = null; });
    this.s.add(new THREE.HemisphereLight(0xdfeaff, 0x4a5a3a, 0.8));
    const sun = new THREE.DirectionalLight(0xfff0d2, 0.95); sun.position.set(30, 50, 35); sun.castShadow = true;
    const sm = innerWidth < 700 ? 1024 : 2048; sun.shadow.mapSize.set(sm, sm); Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 160 }); sun.shadow.bias = -0.0006; this.s.add(sun);
    this.buildCampus();
    this.floors = []; this.markers = []; this.mode = 'full'; this.floorSel = null; this.ex = 0; this.exT = 0; this.markerSel = null;
    this.inside = false; this.cutaway = false; this.interior = null; this.saved = null;
    this.clock = new THREE.Clock(); this.goal = null; this.journey = null;
    this.ray = new THREE.Raycaster(); this.mv = new THREE.Vector2(); let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.pick(e); down = null; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement); this.resize();
    this.home(true);
    this.raf = requestAnimationFrame(() => this.loop());
  }
  buildCampus() { buildEnvironment(this.s); }
  setFloors(n) {
    this.floors.forEach((g) => this.s.remove(g)); this.floors = [];
    const H = LAYOUT.floorHeight;
    for (let f = 0; f < n; f++) {
      const g = new THREE.Group(); g.userData.mats = [];
      buildFloor(g, f, n, H, LAYOUT.wings);
      if (f === n - 1) { // roofline sign, readable from the courtyard side and from behind
        [[-2.9, 0], [-7.1, Math.PI]].forEach(([z, ry]) => {
          const m = new THREE.MeshBasicMaterial({ map: signTex([['WOLISO CAMPUS', 96, 90], ['NEW CLASSROOMS', 80, 190]]), transparent: true });
          const sg = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 2.8), m); sg.position.set(0, H + 2.0, z); sg.rotation.y = ry; g.add(sg); g.userData.mats.push(m);
        });
      }
      g.position.y = f * H; this.s.add(g); this.floors.push(g);
    }
    this.setMarkers(this.lastPlaced || []);
  }
  setMarkers(placed) {
    this.lastPlaced = placed;
    this.markers.forEach((m) => m.parent?.remove(m)); this.markers = [];
    for (const p of placed) {
      const g = this.floors[p.floorIdx]; if (!g) continue;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: STATUS_COLOR[p.room.computedStatus] ?? 0x888888 }));
      m.position.set(p.x, LAYOUT.floorHeight * 0.55, p.z); m.userData = { roomId: p.room.id, floor: p.floorIdx };
      g.add(m); this.markers.push(m);
    }
    this.applyMarkers();
  }
  setSelected(id) { this.markerSel = id; this.markers.forEach((m) => m.scale.setScalar(m.userData.roomId === id ? 1.7 : 1)); }
  applyMarkers() { this.markers.forEach((m) => { m.visible = this.mode !== 'floor' || m.userData.floor === this.floorSel; }); this.setSelected(this.markerSel); }
  setView(mode, floor = null) {
    this.mode = mode; this.floorSel = floor; this.exT = mode === 'exploded' ? 1 : 0; this.applyMarkers();
    const H = LAYOUT.floorHeight;
    if (mode === 'floor' && floor !== null) { const y = floor * H + H / 2; this.fly(V(18, y + 14, 18), V(0, y, -1)); }
    else if (mode === 'exploded') this.fly(V(36, 18, 14), V(0, this.floors.length * 2.4, 0));
    else this.home();
  }
  fly(p, t) { this.goal = { p, t }; }
  home(instant) { const p = V(26, 17, 26), t = V(0, 5, -1); if (instant) { this.cam.position.copy(p); this.ctl.target.copy(t); } else this.fly(p, t); }
  topView() { this.fly(V(0, 50, 0.1), V(0, 0, 0)); }
  groundView() { this.fly(V(0, 2, 32), V(0, 5, 0)); }
  zoom(k) { const d = this.cam.position.clone().sub(this.ctl.target).multiplyScalar(k); this.fly(this.ctl.target.clone().add(d), this.ctl.target.clone()); }
  // Gate -> building journey (skippable, replayable)
  playJourney(onDone) {
    if (reduce) { this.home(true); onDone?.(); return; }
    this.curve = new THREE.CatmullRomCurve3([V(0, 3.2, 92), V(0, 3.4, 70), V(1, 3.6, 48), V(4, 6, 28), V(14, 12, 24), V(26, 17, 26)]);
    this.journey = { t: 0, onDone }; this.ctl.enabled = false; this.goal = null;
  }
  skipJourney() { if (this.journey) this.journey.t = 1; }
  pick(e) {
    if (this.inside) return;
    const b = this.canvas.getBoundingClientRect();
    this.mv.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    this.ray.setFromCamera(this.mv, this.cam);
    const hit = this.ray.intersectObjects([...this.markers, ...this.floors.flatMap((g) => g.children.filter((c) => c.userData.floor !== undefined && !c.userData.roomId))]).find((h) => h.object.visible);
    if (!hit) return;
    hit.object.userData.roomId !== undefined ? this.cb.onPickRoom(hit.object.userData.roomId) : this.cb.onPickFloor(hit.object.userData.floor);
  }
  async enterRoom(rec) { // classroom interior (lazy), shaped by the CATS record
    if (!this.interior) { const m = await import('./classroomInterior.js'); this.interior = m.buildInterior(); }
    const stats = this.interior.setRoom(rec);
    this.saved = { p: this.cam.position.clone(), t: this.ctl.target.clone() };
    this.inside = true; this.cutaway = false; this.interior.setCutaway(false); this.goal = null; this.journey = null; this.ctl.enabled = true;
    Object.assign(this.ctl, { minDistance: 0.3, maxDistance: 12, maxPolarAngle: Math.PI * 0.97 });
    this.cam.fov = 60; this.cam.updateProjectionMatrix(); this.preset('default', true); return stats;
  }
  exitRoom() {
    this.inside = false; this.cam.fov = 45; this.cam.updateProjectionMatrix();
    Object.assign(this.ctl, { minDistance: 6, maxDistance: 90, maxPolarAngle: Math.PI / 2.02 });
    if (this.saved) { this.cam.position.copy(this.saved.p); this.ctl.target.copy(this.saved.t); }
    this.goal = null;
  }
  preset(name, instant) { const [p, t] = this.interior.presets[name]; if (instant) { this.cam.position.copy(p); this.ctl.target.copy(t); this.goal = null; } else this.fly(p.clone(), t.clone()); }
  swapRoom(rec) { return this.interior.setRoom(rec); } // change room, keep the camera
  setCutaway(on) { this.cutaway = on; this.interior.setCutaway(on); }
  resize() { const p = this.canvas.parentElement; this.r.setSize(p.clientWidth, p.clientHeight, false); this.cam.aspect = p.clientWidth / Math.max(p.clientHeight, 1); this.cam.updateProjectionMatrix(); }
  loop() {
    this.raf = requestAnimationFrame(() => this.loop());
    const dt = this.clock.getDelta(), k = reduce ? 1 : Math.min(1, dt * 5);
    this.ex += (this.exT - this.ex) * k;
    this.floors.forEach((g, i) => {
      g.position.y = i * LAYOUT.floorHeight + this.ex * i * 2.2;
      const vis = this.mode === 'floor' && this.floorSel !== null && i !== this.floorSel ? 0.07 : 1;
      g.userData.mats.forEach((m) => { m.opacity += (vis - m.opacity) * k; });
    });
    if (this.journey) {
      const j = this.journey; j.t = Math.min(1, j.t + dt / 8); const e = j.t * j.t * (3 - 2 * j.t);
      this.cam.position.copy(this.curve.getPoint(e)); this.ctl.target.lerpVectors(V(0, 6, 40), V(0, 5, -1), e);
      this.cam.lookAt(this.ctl.target);
      if (j.t >= 1) { this.journey = null; this.ctl.enabled = true; this.home(true); j.onDone?.(); }
    } else if (this.goal) { this.cam.position.lerp(this.goal.p, k * 0.6); this.ctl.target.lerp(this.goal.t, k * 0.6); }
    this.ctl.update();
    if (this.inside && !this.cutaway) { const q = this.cam.position; q.x = Math.max(-3.8, Math.min(3.8, q.x)); q.y = Math.max(0.3, Math.min(3.15, q.y)); q.z = Math.max(-5.8, Math.min(5.8, q.z)); }
    this.r.render(this.inside ? this.interior.scene : this.s, this.cam);
  }
  dispose() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.r.dispose(); }
}

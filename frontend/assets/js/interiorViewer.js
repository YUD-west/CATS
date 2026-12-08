// Standalone 3D viewer for the classroom interior. Independent of the campus scene (no existing file is touched).
import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { buildInterior } from './classroomInterior.js';

export class InteriorViewer {
  constructor(canvas) {
    this.canvas = canvas; this.r = new THREE.WebGLRenderer({ canvas, antialias: true }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;           // same look on three r128 / r160
    if ('useLegacyLights' in this.r) this.r.useLegacyLights = true;
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    this.ctl = new OrbitControls(this.cam, canvas);
    Object.assign(this.ctl, { enableDamping: true, minDistance: 0.3, maxDistance: 12, maxPolarAngle: Math.PI * 0.97 });
    this.ctl.addEventListener('start', () => { this.goal = null; });
    this.interior = buildInterior(); this.cutaway = false; this.goal = null; this.preset('default', true);
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; this.clock = new THREE.Clock();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement); this.resize(); this.loop();
  }
  setRoom(rec) { return this.interior.setRoom(rec); }        // shows/hides chairs, PCs, projector, board from the CATS record
  setCutaway(on) { this.cutaway = on; this.interior.setCutaway(on); }
  preset(name, instant) {
    const [p, t] = this.interior.presets[name];
    if (instant) { this.cam.position.copy(p); this.ctl.target.copy(t); this.goal = null; } else this.goal = { p: p.clone(), t: t.clone() };
  }
  resize() { const e = this.canvas.parentElement; this.r.setSize(e.clientWidth, e.clientHeight, false); this.cam.aspect = e.clientWidth / Math.max(e.clientHeight, 1); this.cam.updateProjectionMatrix(); }
  loop() {
    this.raf = requestAnimationFrame(() => this.loop());
    const k = this.reduce ? 1 : Math.min(1, this.clock.getDelta() * 5);
    if (this.goal) { this.cam.position.lerp(this.goal.p, k * 0.6); this.ctl.target.lerp(this.goal.t, k * 0.6); }
    this.ctl.update();
    if (!this.cutaway) { const q = this.cam.position; q.x = Math.max(-3.8, Math.min(3.8, q.x)); q.y = Math.max(0.3, Math.min(3.15, q.y)); q.z = Math.max(-5.8, Math.min(5.8, q.z)); }
    this.r.render(this.interior.scene, this.cam);
  }
}

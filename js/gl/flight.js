import * as THREE from 'three';
import { clamp, damp, mulberry32, wrapAngle, easeInOutCubic } from '../core/math.js';
import { altitudeMeters } from '../core/altitude.js';
import { RUNWAY } from './shared.js';

const CENTER = { x: 0, z: -330 };
const LIMIT = 600;
const MAP_HALF = 620;
const RING_COUNT = 8;
const TRAIL_N = 90;
const PUFF_N = 70;
const LINES_N = 70;
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'];

const pad2 = (n) => String(n).padStart(2, '0');

function labelTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(6,16,20,0.84)';
  g.beginPath();
  g.roundRect ? g.roundRect(8, 18, 624, 92, 46) : g.rect(8, 18, 624, 92);
  g.fill();
  g.strokeStyle = 'rgba(54,224,200,0.75)';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#e9f4f1';
  g.font = '700 30px "B612 Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 320, sub ? 52 : 64);
  if (sub) {
    g.fillStyle = '#36e0c8';
    g.font = '700 20px "B612 Mono", monospace';
    g.fillText(sub, 320, 86);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Flight {
  constructor({ scene, camera, plane, terrain, config, app }) {
    this.scene = scene;
    this.camera = camera;
    this.plane = plane;
    this.terrain = terrain;
    this.config = config;
    this.app = app;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.state = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, bank: 0, speed: 28, rollT: -1, rollDir: 1 };
    this.tel = { alt01: 0, altM: 0, speedKt: 0, heading: 0, y: 0 };
    this.keys = new Set();
    this.stick = { x: 0, y: 0 };
    this.touchBoost = false;
    this.camPos = new THREE.Vector3();
    this.shake = 0;
    this.crashT = -1;
    this.lowT = 0;
    this.safe = new THREE.Vector3();
    this.safeT = 0;
    this.passed = 0;
    this.lastProject = null;
    this.gpPrev = {};
    this.active = false;
    this._f = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._look = new THREE.Vector3();

    this.dom = {
      root: document.getElementById('flight-hud'),
      spd: document.getElementById('fh-spd'),
      alt: document.getElementById('fh-alt'),
      rings: document.getElementById('fh-rings'),
      msg: document.getElementById('fh-msg'),
      help: document.getElementById('fh-help'),
      tape: document.getElementById('fh-tape'),
      map: document.getElementById('fh-map'),
      stick: document.getElementById('touch-stick'),
      knob: document.getElementById('ts-knob'),
      boost: document.getElementById('tb-boost'),
      roll: document.getElementById('tb-roll'),
    };
    this.hudTimer = 0;
    this.msgTimer = 0;

    this.buildRings();
    this.buildTrails();
    this.buildPuff();
    this.buildSpeedLines();
    this.buildTape();
    this.mapBase = null;
    this.bindInput();
  }

  // ---------- World pieces ----------
  buildRings() {
    const rand = mulberry32(808);
    const projects = this.config.projects;
    const geo = new THREE.TorusGeometry(7, 0.2, 12, 96);
    this.rings = [];
    for (let i = 0; i < RING_COUNT; i++) {
      const th = -i * ((Math.PI * 2) / RING_COUNT);
      const r = 230 + (rand() - 0.5) * 80;
      const x = CENTER.x + Math.sin(th) * r;
      const z = CENTER.z + Math.cos(th) * r;
      const y = Math.max(40, this.terrain.heightAt(x, z) + 24 + rand() * 28);
      const pos = new THREE.Vector3(x, y, z);
      // Ring 0 faces the runway; the rest face along the loop.
      const normal = i === 0 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(-Math.cos(th), 0, Math.sin(th)).normalize();
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#36e0c8'), transparent: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().add(normal));
      this.group.add(mesh);
      const p = projects[i];
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: labelTexture(p ? `WPT ${pad2(i + 1)} · ${p.name.toUpperCase()}` : `RING ${pad2(i + 1)}`, p ? 'FLY THROUGH · ENTER TO OPEN' : 'BONUS'),
        transparent: true,
        depthWrite: false,
      }));
      sprite.scale.set(17, 3.4, 1);
      sprite.position.copy(pos).add(new THREE.Vector3(0, 11, 0));
      this.group.add(sprite);
      this.rings.push({ i, pos, normal, mesh, mat, sprite, slug: p?.slug, name: p?.name, passed: false, prev: 0, flash: 0 });
    }
  }

  buildTrails() {
    this.trails = [0, 1].map(() => {
      const hist = Array.from({ length: TRAIL_N }, () => new THREE.Vector3());
      const pos = new Float32Array(TRAIL_N * 2 * 3);
      const alpha = new Float32Array(TRAIL_N * 2);
      const idx = [];
      for (let k = 0; k < TRAIL_N - 1; k++) {
        const a = k * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#9af5e6') } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `attribute float aAlpha; varying float vA; void main() { vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `uniform vec3 uColor; varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(uColor, vA); }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { hist, count: 0, pos, alpha, geo };
    });
    this.trailTimer = 0;
  }

  buildPuff() {
    const pos = new Float32Array(PUFF_N * 3);
    this.puffVel = new Float32Array(PUFF_N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.puffMat = new THREE.PointsMaterial({ color: new THREE.Color('#9af5e6'), size: 1.4, transparent: true, opacity: 0, depthWrite: false });
    this.puff = new THREE.Points(geo, this.puffMat);
    this.puff.frustumCulled = false;
    this.group.add(this.puff);
  }

  buildSpeedLines() {
    const rand = mulberry32(5150);
    const pos = new Float32Array(LINES_N * 2 * 3);
    this.lineSeeds = [];
    for (let i = 0; i < LINES_N; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.6 + rand() * 4.5;
      this.lineSeeds.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.7, z: -2 - rand() * 34 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#d2fff6'), transparent: true, opacity: 0, depthWrite: false });
    this.speedLines = new THREE.LineSegments(geo, this.lineMat);
    this.speedLines.frustumCulled = false;
    this.speedLines.visible = false;
    this.camera.add(this.speedLines);
  }

  buildTape() {
    const frag = document.createDocumentFragment();
    for (let v = -60; v <= 420; v += 5) {
      const s = document.createElement('span');
      const deg = ((v % 360) + 360) % 360;
      if (v % 30 === 0) {
        s.className = 'major';
        const b = document.createElement('b');
        b.textContent = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg).padStart(3, '0');
        s.appendChild(b);
      }
      frag.appendChild(s);
    }
    this.dom.tape.appendChild(frag);
  }

  buildMapBase() {
    const S = 200;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const band = new Int16Array(S * S);
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const x = CENTER.x - MAP_HALF + (i / S) * MAP_HALF * 2;
        const z = CENTER.z - MAP_HALF + (j / S) * MAP_HALF * 2;
        const h = this.terrain.heightAt(x, z);
        band[j * S + i] = h < 0 ? -1 : Math.floor(h / 12);
      }
    }
    const cols = [[5, 14, 17], [8, 22, 26], [11, 30, 35], [14, 38, 44], [18, 47, 54], [22, 56, 64], [27, 66, 75], [32, 76, 86]];
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const b = band[j * S + i];
        let col = b < 0 ? [3, 9, 12] : cols[Math.min(cols.length - 1, b + 1)];
        const edge = (i < S - 1 && band[j * S + i + 1] !== b) || (j < S - 1 && band[(j + 1) * S + i] !== b);
        if (edge && b >= 0) col = b % 2 ? [212, 245, 107] : [54, 224, 200];
        const o = (j * S + i) * 4;
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // Runway.
    const toMap = (x, z) => [((x - CENTER.x + MAP_HALF) / (MAP_HALF * 2)) * S, ((z - CENTER.z + MAP_HALF) / (MAP_HALF * 2)) * S];
    const [rx0, rz0] = toMap(-RUNWAY.halfWidth, RUNWAY.zFar);
    const [rx1, rz1] = toMap(RUNWAY.halfWidth, RUNWAY.zNear);
    g.fillStyle = '#9af5e6';
    g.fillRect(rx0, rz0, Math.max(2, rx1 - rx0), rz1 - rz0);
    this.mapBase = c;
    this.toMap = toMap;
  }

  // ---------- Input ----------
  bindInput() {
    this.onKeyDown = (e) => {
      if (!this.active || this.app.paused) return;
      if (KEYS.includes(e.code)) {
        e.preventDefault();
        this.keys.add(e.code);
        this.hideHelp();
      }
      // Enter opens the project just passed, or does nothing; it never presses the focused Land button.
      if (e.code === 'Enter') e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyQ') this.startRoll(-1);
      if (e.code === 'KeyE') this.startRoll(1);
      if (e.code === 'Enter' && this.lastProject && performance.now() - this.lastProject.t < 15000) {
        this.app.openProject?.(this.lastProject.slug);
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();

    const stick = this.dom.stick;
    let sid = null;
    const moveStick = (e) => {
      const r = stick.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let x = (e.clientX - cx) / (r.width / 2);
      let y = (e.clientY - cy) / (r.height / 2);
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.stick.x = x;
      this.stick.y = y;
      this.dom.knob.style.transform = `translate(${x * 46}px, ${y * 46}px)`;
    };
    stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); moveStick(e); this.hideHelp(); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) moveStick(e); });
    const endStick = (e) => {
      if (e.pointerId !== sid) return;
      sid = null;
      this.stick.x = 0;
      this.stick.y = 0;
      this.dom.knob.style.transform = '';
    };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);
    const boost = this.dom.boost;
    const setBoost = (v) => { this.touchBoost = v; boost.classList.toggle('on', v); };
    boost.addEventListener('pointerdown', (e) => { e.preventDefault(); setBoost(true); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) boost.addEventListener(ev, () => setBoost(false));
    this.dom.roll.addEventListener('pointerdown', (e) => { e.preventDefault(); this.startRoll(1); });
  }

  readInput() {
    const k = this.keys;
    let pitch = 0;
    let roll = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) pitch += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) pitch -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) roll += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) roll -= 1;
    let boost = k.has('ShiftLeft') || k.has('ShiftRight') || this.touchBoost;
    let brake = k.has('Space');
    pitch += -this.stick.y;
    roll += this.stick.x;
    const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
    if (gp) {
      const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      roll += dead(gp.axes[0] || 0);
      pitch += -dead(gp.axes[1] || 0);
      boost = boost || !!gp.buttons[0]?.pressed || !!gp.buttons[7]?.pressed;
      brake = brake || !!gp.buttons[1]?.pressed || !!gp.buttons[6]?.pressed;
      const lb = !!gp.buttons[4]?.pressed;
      const rb = !!gp.buttons[5]?.pressed;
      if (lb && !this.gpPrev.lb) this.startRoll(-1);
      if (rb && !this.gpPrev.rb) this.startRoll(1);
      this.gpPrev = { lb, rb };
      if (Math.abs(gp.axes[0] || 0) > 0.3 || Math.abs(gp.axes[1] || 0) > 0.3) this.hideHelp();
    }
    const inv = this.app.invertPitch ? -1 : 1;
    return { pitch: clamp(pitch * inv, -1, 1), roll: clamp(roll, -1, 1), boost, brake };
  }

  startRoll(dir) {
    if (this.state.rollT >= 0 || this.crashT >= 0) return;
    this.state.rollT = 0;
    this.state.rollDir = dir;
    this.app.audio?.whoosh(0.5);
  }

  hideHelp() {
    if (this.helpHidden) return;
    this.helpHidden = true;
    setTimeout(() => this.dom.help.classList.add('off'), 2500);
  }

  message(text, secs = 2.8) {
    this.dom.msg.textContent = text;
    this.dom.msg.classList.add('on');
    this.msgTimer = secs;
  }

  // ---------- Lifecycle ----------
  enter() {
    if (!this.mapBase) this.buildMapBase();
    const s = this.state;
    s.pos.set(0, 34, 34);
    s.yaw = 0;
    s.pitch = 0.05;
    s.bank = 0;
    s.speed = 28;
    s.rollT = -1;
    this.safe.copy(s.pos);
    this.crashT = -1;
    this.lowT = 0;
    this.shake = 0;
    this.keys.clear();
    this.active = true;
    this.helpHidden = false;
    this.dom.help.classList.remove('off');
    this.group.visible = true;
    this.speedLines.visible = true;
    this.plane.group.visible = true;
    for (const t of this.trails) t.count = 0;
    this.dom.root.hidden = false;
    this.tapeHalf = (this.dom.tape.parentElement.clientWidth || 380) / 2;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.updateRingsHud();
    this.message('Fly through the glowing rings · each one is a project', 4);
    this.snapCamera = true;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  exit() {
    this.active = false;
    this.group.visible = false;
    this.speedLines.visible = false;
    this.plane.group.visible = true;
    this.dom.root.hidden = true;
    this.keys.clear();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    const cam = this.camera;
    cam.rotation.z = 0;
  }

  crash() {
    this.crashT = 0;
    this.shake = 1;
    this.plane.group.visible = false;
    const p = this.puff.geometry.attributes.position.array;
    const s = this.state.pos;
    for (let i = 0; i < PUFF_N; i++) {
      p[i * 3] = s.x; p[i * 3 + 1] = s.y + 0.4; p[i * 3 + 2] = s.z;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.2;
      const v = 4 + Math.random() * 10;
      this.puffVel[i * 3] = Math.cos(a) * Math.cos(e) * v;
      this.puffVel[i * 3 + 1] = Math.sin(e) * v + 3;
      this.puffVel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * v;
    }
    this.puff.geometry.attributes.position.needsUpdate = true;
    this.puffMat.opacity = 1;
    this.app.achievements?.unlock('crash');
    this.app.audio?.thud();
    this.message('Lithobraking · respawning…', 1.6);
  }

  respawn() {
    const s = this.state;
    s.pos.copy(this.safe).add(new THREE.Vector3(0, 22, 0));
    s.pitch = 0;
    s.bank = 0;
    s.speed = 28;
    s.rollT = -1;
    this.crashT = -1;
    this.plane.group.visible = true;
    for (const t of this.trails) t.count = 0;
  }

  // ---------- Frame ----------
  update(dt, t) {
    const s = this.state;
    const ach = this.app.achievements;

    if (this.crashT >= 0) {
      this.crashT += dt;
      if (this.crashT > 1.3) this.respawn();
    } else if (!this.app.paused) {
      const inp = this.readInput();
      let targetBank = inp.roll;
      const dx = s.pos.x - CENTER.x;
      const dz = s.pos.z - CENTER.z;
      if (Math.hypot(dx, dz) > LIMIT) {
        const yawC = Math.atan2(-dx, dz);
        targetBank = clamp(wrapAngle(yawC - s.yaw) * 1.6, -1, 1);
        if (this.msgTimer <= 0) this.message('Edge of the chart · turning back', 2);
      }
      s.bank = damp(s.bank, targetBank, 3.2, dt);
      s.pitch += inp.pitch * 1.05 * dt;
      if (Math.abs(inp.pitch) < 0.05) s.pitch = damp(s.pitch, 0, 0.55, dt);
      if (s.pos.y > 430) s.pitch = Math.min(s.pitch, -0.12);
      if (s.speed < 13) s.pitch = damp(s.pitch, -0.55, 1.4, dt);
      s.pitch = clamp(s.pitch, -1.15, 1.15);
      s.yaw = wrapAngle(s.yaw + Math.sin(s.bank) * 1.15 * (0.55 + 0.45 * clamp(s.speed / 30, 0, 1.5)) * dt);

      const target = inp.boost ? 50 : inp.brake ? 15 : 28;
      s.speed += -Math.sin(s.pitch) * 11 * dt;
      s.speed = damp(s.speed, target, inp.boost ? 1.1 : 0.45, dt);
      s.speed = clamp(s.speed, 9, 75);
      this.boost = damp(this.boost || 0, inp.boost ? 1 : 0, 4, dt);

      const cp = Math.cos(s.pitch);
      const f = this._f.set(Math.sin(s.yaw) * cp, Math.sin(s.pitch), -Math.cos(s.yaw) * cp);
      s.pos.addScaledVector(f, s.speed * dt);

      let extra = 0;
      if (s.rollT >= 0) {
        s.rollT += dt;
        const k = Math.min(1, s.rollT / 0.85);
        extra = s.rollDir * Math.PI * 2 * easeInOutCubic(k);
        if (k >= 1) {
          s.rollT = -1;
          extra = 0;
          ach?.unlock('roll');
        }
      }
      this.plane.group.position.copy(s.pos);
      this.plane.group.rotation.set(s.pitch, -s.yaw, -(s.bank + extra), 'YXZ');
      this.plane.group.updateMatrixWorld(true);

      const ground = this.terrain.heightAt(s.pos.x, s.pos.z);
      const agl = s.pos.y - ground;
      this.plane.setShadow(ground, agl);
      if (agl < 0.45) this.crash();
      else {
        if (agl < 7) { this.lowT += dt; if (this.lowT > 3) ach?.unlock('lowpass'); } else this.lowT = 0;
        this.safeT += dt;
        if (agl > 14 && this.safeT > 0.5) { this.safe.copy(s.pos); this.safeT = 0; }
      }
      this.checkRings(dt);
      this.updateTrails(dt);
    }

    // Debris after a crash.
    if (this.puffMat.opacity > 0) {
      const p = this.puff.geometry.attributes.position.array;
      for (let i = 0; i < PUFF_N; i++) {
        this.puffVel[i * 3 + 1] -= 9 * dt;
        p[i * 3] += this.puffVel[i * 3] * dt;
        p[i * 3 + 1] += this.puffVel[i * 3 + 1] * dt;
        p[i * 3 + 2] += this.puffVel[i * 3 + 2] * dt;
      }
      this.puff.geometry.attributes.position.needsUpdate = true;
      this.puffMat.opacity = Math.max(0, this.puffMat.opacity - dt * 0.8);
    }

    for (const r of this.rings) {
      r.flash = Math.max(0, r.flash - dt * 1.2);
      const next = !r.passed && r.i === this.nextRing();
      const pulse = next ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
      // Teal (#36e0c8, linear) that pulses toward lime when next and flashes white when passed.
      r.mat.color.setRGB(0.037 + r.flash * 0.96 + pulse * 0.6, 0.745 + r.flash * 0.25 + pulse * 0.17, 0.578 + r.flash * 0.42 - pulse * 0.45);
      r.mat.opacity = r.passed ? 0.35 : 1;
      r.mesh.scale.setScalar(1 + r.flash * 0.3);
    }

    this.updateCamera(dt);
    this.updateSpeedLines(dt);

    this.tel.altM = altitudeMeters(s.pos.y);
    this.tel.alt01 = clamp(s.pos.y / 880);
    this.tel.y = s.pos.y;
    this.tel.speedKt = s.speed * 6.2;
    let hdg = (s.yaw * 180) / Math.PI;
    if (hdg < 0) hdg += 360;
    this.tel.heading = hdg;

    this.msgTimer -= dt;
    if (this.msgTimer <= 0) this.dom.msg.classList.remove('on');
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 1 / 15;
      this.updateHud();
    }
  }

  nextRing() {
    for (const r of this.rings) if (!r.passed) return r.i;
    return -1;
  }

  checkRings() {
    const s = this.state;
    for (const r of this.rings) {
      const rel = this._v.copy(s.pos).sub(r.pos);
      const d = rel.dot(r.normal);
      const lateral = rel.addScaledVector(r.normal, -d).length();
      if (!r.passed && r.prev !== 0 && Math.sign(d) !== Math.sign(r.prev) && lateral < 7.2) {
        r.passed = true;
        r.flash = 1;
        this.passed += 1;
        this.app.audio?.chime();
        if (r.slug) {
          this.lastProject = { slug: r.slug, t: performance.now() };
          this.message(`WPT ${pad2(r.i + 1)} · ${r.name} · press Enter for the flight card`, 4.5);
        } else {
          this.message(`Ring ${pad2(r.i + 1)} · ${this.passed}/${RING_COUNT}`, 2);
        }
        this.updateRingsHud();
        if (this.passed >= RING_COUNT) {
          this.app.achievements?.unlock('rings');
          this.message('Every ring · nice flying', 3.5);
        }
      }
      r.prev = d;
    }
  }

  updateRingsHud() {
    this.passed = this.rings.filter((r) => r.passed).length;
    this.dom.rings.textContent = `${this.passed}/${RING_COUNT}`;
  }

  updateTrails(dt) {
    this.trailTimer += dt;
    const sample = this.trailTimer > 0.025;
    if (sample) this.trailTimer = 0;
    const tips = [this.plane.anchors.tipL, this.plane.anchors.tipR];
    const cam = this.camera.position;
    const strength = 0.35 + this.boost * 0.5;
    this.trails.forEach((tr, w) => {
      tips[w].getWorldPosition(this._w);
      if (sample) {
        const last = tr.hist.pop();
        last.copy(this._w);
        tr.hist.unshift(last);
        tr.count = Math.min(TRAIL_N, tr.count + 1);
      } else {
        tr.hist[0].copy(this._w);
      }
      for (let k = 0; k < TRAIL_N; k++) {
        const o = k * 6;
        const live = k < tr.count;
        const p = tr.hist[Math.min(k, Math.max(0, tr.count - 1))];
        const q = tr.hist[Math.min(k + 1, Math.max(0, tr.count - 1))];
        this._v.copy(p).sub(q);
        if (this._v.lengthSq() < 1e-8) this._v.set(0, 0, 1);
        this._look.copy(cam).sub(p);
        this._v.cross(this._look).normalize();
        const fall = 1 - k / TRAIL_N;
        const wdt = 0.012 + 0.05 * fall;
        // Trails behind the plane run toward the chase camera; fade them out before they reach it.
        const camFade = Math.min(1, Math.max(0, (p.distanceTo(cam) - 10) / 6));
        tr.pos[o] = p.x + this._v.x * wdt; tr.pos[o + 1] = p.y + this._v.y * wdt; tr.pos[o + 2] = p.z + this._v.z * wdt;
        tr.pos[o + 3] = p.x - this._v.x * wdt; tr.pos[o + 4] = p.y - this._v.y * wdt; tr.pos[o + 5] = p.z - this._v.z * wdt;
        const a = live ? Math.pow(fall, 1.6) * strength * camFade : 0;
        tr.alpha[k * 2] = a;
        tr.alpha[k * 2 + 1] = a;
      }
      tr.geo.attributes.position.needsUpdate = true;
      tr.geo.attributes.aAlpha.needsUpdate = true;
    });
  }

  updateCamera(dt) {
    const s = this.state;
    const cam = this.camera;
    const f = this._f.set(Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch));
    const tx = s.pos.x - f.x * 10.5;
    const ty = s.pos.y - f.y * 10.5 + 3.2;
    const tz = s.pos.z - f.z * 10.5;
    if (this.snapCamera) {
      this.camPos.set(tx, ty, tz);
      this.snapCamera = false;
    } else {
      this.camPos.x = damp(this.camPos.x, tx, 4.5, dt);
      this.camPos.y = damp(this.camPos.y, ty, 4.5, dt);
      this.camPos.z = damp(this.camPos.z, tz, 4.5, dt);
    }
    const floor = this.terrain.heightAt(this.camPos.x, this.camPos.z) + 1.5;
    if (this.camPos.y < floor) this.camPos.y = floor;
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const sh = this.shake * this.shake * 0.8;
    cam.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z + (Math.random() - 0.5) * sh);
    this._look.copy(s.pos).addScaledVector(f, 8).y += 0.8;
    cam.lookAt(this._look);
    if (!this.app.reduced) cam.rotateZ(-s.bank * 0.22);
    const fov = clamp(54 + (s.speed - 28) * 0.5, 48, 74);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov = damp(cam.fov, fov, 3, dt);
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  updateSpeedLines(dt) {
    const b = this.app.reduced ? 0 : this.boost || 0;
    this.lineMat.opacity = b * 0.55;
    this.speedLines.visible = b > 0.02;
    if (!this.speedLines.visible) return;
    const arr = this.speedLines.geometry.attributes.position.array;
    const v = this.state.speed * 1.6;
    const len = 1.2 + b * 3.5;
    this.lineSeeds.forEach((sd, i) => {
      sd.z += v * dt;
      if (sd.z > -1.5) sd.z = -36;
      arr[i * 6] = sd.x; arr[i * 6 + 1] = sd.y; arr[i * 6 + 2] = sd.z;
      arr[i * 6 + 3] = sd.x; arr[i * 6 + 4] = sd.y; arr[i * 6 + 5] = sd.z - len;
    });
    this.speedLines.geometry.attributes.position.needsUpdate = true;
  }

  updateHud() {
    const s = this.state;
    this.dom.spd.textContent = Math.round(this.tel.speedKt).toString();
    this.dom.alt.textContent = Math.round(this.tel.altM).toLocaleString('en-US');
    const hdg = this.tel.heading;
    this.dom.tape.style.transform = `translateX(${((this.tapeHalf || 190) - (hdg + 60) * 2.4).toFixed(1)}px)`;

    const c = this.dom.map;
    const g = c.getContext('2d');
    g.drawImage(this.mapBase, 0, 0, c.width, c.height);
    const sx = c.width / 200;
    g.save();
    g.scale(sx, sx);
    const [cx, cz] = this.toMap(CENTER.x, CENTER.z);
    g.strokeStyle = 'rgba(154,245,230,0.35)';
    g.setLineDash([3, 4]);
    g.beginPath();
    g.arc(cx, cz, (LIMIT / (MAP_HALF * 2)) * 200, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    const next = this.nextRing();
    for (const r of this.rings) {
      const [mx, mz] = this.toMap(r.pos.x, r.pos.z);
      g.save();
      g.translate(mx, mz);
      g.rotate(Math.PI / 4);
      const sz = r.i === next ? 6 : 4.4;
      if (r.passed) { g.strokeStyle = '#36e0c8'; g.lineWidth = 1.2; g.strokeRect(-sz / 2, -sz / 2, sz, sz); } else { g.fillStyle = r.i === next ? '#d4f56b' : '#36e0c8'; g.fillRect(-sz / 2, -sz / 2, sz, sz); }
      g.restore();
    }
    const [px, pz] = this.toMap(s.pos.x, s.pos.z);
    g.translate(px, pz);
    g.rotate(s.yaw);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(4.5, 5);
    g.lineTo(0, 2.5);
    g.lineTo(-4.5, 5);
    g.closePath();
    g.fill();
    g.restore();
  }
}

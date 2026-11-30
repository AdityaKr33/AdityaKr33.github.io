import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math.js';
import { WORK_U } from './waypoints.js';
import { V } from './plane.js';
import { altitudeMeters } from '../core/altitude.js';

const CAM = [
  { u: 0.0, ox: -4.0, oy: 1.9, oz: 8.0, look: 16, side: -0.8, up: -0.54, fov: 38, shift: 0 },
  { u: 0.03, ox: -3.4, oy: 1.1, oz: 7.0, look: 16, side: 0.8, up: 0.2, fov: 42, shift: 0 },
  { u: 0.075, ox: -6.6, oy: -1.8, oz: 9.2, look: 12, side: 2.6, up: 2.2, fov: 44, shift: 0 },
  { u: 0.15, ox: -8.2, oy: -2.4, oz: 11.0, look: 12, side: 3.0, up: 2.6, fov: 46, shift: 0 },
  { u: 0.215, ox: -7.0, oy: 1.6, oz: 12.0, look: 14, side: 3.0, up: 1.0, fov: 50, shift: 0.04 },
  { u: 0.29, ox: -6.0, oy: 4.0, oz: 15.0, look: 22, side: 1.0, up: 0.0, fov: 50, shift: 0.14 },
  { u: 0.335, ox: -3.0, oy: 3.0, oz: 14.0, look: 24, side: 0.5, up: 0.5, fov: 46, shift: 0.2 },
  { u: 0.695, ox: -3.0, oy: 3.0, oz: 14.0, look: 24, side: 0.5, up: 0.5, fov: 46, shift: 0.2 },
  { u: 0.76, ox: -7.5, oy: 6.0, oz: 16.0, look: 14, side: 3.0, up: 4.2, fov: 52, shift: 0.06 },
  { u: 0.86, ox: -16.0, oy: 9.0, oz: 24.0, look: 22, side: 4.0, up: 2.0, fov: 54, shift: 0.08 },
  { u: 0.94, ox: -6.0, oy: 5.0, oz: 12.0, look: 44, side: 3.5, up: -20.0, fov: 46, shift: 0.12 },
  { u: 1.0, ox: -5.0, oy: 6.5, oz: 12.0, look: 50, side: 3.5, up: -25.0, fov: 46, shift: 0.12 },
];
const KEYS = ['ox', 'oy', 'oz', 'look', 'side', 'up', 'fov', 'shift'];

function sampleCam(u, out) {
  let i = 1;
  while (i < CAM.length - 1 && CAM[i].u < u) i++;
  const a = CAM[i - 1];
  const b = CAM[i];
  const t = smoothstep(a.u, b.u, u);
  for (const k of KEYS) out[k] = lerp(a[k], b[k], t);
  return out;
}

const UP = new THREE.Vector3(0, 1, 0);
const SVG = 'http://www.w3.org/2000/svg';

const BOXES = [[0.6, 0.18], [0.79, 0.34], [0.6, 0.68], [0.79, 0.76]];

export class Story {
  constructor({ camera, plane, route, waypoints, terrain, config, app }) {
    this.camera = camera;
    this.plane = plane;
    this.route = route;
    this.waypoints = waypoints;
    this.terrain = terrain;
    this.config = config;
    this.app = app;
    this.u = 0;
    this.uTarget = 0;
    this.uVel = 0;
    this.bank = 0;
    this.mouse = { x: 0, y: 0 };
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.fov = CAM[0].fov;
    this.snapNext = true;
    this.introT = -1;
    this.reveal = app.reduced ? 1 : 0;
    this.tel = { alt01: 0, altM: 0, speedKt: 0, heading: 0, u: 0, y: 0 };
    this.k = {};
    this._pos = new THREE.Vector3();
    this._tan = new THREE.Vector3();
    this._r = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._t0 = new THREE.Vector3();
    this._t1 = new THREE.Vector3();
    this.buildLabels();
  }

  buildLabels() {
    const svg = document.getElementById('leaders');
    const box = document.getElementById('labels');
    this.svg = svg;
    const mk = (tag, attrs = {}, parent = svg) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      parent.appendChild(el);
      return el;
    };
    this.bp = mk('g', { opacity: '0' });
    this.span = { line: mk('line', {}, this.bp), a: mk('line', {}, this.bp), b: mk('line', {}, this.bp) };
    this.center = mk('line', { class: 'dim' }, this.bp);
    this.sweepArc = mk('path', { class: 'dim' }, this.bp);

    const lbl = (cls, text, strong) => {
      const el = document.createElement('div');
      el.className = `lbl ${cls}`;
      if (strong) {
        const b = document.createElement('b');
        b.textContent = strong;
        el.append(b, document.createTextNode(text));
      } else {
        el.textContent = text;
      }
      box.appendChild(el);
      return el;
    };
    const order = ['nose', 'tipL', 'innerL', 'tail', 'innerR', 'tipR', 'keel'];
    this.nums = order.map((k, i) => ({ key: k, el: lbl('num', String(i + 1).padStart(2, '0')) }));
    const span = Math.abs(V.tipR[0] - V.tipL[0]) * 100;
    const sweep = (Math.atan2(V.tipL[2] - V.nose[2], Math.abs(V.tipL[0])) * 180) / Math.PI;
    const dihedral = (Math.atan2(V.tipL[1] - V.tail[1], Math.abs(V.tipL[0])) * 180) / Math.PI;
    this.spanLbl = lbl('', `Span ${span.toFixed(0)} mm`);
    this.sweepLbl = lbl('', `Λ ${sweep.toFixed(0)}° sweep`);
    this.diLbl = lbl('', `Γ ${dihedral.toFixed(0)}° dihedral`);
    this.titleLbl = lbl('', 'Fig. 1 · Paper dart, A4, 80 gsm');

    this.callouts = this.config.about.callouts.map((c, i) => {
      const el = lbl('callout', c.text, `${c.id} · ${c.title}`);
      const line = mk('line', {});
      const dot = mk('circle', { r: '2.6' });
      line.style.opacity = '0';
      dot.style.opacity = '0';
      return { ...c, el, line, dot, box: BOXES[i % BOXES.length], on: false };
    });
  }

  project(obj, out) {
    if (obj.isObject3D) obj.getWorldPosition(this._v); else this._v.copy(obj);
    this._v.project(this.camera);
    out.x = (this._v.x * 0.5 + 0.5) * this.w;
    out.y = (-this._v.y * 0.5 + 0.5) * this.h;
    out.ok = this._v.z > -1 && this._v.z < 1;
    return out;
  }

  updateLabels() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    const small = this.w < 860;
    const u = this.u;
    const bpOn = (this.introT >= 0 || this.app.reduced) && u < 0.018 && this.app.mode === 'story';
    this.bp.setAttribute('opacity', bpOn ? '1' : '0');
    const p = {};
    const q = {};
    if (bpOn) {
      for (const n of this.nums) {
        this.project(this.plane.anchors[n.key], p);
        n.el.style.transform = `translate3d(${(p.x + 6).toFixed(1)}px, ${(p.y - 16).toFixed(1)}px, 0)`;
      }
      this.project(this.plane.anchors.tipL, p);
      this.project(this.plane.anchors.tipR, q);
      const off = 44;
      const set = (el, x1, y1, x2, y2) => {
        el.setAttribute('x1', x1.toFixed(1)); el.setAttribute('y1', y1.toFixed(1));
        el.setAttribute('x2', x2.toFixed(1)); el.setAttribute('y2', y2.toFixed(1));
      };
      set(this.span.line, p.x, p.y + off, q.x, q.y + off);
      set(this.span.a, p.x, p.y + 8, p.x, p.y + off + 6);
      set(this.span.b, q.x, q.y + 8, q.x, q.y + off + 6);
      this.spanLbl.style.transform = `translate3d(${((p.x + q.x) / 2 - 40).toFixed(1)}px, ${((p.y + q.y) / 2 + off + 8).toFixed(1)}px, 0)`;
      const tipR = { x: q.x, y: q.y };
      this.diLbl.style.transform = `translate3d(${(tipR.x + 18).toFixed(1)}px, ${(tipR.y - 34).toFixed(1)}px, 0)`;
      this.project(this.plane.anchors.nose, p);
      this.project(this.plane.anchors.tail, q);
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      set(this.center, p.x - dx * 0.25, p.y - dy * 0.25, q.x + dx * 0.25, q.y + dy * 0.25);
      this.sweepArc.setAttribute('d', `M ${(p.x + dx * 0.32).toFixed(1)} ${(p.y + dy * 0.32).toFixed(1)} q ${(-dy * 0.12).toFixed(1)} ${(dx * 0.12).toFixed(1)} ${(-dx * 0.05 - dy * 0.2).toFixed(1)} ${(-dy * 0.05 + dx * 0.2).toFixed(1)}`);
      this.sweepLbl.style.transform = `translate3d(${(p.x - 150).toFixed(1)}px, ${(p.y - 30).toFixed(1)}px, 0)`;
      this.titleLbl.style.transform = `translate3d(${(p.x - 150).toFixed(1)}px, ${(p.y - 48).toFixed(1)}px, 0)`;
    }
    const showBp = bpOn && this.introT > 0.25;
    for (const n of this.nums) n.el.classList.toggle('on', showBp);
    this.spanLbl.classList.toggle('on', showBp);
    this.sweepLbl.classList.toggle('on', showBp);
    this.diLbl.classList.toggle('on', showBp);
    this.titleLbl.classList.toggle('on', showBp);

    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      const on = !small && this.app.mode === 'story' && u > 0.07 + i * 0.042 && u < 0.285;
      if (on !== c.on) {
        c.on = on;
        c.el.classList.toggle('on', on);
        c.line.style.opacity = on ? '1' : '0';
        c.dot.style.opacity = on ? '1' : '0';
      }
      if (!on) continue;
      this.project(this.plane.anchors[c.anchor] || this.plane.anchors.nose, p);
      const bx = c.box[0] * this.w;
      const by = c.box[1] * this.h;
      c.el.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0)`;
      c.line.setAttribute('x1', p.x.toFixed(1));
      c.line.setAttribute('y1', p.y.toFixed(1));
      c.line.setAttribute('x2', (bx - 8).toFixed(1));
      c.line.setAttribute('y2', (by + 9).toFixed(1));
      c.dot.setAttribute('cx', p.x.toFixed(1));
      c.dot.setAttribute('cy', p.y.toFixed(1));
    }
  }

  applyLens(fov, shift) {
    const cam = this.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const px = Math.round(shift * w);
    if (Math.abs(cam.fov - fov) < 0.01 && this.lens && this.lens.px === px && this.lens.w === w && this.lens.h === h) return;
    cam.fov = fov;
    if (px) cam.setViewOffset(w, h, -px, 0, w, h);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    this.lens = { px, w, h };
  }

  setTarget(u) { this.uTarget = clamp(u); }
  setMouse(x, y) { this.mouseTarget = { x, y }; }
  intro() { this.introT = 0; }
  snap() { this.snapNext = true; this.lens = null; }
  get activeWaypoint() {
    const n = this.waypoints?.items.length || 0;
    if (!n || this.u < WORK_U[0] || this.u > WORK_U[1]) return -1;
    return Math.min(n - 1, Math.floor(((this.u - WORK_U[0]) / (WORK_U[1] - WORK_U[0])) * n));
  }

  update(dt, t) {
    const app = this.app;
    const reduced = app.reduced;

    if (this.introT >= 0) {
      this.introT += dt;
      if (!reduced) this.reveal = smoothstep(1.1, 2.8, this.introT);
    }
    this.plane.uniforms.uReveal.value = this.reveal;
    const blue = 1 - smoothstep(2.6, 3.6, this.introT < 0 ? 0 : this.introT);
    this.plane.edgeMat.color.setRGB(lerp(0.037, 0.323, blue), lerp(0.745, 0.913, blue), lerp(0.578, 0.791, blue));
    this.plane.edgeMat.opacity = lerp(0.9, 1, blue);

    const prev = this.u;
    if (app.still) { this.snapNext = true; this.reveal = 1; }
    this.u = app.still ? this.uTarget : damp(this.u, this.uTarget, reduced ? 12 : 6.5, dt);
    if (Math.abs(this.u - this.uTarget) < 1e-6) this.u = this.uTarget;
    const vel = (this.u - prev) / Math.max(dt, 1e-4);
    this.uVel = damp(this.uVel, vel, 5, dt);

    const mt = this.mouseTarget || { x: 0, y: 0 };
    this.mouse.x = damp(this.mouse.x, reduced ? 0 : mt.x, 3, dt);
    this.mouse.y = damp(this.mouse.y, reduced ? 0 : mt.y, 3, dt);

    const u = this.u;
    const curve = this.route.curve;
    const pos = curve.getPointAt(u, this._pos);
    const tan = curve.getTangentAt(u, this._tan);
    curve.getTangentAt(Math.max(0, u - 0.006), this._t0);
    curve.getTangentAt(Math.min(1, u + 0.006), this._t1);
    const turn = this._t0.x * this._t1.z - this._t0.z * this._t1.x;
    const onGround = pos.y < 2.5;
    const targetBank = clamp(turn * 26, -0.65, 0.65) + (onGround ? 0 : this.mouse.x * 0.22);
    this.bank = damp(this.bank, targetBank, 3, dt);

    let wobble = 0;
    const rolling = Math.abs(this.uVel) > 0.0004;
    if (onGround && rolling && !reduced) {
      wobble = (Math.sin(t * 23) * 0.6 + Math.sin(t * 37 + 1.3) * 0.4) * 0.006 * Math.min(1, Math.abs(this.uVel) / 0.004);
    }
    if (!rolling && u < 0.004 && !reduced) wobble += Math.sin(t * 1.3) * 0.012;
    this.plane.setPose(pos, tan, this.bank + wobble, onGround ? 0 : -this.mouse.y * 0.07);
    this.plane.group.updateMatrixWorld(true);
    const ground = this.terrain.heightAt(pos.x, pos.z);
    this.plane.setShadow(ground, pos.y - ground);

    const k = sampleCam(u, this.k);
    const aspect = window.innerWidth / window.innerHeight;
    if (aspect < 0.85) {
      k.ox *= 0.3;
      k.side *= 0.1;
      k.oz *= 1.3;
      k.fov += 10;
      k.up -= 2.6;
      k.shift = 0;
    }
    const r = this._r.crossVectors(tan, UP).normalize();
    const up = this._up.crossVectors(r, tan).normalize();
    const cx = pos.x + r.x * k.ox + up.x * k.oy - tan.x * k.oz + r.x * this.mouse.x * 0.9 - up.x * this.mouse.y * 0.5;
    const cy = pos.y + r.y * k.ox + up.y * k.oy - tan.y * k.oz + r.y * this.mouse.x * 0.9 - up.y * this.mouse.y * 0.5;
    const cz = pos.z + r.z * k.ox + up.z * k.oy - tan.z * k.oz + r.z * this.mouse.x * 0.9 - up.z * this.mouse.y * 0.5;
    const lx = pos.x + tan.x * k.look - r.x * k.side + up.x * k.up;
    const ly = pos.y + tan.y * k.look - r.y * k.side + up.y * k.up;
    const lz = pos.z + tan.z * k.look - r.z * k.side + up.z * k.up;
    if (this.snapNext) {
      this.camPos.set(cx, cy, cz);
      this.camLook.set(lx, ly, lz);
      this.fov = k.fov;
      this.snapNext = false;
    } else {
      const lam = reduced ? 10 : 7;
      this.camPos.x = damp(this.camPos.x, cx, lam, dt);
      this.camPos.y = damp(this.camPos.y, cy, lam, dt);
      this.camPos.z = damp(this.camPos.z, cz, lam, dt);
      this.camLook.x = damp(this.camLook.x, lx, lam + 1, dt);
      this.camLook.y = damp(this.camLook.y, ly, lam + 1, dt);
      this.camLook.z = damp(this.camLook.z, lz, lam + 1, dt);
      this.fov = damp(this.fov, k.fov, 3, dt);
    }
    const minY = this.terrain.heightAt(this.camPos.x, this.camPos.z) + 0.8;
    if (this.camPos.y < minY) this.camPos.y = minY;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.applyLens(this.fov, k.shift);
    this.camera.updateMatrixWorld();

    this.route.setHead(u, app.gold ? 1 : 0);

    const speedUnits = Math.abs(this.uVel) * this.route.length;
    let kt;
    if (u < 0.035) kt = speedUnits * 7.5;
    else kt = 150 + smoothstep(0.035, 0.3, u) * 330 + smoothstep(0.74, 1, u) * 14100 + speedUnits * 1.5;
    this.tel.speedKt = kt;
    this.tel.altM = altitudeMeters(pos.y);
    this.tel.alt01 = clamp(pos.y / 880);
    this.tel.y = pos.y;
    this.tel.u = u;
    let hdg = (Math.atan2(tan.x, -tan.z) * 180) / Math.PI;
    if (hdg < 0) hdg += 360;
    this.tel.heading = hdg;

    const ach = app.achievements;
    if (ach && this.introT > 0) {
      if (pos.y > 6) ach.unlock('takeoff');
      if (pos.y > 172) ach.unlock('clouds');
      if (u > 0.985) ach.unlock('karman');
    }

    this.updateLabels();
  }
}

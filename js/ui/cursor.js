import { accent } from './accent.js';

// A reticle cursor: brackets lock onto anything you can press, and a short gold contrail follows it.
export class Cursor {
  constructor({ enabled, audio }) {
    this.enabled = enabled;
    this.audio = audio;
    if (!enabled) return;
    document.documentElement.classList.add('has-cursor');
    this.el = document.getElementById('cursor');
    this.labelEl = document.getElementById('cursor-label');
    this.canvas = document.getElementById('cursor-trail');
    this.ctx = this.canvas.getContext('2d');
    this.x = -200;
    this.y = -200;
    this.points = [];
    this.locked = false;
    this.lock3d = null;
    this.hoverEl = null;
    this.resize();
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.x = e.clientX;
      this.y = e.clientY;
      this.el.style.opacity = '1';
    }, { passive: true });
    window.addEventListener('pointerdown', () => this.el.classList.add('down'));
    window.addEventListener('pointerup', () => this.el.classList.remove('down'));
    document.addEventListener('mouseleave', () => { this.el.style.opacity = '0'; this.points.length = 0; });

    document.addEventListener('pointerover', (e) => {
      const t = e.target.closest?.('a, button, [data-cursor], [role="radio"], label');
      if (t === this.hoverEl) return;
      this.hoverEl = t;
      this.refresh();
      if (t) this.audio?.tick();
    });
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
  }

  setHover3D(label) {
    if (!this.enabled || label === this.lock3d) return;
    this.lock3d = label;
    this.refresh();
  }

  refresh() {
    const el = this.hoverEl;
    const label = el ? (el.dataset.cursor || '') : this.lock3d;
    const on = !!el || !!this.lock3d;
    this.el.classList.toggle('lock', on);
    this.labelEl.textContent = on ? (label || '') : '';
  }

  update(now) {
    if (!this.enabled) return;
    this.el.style.transform = `translate3d(${this.x}px, ${this.y}px, 0)`;
    const pts = this.points;
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last.x - this.x) + Math.abs(last.y - this.y) > 1.5) pts.push({ x: this.x, y: this.y, t: now });
    while (pts.length && now - pts[0].t > 280) pts.shift();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (pts.length < 2) return;
    const d = this.dpr;
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = i / pts.length;
      ctx.strokeStyle = `rgba(${accent.rgb.join(',')},${(a * 0.8).toFixed(3)})`;
      ctx.lineWidth = (0.6 + a * 1.6) * d;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x * d, pts[i - 1].y * d);
      ctx.lineTo(pts[i].x * d, pts[i].y * d);
      ctx.stroke();
    }
  }
}

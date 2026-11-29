import { drumsHTML, setDrums } from './content.js';
import { scramble } from './scramble.js';

const CHECKS = [
  ['Wings', 'Folded'],
  ['Control surfaces', 'Free and correct'],
  ['Fuel', 'Not required'],
  ['Weather', 'Clear night · aurora likely'],
  ['ATC', 'Cleared for takeoff'],
];

// Pre-flight check: real loading progress drives an altimeter counter, a checklist and a takeoff line.
export class Loader {
  constructor({ reduced }) {
    this.reduced = reduced;
    this.el = document.getElementById('loader');
    this.counter = document.getElementById('ld-counter');
    this.list = document.getElementById('ld-checks');
    this.path = document.getElementById('ld-path');
    this.status = document.getElementById('ld-status');
    this.svg = this.path.ownerSVGElement;
    this.counter.innerHTML = drumsHTML(3);
    this.items = CHECKS.map(([k, v]) => {
      const li = document.createElement('li');
      const ks = document.createElement('span');
      ks.className = 'k';
      ks.textContent = k;
      const dots = document.createElement('span');
      dots.className = 'dots';
      const vs = document.createElement('span');
      vs.className = 'v';
      vs.textContent = '';
      li.append(ks, dots, vs);
      this.list.appendChild(li);
      return { li, vs, value: v };
    });
    this.tasks = new Map();
    this.shown = 0;
    this.revealed = 0;
    this.start = performance.now();
    this.minTime = reduced ? 250 : 2100;
    this.readyResolve = null;
    this.readyPromise = new Promise((r) => { this.readyResolve = r; });
    this.layoutPath();
    this.onResize = () => this.layoutPath();
    window.addEventListener('resize', this.onResize);
    this.running = true;
    const loop = (now) => {
      if (!this.running) return;
      this.tick(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  layoutPath() {
    const r = this.svg.getBoundingClientRect();
    const W = Math.max(1, r.width);
    const H = Math.max(1, r.height);
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const d = `M0 ${H * 0.82} C ${W * 0.26} ${H * 0.82}, ${W * 0.42} ${H * 0.8}, ${W * 0.56} ${H * 0.64} S ${W * 0.86} ${H * 0.18}, ${W} ${H * 0.06}`;
    for (const p of this.svg.querySelectorAll('path')) p.setAttribute('d', d);
    this.len = this.path.getTotalLength();
    this.path.style.strokeDasharray = `${this.len}`;
    this.path.style.strokeDashoffset = `${this.len * (1 - this.shown)}`;
  }

  track(name, promise, weight = 1) {
    this.tasks.set(name, { w: weight, p: 0 });
    return promise.then(
      (v) => { this.set(name, 1); return v; },
      (e) => { this.set(name, 1); throw e; },
    );
  }

  set(name, p) {
    const t = this.tasks.get(name);
    if (t) t.p = Math.max(t.p, Math.min(1, p));
  }

  get target() {
    let w = 0;
    let s = 0;
    for (const t of this.tasks.values()) { w += t.w; s += t.w * t.p; }
    return w ? s / w : 1;
  }

  tick(now) {
    const elapsed = now - this.start;
    const dt = Math.min(0.25, ((now - (this.lastTick || now)) / 1000) || 0.016);
    this.lastTick = now;
    const goal = Math.min(this.target, Math.min(1, elapsed / this.minTime));
    // Time-based easing, so a throttled tab still finishes on time.
    this.shown += (goal - this.shown) * (this.reduced ? 1 : 1 - Math.exp(-7 * dt));
    if (goal >= 1 && this.shown > 0.99) this.shown = 1;
    setDrums(this.counter, Math.floor(this.shown * 100));
    this.path.style.strokeDashoffset = `${this.len * (1 - this.shown)}`;
    while (this.revealed < this.items.length && this.shown >= (this.revealed + 1) / (this.items.length + 0.6)) {
      const it = this.items[this.revealed];
      it.li.classList.add('on');
      scramble(it.vs, it.value.toUpperCase(), { duration: 520 });
      this.revealed += 1;
    }
    if (this.shown >= 1 && this.readyResolve) {
      const r = this.readyResolve;
      this.readyResolve = null;
      r();
    }
  }

  ready() { return this.readyPromise; }

  // At 100 every check is ticked and the takeoff line reads out; the site then enters by itself.
  // Lines still decoding are left to finish.
  cleared() {
    for (const it of this.items) {
      if (it.li.classList.contains('on')) continue;
      it.li.classList.add('on');
      it.vs.textContent = it.value.toUpperCase();
    }
    this.status.textContent = 'Cleared for takeoff';
  }

  fail(message) {
    this.status.textContent = message;
  }

  exit() {
    this.running = false;
    window.removeEventListener('resize', this.onResize);
    document.getElementById('main')?.focus({ preventScroll: true });
    this.el.classList.add('out');
    this.el.setAttribute('aria-hidden', 'true');
    return new Promise((r) => setTimeout(() => {
      this.el.classList.add('gone');
      r();
    }, this.reduced ? 50 : 1250));
  }
}

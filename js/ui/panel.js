import { trapFocus } from './overlay.js';
import { save } from '../core/env.js';

const STAR = 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z';

// Pilot log: achievements, sound, quality, pitch direction and the controls.
export class Panel {
  constructor({ app, achievements, onSound, onQuality, onReset }) {
    this.app = app;
    this.ach = achievements;
    this.el = document.getElementById('panel');
    this.list = document.getElementById('achv-list');
    this.count = document.getElementById('panel-count');
    this.soundBtn = document.getElementById('set-sound');
    this.invertBtn = document.getElementById('set-invert');
    this.qGroup = document.getElementById('set-quality');

    document.getElementById('btn-log').addEventListener('click', () => this.open());
    this.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) this.close(); });
    this.el.addEventListener('keydown', (e) => trapFocus(this.el, e));
    this.soundBtn.addEventListener('click', () => onSound(!app.soundOn));
    this.invertBtn.addEventListener('click', () => {
      app.invertPitch = !app.invertPitch;
      save('invert', app.invertPitch);
      this.sync();
    });
    this.qGroup.addEventListener('click', (e) => {
      const b = e.target.closest('[data-q]');
      if (!b) return;
      onQuality(b.dataset.q);
      this.sync();
    });
    document.getElementById('set-reset').addEventListener('click', () => {
      achievements.reset();
      save('opened', []);
      onReset?.();
      this.render();
    });
    achievements.onChange(() => { if (!this.el.hidden) this.render(); });
  }

  get isOpen() { return !this.el.hidden; }

  render() {
    this.list.textContent = '';
    for (const a of this.ach.list) {
      const li = document.createElement('li');
      const got = this.ach.has(a.id);
      li.className = got ? 'got' : '';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', STAR);
      svg.appendChild(path);
      const strong = document.createElement('strong');
      strong.textContent = got ? a.title : `${a.title}`;
      const span = document.createElement('span');
      span.textContent = got ? a.text : `Locked · ${a.text}`;
      li.append(svg, strong, span);
      this.list.appendChild(li);
    }
    this.count.textContent = `${this.ach.got.size}/${this.ach.list.length}`;
    this.sync();
  }

  sync() {
    this.soundBtn.setAttribute('aria-pressed', String(!!this.app.soundOn));
    this.soundBtn.textContent = this.app.soundOn ? 'On' : 'Off';
    this.invertBtn.setAttribute('aria-pressed', String(!!this.app.invertPitch));
    this.invertBtn.textContent = this.app.invertPitch ? 'Up = dive' : 'Up = climb';
    for (const b of this.qGroup.querySelectorAll('[data-q]')) b.setAttribute('aria-checked', String(b.dataset.q === this.app.quality));
  }

  open() {
    this.lastFocus = document.activeElement;
    this.render();
    this.el.hidden = false;
    this.app.panelOpen = true;
    this.app.paused = true;
    document.documentElement.classList.add('lock');
    this.app.lenis?.stop();
    this.el.querySelector('.ov-close').focus({ preventScroll: true });
  }

  close() {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.app.panelOpen = false;
    this.app.paused = false;
    if (this.app.mode !== 'flight') {
      document.documentElement.classList.remove('lock');
      this.app.lenis?.start();
    }
    const back = this.lastFocus;
    if (back?.isConnected && back.offsetParent !== null) back.focus({ preventScroll: true });
    else document.getElementById('main')?.focus({ preventScroll: true });
  }
}

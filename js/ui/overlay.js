import { esc, pad, safeUrl } from './content.js';
import { posterCanvas } from './poster.js';
import { scramble } from './scramble.js';
import { load, save } from '../core/env.js';

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function trapFocus(container, e) {
  if (e.key !== 'Tab') return;
  const items = Array.from(container.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

// The flight card: a project's detail view with its own URL (#/work/<slug>).
export class Overlay {
  constructor({ config, app }) {
    this.app = app;
    this.projects = config.projects;
    this.el = document.getElementById('overlay');
    this.body = document.getElementById('ov-body');
    this.index = -1;
    this.pushed = false;
    this.opened = new Set(load('opened', []));
    this.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) this.close();
      const nav = e.target.closest('[data-nav]');
      if (nav) this.step(Number(nav.dataset.nav));
    });
    this.el.addEventListener('keydown', (e) => trapFocus(this.el, e));
    window.addEventListener('popstate', () => this.sync());
    window.addEventListener('hashchange', () => this.sync());
  }

  get isOpen() { return !this.el.hidden; }

  step(d) {
    const n = this.projects.length;
    const i = (this.index + d + n) % n;
    this.open(this.projects[i].slug, { replace: true });
    // render() replaced the button that had focus; put focus back on the same control.
    this.body.querySelector(`[data-nav="${d}"]`)?.focus({ preventScroll: true });
  }

  render(i) {
    const p = this.projects[i];
    const n = this.projects.length;
    this.body.innerHTML = `
      <div class="ov-inner">
        <p class="ov-k"><span data-scr>/// WPT ${pad(i + 1)} of ${pad(n)} · Flight card</span></p>
        <h2 id="ov-title">${esc(p.name)}</h2>
        <p class="pitch">${esc(p.pitch)}</p>
        <div class="ov-shot" data-shot></div>
        <div class="ov-grid">
          <div>
            <h3 class="ov-h"><span data-scr>/// Summary</span></h3>
            ${p.summary.map((s) => `<p>${esc(s)}</p>`).join('')}
          </div>
          <div>
            <h3 class="ov-h"><span data-scr>/// Numbers</span></h3>
            <ul class="ov-list">${p.numbers.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            <h3 class="ov-h"><span data-scr>/// Built with</span></h3>
            <ul class="ov-list">${p.stack.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            <h3 class="ov-h"><span data-scr>/// Status</span></h3>
            <p>${esc(p.status)} · ${esc(p.year)}</p>
            ${(p.links || []).map((l) => `<p><a class="btn-line mono" href="${safeUrl(l.href)}" target="_blank" rel="noopener" data-cursor="Visit">${esc(l.label)} ↗</a></p>`).join('')}
          </div>
        </div>
        <nav class="ov-nav" aria-label="Other projects">
          <button type="button" data-nav="-1" data-cursor="Prev"><span>←</span> ${esc(this.projects[(i - 1 + n) % n].name)}</button>
          <button type="button" data-nav="1" data-cursor="Next">${esc(this.projects[(i + 1) % n].name)} <span>→</span></button>
        </nav>
      </div>`;
    const shot = this.body.querySelector('[data-shot]');
    const showPoster = () => {
      shot.textContent = '';
      const c = posterCanvas(p, 1200, 750);
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', `${p.name}: ${p.pitch}`);
      shot.appendChild(c);
    };
    if (p.image) {
      const img = new Image();
      img.alt = `Screenshot of ${p.name}`;
      img.decoding = 'async';
      img.addEventListener('error', showPoster, { once: true });
      img.src = p.image;
      shot.appendChild(img);
    } else {
      showPoster();
    }
    this.body.querySelectorAll('[data-scr]').forEach((el, k) => scramble(el, el.textContent, { duration: 650, delay: 120 + k * 90 }));
    this.body.scrollTop = 0;
  }

  open(slug, { fromRoute = false, replace = false } = {}) {
    const i = this.projects.findIndex((p) => p.slug === slug);
    if (i < 0) return;
    const wasOpen = this.isOpen;
    if (!wasOpen) this.lastFocus = document.activeElement;
    this.index = i;
    this.render(i);
    this.el.hidden = false;
    document.documentElement.classList.add('lock');
    this.app.lenis?.stop();
    this.app.paused = true;
    const hash = `#/work/${slug}`;
    if (!fromRoute && location.hash !== hash) {
      if (wasOpen || replace) history.replaceState({ ov: slug }, '', hash);
      else { history.pushState({ ov: slug }, '', hash); this.pushed = true; }
    }
    if (!wasOpen) this.el.querySelector('.ov-close').focus({ preventScroll: true });
    this.app.audio?.blip(520);
    this.opened.add(slug);
    save('opened', [...this.opened]);
    if (this.projects.every((p) => this.opened.has(p.slug))) this.app.achievements?.unlock('explorer');
  }

  close({ fromRoute = false } = {}) {
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.body.textContent = '';
    if (!this.app.panelOpen && this.app.mode !== 'flight') document.documentElement.classList.remove('lock');
    if (this.app.mode !== 'flight') this.app.lenis?.start();
    this.app.paused = false;
    if (!fromRoute) {
      if (this.pushed) history.back();
      else if (location.hash.startsWith('#/work/')) history.replaceState(null, '', location.pathname + location.search);
    }
    this.pushed = false;
    const back = this.lastFocus;
    if (back?.isConnected && back.offsetParent !== null) back.focus({ preventScroll: true });
    else document.getElementById('main')?.focus({ preventScroll: true });
    this.app.audio?.blip(380);
  }

  sync() {
    const m = location.hash.match(/^#\/work\/([\w-]+)/);
    if (m) {
      if (!this.isOpen || this.projects[this.index]?.slug !== m[1]) this.open(m[1], { fromRoute: true });
    } else if (this.isOpen) {
      this.close({ fromRoute: true });
    }
  }
}

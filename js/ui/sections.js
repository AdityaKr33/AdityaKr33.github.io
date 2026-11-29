import { clamp, piecewise } from '../core/math.js';
import { setDrums } from './content.js';

// Route parameter at the start of each part of the story (the work section spans the waypoints).
const SWELL_STEPS = 6;

export const U = { about: 0.035, work: 0.3, workEnd: 0.72, log: 0.74, contact: 0.86 };

// Scroll-driven behaviour of the page: which project is up, which words are lit, the counters,
// the hero letters that swell near the cursor, and the scroll → route mapping for the 3D world.
export class Sections {
  constructor({ dom, app }) {
    this.dom = dom;
    this.app = app;
    this.active = -1;
    this.lit = -1;
    this.countersDone = false;
    this.section = 0;
    this.mouse = { x: -9999, y: -9999 };
    window.addEventListener('pointermove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; }, { passive: true });
    this.layout();

    dom.wptBtns.forEach((b) => b.addEventListener('click', () => this.goToProject(Number(b.dataset.i))));
  }

  layout() {
    const vh = window.innerHeight;
    const [hero, about, work, log, contact] = this.dom.sections;
    const r = (el) => ({ top: el.offsetTop, h: el.offsetHeight });
    this.vh = vh;
    this.s = { hero: r(hero), about: r(about), work: r(work), log: r(log), contact: r(contact) };
    this.maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const w = this.s.work;
    this.workEnd = w.top + Math.max(1, w.h - vh);
    this.anchors = [
      [0, 0],
      [this.s.about.top, U.about],
      [w.top, U.work],
      [this.workEnd, U.workEnd],
      [this.s.log.top, U.log],
      [this.s.contact.top, U.contact],
      [this.maxScroll, 1],
    ];
    // Letter centres for the hero swell, and each line's resting weight (bold first name, light surname).
    this.chars = this.dom.heroChars.map((el) => {
      const b = el.getBoundingClientRect();
      return { el, x: b.left + b.width / 2, y: b.top + b.height / 2 + window.scrollY, level: -1, base: el.closest('.em') ? 280 : 700 };
    });
  }

  uAt(y) { return clamp(piecewise(this.anchors, y)); }

  // The pull is rounded to a few steps, so the browser only ever draws a handful of the font's
  // weight-and-width variations (each new one costs a little the first time it is painted).
  setSwell(c, level) {
    if (level === c.level) return;
    c.level = level;
    const k = level / (SWELL_STEPS - 1);
    c.el.style.setProperty('--w', String(Math.round(c.base + k * 180)));
    c.el.style.setProperty('--x', String(Math.round(114 + k * 11)));
    c.el.style.setProperty('--y', `${(-k * 6).toFixed(1)}px`);
  }

  // Behind the loader: paint the name once at every swell step, then put it back to rest. The
  // letters wait invisible for their intro, and invisible text is never drawn, so they show for
  // these few frames (under the loader) with transitions off, then go back to waiting.
  async primeSwell(nextFrame) {
    const els = this.chars.map((c) => c.el);
    if (!els.length) return;
    for (const el of els) {
      el.style.transition = 'none';
      el.classList.remove('intro');
    }
    for (let level = SWELL_STEPS - 1; level >= 0; level--) {
      for (const c of this.chars) this.setSwell(c, level);
      await nextFrame();
    }
    for (const el of els) el.classList.add('intro');
    void els[0].offsetWidth;
    for (const el of els) el.style.transition = '';
  }

  // After the loader's warm-up pass: the counters roll again when the visitor gets there.
  resetAfterWarm() {
    this.countersDone = false;
    for (const el of this.dom.stats) setDrums(el, 0);
    this.update(0);
  }

  goToProject(i) {
    const n = this.dom.projEls.length;
    const y = this.s.work.top + ((i + 0.5) / n) * (this.workEnd - this.s.work.top);
    this.app.scrollTo(y);
  }

  update(y) {
    const { vh, s, dom } = this;

    // The hero lifts and fades as you start to climb, so it hands over to the scene cleanly.
    const heroOut = clamp(y / (vh * 0.62));
    if (heroOut !== this.heroOut) {
      this.heroOut = heroOut;
      if (!this.heroInner) this.heroInner = document.querySelector('.hero-inner');
      this.heroInner.style.opacity = String(1 - heroOut);
      this.heroInner.style.transform = this.app.reduced ? '' : `translateY(${(-heroOut * vh * 0.18).toFixed(1)}px)`;
    }

    // Statement words light up as you climb through the about section.
    const aLocal = clamp((y - s.about.top) / Math.max(1, s.about.h - vh));
    const lit = Math.floor(clamp(aLocal / 0.7) * dom.words.length + (aLocal > 0 ? 0.5 : 0));
    if (lit !== this.lit) {
      this.lit = lit;
      dom.words.forEach((w, i) => w.classList.toggle('on', i < lit));
    }

    // The project in the card follows the waypoint the plane is passing.
    const n = dom.projEls.length;
    const wLocal = (y - s.work.top) / Math.max(1, this.workEnd - s.work.top);
    const active = wLocal < 0 ? 0 : Math.min(n - 1, Math.floor(clamp(wLocal) * n * 0.9999));
    if (active !== this.active) {
      if (this.active >= 0) this.app.audio?.tick();
      this.active = active;
      const focusInCards = dom.projEls.some((el) => el.contains(document.activeElement));
      dom.projEls.forEach((el, i) => {
        const on = i === active;
        el.classList.toggle('on', on);
        el.setAttribute('aria-hidden', on ? 'false' : 'true');
        el.inert = !on;
      });
      if (focusInCards) dom.projEls[active].querySelector('button, a')?.focus({ preventScroll: true });
    }
    dom.wptBtns.forEach((b, i) => {
      b.classList.toggle('on', i === active);
      b.classList.toggle('past', i < active);
    });
    dom.wptFill.style.width = `calc(${(clamp(wLocal) * 100).toFixed(2)}% - 12px)`;

    // Counters roll when the flight log comes into view.
    if (!this.countersDone && y > s.log.top - vh * 0.35) {
      this.countersDone = true;
      dom.stats.forEach((el, i) => {
        const v = Number(el.dataset.value) || 0;
        if (this.app.reduced) { setDrums(el, v); return; }
        setTimeout(() => setDrums(el, v), 150 + i * 160);
      });
    }

    // Which part of the story we are in (for the music).
    const mid = y + vh * 0.5;
    let sec = 0;
    if (mid >= s.contact.top) sec = 4;
    else if (mid >= s.log.top) sec = 3;
    else if (mid >= s.work.top) sec = 2;
    else if (mid >= s.about.top) sec = 1;
    if (sec !== this.section) {
      this.section = sec;
      this.app.audio?.setSection(sec);
    }

    // Hero letters grow heavier and wider toward the cursor (Hubot Sans has weight and width axes).
    if (y < vh && !this.app.reduced && !this.app.touch && this.app.heroReady) {
      for (const c of this.chars) {
        const dx = c.x - this.mouse.x;
        const dy = c.y - y - this.mouse.y;
        const f = Math.exp(-(dx * dx + dy * dy) / (2 * 140 * 140));
        this.setSwell(c, Math.round(f * (SWELL_STEPS - 1)));
      }
    }
  }
}

import { config } from './config.js';
import { reducedQuery, isTouch, load, save, $ } from './core/env.js';
import { clamp, piecewise } from './core/math.js';
import { altitudeMeters } from './core/altitude.js';
import { AudioEngine } from './core/audio.js';
import { renderContent } from './ui/content.js';
import { setScrambleReduced, scramble } from './ui/scramble.js';
import { Loader } from './ui/loader.js';
import { Cursor } from './ui/cursor.js';
import { Hud } from './ui/hud.js';
import { Sections } from './ui/sections.js';
import { Overlay } from './ui/overlay.js';
import { Panel } from './ui/panel.js';
import { Achievements } from './ui/achievements.js';
import { toast } from './ui/toasts.js';
import { setAltitudeAccent } from './ui/accent.js';

const html = document.documentElement;
const reduced = reducedQuery.matches;
setScrambleReduced(reduced);
if (isTouch) html.classList.add('touch');
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

const params = new URLSearchParams(location.search);
const app = {
  config,
  reduced,
  // ?still snaps the camera to the scroll position with no easing (for screenshots and testing).
  still: params.has('still'),
  touch: isTouch,
  mode: 'story',
  paused: false,
  gold: false,
  heroReady: false,
  panelOpen: false,
  soundOn: false,
  quality: load('quality', 'auto'),
  invertPitch: load('invert', false),
  audio: new AudioEngine(),
  world: null,
  lenis: null,
};

const dom = renderContent(config);
const achievements = new Achievements(config.achievements, { audio: app.audio });
app.achievements = achievements;
const hud = new Hud(config);
const cursor = new Cursor({ enabled: !isTouch && !reduced, audio: app.audio });
const sections = new Sections({ dom, app });
const overlay = new Overlay({ config, app });
const panel = new Panel({ app, achievements, onSound: setSound, onQuality: setQuality, onReset: () => overlay.opened.clear() });
app.openProject = (slug) => overlay.open(slug);

app.scrollTo = (y, { duration = 1.6 } = {}) => {
  if (app.lenis) app.lenis.scrollTo(y, { duration, easing: (t) => 1 - Math.pow(1 - t, 4) });
  else window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
};

async function setSound(on) {
  save('sound', on);
  if (on) app.soundOn = await app.audio.enable();
  else { app.audio.disable(); app.soundOn = false; }
  $('#btn-sound').setAttribute('aria-pressed', String(app.soundOn));
  $('#sound-state').textContent = app.soundOn ? 'On' : 'Off';
  panel.sync();
}

// Browsers let a page make sound only after a click, tap or key press. Unless the visitor switched the
// score off on an earlier visit, it starts at their first one, or at once if they already clicked while
// the loader ran. The Sound switch decides from then on, and the choice is remembered.
function armScore() {
  if (!load('sound', true)) return;
  if (navigator.userActivation?.hasBeenActive) { setSound(true); return; }
  const kinds = ['pointerup', 'click', 'keydown'];
  const start = (e) => {
    if (!e.isTrusted) return;
    if (e.type === 'keydown' && (e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey)) return;
    for (const k of kinds) window.removeEventListener(k, start, true);
    // A first press on a Sound switch is left to the switch, so the two never cancel out.
    if (!app.soundOn && !e.target.closest?.('#btn-sound, #set-sound')) setSound(true);
  };
  for (const k of kinds) window.addEventListener(k, start, true);
}

function setQuality(q) {
  app.quality = q;
  save('quality', q);
  app.world?.setQuality(q);
}

// ---------- Loading ----------
function fontsReady() {
  if (!document.fonts) return Promise.resolve();
  return Promise.race([
    Promise.all([
      document.fonts.load('700 100px "Hubot Sans"'),
      document.fonts.load('300 100px "Hubot Sans"'),
      document.fonts.load('400 12px "B612 Mono"'),
      document.fonts.load('700 12px "B612 Mono"'),
      document.fonts.load('400 16px "IBM Plex Sans"'),
    ]).then(() => document.fonts.ready),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}

const loader = new Loader({ reduced });
const fonts = loader.track('fonts', fontsReady().catch(() => {}), 1);
const lenisReady = reduced
  ? Promise.resolve(null)
  : loader.track('scroll', import('lenis').then((m) => m.default).catch(() => null), 0.3);
const worldReady = loader.track('world', (async () => {
  try {
    await fonts;
    performance.mark('main:fonts');
    const mod = await import('./gl/world.js');
    performance.mark('main:imported');
    return await mod.createWorld({ canvas: $('#gl'), config, app, onProgress: (p) => loader.set('world', p) });
  } catch (err) {
    console.warn('[flight log] 3D is unavailable here, so the flat version of the site is showing.', err);
    html.classList.add('no-gl');
    return null;
  }
})(), 5);

// ---------- Frame loop ----------
const mouse = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
}, { passive: true });

const FALLBACK_Y = [[0, 2.1], [0.035, 2.4], [0.3, 226], [0.72, 240], [0.86, 700], [1, 860]];
function fallbackTelemetry(y) {
  const u = sections.uAt(y);
  const h = piecewise(FALLBACK_Y, u);
  return { u, altM: altitudeMeters(h), alt01: clamp(h / 880), speedKt: u < 0.035 ? 0 : 150 + u * 330, heading: 352 };
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(0.05, raw);
  const t = now / 1000;
  app.lenis?.raf(now);
  const y = window.scrollY;
  const world = app.world;
  if (world) {
    if (app.mode === 'story') {
      world.story.setTarget(sections.uAt(y));
      world.story.setMouse(mouse.x, mouse.y);
    }
    world.update(dt, t, raw);
  }
  const tel = world ? world.telemetry : fallbackTelemetry(y);
  setAltitudeAccent(tel.alt01, now);
  if (app.mode === 'story') sections.update(y);
  updatePick(now);
  hud.update(dt, t, tel, y);
  cursor.update(now);
  app.audio.update(clamp(tel.speedKt / 600), tel.alt01);
}
requestAnimationFrame(frame);

// ---------- Boot ----------
(async function boot() {
  const [world, Lenis] = await Promise.all([worldReady, lenisReady]);
  app.world = world;
  if (!world) for (const b of document.querySelectorAll('#btn-fly, [data-action="fly"]')) b.hidden = true;
  sections.layout();
  await loader.ready();
  loader.cleared();
  await warmPages();
  // The site enters by itself at 100, after a beat to read the takeoff line. ?skip enters at once and
  // leaves the sound off (handy for testing and screenshots).
  const skip = params.has('skip');
  if (!skip && !reduced) await new Promise((r) => setTimeout(r, 350));
  if (Lenis) {
    try {
      app.lenis = new Lenis({ duration: 1.15, smoothWheel: true, wheelMultiplier: 0.9, touchMultiplier: 1.1 });
    } catch (e) {
      console.warn('[flight log] smooth scroll unavailable', e);
    }
  }
  html.classList.remove('is-loading');
  loader.exit();
  startHero();
  if (!skip) armScore();
  const target = location.hash && /^#[a-z]+$/.test(location.hash) ? document.querySelector(location.hash) : null;
  if (target) setTimeout(() => app.scrollTo(target.offsetTop + 1, { duration: 2.4 }), 900);
  overlay.sync();
})();

// Paint every section once behind the loader. The first paint of a section's type and cards can take
// a couple of hundred milliseconds (new sizes and weights of the variable display font, card shadows),
// and that belongs here, not in the middle of the visitor's first scroll.
async function warmPages() {
  if (reduced) return;
  const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const at = (id, f) => { const el = document.getElementById(id); return el ? el.offsetTop + Math.max(0, el.offsetHeight - innerHeight) * f : 0; };
  // The climb, each project card in turn, the record and the contact card.
  const stops = [at('about', 0.4), ...config.projects.map((_, i) => at('work', (i + 0.5) / config.projects.length)), at('log', 0.5), at('contact', 0.9)];
  for (const y of stops) {
    window.scrollTo(0, y);
    sections.update(window.scrollY);
    await twoFrames();
  }
  window.scrollTo(0, 0);
  sections.resetAfterWarm();
  await sections.primeSwell(twoFrames);
  const story = app.world?.story;
  if (story) {
    story.u = story.uTarget = 0;
    story.uVel = 0;
    story.snap();
  }
  await twoFrames();
}

function startHero() {
  app.world?.story.intro();
  const h1 = document.querySelector('.hero-name');
  dom.heroChars.forEach((c, i) => setTimeout(() => c.classList.remove('intro'), reduced ? 0 : 420 + i * 48));
  scramble(dom.heroKicker, dom.heroKicker.textContent, { duration: 1000, delay: 250 });
  setTimeout(() => {
    h1.classList.add('ready');
    app.heroReady = true;
    sections.layout();
  }, reduced ? 50 : 420 + dom.heroChars.length * 48 + 1000);
}

// ---------- Free flight ----------
function enterFlight() {
  if (!app.world || app.mode === 'flight') return;
  if (overlay.isOpen) overlay.close();
  if (panel.isOpen) panel.close();
  app.savedScroll = window.scrollY;
  app.mode = 'flight';
  app.lenis?.stop();
  html.classList.add('mode-flight', 'lock');
  for (const el of document.querySelectorAll('.hud-top, .hud-bottom, main')) el.inert = true;
  cursor.setHover3D(null);
  app.world.enterFlight();
  app.audio.setMode('flight');
  achievements.unlock('freeflight');
  app.audio.whoosh(1);
  $('#btn-land').focus({ preventScroll: true });
}

function exitFlight() {
  if (app.mode !== 'flight') return;
  app.world.exitFlight();
  app.audio.setMode('story');
  app.mode = 'story';
  html.classList.remove('mode-flight', 'lock');
  for (const el of document.querySelectorAll('.hud-top, .hud-bottom, main')) el.inert = false;
  app.lenis?.start();
  if (app.lenis) app.lenis.scrollTo(app.savedScroll || 0, { immediate: true, force: true });
  else window.scrollTo(0, app.savedScroll || 0);
  app.audio.whoosh(0.8);
  $('#btn-fly').focus({ preventScroll: true });
}

$('#btn-fly').addEventListener('click', enterFlight);
$('#btn-land').addEventListener('click', exitFlight);
$('#btn-sound').addEventListener('click', () => setSound(!app.soundOn));

// ---------- Clicks ----------
for (const a of document.querySelectorAll('.pill-link')) hoverScramble(a, a);
hoverScramble($('#btn-fly'), $('#btn-fly span'));
function hoverScramble(trigger, label) {
  const text = label.textContent.trim();
  if (!trigger.hasAttribute('aria-label')) trigger.setAttribute('aria-label', text);
  trigger.addEventListener('mouseenter', () => scramble(label, text, { duration: 380 }));
}

let hoverSlug = null;
document.addEventListener('click', (e) => {
  const open = e.target.closest('[data-open]');
  if (open) { overlay.open(open.dataset.open); return; }
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    const text = copy.dataset.copy;
    (navigator.clipboard?.writeText(text) ?? Promise.reject())
      .then(() => toast({ title: 'Email copied', sub: text, ms: 2600 }))
      .catch(() => toast({ title: text, sub: 'Copy it from here', ms: 4000 }));
    return;
  }
  const act = e.target.closest('[data-action]');
  if (act) {
    if (act.dataset.action === 'again') app.scrollTo(0, { duration: 3.4 });
    if (act.dataset.action === 'fly') enterFlight();
    return;
  }
  const a = e.target.closest('a[href^="#"]');
  if (a) {
    const href = a.getAttribute('href');
    if (href.startsWith('#/')) return;
    const el = href.length > 1 ? document.getElementById(href.slice(1)) : null;
    if (el) {
      e.preventDefault();
      app.scrollTo(href === '#top' ? 0 : el.offsetTop + 1);
      if (el.id === 'main' || el.tagName === 'SECTION') {
        el.setAttribute('tabindex', '-1');
        setTimeout(() => el.focus({ preventScroll: true }), 50);
      }
    }
    return;
  }
  // A click on empty sky over a waypoint panel opens that project.
  if (hoverSlug && app.mode === 'story' && !e.target.closest('a, button, .proj, .pass, .overlay, .panel, .hud-top, .hud-bottom')) {
    overlay.open(hoverSlug);
  }
});

// What the pointer is over in the 3D world, checked from its last position a few times a second
// (so a scroll, or the camera easing, never leaves an outdated hit behind) and cleared under a dialog.
const pointer = { x: 0, y: 0, mouse: false };
window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.mouse = e.pointerType === 'mouse';
}, { passive: true });
let pickAt = 0;
function updatePick(now) {
  if (now - pickAt < 80) return;
  pickAt = now;
  let slug = null;
  if (app.world && app.mode === 'story' && pointer.mouse && !overlay.isOpen && !panel.isOpen) {
    const under = document.elementFromPoint(pointer.x, pointer.y);
    const over = under?.closest?.('a, button, .proj, .pass, .licence, .hud-top, .hud-bottom');
    if (!over) slug = app.world.pick(pointer.x, pointer.y);
  }
  if (slug !== hoverSlug) {
    hoverSlug = slug;
    cursor.setHover3D(slug ? 'Open' : null);
  }
}

// ---------- Keys ----------
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
const recentKeys = [];
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (overlay.isOpen) overlay.close();
    else if (panel.isOpen) panel.close();
    else if (app.mode === 'flight') exitFlight();
  }
  // The last ten presses, compared as a whole: extra presses before the code don't break it.
  if (!e.repeat) {
    recentKeys.push(e.code);
    if (recentKeys.length > KONAMI.length) recentKeys.shift();
    if (recentKeys.join() === KONAMI.join()) {
      recentKeys.length = 0;
      achievements.unlock('konami');
      app.world?.setGold(!app.gold);
      toast({ title: app.gold ? 'Gold leaf' : 'Paper again', sub: 'The plane changed its finish', ms: 2800 });
    }
  }
});

// ---------- Window ----------
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    app.world?.resize();
    sections.layout();
  }, 120);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) app.audio.pause();
  else app.audio.resume();
});

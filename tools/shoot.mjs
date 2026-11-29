// Screenshots from headless Chrome or Edge, driven over the DevTools protocol. No dependencies (Node 22+).
//
//   node tools/shoot.mjs                         # the site at checkpoints → ./shots
//   node tools/shoot.mjs --at top,work:0.5       # pick checkpoints: section id, optional fraction through it
//   node tools/shoot.mjs --flight                # also enter free flight and fly for a moment
//   node tools/shoot.mjs --plain --url http://localhost:3000/ --out shot.jpg   # any page, one shot
//   --mobile (390×844 touch phone)  --reduced (prefers-reduced-motion)  --nogl (WebGL disabled)
//   --open <slug> (open a flight card)  --panel (open the pilot log)  --fps (measure frame rate)
//   --smooth [seconds] (scroll the whole page at a steady speed and report every frame over 25 ms)
//   --passes 2 (with --smooth: a cold pass, then a warm one, to tell first-time costs from steady ones)
//   --eval <file.js> (after loading, run the file's code in the page and print what it returns)
//
// Prints console errors and the WebGL renderer, and exits non-zero if the page threw.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, extname } from 'node:path';

const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  const next = argv[i + 1];
  args[argv[i].slice(2)] = next && !next.startsWith('--') ? (i++, next) : true;
}
const W = Number(args.w || (args.mobile ? 390 : 1280));
const H = Number(args.h || (args.mobile ? 844 : 650));
const wait = Number(args.wait || 1800);
const plain = !!args.plain;
const url = args.url || 'http://localhost:5190/?skip&still';
const out = resolve(args.out || (plain ? 'shot.jpg' : 'shots'));
const checkpoints = String(args.at || 'top,about:0.3,about:0.75,work:0.08,work:0.5,work:0.92,log:0.5,contact:0.75').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!CHROME) {
  console.error('Chrome or Edge not found. Set CHROME_PATH.');
  process.exit(2);
}

const profile = mkdtempSync(join(tmpdir(), 'shoot-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  `--window-size=${W},${H}`,
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-swiftshader',
  '--autoplay-policy=no-user-gesture-required',
  '--mute-audio',
  ...(args.nogl ? ['--disable-webgl', '--disable-3d-apis'] : []),
  'about:blank',
], { stdio: 'ignore' });

async function json(path) {
  for (let i = 0; i < 80; i++) {
    try { return await (await fetch(`http://127.0.0.1:${port}${path}`)).json(); } catch { await sleep(125); }
  }
  throw new Error('Chrome did not open its DevTools port');
}

const problems = [];
let ws;
try {
  const page = (await json('/json/list')).find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message)); else res(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      problems.push(`exception: ${d.exception?.description || d.text}`);
    } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      problems.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      problems.push(`log: ${msg.params.entry.text} ${msg.params.entry.url || ''}`.trim());
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const shoot = async (file) => {
    const fmt = extname(file).toLowerCase() === '.png' ? 'png' : 'jpeg';
    const shot = await send('Page.captureScreenshot', { format: fmt, quality: fmt === 'jpeg' ? 84 : undefined });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log(`saved ${file}`);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: args.mobile ? 2 : 1, mobile: !!args.mobile });
  if (args.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (args.reduced) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url });

  if (plain) {
    await sleep(Number(args.wait || 3500));
    await shoot(out);
  } else {
    let ready = false;
    for (let i = 0; i < 240 && !ready; i++) {
      ready = await run(`!!document.querySelector('#loader.gone')`).catch(() => false);
      if (!ready) await sleep(150);
    }
    if (!ready) problems.push('site never finished loading');
    const gpu = await run(`(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); const d = g && g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'no webgl2'; })()`);
    console.log(`renderer: ${gpu}${await run(`document.documentElement.classList.contains('no-gl') ? ' (flat fallback active)' : ''`)}`);
    await sleep(wait);
    const fps = async (label) => {
      const n = await run(`new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); })`);
      console.log(`fps (${label}): ${Math.round(n)}`);
    };
    if (args.fps) await fps('hero');
    let n = 0;
    for (const cp of checkpoints) {
      const y = await run(`(() => {
        const [name, f] = ${JSON.stringify(cp)}.split(':');
        if (name === 'y') return Number(f);
        const el = document.getElementById(name);
        if (!el) return 0;
        const range = Math.max(0, el.offsetHeight - innerHeight);
        return Math.round(el.offsetTop + (f ? Number(f) * range : 0));
      })()`);
      await run(`window.scrollTo(0, ${y}); window.dispatchEvent(new Event('scroll'));`);
      await sleep(wait);
      n += 1;
      await shoot(join(out, `${String(n).padStart(2, '0')}-${cp.replace(/[:.]/g, '_')}.jpg`));
      if (args.fps && cp.startsWith('work')) await fps(cp);
    }
    if (args.smooth) {
      // A steady scroll from top to bottom with every frame timed: hitches show up as long frames,
      // tagged with the section and scroll position where they happened.
      const secs = Number(args.smooth) > 1 ? Number(args.smooth) : 14;
      const passes = Math.max(1, Number(args.passes) || 1);
      for (let pass = 1; pass <= passes; pass++) {
        await run('window.scrollTo(0, 0)');
        await sleep(1500);
        const r = await run(`new Promise((done) => {
          const max = document.documentElement.scrollHeight - innerHeight;
          const T = ${secs * 1000};
          const where = (y) => { let id = ''; for (const s of document.querySelectorAll('main > section[id]')) if (s.offsetTop <= y + innerHeight / 2) id = s.id; return id; };
          let t0 = 0; let last = 0; const dts = []; const long = []; const loaf = [];
          // Long animation frames (Chrome 123+) say where a slow frame's time went.
          let obs = null;
          try {
            obs = new PerformanceObserver((list) => {
              for (const e of list.getEntries()) {
                if (e.duration < 100) continue;
                const top = [...(e.scripts || [])].sort((a, b) => b.duration - a.duration)[0];
                loaf.push(Math.round(scrollY) + ': ' + Math.round(e.duration) + 'ms (script ' + Math.round((e.scripts || []).reduce((t, x) => t + x.duration, 0)) + 'ms, style+layout ' + Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0) + 'ms' + (top ? ', top: ' + (top.sourceFunctionName || top.invoker || '?') + ' ' + String(top.sourceURL || '').split('/').pop() + ' ' + Math.round(top.duration) + 'ms' : '') + ')');
              }
            });
            obs.observe({ type: 'long-animation-frame', buffered: false });
          } catch {}
          const f = (now) => {
            if (!t0) { t0 = now; last = now; }
            const dt = now - last; last = now;
            if (dt > 0) { dts.push(dt); if (dt > 25) long.push(where(scrollY) + '@' + Math.round(scrollY) + ' ' + Math.round(dt) + 'ms'); }
            const k = Math.min(1, (now - t0) / T);
            window.scrollTo(0, k * max);
            if (k < 1) requestAnimationFrame(f); else setTimeout(() => { obs?.disconnect(); done({ dts, long, loaf }); }, 300);
          };
          requestAnimationFrame(f);
        })`);
        const d = r.dts.slice().sort((a, b) => a - b);
        const q = (p) => d[Math.min(d.length - 1, Math.floor(d.length * p))].toFixed(1);
        const label = passes > 1 ? ` pass ${pass}${pass === 1 ? ' (cold)' : ' (warm)'}` : '';
        console.log(`smooth scroll${label} (${secs} s): ${d.length} frames, ${(d.length / secs).toFixed(0)} fps, median ${q(0.5)} ms, p95 ${q(0.95)} ms, p99 ${q(0.99)} ms, worst ${d[d.length - 1].toFixed(1)} ms`);
        console.log(r.long.length ? `  frames over 25 ms (${r.long.length}): ${r.long.slice(0, 24).join(', ')}${r.long.length > 24 ? ', …' : ''}` : '  no frames over 25 ms');
        for (const l of r.loaf || []) console.log(`  long frame at ${l}`);
      }
    }
    if (args.eval) {
      const { readFileSync } = await import('node:fs');
      const code = readFileSync(resolve(String(args.eval)), 'utf8');
      const result = await run(`(async () => { ${code} })()`);
      console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    }
    if (args.open) {
      await run(`document.querySelector('[data-open="${String(args.open).replace(/"/g, '')}"]')?.click()`);
      await sleep(1600);
      n += 1;
      await shoot(join(out, `${String(n).padStart(2, '0')}-card-${args.open}.jpg`));
      await run(`document.querySelector('#overlay .ov-close')?.click()`);
      await sleep(600);
    }
    if (args.panel) {
      await run(`document.getElementById('btn-log').click()`);
      await sleep(900);
      n += 1;
      await shoot(join(out, `${String(n).padStart(2, '0')}-pilot-log.jpg`));
      await run(`document.querySelector('#panel .ov-close')?.click()`);
      await sleep(400);
    }
    if (args.flight) {
      await run(`document.getElementById('btn-fly').click()`);
      await sleep(1200);
      await run(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd' }))`);
      await sleep(1500);
      await run(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', key: 'd' }))`);
      await sleep(800);
      n += 1;
      await shoot(join(out, `${String(n).padStart(2, '0')}-free-flight.jpg`));
    }
  }
} catch (err) {
  problems.push(`harness: ${err.message}`);
} finally {
  try { ws?.close(); } catch { /* closing anyway */ }
  chrome.kill();
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold the folder */ }
}

const real = problems.filter((p) => !/404 \(Not Found\)/.test(p) || args.strict);
if (problems.length) console.log(`\n${problems.length} console message(s):\n- ${problems.join('\n- ')}`);
else console.log('\nNo console errors.');
process.exit(real.some((p) => p.startsWith('exception') || p.startsWith('harness') || p.includes('never finished')) ? 1 : 0);

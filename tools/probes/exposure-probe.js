const fl = window.__flightlog;
if (!fl || !fl.world) return { error: 'no window.__flightlog: open the page with ?debug' };
const { world } = fl;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));
const round = (v, k = 1000) => Math.round(v * k) / k;

async function ride(startY, press) {
  window.scrollTo(0, startY);
  window.dispatchEvent(new Event('scroll'));
  await wait(2500);
  press();
  let worstRatio = 0;
  let worstStep = 0;
  let worstExcess = 0;
  let prev = world.exposure;
  let prevTarget = world.light.exposureTarget;
  let still = 0;
  let lastY = scrollY;
  let n = 0;
  for (; n < 600 && still < 45; n++) {
    await frame();
    const e = world.exposure;
    const target = world.light.exposureTarget;
    worstRatio = Math.max(worstRatio, Math.abs(Math.log(e / target)));
    worstStep = Math.max(worstStep, Math.abs(Math.log(e / prev)));
    worstExcess = Math.max(worstExcess, Math.abs(Math.log(e / prev) - Math.log(target / prevTarget)));
    prev = e;
    prevTarget = target;
    still = Math.abs(scrollY - lastY) < 0.5 ? still + 1 : 0;
    lastY = scrollY;
  }
  return { worstRatio: round(Math.exp(worstRatio)), worstStep: round(Math.exp(worstStep)), worstExcess: round(Math.exp(worstExcess)), frames: n };
}

async function guard(fn) {
  try { return await fn(); } catch (e) { return { error: String(e?.message || e) }; }
}

const result = {};
result.contact = await guard(() => ride(0, () => document.querySelector('.pill-link[href="#contact"]').click()));
const end = document.documentElement.scrollHeight - innerHeight;
result.again = await guard(() => ride(end, () => document.querySelector('[data-action="again"]').click()));
window.scrollTo(0, 0);
return result;

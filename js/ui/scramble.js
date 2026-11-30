const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/\\<>_-';
const rnd = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];

let reduced = false;
export function setScrambleReduced(v) { reduced = v; }

export function scramble(el, text = el.dataset.text ?? el.textContent, { duration = 800, delay = 0, onTick } = {}) {
  if (!el) return Promise.resolve();
  if (el._scrRaf) cancelAnimationFrame(el._scrRaf);
  if (reduced) {
    el.textContent = text;
    return Promise.resolve();
  }
  const n = text.length;
  const start = performance.now() + delay;
  const settle = new Float32Array(n);
  for (let i = 0; i < n; i++) settle[i] = (i / Math.max(1, n)) * duration * 0.6 + Math.random() * duration * 0.4;
  let lastTick = 0;

  return new Promise((resolve) => {
    const frame = (now) => {
      const t = now - start;
      if (t < 0) {
        el._scrRaf = requestAnimationFrame(frame);
        return;
      }
      let out = '';
      let done = true;
      for (let i = 0; i < n; i++) {
        const ch = text[i];
        if (ch === ' ' || ch === '\n' || t >= settle[i]) out += ch;
        else {
          done = false;
          out += t > settle[i] - duration * 0.55 ? rnd() : ' ';
        }
      }
      el.textContent = out;
      if (onTick && now - lastTick > 70) { lastTick = now; onTick(); }
      if (done) {
        el.textContent = text;
        el._scrRaf = 0;
        resolve();
      } else {
        el._scrRaf = requestAnimationFrame(frame);
      }
    };
    el._scrRaf = requestAnimationFrame(frame);
  });
}

export function scrambleOnHover(el, getAudio) {
  const label = el.querySelector('[data-scr]') || el;
  const text = label.textContent;
  if (!el.hasAttribute('aria-label') && label === el) el.setAttribute('aria-label', text.trim());
  el.addEventListener('mouseenter', () => {
    scramble(label, text, { duration: 360 });
    getAudio?.()?.tick();
  });
}

const STAR = 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z';

export function toast({ title, sub = '', ms = 3800 }) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', STAR);
  svg.appendChild(path);
  const strong = document.createElement('strong');
  strong.textContent = title;
  const span = document.createElement('span');
  span.textContent = sub;
  el.append(svg, strong, span);
  box.appendChild(el);
  // Keep the stack short: two on a laptop, one on a phone.
  const max = window.innerWidth < 760 ? 1 : 2;
  const live = Array.from(box.children).filter((t) => !t.classList.contains('out'));
  for (const old of live.slice(0, Math.max(0, live.length - max))) {
    old.classList.add('out');
    setTimeout(() => old.remove(), 520);
  }
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 520);
  }, ms);
}

// Builds every section from config.js. All text is escaped before it touches the DOM.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const rich = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
export const pad = (n, w = 2) => String(n).padStart(w, '0');
// Only web and mail links may reach an href; anything else (javascript:, data:) becomes "#".
export const safeUrl = (u) => (/^(https?:\/\/|mailto:)/i.test(String(u || '').trim()) ? esc(String(u).trim()) : '#');

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function words(statement) {
  const parts = [];
  const re = /\*([^*]+)\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(statement))) {
    if (m.index > last) parts.push({ t: statement.slice(last, m.index), em: false });
    parts.push({ t: m[1], em: true });
    last = re.lastIndex;
  }
  if (last < statement.length) parts.push({ t: statement.slice(last), em: false });
  let html = '';
  for (const p of parts) {
    for (const tok of p.t.split(/(\s+)/)) {
      if (!tok) continue;
      if (/^\s+$/.test(tok)) { html += ' '; continue; }
      html += `<span class="w">${p.em ? `<em>${esc(tok)}</em>` : esc(tok)}</span>`;
    }
  }
  return html;
}

// Each letter knows its index, so the iridescent surname can give every letter its own slice of the gradient.
const chars = (s) => {
  const list = [...s];
  return list.map((c, i) => `<span class="ch intro" style="--i:${i};--n:${list.length}">${esc(c)}</span>`).join('');
};

export function drumsHTML(digits) {
  const strip = Array.from({ length: 10 }, (_, d) => `<span>${d}</span>`).join('');
  return Array.from({ length: digits }, () => `<span class="drum"><span class="strip">${strip}</span></span>`).join('');
}

// Turn the drums of an element to show `value` (padded to its drum count).
export function setDrums(el, value) {
  const drums = el.querySelectorAll('.drum .strip');
  const s = String(Math.max(0, Math.round(value))).padStart(drums.length, '0').slice(-drums.length);
  drums.forEach((strip, i) => { strip.style.transform = `translateY(${-Number(s[i])}em)`; });
}

function barcode(seed) {
  let h = hash(seed);
  let html = '';
  for (let i = 0; i < 44; i++) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    html += `<i style="width:${1 + ((h >>> 16) % 4)}px"></i>`;
  }
  return html;
}

export function renderContent(config) {
  const { person, about, work, projects, log, contact } = config;
  const n = projects.length;

  document.getElementById('brand-mark').textContent = person.initials;
  document.title = `${person.name} · Flight Log`;

  // Hero
  const hero = document.getElementById('top');
  hero.innerHTML = `
    <div class="hero-inner">
      <p class="kicker"><span data-hero-kicker>${esc(person.kicker)}</span></p>
      <h1 class="hero-name">
        <span class="sr-only">${esc(person.name)}</span>
        <span class="line" aria-hidden="true">${chars(person.first)}</span>
        <span class="line em" aria-hidden="true">${chars(person.last)}</span>
      </h1>
      <div class="hero-meta">
        <p>${esc(person.intro)}</p>
        <a class="scroll-cue" href="#about" data-cursor="Climb"><i></i><span>Scroll to take off</span></a>
      </div>
    </div>`;

  // About
  const aboutEl = document.getElementById('about');
  aboutEl.innerHTML = `
    <div class="sticky">
      <div class="about-col">
        <p class="kicker">${esc(about.kicker)}</p>
        <h2 id="about-title" class="statement">${words(about.statement)}</h2>
        <ol class="callout-list">
          ${about.callouts.map((c) => `<li><b>${esc(c.id)}</b><strong>${esc(c.title)}</strong><span>${esc(c.text)}</span></li>`).join('')}
        </ol>
      </div>
    </div>`;

  // Work
  const workEl = document.getElementById('work');
  workEl.style.setProperty('--n', n);
  workEl.innerHTML = `
    <div class="sticky">
      <div class="work-head">
        <p class="kicker">${esc(work.kicker)} · ${pad(n)}</p>
        <h2 id="work-title" class="h2">${rich(work.heading)}</h2>
      </div>
      <div class="proj-stage">
        ${projects.map((p, i) => `
          <article class="proj" data-i="${i}" aria-hidden="true" inert>
            <div class="proj-top mono"><span>WPT ${pad(i + 1)} / ${pad(n)}</span><span class="status">${esc(p.status)}</span></div>
            <h3>${esc(p.name)}</h3>
            <p class="pitch">${esc(p.pitch)}</p>
            <ul class="nums">${p.numbers.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            <p class="stack">${p.stack.map(esc).join(' · ')}</p>
            <div class="actions">
              <button class="btn-primary mono" type="button" data-open="${esc(p.slug)}" data-cursor="Open">Open flight card</button>
              ${(p.links || []).map((l) => `<a class="btn-line mono" href="${safeUrl(l.href)}" target="_blank" rel="noopener" data-cursor="Visit">${esc(l.label)} ↗</a>`).join('')}
            </div>
          </article>`).join('')}
      </div>
      <div class="wpts" role="group" aria-label="Waypoints">
        <span class="fill"></span>
        ${projects.map((p, i) => `<button class="wpt-btn" type="button" data-i="${i}" aria-label="Waypoint ${i + 1}: ${esc(p.name)}" data-cursor="${pad(i + 1)}"><i></i></button>`).join('')}
      </div>
    </div>`;

  // Log: build stats and skills on the left, the licence with its ratings on the right.
  const lic = log.licence;
  const logEl = document.getElementById('log');
  logEl.innerHTML = `
    <div class="sticky">
      <p class="kicker">${esc(log.kicker)}</p>
      <h2 id="log-title" class="h2">${rich(log.heading)}</h2>
      <div class="log-grid">
        <div class="log-left">
          <div class="stats">
            ${log.stats.map((s) => `
              <div class="stat">
                <div class="drums" aria-hidden="true" data-value="${Number(s.value)}">${drumsHTML(Math.max(s.pad || 1, String(s.value).length))}${s.suffix ? `<span class="suffix">${esc(s.suffix)}</span>` : ''}</div>
                <span class="sr-only">${esc(s.value)}${esc(s.suffix || '')}</span>
                <p>${esc(s.label)}</p>
              </div>`).join('')}
          </div>
          <ul class="chips" aria-label="Skills">${log.stack.map((t) => `<li${t === 'Three.js' ? ' class="self" title="This site"' : ''}>${esc(t)}</li>`).join('')}</ul>
        </div>
        ${lic ? `
        <article class="licence" aria-label="${esc(lic.title)}">
          <div class="lic-head mono"><span>${esc(lic.title)}</span><span>No. ${esc(lic.number)}</span></div>
          <div class="lic-holder"><span class="mono">Holder</span><b>${esc(lic.holder)}</b></div>
          <dl class="lic-ratings">
            ${lic.ratings.map((r) => `
              <div>
                <dt class="mono">${esc(r.label)}</dt>
                <dd><b>${esc(r.value)}</b>${r.unit ? `<i>${esc(r.unit)}</i>` : ''}${r.note ? `<small>${esc(r.note)}</small>` : ''}</dd>
              </div>`).join('')}
          </dl>
          <div class="lic-foot mono">
            <span>${esc(lic.school)}</span>
            <span>${esc(lic.before)}</span>
            <span>Language proficiency · ${esc(lic.languages)}</span>
          </div>
          <span class="lic-stamp" aria-hidden="true">IISc</span>
        </article>` : ''}
      </div>
    </div>`;

  // Contact
  const pass = contact.pass;
  const contactEl = document.getElementById('contact');
  contactEl.innerHTML = `
    <div class="sticky">
      <p class="kicker">${esc(contact.kicker)}</p>
      <h2 id="contact-title" class="contact-h">${rich(contact.heading)}</h2>
      <p class="sub">${esc(contact.sub)}</p>
      <div class="pass">
        <div class="pass-main">
          <div class="pass-head mono"><span>Boarding pass</span><span>${esc(pass.flight)}</span></div>
          <div class="pass-route">
            <div class="from"><b>${esc(pass.from)}</b><span>${esc(pass.fromName)}</span></div>
            <div class="pass-mid" aria-hidden="true">
              <svg class="pass-arc" viewBox="0 0 200 46" preserveAspectRatio="none"><path d="M4 42 Q100 -14 196 42"/></svg>
              <svg class="pass-plane" viewBox="0 0 24 24"><path d="M3 13 21 4l-6 17-4-6z"/></svg>
            </div>
            <div class="to"><b>${esc(pass.to)}</b><span>${esc(pass.toName)}</span></div>
          </div>
          <dl class="pass-fields mono">
            <div><dt>Passenger</dt><dd>${esc(person.name)}</dd></div>
            <div><dt>Seat</dt><dd>${esc(pass.seat)}</dd></div>
            <div><dt>Gate</dt><dd>${esc(pass.gate)}</dd></div>
            <div><dt>Status</dt><dd>${esc(pass.status)}</dd></div>
          </dl>
        </div>
        <div class="pass-stub">
          <div class="barcode" aria-hidden="true">${barcode(person.email + pass.flight)}</div>
          <a class="btn-primary mono" href="${safeUrl(`mailto:${person.email}`)}" data-cursor="Write">Email me</a>
          <div class="stub-links">
            <a href="${safeUrl(person.github)}" target="_blank" rel="noopener" data-cursor="GitHub">GitHub ↗</a>
            <button type="button" data-copy="${esc(person.email)}" data-cursor="Copy">Copy email</button>
          </div>
        </div>
      </div>
      <div class="end-row">
        <button class="btn-line mono" type="button" data-action="again" data-cursor="Again">↺ Fly again</button>
        <button class="btn-line mono" type="button" data-action="fly" data-cursor="Fly">Free flight</button>
        <small>© 2026 ${esc(person.name)} · Built from scratch with Three.js</small>
      </div>
    </div>`;

  return {
    heroChars: Array.from(hero.querySelectorAll('.ch')),
    heroKicker: hero.querySelector('[data-hero-kicker]'),
    words: Array.from(aboutEl.querySelectorAll('.statement .w')),
    projEls: Array.from(workEl.querySelectorAll('.proj')),
    wptBtns: Array.from(workEl.querySelectorAll('.wpt-btn')),
    wptFill: workEl.querySelector('.wpts .fill'),
    stats: Array.from(logEl.querySelectorAll('.drums')),
    sections: ['top', 'about', 'work', 'log', 'contact'].map((id) => document.getElementById(id)),
  };
}

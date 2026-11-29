import { damp } from '../core/math.js';

// How an altitude in metres is written on the HUD.
export function formatAltitude(m) {
  if (m < 10000) return `${Math.round(m).toLocaleString('en-US')} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function formatSpeed(kt) {
  return `${Math.round(kt).toLocaleString('en-US')} kt`;
}

// Bottom readouts, the local clock, the sky-dark switch and the nav line that ripples on hover.
export class Hud {
  constructor(config) {
    this.alt = document.getElementById('ro-alt');
    this.spd = document.getElementById('ro-spd');
    this.hdg = document.getElementById('ro-hdg');
    this.time = document.getElementById('ro-time');
    document.getElementById('ro-city').textContent = config.person.location.code;
    this.hint = document.getElementById('scroll-hint');
    const loc = config.person.location;
    this.hint.textContent = `${loc.city} · ${loc.lat} · ${loc.lon}`;
    const tz = loc.timeZone;
    try {
      this.fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });
    } catch {
      this.fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    this.tzLabel = config.person.location.tzLabel || '';
    this.last = {};
    this.timer = 0;
    this.clockTimer = 0;
    this.dark = null;

    this.pillPath = document.querySelector('.pill-line path');
    this.wave = 0;
    this.waveTarget = 0;
    const pill = document.querySelector('.pill');
    pill.addEventListener('pointerenter', () => { this.waveTarget = 1; });
    pill.addEventListener('pointerleave', () => { this.waveTarget = 0; });
    pill.addEventListener('focusin', () => { this.waveTarget = 1; });
    pill.addEventListener('focusout', () => { this.waveTarget = 0; });
    this.updateClock();
  }

  write(el, key, text) {
    if (this.last[key] !== text) {
      this.last[key] = text;
      el.textContent = text;
    }
  }

  updateClock() {
    this.write(this.time, 'time', `${this.fmt.format(new Date())} ${this.tzLabel}`.trim());
  }

  update(dt, t, tel, scrollY) {
    // The line between "Work" and "Contact" becomes a little flight path on hover.
    this.wave = damp(this.wave, this.waveTarget, 6, dt);
    if (this.wave > 0.002 || this.lastWave > 0.002) {
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const x = 2 + (i / 16) * 60;
        const y = 6 + Math.sin(i * 0.8 - t * 7) * 3.6 * this.wave * Math.sin((i / 16) * Math.PI);
        pts.push(`${x.toFixed(1)} ${y.toFixed(2)}`);
      }
      this.pillPath.setAttribute('d', `M${pts.join(' L')}`);
    }
    this.lastWave = this.wave;

    const dark = tel.alt01 > 0.6;
    if (dark !== this.dark) {
      this.dark = dark;
      document.documentElement.classList.toggle('sky-dark', dark);
    }

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.1;
      this.write(this.alt, 'alt', formatAltitude(tel.altM));
      this.write(this.spd, 'spd', formatSpeed(tel.speedKt));
      this.write(this.hdg, 'hdg', `${String(Math.round(tel.heading) % 360).padStart(3, '0')}°`);
    }
    this.clockTimer -= dt;
    if (this.clockTimer <= 0) {
      this.clockTimer = 15;
      this.updateClock();
    }
  }
}

import { load, save } from '../core/env.js';
import { toast } from './toasts.js';

// Ten small things to find, remembered in this browser.
export class Achievements {
  constructor(list, { audio } = {}) {
    this.list = list;
    this.audio = audio;
    const known = new Set(list.map((a) => a.id));
    this.got = new Set(load('achievements', []).filter((id) => known.has(id)));
    this.countEl = document.getElementById('achv-count');
    this.listeners = new Set();
    this.updateCount();
  }

  unlock(id) {
    if (this.got.has(id)) return false;
    const a = this.list.find((x) => x.id === id);
    if (!a) return false;
    this.got.add(id);
    save('achievements', [...this.got]);
    toast({ title: a.title, sub: `Achievement · ${this.got.size}/${this.list.length}` });
    this.audio?.chime();
    this.updateCount();
    for (const f of this.listeners) f();
    return true;
  }

  has(id) { return this.got.has(id); }

  reset() {
    this.got.clear();
    save('achievements', []);
    this.updateCount();
    for (const f of this.listeners) f();
  }

  onChange(f) { this.listeners.add(f); }

  updateCount() {
    if (this.countEl) this.countEl.textContent = `${this.got.size}/${this.list.length}`;
  }
}

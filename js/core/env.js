// What kind of visitor and device this is, plus safe browser storage.

export const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
export const isTouch = window.matchMedia('(hover: none), (pointer: coarse)').matches;
export const isSmall = () => window.innerWidth < 760;

const PREFIX = 'flightlog:';

export function load(key, fallback) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* private window or storage blocked: the site still works, it just forgets */
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

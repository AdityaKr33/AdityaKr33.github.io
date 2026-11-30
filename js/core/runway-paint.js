import { RUNWAY } from './terrain-height.js';

export const RUNWAY_METRE = (2 * RUNWAY.halfWidth) / 60;
export const HALF_LENGTH = (RUNWAY.zNear - RUNWAY.zFar) / 2;
export const DESIGNATIONS = { south: '36', north: '18' };
export const GLYPHS = {
  1: [[1, 0, 2, 5]],
  3: [[0, 4, 3, 5], [0, 0, 3, 1], [2, 1, 3, 4], [1, 2, 2, 3]],
  6: [[0, 0, 1, 5], [1, 4, 3, 5], [1, 2, 3, 3], [1, 0, 3, 1], [2, 1, 3, 2]],
  8: [[0, 0, 1, 5], [2, 0, 3, 5], [1, 0, 2, 1], [1, 2, 2, 3], [1, 4, 2, 5]],
};

const m = (x) => x * RUNWAY_METRE;
const EDGE = m(0.9);
const KEYS = { from: m(6), to: m(36), first: m(1.8), reach: m(27), perSide: 8 };
const NUMBERS = { gap: m(12), cellU: m(1.8), cellV: m(3.6), between: m(3) };
const CENTRE = { width: m(0.9), dash: m(30), gap: m(20) };
const AIMING = { from: m(150), length: m(45), inner: m(9), width: m(9) };
const TOUCHDOWN = { from: m(300), length: m(22.5), inner: m(9), width: m(3), spacing: m(1.5), bars: 2 };
const NUMBERS_FROM = KEYS.to + NUMBERS.gap;
const NUMBERS_TO = NUMBERS_FROM + 5 * NUMBERS.cellV;

export function paintMarks() {
  const marks = [{ kind: 'edge', u: [RUNWAY.halfWidth - EDGE, RUNWAY.halfWidth], v: [0, 2 * HALF_LENGTH], mirrored: true }];
  const slot = (KEYS.reach - KEYS.first) / (2 * KEYS.perSide - 1);
  for (let i = 0; i < KEYS.perSide; i++) {
    const u0 = KEYS.first + 2 * i * slot;
    marks.push({ kind: 'key', u: [u0, u0 + slot], v: [KEYS.from, KEYS.to], mirrored: true });
  }
  for (let end = HALF_LENGTH - CENTRE.gap / 2; end - CENTRE.dash >= NUMBERS_TO + NUMBERS.gap - 1e-9; end -= CENTRE.dash + CENTRE.gap) {
    marks.push({ kind: 'centre', u: [-CENTRE.width / 2, CENTRE.width / 2], v: [end - CENTRE.dash, end], mirrored: false });
  }
  marks.push({ kind: 'aiming', u: [AIMING.inner, AIMING.inner + AIMING.width], v: [AIMING.from, AIMING.from + AIMING.length], mirrored: true });
  for (let i = 0; i < TOUCHDOWN.bars; i++) {
    const u0 = TOUCHDOWN.inner + i * (TOUCHDOWN.width + TOUCHDOWN.spacing);
    marks.push({ kind: 'touchdown', u: [u0, u0 + TOUCHDOWN.width], v: [TOUCHDOWN.from, TOUCHDOWN.from + TOUCHDOWN.length], mirrored: true });
  }
  return marks;
}

export function designation(end) {
  const width = 3 * NUMBERS.cellU;
  const slots = [-NUMBERS.between / 2 - width, NUMBERS.between / 2];
  return [...DESIGNATIONS[end]].flatMap((digit, i) => GLYPHS[digit].map(([c0, r0, c1, r1]) => ({
    u: [slots[i] + c0 * NUMBERS.cellU, slots[i] + c1 * NUMBERS.cellU],
    v: [NUMBERS_FROM + r0 * NUMBERS.cellV, NUMBERS_FROM + r1 * NUMBERS.cellV],
  })));
}

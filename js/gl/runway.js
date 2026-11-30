import { RUNWAY_METRE, paintMarks, designation } from '../core/runway-paint.js';

const f = (v) => {
  const s = Number(v).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};
const draw = (k, frame) => `paint = max(paint, box(${frame}, vec2(${f(k.u[0])}, ${f(k.v[0])}), vec2(${f(k.u[1])}, ${f(k.v[1])}), fw));`;
const span = (marks) => [Math.min(...marks.map((k) => k.v[0])), Math.max(...marks.map((k) => k.v[1]))];
const guarded = ([v0, v1], body) => `if (r.y > ${f(v0)} - pad && r.y < ${f(v1)} + pad) {\n${body}\n}`;

const MARKS = paintMarks();
const KINDS = [...new Set(MARKS.map((k) => k.kind))].map((kind) => {
  const list = MARKS.filter((k) => k.kind === kind);
  return guarded(span(list), list.map((k) => draw(k, k.mirrored ? 'a' : 'r')).join('\n'));
});
const NUMBERS = guarded(span(designation('south')), `if (south) {\n${designation('south').map((b) => draw(b, 'r')).join('\n')}\n} else {\n${designation('north').map((b) => draw(b, 'r')).join('\n')}\n}`);

export const RUNWAY_GLSL = `
  const float RUNWAY_METRE = ${f(RUNWAY_METRE)};

  float runwayPaint(vec2 r, vec2 fw, bool south) {
    vec2 a = vec2(abs(r.x), r.y);
    float pad = 2.0 * fw.y;
    float paint = 0.0;
    ${KINDS.join('\n')}
    ${NUMBERS}
    return paint;
  }

  vec3 runwaySurface(vec3 p, vec2 fw, float w, vec4 strip) {
    bool south = p.z > 0.5 * (strip.y + strip.z);
    vec2 r = south ? vec2(p.x, strip.y - p.z) : vec2(-p.x, p.z - strip.z);
    vec2 rm = r / RUNWAY_METRE;
    vec2 pm = p.xz / RUNWAY_METRE;
    float wm = w / RUNWAY_METRE;
    float lane = toUnit(cellHash(ivec2(int(floor(pm.x / 7.5)), 0), 61u));
    float grain = settle(valueNoise(pm * 3.0, 62u), 0.33, wm);
    float weather = settle(valueNoise(pm / vec2(5.0, 30.0), 63u), 5.0, wm);
    float rubber = smoothstep(90.0, 200.0, rm.y) * (1.0 - smoothstep(8.0, 20.0, abs(rm.x)));
    rubber *= 0.6 + 0.4 * settle(valueNoise(vec2(pm.x * 0.7, pm.y / 40.0), 64u), 1.4, wm);
    float asphalt = 0.09 * (0.93 + 0.14 * lane) * (0.85 + 0.3 * grain) * (0.9 + 0.2 * weather) * (1.0 - 0.5 * rubber);
    float wear = 0.72 + 0.28 * settle(valueNoise(pm * 0.9, 65u), 1.1, wm);
    float paint = runwayPaint(r, fw, south) * wear;
    return mix(vec3(asphalt), vec3(0.56, 0.56, 0.54) * (1.0 - 0.55 * rubber), paint);
  }
`;

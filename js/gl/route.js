import * as THREE from 'three';
import { FOG_PARS, fogUniforms } from './shared.js';
import { ACCENT } from './palette.js';

// The whole story is one curve: runway → climb through the cloud deck → cruise past the waypoints
// → stratosphere → orbit. The gold contrail is drawn up to the plane; a dashed route runs ahead.
const POINTS = [
  [0, 2.1, 30], [0, 2.1, -20], [0, 2.35, -72], [1.5, 7.5, -128], [7, 22, -205],
  [19, 47, -292], [33, 80, -382], [40, 116, -466], [34, 160, -556], [20, 204, -648],
  [0, 226, -760], [-16, 230, -880], [-12, 234, -1010], [8, 237, -1140], [18, 240, -1270],
  [10, 244, -1400], [0, 252, -1520], [-12, 300, -1640], [-6, 400, -1770], [0, 510, -1930],
  [0, 620, -2110], [0, 740, -2320], [0, 860, -2540],
];

export function createRoute() {
  const curve = new THREE.CatmullRomCurve3(POINTS.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  curve.arcLengthDivisions = 3000;
  const length = curve.getLength();

  // Ground track for carving the terrain under the low part of the climb (z is monotonic along the route).
  const N = 700;
  const samples = curve.getSpacedPoints(N);
  function trackAt(z) {
    if (z > samples[0].z + 60 || z < -620) return null;
    if (z >= samples[0].z) return { x: samples[0].x, y: samples[0].y };
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].z > z) lo = mid; else hi = mid;
    }
    const a = samples[lo];
    const b = samples[hi];
    const t = (z - a.z) / (b.z - a.z || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  const group = new THREE.Group();

  // Flown path: a thin iridescent tube, revealed up to the plane. Its colour follows the journey:
  // teal on the runway, cyan at cruise, electric blue in the stratosphere, amber at the sunrise.
  const tubeGeo = new THREE.TubeGeometry(curve, 2200, 0.028, 5, false);
  const tubeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uHead: { value: 0 },
      uHot: { value: new THREE.Color('#e9fffb') },
      uTeal: { value: ACCENT.teal.clone() },
      uCyan: { value: ACCENT.cyan.clone() },
      uBlue: { value: ACCENT.blue.clone() },
      uAmber: { value: ACCENT.amber.clone() },
      uGold: { value: 0 },
      ...fogUniforms(),
    },
    vertexShader: /* glsl */ `
      varying float vU;
      varying float vFogDepth;
      void main() {
        vU = uv.x;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHead, uGold;
      uniform vec3 uHot, uTeal, uCyan, uBlue, uAmber;
      ${FOG_PARS}
      varying float vU;
      vec3 journey(float t) {
        if (t < 0.4) return mix(uTeal, uCyan, t / 0.4);
        if (t < 0.78) return mix(uCyan, uBlue, (t - 0.4) / 0.38);
        return mix(uBlue, uAmber, (t - 0.78) / 0.22);
      }
      void main() {
        if (vU > uHead) discard;
        float hot = smoothstep(uHead - 0.006, uHead, vU);
        vec3 c = mix(journey(vU), uAmber, uGold) * 1.2;
        c = mix(c, uHot, hot);
        float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
        // Fade the tube where it passes close to the lens, so it never flares into a beam.
        float nearFade = smoothstep(3.0, 18.0, vFogDepth);
        gl_FragColor = vec4(mix(c, uFogColor, fog * 0.75), nearFade);
      }`,
  });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.frustumCulled = false;
  group.add(tube);

  // Planned route ahead: a dashed line that starts at the plane.
  const linePts = curve.getSpacedPoints(4000);
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const us = new Float32Array(linePts.length);
  for (let i = 0; i < us.length; i++) us[i] = i / (us.length - 1);
  lineGeo.setAttribute('aU', new THREE.BufferAttribute(us, 1));
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { uHead: { value: 0 }, uColor: { value: ACCENT.aqua.clone() }, uLen: { value: length }, ...fogUniforms() },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aU;
      varying float vU;
      varying float vFogDepth;
      void main() {
        vU = aU;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHead;
      uniform vec3 uColor;
      uniform float uLen;
      ${FOG_PARS}
      varying float vU;
      void main() {
        float ahead = vU - uHead;
        if (ahead < 0.002) discard;
        if (fract(vU * uLen / 3.2) > 0.5) discard;
        float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
        float a = (0.75 - fog * 0.7) * (1.0 - smoothstep(0.02, 0.06, ahead));
        gl_FragColor = vec4(mix(uColor, uFogColor, fog), a);
      }`,
  });
  const line = new THREE.Line(lineGeo, lineMat);
  line.frustumCulled = false;
  group.add(line);

  return {
    curve,
    length,
    group,
    trackAt,
    setHead(u, gold = 0) {
      tubeMat.uniforms.uHead.value = u;
      lineMat.uniforms.uHead.value = u;
      tubeMat.uniforms.uGold.value = gold;
    },
    setVisible(v) { group.visible = v; },
  };
}

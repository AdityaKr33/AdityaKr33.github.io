import * as THREE from 'three';
import { createNoise2D, mulberry32, smoothstep, lerp } from '../core/math.js';
import { shared, FOG_PARS, fogUniforms, RUNWAY } from './shared.js';

// Hills drawn like a sectional chart: contour lines every 3.5 m, gold index contours every 17.5 m,
// a faint lat/long grid, hatched water, and a runway with its markings.
export function createTerrain({ route, size = 1800, segments = 220, centerZ = -420 }) {
  const noiseA = createNoise2D(mulberry32(1909));
  const noiseB = createNoise2D(mulberry32(77));

  function base(x, z) {
    let f = 1 / 300;
    let amp = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < 5; o++) {
      sum += amp * noiseA(x * f, z * f);
      norm += amp;
      amp *= 0.5;
      f *= 2.07;
    }
    let h = (sum / norm) * 0.5 + 0.5;
    const ridge = 1 - Math.abs(noiseB(x / 560, z / 560));
    h = Math.pow(Math.max(h, 0), 1.45) * 0.78 + ridge * ridge * 0.34;
    return h * 112 - 20;
  }

  function heightAt(x, z) {
    let h = base(x, z);
    // A broad plain around the airfield; the hills rise in the distance, not beside the runway.
    const dPlain = Math.hypot(x * 0.9, (z + 20) * 0.55);
    h = lerp(4 + (h + 20) * 0.06, h, smoothstep(70, 380, dPlain));
    // Flat apron around the runway.
    const dx = Math.max(0, Math.abs(x) - (RUNWAY.halfWidth + 3));
    const dz = Math.max(0, RUNWAY.zFar - 4 - z, z - (RUNWAY.zNear + 4));
    const flat = 1 - smoothstep(0, 48, Math.hypot(dx, dz));
    h = lerp(h, RUNWAY.height, flat);
    // Keep a valley clear under the climb-out so hills never cut through the flight.
    // Inside the apron the runway height wins; outside it the cap does.
    const t = route.trackAt(z);
    if (t) {
      const d = Math.abs(x - t.x);
      const cap = t.y - 12 + Math.max(0, d - 24) * 0.85;
      h = lerp(Math.min(h, cap), h, flat);
    }
    return h;
  }

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, centerZ);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const uniforms = {
    ...fogUniforms(),
    uSunDir: shared.uSunDir,
    uTime: shared.uTime,
    uOpacity: { value: 1 },
    uLow: { value: new THREE.Color('#060a19') },
    uMid: { value: new THREE.Color('#0a1030') },
    uHigh: { value: new THREE.Color('#141c46') },
    uLine: { value: new THREE.Color('#36e0c8') },
    uLine2: { value: new THREE.Color('#3d8bff') },
    uLine3: { value: new THREE.Color('#ff9a5c') },
    uGold: { value: new THREE.Color('#d4f56b') },
    uWater: { value: new THREE.Color('#03050e') },
    uAsphalt: { value: new THREE.Color('#0a0f22') },
    uPaint: { value: new THREE.Color('#9af5e6') },
    uRunway: { value: new THREE.Vector4(RUNWAY.halfWidth, RUNWAY.zNear, RUNWAY.zFar, RUNWAY.height) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vFogDepth;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * w;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uOpacity;
      uniform vec3 uLow, uMid, uHigh, uLine, uLine2, uLine3, uGold, uWater, uAsphalt, uPaint;
      uniform vec4 uRunway;
      ${FOG_PARS}
      varying vec3 vWorld;
      varying vec3 vNormal;

      float lineAA(float v, float width) {
        float d = fwidth(v);
        float g = abs(fract(v + 0.5) - 0.5);
        return 1.0 - smoothstep(d * (width - 0.5), d * (width + 0.5), g);
      }
      float boxAA(vec2 p, vec2 lo, vec2 hi) {
        vec2 w = fwidth(p) * 0.75;
        vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
        return a.x * a.y;
      }

      void main() {
        float h = vWorld.y;
        vec3 n = normalize(vNormal);
        float lambert = clamp(dot(n, normalize(uSunDir)), 0.0, 1.0);
        float slope = 1.0 - n.y;

        vec3 col = mix(uLow, uMid, smoothstep(6.0, 34.0, h));
        col = mix(col, uHigh, smoothstep(34.0, 78.0, h));
        col *= 0.7 + 0.5 * lambert;
        col = mix(col, col * 0.8, smoothstep(0.25, 0.7, slope));

        // Glowing chart lines coloured by height (teal valleys, blue slopes, amber peaks),
        // with lime index contours bright enough to bloom.
        float fade = 1.0 - smoothstep(260.0, 900.0, vFogDepth);
        float minor = lineAA(h / 3.5, 1.0) * 0.34;
        float index = lineAA(h / 17.5, 1.4) * 0.8;
        vec3 lineCol = mix(uLine, uLine2, smoothstep(6.0, 38.0, h));
        lineCol = mix(lineCol, uLine3, smoothstep(40.0, 78.0, h));
        col = mix(col, lineCol, minor * fade);
        col = mix(col, uGold, index * fade);

        // Chart grid every 100 m.
        float grid = max(lineAA(vWorld.x / 100.0, 0.8), lineAA(vWorld.z / 100.0, 0.8));
        col = mix(col, uLine, grid * 0.08 * fade);

        // Water: anything below sea level, dark and hatched like a map.
        float water = 1.0 - smoothstep(-0.6, 0.4, h);
        float hatch = lineAA(vWorld.z / 2.4 + vWorld.x / 9.0, 0.7);
        vec3 w = mix(uWater, uLine, hatch * 0.12 * fade);
        col = mix(col, w, water);

        // Runway drawn the way a sectional chart draws one: pale paper, a double outline,
        // centreline dashes and threshold stripes in espresso ink.
        vec2 p = vWorld.xz;
        float rw = boxAA(p, vec2(-uRunway.x, uRunway.z), vec2(uRunway.x, uRunway.y));
        if (rw > 0.0) {
          vec3 r = uAsphalt * (0.9 + 0.2 * lambert);
          float inner = boxAA(p, vec2(-uRunway.x + 0.14, uRunway.z + 0.14), vec2(uRunway.x - 0.14, uRunway.y - 0.14));
          float outline = rw - inner;
          float edge = boxAA(vec2(abs(p.x), p.y), vec2(uRunway.x - 0.62, uRunway.z + 1.0), vec2(uRunway.x - 0.54, uRunway.y - 1.0)) * 0.6;
          float dash = boxAA(p, vec2(-0.13, uRunway.z + 12.0), vec2(0.13, uRunway.y - 12.0)) * step(0.5, fract(p.y / 9.0));
          float keysNear = boxAA(p, vec2(-uRunway.x + 1.1, uRunway.y - 6.0), vec2(uRunway.x - 1.1, uRunway.y - 1.6));
          float keysFar = boxAA(p, vec2(-uRunway.x + 1.1, uRunway.z + 1.6), vec2(uRunway.x - 1.1, uRunway.z + 6.0));
          float stripes = step(0.55, fract((p.x + uRunway.x) / 1.1));
          // Markings fade out just in front of the camera: up close they would swell into broad
          // bright bars that run straight through the name.
          float far = smoothstep(5.0, 26.0, vFogDepth);
          // Outline and edge lines stay quiet (teal, low); centreline and thresholds carry the glow.
          r = mix(r, uLine * 0.55, max(outline * 0.75, edge * 0.35) * far);
          r = mix(r, uPaint, max(dash, (keysNear + keysFar) * stripes) * 0.62 * far);
          col = mix(col, r, rw);
        }

        float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, uOpacity);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -2;

  return {
    mesh,
    heightAt,
    setOpacity(o) {
      uniforms.uOpacity.value = o;
      mat.transparent = o < 0.999;
      mesh.visible = o > 0.01;
    },
  };
}

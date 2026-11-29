// Final screen pass: vignette, a faint coloured glow in the corners, film grain, and a glitch used
// to hide scene swaps. The grading happens in display (gamma) space: done in linear space, the grain
// and the corner glow flood the dark parts of a night scene with grey-green haze.
export const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: [1, 1] },
    uGrain: { value: 0.02 },
    uVignette: { value: 0.3 },
    uAberration: { value: 0 },
    uGlitch: { value: 0 },
    uFade: { value: 0 },
    uFadeColor: { value: [0.0, 0.0, 0.0] },
    uEdge: { value: 0.6 },
    uEdgeColor: { value: [0.02, 0.32, 0.3] },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uRes;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uAberration;
    uniform float uGlitch;
    uniform float uFade;
    uniform vec3 uFadeColor;
    uniform float uEdge;
    uniform vec3 uEdgeColor;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 toDisplay(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }

    void main() {
      vec2 uv = vUv;
      float g = uGlitch;
      if (g > 0.001) {
        // Horizontal bands slip sideways; only a strong cut also coarsens the image into blocks.
        float rows = 28.0;
        float band = floor(uv.y * rows + floor(uTime * 24.0));
        float r = hash(vec2(band, floor(uTime * 31.0)));
        if (r < g * 0.55) uv.x += (hash(vec2(band, 7.3)) - 0.5) * 0.09 * g;
        float k = max(0.0, g - 0.4);
        float px = 1.0 + k * k * 60.0;
        if (px > 1.5) {
          vec2 cell = px / uRes;
          uv = (floor(uv / cell) + 0.5) * cell;
        }
      }
      vec2 d = uv - 0.5;
      float ca = uAberration * dot(d, d) * 4.0 + g * 0.014;
      vec3 col;
      if (ca > 0.00001) {
        col.r = texture2D(tDiffuse, uv + d * ca).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - d * ca).b;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }
      // Rainbow fringe during a glitch, like light through ice.
      if (g > 0.001) {
        float s = sin((uv.y + uTime * 0.6) * 40.0) * 0.5 + 0.5;
        col += vec3(s, 1.0 - s, 0.5) * 0.06 * g;
      }

      vec3 c = toDisplay(col);
      float v = smoothstep(0.95, 0.25, length(d * vec2(1.0, 1.15)));
      c *= mix(1.0 - uVignette, 1.0, v);
      // A coloured glow creeping in from the very corners, as on Active Theory's site.
      float corner = smoothstep(0.55, 1.05, length(d * vec2(1.25, 1.0)));
      c += toDisplay(uEdgeColor) * corner * uEdge * 0.07;
      c += (hash(uv * uRes + fract(uTime * 7.0) * 113.0) - 0.5) * uGrain;
      c = mix(c, toDisplay(uFadeColor), uFade);
      gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), 1.0);
    }
  `,
};

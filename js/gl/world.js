import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { damp, lerp, smoothstep } from '../core/math.js';
import { shared } from './shared.js';
import { createPalette } from './palette.js';
import { FinalShader } from './post.js';
import { createRoute } from './route.js';
import { createTerrain } from './terrain.js';
import { createSky } from './sky.js';
import { createClouds } from './clouds.js';
import { createPlane } from './plane.js';
import { createWaypoints } from './waypoints.js';
import { createSpace } from './space.js';
import { createDust } from './dust.js';
import { createAirfield } from './airfield.js';
import { Story } from './story.js';
import { Flight } from './flight.js';

// The moon rides on the right, over the 3D side of the frame, never behind the text column.
const DAY_SUN = new THREE.Vector3(0.46, 0.44, -0.77).normalize();
// At orbit the sun sits just above the planet's limb, so it rises along the edge.
const ORBIT_SUN = new THREE.Vector3(0.25, -0.31, -1).normalize();

export async function createWorld({ canvas, config, app, onProgress }) {
  const step = (p, label) => {
    onProgress?.(p);
    if (label) performance.mark(`world:${label}`);
  };
  performance.mark('world:start');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x050813, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const quality = { mode: app.quality || 'auto', dpr: 1, maxDpr: 1, bloom: true };
  // Desktop renders at least 1.5× (supersampled even on 1× screens): thin glowing lines stay crisp.
  function applyQualityMode() {
    const dev = window.devicePixelRatio || 1;
    if (quality.mode === 'low') { quality.maxDpr = Math.min(1, dev); quality.bloom = false; }
    else if (quality.mode === 'high') { quality.maxDpr = Math.min(2, Math.max(dev, 1.75)); quality.bloom = true; }
    else { quality.maxDpr = app.touch ? Math.min(1.5, dev) : Math.min(2, Math.max(dev, 1.5)); quality.bloom = true; }
    quality.minDpr = app.touch ? 0.75 : 1;
    quality.dpr = quality.maxDpr;
  }
  applyQualityMode();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.3, 9000);
  scene.add(camera);

  const palette = createPalette();
  const route = createRoute();
  step(0.1, 'route');
  const terrain = createTerrain({ route, segments: app.touch ? 170 : 230 });
  step(0.3, 'terrain');
  const sky = createSky();
  const clouds = createClouds({ count: app.touch ? 210 : 300, lowCount: 6 });
  const plane = createPlane();
  const space = createSpace();
  const dust = createDust({ count: app.touch ? 500 : 900 });
  const airfield = createAirfield();
  step(0.42, 'pieces');
  const waypoints = await createWaypoints({
    route,
    projects: config.projects,
    onProgress: (p) => step(0.42 + p * 0.4),
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  scene.add(sky.mesh, sky.stars, terrain.mesh, airfield.group, route.group, plane.group, plane.shadow, clouds.group, waypoints.group, space.group, dust.points);
  // Upload the hologram screenshots now, so the first time each one comes into view doesn't hitch.
  for (const it of waypoints.items) renderer.initTexture(it.panel.material.map);

  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  // A tight bloom radius keeps glows crisp instead of smearing the frame.
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.15, 0.25, 0.9);
  const final = new ShaderPass(FinalShader);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(final);
  composer.addPass(new OutputPass());

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(quality.dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(quality.dpr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    final.uniforms.uRes.value = new THREE.Vector2(w * quality.dpr, h * quality.dpr);
  }
  resize();

  step(0.82, 'waypoints');
  const story = new Story({ camera, plane, route, waypoints, terrain, config, app });
  const flight = new Flight({ scene, camera, plane, terrain, config, app });
  step(0.9, 'controllers');

  // Warm up the shader cache so the first scroll doesn't hitch.
  story.update(0.016, 0);
  renderer.compile(scene, camera);
  step(0.94, 'compiled');

  let glitch = 0;
  let glitchT = 0;
  let glitchDur = 0.6;
  let glitchPeak = 0;
  function pulseGlitch(strength = 0.8, dur = 0.65) {
    if (app.reduced) return;
    glitchPeak = strength;
    glitchDur = dur;
    glitchT = 0;
  }

  let wasOrbit = false;
  let perfAcc = 0;
  let perfFrames = 0;
  let fastRuns = 0;
  let drops = 0;
  let settle = 0;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const sunDir = shared.uSunDir.value;

  function update(dt, t, rawDt = dt) {
    shared.uTime.value = t;
    const ctl = app.mode === 'flight' ? flight : story;
    ctl.update(dt, t);
    const tel = ctl.tel;
    const alt = tel.alt01;
    const env = palette.at(alt);

    // Flying through the deck turns the world white for a moment.
    const cy = camera.position.y;
    const inCloud = smoothstep(118, 134, cy) * (1 - smoothstep(160, 180, cy));
    shared.uFogColor.value.copy(env.fog).lerp(env.cloudLight, inCloud * 0.9);
    shared.uFogNear.value = lerp(env.near, 2, inCloud);
    shared.uFogFar.value = lerp(env.far, 210, inCloud);
    sunDir.copy(DAY_SUN).lerp(ORBIT_SUN, smoothstep(0.6, 0.95, alt)).normalize();

    sky.apply(env, quality.dpr);
    sky.follow(camera);
    const worldFade = 1 - smoothstep(0.7, 0.8, alt);
    terrain.mesh.visible = cy < 620;
    airfield.group.visible = cy < 300;
    clouds.apply(env, cy, worldFade);
    clouds.update(camera, dt);
    space.setOpacity(smoothstep(0.74, 0.86, alt));
    waypoints.group.visible = alt < 0.76;
    waypoints.update(camera, t, dt, app.mode === 'story' ? story.activeWaypoint : -1, story.u);
    dust.update(camera, quality.dpr, alt);

    // Hide the swap from the cloud world to orbit behind a glitch, the way Igloo hides its cuts.
    const orbit = alt > 0.8;
    if (orbit !== wasOrbit && app.mode === 'story') {
      pulseGlitch(0.75, 0.75);
      app.audio?.whoosh(0.9);
    }
    wasOrbit = orbit;

    bloom.enabled = quality.bloom;
    bloom.strength = env.bloom;
    bloom.threshold = env.bloomT;
    final.uniforms.uTime.value = t;
    final.uniforms.uGrain.value = env.grain;
    final.uniforms.uVignette.value = env.vignette;
    final.uniforms.uEdge.value = env.edge;
    final.uniforms.uEdgeColor.value = env.edgeColor;
    if (glitchPeak > 0) {
      glitchT += dt;
      const k = glitchT / glitchDur;
      glitch = k >= 1 ? 0 : glitchPeak * Math.sin(Math.PI * k);
      if (k >= 1) glitchPeak = 0;
    }
    final.uniforms.uGlitch.value = glitch;

    composer.render(dt);

    // Adaptive resolution: drop a quarter step when frames run long (under ~45 fps), climb back only
    // after a long run of fast frames, and stop climbing once it has had to drop twice, so it never
    // see-saws (each resize reallocates the render targets, which is itself a hitch).
    if (quality.mode === 'auto' && document.visibilityState === 'visible') {
      if (rawDt > 0.2) { perfAcc = 0; perfFrames = 0; return; }
      if (settle > 0) { settle -= 1; return; }
      perfAcc += rawDt;
      perfFrames += 1;
      if (perfAcc > 1.5) {
        const avg = perfAcc / perfFrames;
        perfAcc = 0;
        perfFrames = 0;
        if (avg > 1 / 45 && quality.dpr > quality.minDpr) {
          quality.dpr = Math.max(quality.minDpr, quality.dpr - 0.25);
          drops += 1;
          fastRuns = 0;
          settle = 20;
          resize();
        } else if (avg < 1 / 70 && quality.dpr < quality.maxDpr && drops < 2) {
          fastRuns += 1;
          if (fastRuns >= 4) {
            quality.dpr = Math.min(quality.maxDpr, quality.dpr + 0.25);
            fastRuns = 0;
            settle = 20;
            resize();
          }
        } else {
          fastRuns = 0;
        }
      }
    }
  }

  // Fly the whole route once, off screen and behind the loader: the first draw of each material,
  // texture and render state along the way is slow on some drivers (ANGLE compiles lazily), and
  // doing it now keeps those one-time costs out of the first scroll.
  for (const u of [0.04, 0.12, 0.2, 0.26, 0.33, 0.45, 0.58, 0.7, 0.8, 0.9, 1]) {
    story.u = story.uTarget = u;
    story.snap();
    update(0.016, 0, 0.016);
  }
  story.u = story.uTarget = 0;
  story.uVel = 0;
  story.snap();
  update(0.016, 0, 0.016);
  glitch = 0;
  glitchPeak = 0;
  wasOrbit = false;
  for (const it of waypoints.items) { it.flash = 0; it.passed = false; }
  step(1, 'warmed');

  return {
    renderer,
    scene,
    camera,
    story,
    flight,
    quality,
    update,
    resize,
    pulseGlitch,
    get telemetry() { return (app.mode === 'flight' ? flight : story).tel; },
    setQuality(mode) {
      quality.mode = mode;
      drops = 0;
      fastRuns = 0;
      applyQualityMode();
      resize();
    },
    pick(x, y) {
      if (app.mode !== 'story') return null;
      ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return waypoints.pick(raycaster);
    },
    enterFlight() {
      pulseGlitch(0.85, 0.7);
      flight.enter();
    },
    exitFlight() {
      pulseGlitch(0.85, 0.7);
      flight.exit();
      story.snap();
    },
    setGold(on) {
      app.gold = on;
      plane.setGold(on);
    },
    damp,
  };
}

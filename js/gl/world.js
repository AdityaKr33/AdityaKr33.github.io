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
import { createAirfield } from './airfield.js';
import { createAtmosphere } from './atmosphere.js';
import { lightState, adaptExposure, azimuthOf } from '../core/light-state.js';
import { toneMapColor } from '../core/atmosphere.js';
import { Story } from './story.js';
import { Flight } from './flight.js';

const TEXT_SHADE = { kicker: 0.25, meta: 0.42 };
const TEXT_SHADE_SOFT_PX = 60;
const OFF_SCREEN = [-1e5, -1e5, -1e5, -1e5];
const GROUND_FADE_FROM_M = 9000;
const GROUND_FADE_TO_M = 12000;


export async function createWorld({ canvas, config, app, onProgress }) {
  const step = (p, label) => {
    onProgress?.(p);
    if (label) performance.mark(`world:${label}`);
  };
  performance.mark('world:start');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!app.debug });
  renderer.setClearColor(0x050813, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const quality = { mode: app.quality || 'auto', dpr: 1, maxDpr: 1, bloom: true };
  function applyQualityMode() {
    const dev = window.devicePixelRatio || 1;
    if (quality.mode === 'low') { quality.maxDpr = Math.min(1, dev); quality.bloom = false; }
    else if (quality.mode === 'high') { quality.maxDpr = Math.min(2, Math.max(dev, 1.75)); quality.bloom = true; }
    else { quality.maxDpr = app.touch ? Math.min(1.5, dev) : Math.min(2, Math.max(dev, 1.5)); quality.bloom = true; }
    quality.minDpr = app.touch ? 0.75 : 1;
    quality.dpr = quality.maxDpr;
  }
  applyQualityMode();

  const atmosphere = createAtmosphere(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.3, 9000);
  scene.add(camera);

  const palette = createPalette();
  const route = createRoute();
  step(0.1, 'route');
  const terrain = createTerrain({ route, atmosphere, segments: app.touch ? 170 : 230 });
  step(0.3, 'terrain');
  const sky = createSky({ atmosphere });
  let urbanGround;
  if (app.debug) {
    const params = new URLSearchParams(location.search);
    const key = params.get('ground');
    if (key) {
      terrain.setGroundKey(key);
      sky.setGroundKey(key);
    }
    const urban = Number(params.get('urban'));
    if (urban > 0) urbanGround = Math.min(1, urban);
  }
  const exposureRunway = lightState(0, 0).exposureTarget;
  let lastLight = null;
  let exposure = exposureRunway;
  let snapExposure = true;
  const forward = new THREE.Vector3();
  const clouds = createClouds({ count: app.touch ? 210 : 300, lowCount: 6 });
  const plane = createPlane();
  const airfield = createAirfield({ heightAt: terrain.heightAt, surfaceAt: terrain.surfaceAt, light: terrain.uniforms });
  step(0.42, 'pieces');
  const waypoints = await createWaypoints({
    route,
    projects: config.projects,
    onProgress: (p) => step(0.42 + p * 0.4),
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  scene.add(sky.mesh, sky.stars, terrain.mesh, airfield.group, route.group, plane.group, plane.shadow, clouds.group, waypoints.group);
  for (const it of waypoints.items) renderer.initTexture(it.panel.material.map);

  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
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

  let perfAcc = 0;
  let perfFrames = 0;
  let fastRuns = 0;
  let drops = 0;
  let settle = 0;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  const shadeElements = new Map();
  function shadeBehind(selector, out) {
    if (!shadeElements.get(selector)) shadeElements.set(selector, document.querySelector(selector));
    const el = shadeElements.get(selector);
    if (!el) {
      out.splice(0, 4, ...OFF_SCREEN);
      return;
    }
    const r = el.getBoundingClientRect();
    const k = quality.dpr;
    const h = renderer.domElement.height;
    out[0] = r.left * k;
    out[1] = h - r.bottom * k;
    out[2] = r.right * k;
    out[3] = h - r.top * k;
  }

  function update(dt, t, rawDt = dt) {
    shared.uTime.value = t;
    const ctl = app.mode === 'flight' ? flight : story;
    ctl.update(dt, t);
    const tel = ctl.tel;
    const alt = tel.alt01;
    const env = palette.at(alt);

    camera.getWorldDirection(forward);
    const light = lightState(tel.altM, azimuthOf([forward.x, forward.y, forward.z]), { reducedMotion: app.reduced });
    exposure = adaptExposure(exposure, light.exposureTarget, rawDt, snapExposure);
    snapExposure = false;
    lastLight = light;
    shared.uSunDir.value.fromArray(light.keyDir);

    const cy = camera.position.y;
    const inCloud = smoothstep(118, 134, cy) * (1 - smoothstep(160, 180, cy));
    const [fr, fg, fb] = toneMapColor(light.horizonRadiance, exposure);
    shared.uFogColor.value.setRGB(fr, fg, fb).lerp(env.cloudLight, inCloud * 0.9);
    shared.uFogNear.value = lerp(env.near, 2, inCloud);
    shared.uFogFar.value = lerp(env.far, 210, inCloud);

    sky.update({ camera, light, exposure, pixelRatio: quality.dpr, heightPx: renderer.domElement.height, altM: tel.altM, urbanGround });
    const pixelAngle = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, renderer.domElement.height);
    const groundFade = 1 - smoothstep(GROUND_FADE_FROM_M, GROUND_FADE_TO_M, tel.altM);
    const worldFade = 1 - smoothstep(0.7, 0.8, alt);
    terrain.setOpacity(groundFade);
    if (groundFade > 0.01) terrain.update({ camera, light, exposure, altM: tel.altM, pixelAngle, urbanGround });
    airfield.group.visible = groundFade > 0.01;
    if (groundFade > 0.01) airfield.update({ camera, time: t, reduced: app.reduced, opacity: groundFade, altM: tel.altM, pixelAngle, pixelRatio: quality.dpr });
    clouds.apply(env, cy, worldFade);
    clouds.update(camera, dt);
    waypoints.group.visible = alt < 0.76;
    waypoints.update(camera, t, dt, app.mode === 'story' ? story.activeWaypoint : -1, story.u);

    bloom.enabled = quality.bloom;
    bloom.strength = env.bloom;
    bloom.threshold = env.bloomT;
    final.uniforms.uTime.value = t;
    final.uniforms.uVignette.value = env.vignette;
    final.uniforms.uEdge.value = env.edge;
    final.uniforms.uEdgeColor.value = env.edgeColor;
    const shading = app.mode === 'story';
    final.uniforms.uShade.value[0] = shading ? TEXT_SHADE.kicker : 0;
    final.uniforms.uShade.value[1] = shading ? TEXT_SHADE.meta : 0;
    if (shading) {
      shadeBehind('#top .kicker', final.uniforms.uShadeA.value);
      shadeBehind('#top .hero-meta', final.uniforms.uShadeB.value);
      final.uniforms.uShadeSoft.value = TEXT_SHADE_SOFT_PX * quality.dpr;
    }
    if (glitchPeak > 0) {
      glitchT += dt;
      const k = glitchT / glitchDur;
      glitch = k >= 1 ? 0 : glitchPeak * Math.sin(Math.PI * k);
      if (k >= 1) glitchPeak = 0;
    }
    final.uniforms.uGlitch.value = glitch;

    atmosphere.update(renderer, tel.altM);
    composer.render(dt);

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

  for (const u of [0.04, 0.12, 0.2, 0.26, 0.33, 0.45, 0.58, 0.7, 0.8, 0.9, 1]) {
    story.u = story.uTarget = u;
    story.snap();
    snapExposure = true;
    update(0.016, 0, 0.016);
  }
  story.u = story.uTarget = 0;
  story.uVel = 0;
  story.snap();
  snapExposure = true;
  update(0.016, 0, 0.016);
  glitch = 0;
  glitchPeak = 0;
  for (const it of waypoints.items) { it.flash = 0; it.passed = false; }
  step(1, 'warmed');

  return {
    renderer,
    scene,
    camera,
    composer,
    atmosphere,
    parts: { terrain, airfield, plane, route, waypoints, clouds, sky },
    story,
    flight,
    quality,
    update,
    resize,
    pulseGlitch,
    get telemetry() { return (app.mode === 'flight' ? flight : story).tel; },
    get light() { return lastLight; },
    get exposure() { return exposure; },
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
      snapExposure = true;
    },
    setGold(on) {
      app.gold = on;
      plane.setGold(on);
    },
    damp,
  };
}

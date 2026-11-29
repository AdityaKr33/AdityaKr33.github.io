import * as THREE from 'three';
import { mulberry32 } from '../core/math.js';
import { shared, FOG_PARS, fogUniforms } from './shared.js';

function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const rand = mulberry32(11);
  for (let i = 0; i < 54; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.75) * 74;
    const x = 128 + Math.cos(a) * r * 1.2;
    const y = 136 + Math.sin(a) * r * 0.55 - rand() * 18;
    const s = 26 + rand() * 46;
    const grd = g.createRadialGradient(x, y, 0, x, y, s);
    grd.addColorStop(0, 'rgba(255,255,255,0.5)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.22)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }
  // Fade to nothing at the border so no quad edge ever shows.
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(128, 128, 70, 128, 128, 128);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function floorTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rand = mulberry32(23);
  // Draw blobs wrapped at the edges so the texture tiles seamlessly.
  for (let i = 0; i < 260; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const s = 18 + rand() * 60;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
      grd.addColorStop(0, 'rgba(255,255,255,0.22)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createClouds({ count = 300, lowCount = 30 } = {}) {
  const rand = mulberry32(314);
  const total = count + lowCount;
  const offsets = new Float32Array(total * 3);
  const data = new Float32Array(total * 4);
  const tmpOff = new Float32Array(total * 3);
  const tmpData = new Float32Array(total * 4);

  for (let i = 0; i < total; i++) {
    let x; let y; let z; let s;
    if (i < count) {
      // The deck: thick where the climb crosses it, then a sea of cloud under the cruise.
      const dense = i < count * 0.2;
      if (dense) {
        x = 40 + (rand() - 0.5) * 260;
        z = -510 + (rand() - 0.5) * 220;
      } else {
        x = (rand() - 0.5) * 1500;
        z = -260 - rand() * 1500;
      }
      y = 128 + rand() * 40;
      s = 34 + rand() * 80;
    } else {
      x = (rand() - 0.5) * 900;
      z = 80 - rand() * 760;
      if (Math.abs(x) < 70 && z > -260) x += Math.sign(x || 1) * 120;
      y = 58 + rand() * 46;
      s = 22 + rand() * 40;
    }
    offsets.set([x, y, z], i * 3);
    data.set([s, (rand() - 0.5) * 0.5, 0.75 + rand() * 0.25, rand() < 0.5 ? 0 : 1], i * 4);
  }

  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  geo.setAttribute('uv', base.attributes.uv);
  const aOffset = new THREE.InstancedBufferAttribute(offsets, 3);
  const aData = new THREE.InstancedBufferAttribute(data, 4);
  aOffset.setUsage(THREE.DynamicDrawUsage);
  aData.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aOffset', aOffset);
  geo.setAttribute('aData', aData);
  geo.instanceCount = total;

  const uniforms = {
    uMap: { value: puffTexture() },
    uLight: { value: new THREE.Color('#fffaf1') },
    uShade: { value: new THREE.Color('#dccdb5') },
    uRim: { value: new THREE.Color('#4fd2ff') },
    uOpacity: { value: 1 },
    uGroundFade: { value: 0 },
    uSunDir: shared.uSunDir,
    ...fogUniforms(),
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec4 aData;
      uniform float uGroundFade;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vFogDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
        float s = aData.x;
        float d = -mv.z;
        // Puffs right in front of the lens fade early: up close they are just huge soft blurs.
        float alpha = aData.z * smoothstep(s * 0.35, s * 0.9 + 8.0, d);
        // From the runway only nearer clouds show: the far deck, seen from below, reads as murky smudges.
        alpha *= 1.0 - uGroundFade * smoothstep(240.0, 480.0, d);
        if (alpha < 0.003) {
          // Too close or too far to see: collapse the quad so it costs no fill at all.
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vUv = vec2(0.0);
          vAlpha = 0.0;
          vFogDepth = 0.0;
          return;
        }
        float c = cos(aData.y);
        float sn = sin(aData.y);
        vec2 p = position.xy * vec2(1.75, 1.0);
        p = vec2(c * p.x - sn * p.y, sn * p.x + c * p.y);
        mv.xy += p * s;
        gl_Position = projectionMatrix * mv;
        vUv = vec2(aData.w > 0.5 ? 1.0 - uv.x : uv.x, uv.y);
        vFogDepth = d;
        vAlpha = alpha;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uLight;
      uniform vec3 uShade;
      uniform vec3 uRim;
      uniform float uOpacity;
      ${FOG_PARS}
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float density = texture2D(uMap, vUv).a;
        // A steep alpha curve gives each puff a defined silhouette instead of a soft smear.
        float a = smoothstep(0.06, 0.42, density) * vAlpha * uOpacity;
        if (a < 0.004) discard;
        vec3 col = mix(uShade, uLight, smoothstep(0.18, 0.8, vUv.y));
        // A coloured silver lining where the cloud thins out.
        col = mix(col, uRim, smoothstep(0.4, 0.1, density) * 0.6);
        float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, a * (1.0 - fog * 0.55));
      }`,
  });
  const puffs = new THREE.Mesh(geo, mat);
  puffs.frustumCulled = false;
  puffs.renderOrder = 2;

  // Cloud floor seen from above: fills the horizon so the sea of cloud never ends.
  const floorUniforms = {
    uMap: { value: floorTexture() },
    uLight: uniforms.uLight,
    uOpacity: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    ...fogUniforms(),
  };
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: floorUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying float vFogDepth;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          vec4 mv = viewMatrix * w;
          vFogDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uLight;
        uniform float uOpacity;
        uniform vec3 uCam;
        ${FOG_PARS}
        varying vec3 vWorld;
        void main() {
          float n = texture2D(uMap, vWorld.xz / 520.0).a + texture2D(uMap, vWorld.xz / 1900.0 + 0.37).a;
          float near = smoothstep(260.0, 900.0, distance(vWorld.xz, uCam.xz));
          float a = clamp(0.55 + n * 0.9, 0.0, 1.0) * near * uOpacity;
          float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
          vec3 col = mix(uLight * (0.9 + n * 0.12), uFogColor, fog);
          gl_FragColor = vec4(col, a);
        }`,
    }),
  );
  floor.position.y = 150;
  floor.renderOrder = 1;
  floor.frustumCulled = false;

  const group = new THREE.Group();
  group.add(floor, puffs);

  let sortTimer = 0;
  const order = Array.from({ length: total }, (_, i) => i);
  const dist = new Float32Array(total);

  function sort(camera) {
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const off = aOffset.array;
    for (let i = 0; i < total; i++) {
      const dx = off[i * 3] - cx;
      const dy = off[i * 3 + 1] - cy;
      const dz = off[i * 3 + 2] - cz;
      dist[i] = dx * dx + dy * dy + dz * dz;
    }
    order.sort((a, b) => dist[b] - dist[a]);
    const d = aData.array;
    for (let k = 0; k < total; k++) {
      const i = order[k];
      tmpOff[k * 3] = off[i * 3]; tmpOff[k * 3 + 1] = off[i * 3 + 1]; tmpOff[k * 3 + 2] = off[i * 3 + 2];
      tmpData[k * 4] = d[i * 4]; tmpData[k * 4 + 1] = d[i * 4 + 1]; tmpData[k * 4 + 2] = d[i * 4 + 2]; tmpData[k * 4 + 3] = d[i * 4 + 3];
    }
    off.set(tmpOff);
    d.set(tmpData);
    for (let k = 0; k < total; k++) order[k] = k;
    aOffset.needsUpdate = true;
    aData.needsUpdate = true;
  }

  return {
    group,
    apply(env, camY, fade) {
      uniforms.uLight.value.copy(env.cloudLight);
      uniforms.uShade.value.copy(env.cloudShade);
      uniforms.uRim.value.copy(env.rim);
      uniforms.uOpacity.value = fade;
      uniforms.uGroundFade.value = 1 - Math.min(1, Math.max(0, (camY - 25) / 85));
      floorUniforms.uOpacity.value = Math.min(1, Math.max(0, (camY - 170) / 50)) * fade;
      group.visible = fade > 0.01;
    },
    update(camera, dt) {
      floorUniforms.uCam.value.copy(camera.position);
      sortTimer -= dt;
      if (sortTimer <= 0) {
        sortTimer = 0.2;
        sort(camera);
      }
    },
  };
}

import * as THREE from 'three';

// Uniform objects shared by every custom material, so one write updates the whole world.
export const shared = {
  uTime: { value: 0 },
  uFogColor: { value: new THREE.Color('#efe4cf') },
  uFogNear: { value: 80 },
  uFogFar: { value: 1100 },
  uSunDir: { value: new THREE.Vector3(-0.42, 0.5, -0.76).normalize() },
};

export const FOG_PARS = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying float vFogDepth;
`;

export const fogUniforms = () => ({
  uFogColor: shared.uFogColor,
  uFogNear: shared.uFogNear,
  uFogFar: shared.uFogFar,
});

export const RUNWAY = { halfWidth: 6, zNear: 46, zFar: -96, height: 1.8 };

import * as THREE from 'three';
import { shared, RUNWAY } from './shared.js';

// A control tower, a hangar and runway lights, drawn like an architect's sketch: cream solids, brown lines.
export function createAirfield() {
  const group = new THREE.Group();
  const solid = new THREE.ShaderMaterial({
    uniforms: { uSunDir: shared.uSunDir, uColor: { value: new THREE.Color('#163338') }, uShade: { value: new THREE.Color('#071316') } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      void main() { vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir, uColor, uShade;
      varying vec3 vN;
      void main() { float l = clamp(dot(normalize(vN), normalize(uSunDir)), 0.0, 1.0); gl_FragColor = vec4(mix(uShade, uColor, 0.4 + 0.6 * l), 1.0); }`,
  });
  const lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#36e0c8'), transparent: true, opacity: 0.55 });
  const goldMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc46b') });

  function add(geo, x, y, z, mat = solid) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), lineMat);
    e.position.copy(m.position);
    group.add(e);
    return m;
  }

  const gy = RUNWAY.height;
  // Control tower and hangar sit across the field on the right, framing the plane.
  const TX = 44;
  const TZ = -34;
  add(new THREE.CylinderGeometry(1.1, 1.4, 11, 8), TX, gy + 5.5, TZ);
  add(new THREE.CylinderGeometry(2.6, 2.0, 2.6, 8), TX, gy + 12.3, TZ);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.42, 0.9, 8, 1, true), goldMat);
  band.position.set(TX, gy + 12.4, TZ);
  group.add(band);
  add(new THREE.ConeGeometry(2.9, 1.2, 8), TX, gy + 14.2, TZ);

  // Hangar with a barrel roof.
  add(new THREE.BoxGeometry(14, 4.5, 11), 50, gy + 2.25, -76);
  const roof = new THREE.CylinderGeometry(5.5, 5.5, 14, 16, 1, false, 0, Math.PI);
  roof.rotateZ(Math.PI / 2); // axis along the hangar's 14 m length, open half facing down
  add(roof, 50, gy + 4.5, -76);

  // Edge lights in aqua-white, approach lights in amber: the only warm points on the ground.
  const lights = (pts, color, size) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(color), size, sizeAttenuation: false, transparent: true, opacity: 1, depthWrite: false })));
  };
  const edge = [];
  for (let z = RUNWAY.zNear; z >= RUNWAY.zFar; z -= 9) edge.push(-RUNWAY.halfWidth - 0.6, gy + 0.15, z, RUNWAY.halfWidth + 0.6, gy + 0.15, z);
  lights(edge, '#d2fff6', 3);
  const approach = [];
  for (let i = 1; i <= 7; i++) for (const x of [-1.6, 0, 1.6]) approach.push(x, gy + 0.15, RUNWAY.zNear + i * 6);
  lights(approach, '#ffc46b', 3.2);

  return { group };
}

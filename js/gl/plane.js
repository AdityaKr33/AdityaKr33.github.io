import * as THREE from 'three';
import { shared } from './shared.js';
import { ACCENT } from './palette.js';

// A folded paper dart, nose pointing to -Z. Units: 1 = 100 mm, so the span is 190 mm.
export const V = {
  nose: [0, 0.02, -1.0],
  tail: [0, 0.0, 1.0],
  innerL: [-0.32, 0.035, 1.0],
  innerR: [0.32, 0.035, 1.0],
  tipL: [-0.95, 0.165, 0.98],
  tipR: [0.95, 0.165, 0.98],
  keel: [0, -0.27, 0.92],
};

const FACES = [
  ['nose', 'innerL', 'tail'],
  ['nose', 'tipL', 'innerL'],
  ['nose', 'tail', 'innerR'],
  ['nose', 'innerR', 'tipR'],
  ['nose', 'keel', 'tail'],
];

export function createPlane() {
  const positions = [];
  for (const f of FACES) for (const k of f) positions.push(...V[k]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();

  // Dark iridescent glass, after Active Theory's ring: a teal-black body whose edges
  // shimmer teal → cyan → electric blue with the viewing angle.
  const uniforms = {
    uReveal: { value: 1 },
    uSunDir: shared.uSunDir,
    uTime: shared.uTime,
    uPaper: { value: new THREE.Color('#1e4a50') },
    uShade: { value: new THREE.Color('#081619') },
    uGold: { value: ACCENT.aqua.clone() },
    uTeal: { value: ACCENT.teal.clone() },
    uCyan: { value: ACCENT.cyan.clone() },
    uBlue: { value: ACCENT.blue.clone() },
    uAmber: { value: ACCENT.amber.clone() },
    uGoldMode: { value: 0 },
    uOpacity: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    transparent: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vLocal;
      varying vec3 vView;
      void main() {
        vLocal = position;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vView = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uReveal, uTime, uGoldMode;
      uniform vec3 uSunDir;
      uniform vec3 uPaper, uShade, uGold, uTeal, uCyan, uBlue, uAmber;
      varying vec3 vNormal;
      varying vec3 vLocal;
      varying vec3 vView;
      vec3 irid(float t) {
        t = fract(t);
        return t < 0.5 ? mix(uTeal, uCyan, t * 2.0) : mix(uCyan, uBlue, (t - 0.5) * 2.0);
      }
      void main() {
        // The glass "prints" from tail to nose, with a bright edge at the print line.
        float front = mix(1.15, -1.15, uReveal);
        if (vLocal.z < front) discard;
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        float l = clamp(dot(n, normalize(uSunDir)), 0.0, 1.0);
        float hemi = n.y * 0.5 + 0.5;
        float ndv = abs(dot(n, normalize(vView)));
        float rim = pow(1.0 - ndv, 2.0);
        vec3 col = mix(uShade, uPaper, 0.2 + 0.55 * l + 0.25 * hemi);
        col += irid(rim * 1.3 + vLocal.z * 0.22 + uTime * 0.04) * (0.12 + rim * 0.95);
        vec3 gold = uAmber * (0.35 + 0.65 * l) + uAmber * rim * 0.8;
        col = mix(col, gold, uGoldMode);
        float edge = 1.0 - smoothstep(0.0, 0.07, vLocal.z - front);
        col = mix(col, uGold * 1.4, edge * step(0.001, 1.0 - uReveal));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);

  // Fold lines: drawn gold as a blueprint, then settle to a thin brown crease line.
  const edgesGeo = new THREE.EdgesGeometry(geo, 1);
  const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#36e0c8'), transparent: true, opacity: 1, depthWrite: false });
  const edges = new THREE.LineSegments(edgesGeo, edgeMat);
  edges.renderOrder = 3;

  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(mesh, edges);
  group.add(body);

  // Named points for labels and callouts.
  const anchors = {};
  for (const [k, v] of Object.entries(V)) {
    const o = new THREE.Object3D();
    o.position.set(...v);
    body.add(o);
    anchors[k] = o;
  }
  anchors.leftTip = anchors.tipL;
  anchors.rightTip = anchors.tipR;

  // Soft shadow under the plane while it is near the ground.
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sg = sc.getContext('2d');
  const grd = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,0.42)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = grd;
  sg.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(sc);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: 0x000000, opacity: 0.8 }),
  );
  shadow.renderOrder = 1;

  const _m = new THREE.Matrix4();
  const _r = new THREE.Vector3();
  const _u = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);

  return {
    group,
    body,
    mesh,
    edges,
    anchors,
    shadow,
    uniforms,
    edgeMat,
    // Point the nose along `forward`, then roll by `bank` (positive = right wing down).
    setPose(position, forward, bank = 0, pitchExtra = 0) {
      group.position.copy(position);
      _r.crossVectors(forward, UP);
      if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0);
      _r.normalize();
      _u.crossVectors(_r, forward).normalize();
      _b.copy(forward).negate();
      _m.makeBasis(_r, _u, _b);
      group.quaternion.setFromRotationMatrix(_m);
      _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -bank);
      group.quaternion.multiply(_q);
      if (pitchExtra) {
        _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchExtra);
        group.quaternion.multiply(_q);
      }
    },
    setShadow(groundY, height) {
      const k = Math.max(0, 1 - height / 26);
      shadow.visible = k > 0.01;
      shadow.position.set(group.position.x, groundY + 0.05, group.position.z);
      shadow.scale.setScalar(1 + height * 0.08);
      shadow.material.opacity = 0.75 * k;
    },
    setGold(on) { uniforms.uGoldMode.value = on ? 1 : 0; },
  };
}

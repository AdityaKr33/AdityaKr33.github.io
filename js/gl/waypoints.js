import * as THREE from 'three';
import { drawPanel, loadImage } from '../ui/poster.js';
import { smoothstep } from '../core/math.js';
import { accent } from '../ui/accent.js';

const WHITE = new THREE.Color(1, 1, 1);
const _accent = new THREE.Color();

export const WORK_U = [0.3, 0.72];

async function fontsReady() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('700 22px "B612 Mono"'),
        document.fonts.load('700 96px "Hubot Sans"'),
        document.fonts.load('400 28px "IBM Plex Sans"'),
      ]),
      new Promise((r) => setTimeout(r, 3500)),
    ]);
  } catch { /* draw with fallbacks */ }
}

// One waypoint per project along the cruise. Each is a hologram panel (the project's screenshot)
// framed by a glowing ring on the route, sitting at the END of that project's slice of the scroll:
// it appears far ahead, grows as you approach, and you fly through it just as the next project
// takes over the card.
export async function createWaypoints({ route, projects, onProgress, anisotropy = 4 }) {
  const group = new THREE.Group();
  const N = projects.length;
  await fontsReady();
  let loaded = 0;
  const images = await Promise.all(projects.map((p) => loadImage(p.image).then((img) => {
    loaded += 1;
    onProgress?.(loaded / N);
    return img;
  })));

  const RING_R = 11;
  const ringGeo = new THREE.TorusGeometry(RING_R, 0.09, 10, 160);
  const items = projects.map((p, i) => {
    const u = WORK_U[0] + ((i + 1) / N) * (WORK_U[1] - WORK_U[0]) - 0.004;
    const pos = route.curve.getPointAt(u);
    const tan = route.curve.getTangentAt(u);

    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#36e0c8'), transparent: true, opacity: 0.95, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(pos);
    ring.lookAt(pos.clone().add(tan));
    group.add(ring);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 640;
    drawPanel(canvas, { project: p, index: i, total: N, image: images[i] });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 10),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
    );
    panel.position.copy(pos);
    panel.userData.slug = p.slug;
    panel.renderOrder = 6;
    group.add(panel);

    return { u, pos, ring, ringMat, panel, flash: 0, passed: false };
  });

  const panels = items.map((it) => it.panel);
  const _v = new THREE.Vector3();

  return {
    group,
    items,
    images,
    update(camera, t, dt, active, headU) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const nowPassed = headU >= it.u;
        if (nowPassed && !it.passed) it.flash = 1;
        it.passed = nowPassed;
        it.flash = Math.max(0, it.flash - dt * 1.4);
        // The rings wear the page's accent (blue at cruise) and flash white as the plane passes through.
        _accent.setRGB(accent.rgb[0] / 255, accent.rgb[1] / 255, accent.rgb[2] / 255, THREE.SRGBColorSpace);
        it.ringMat.color.copy(_accent).lerp(WHITE, it.flash);
        it.ring.scale.setScalar(1 + it.flash * 0.15);

        const d = _v.copy(it.pos).sub(camera.position).length();
        // Readable from ~420 units out; gone before the camera reaches it.
        const vis = smoothstep(24, 46, d) * (1 - smoothstep(420, 620, d));
        // Rings fade out with distance too, or far-off ones hang in the sky as stray circles.
        const far = 1 - smoothstep(520, 760, d);
        it.ringMat.opacity = 0.95 * smoothstep(14, 34, d) * far;
        it.ring.visible = it.ringMat.opacity > 0.01;
        it.panel.material.opacity = (i === active ? 1 : 0.7) * vis;
        it.panel.visible = it.panel.material.opacity > 0.01;
        it.panel.position.copy(it.pos);
        it.panel.position.y += Math.sin(t * 0.7 + i * 1.7) * 0.35;
        it.panel.quaternion.copy(camera.quaternion);
      }
    },
    pick(raycaster) {
      const hit = raycaster.intersectObjects(panels.filter((p) => p.visible && p.material.opacity > 0.3), false)[0];
      return hit ? hit.object.userData.slug : null;
    },
  };
}

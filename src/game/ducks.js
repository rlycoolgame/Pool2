// Rubber ducks: the thing you collect. They drift around the three pools, bob on the
// waves and get collected by swimming (or diving) into them.
import * as THREE from '../../vendor/three.min.js';
import { Batch, M, L } from '../world/builder.js';
import { LAYER } from '../core/layers.js';
import { POOLS, waveHeight } from '../core/config.js';
import { makeSurfaceMaterial } from '../shaders/surface.js';

const YEL = M(L.PLASTIC, 0xf7c81e, 0.34);
const ORG = M(L.PLASTIC, 0xf07a1a, 0.4);
const BLK = M(L.PLASTIC, 0x101214, 0.25);
const S = 1.9;

function duckGeometry() {
  const b = new Batch('duck');
  b.sphere(0, 0.052 * S, 0, 0.105 * S, 0.075 * S, 0.14 * S, 12, 8, YEL);
  b.sphere(0, 0.095 * S, 0.105 * S, 0.05 * S, 0.04 * S, 0.06 * S, 8, 6, YEL);       // tail
  b.sphere(0, 0.155 * S, -0.085 * S, 0.066 * S, 0.064 * S, 0.066 * S, 12, 8, YEL);  // head
  b.cyl(0, 0.148 * S, -0.19 * S, 0.014 * S, 0.06 * S, 8, ORG, { axis: 'z', r2: 0.03 * S });
  for (const s of [-1, 1]) {
    b.sphere(s * 0.034 * S, 0.175 * S, -0.128 * S, 0.013 * S, 0.013 * S, 0.013 * S, 6, 4, BLK);
    b.sphere(s * 0.095 * S, 0.07 * S, 0.02 * S, 0.03 * S, 0.045 * S, 0.08 * S, 8, 6, YEL);   // wings
  }
  return b.build();
}

export class Ducks {
  constructor(engine, count) {
    this.engine = engine;
    this.count = count;
    this.geo = duckGeometry();
    this.mat = engine.registerMaterial(makeSurfaceMaterial({ name: 'duck', defines: { DYNAMIC: 1 } }, engine.q), 'surface', { defines: { DYNAMIC: 1 } });
    this.items = [];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.layers.set(LAYER.DYNAMIC);
      mesh.rotation.order = 'YXZ';
      mesh.name = 'duck' + i;
      engine.scene.add(mesh);
      this.items.push({ mesh, pool: POOLS[0], x: 0, z: 0, yaw: 0, tx: 0, tz: 0, speed: 0, timer: 0, active: true, phase: Math.random() * 6.28 });
    }
    this.reset();
  }

  reset() {
    const areas = POOLS.map((p) => (p.maxX - p.minX) * (p.maxZ - p.minZ));
    const total = areas.reduce((a, b) => a + b, 0);
    for (let i = 0; i < this.items.length; i++) {
      const d = this.items[i];
      let r = ((i + 0.5) / this.items.length) * total, pi = 0;
      while (pi < POOLS.length - 1 && r > areas[pi]) { r -= areas[pi]; pi++; }
      const p = d.pool = POOLS[pi];
      d.x = p.minX + 1.2 + Math.random() * (p.maxX - p.minX - 2.4);
      d.z = p.minZ + 1.2 + Math.random() * (p.maxZ - p.minZ - 2.4);
      d.yaw = Math.random() * 6.28;
      d.speed = 0.18 + Math.random() * 0.25;
      d.timer = Math.random() * 4;
      d.active = true;
      d.mesh.visible = true;
      d.mesh.scale.setScalar(1);
    }
  }

  // Returns the number of ducks collected this frame.
  update(dt, t, player, onCollect) {
    let got = 0;
    const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
    for (let i = 0; i < this.items.length; i++) {
      const d = this.items[i];
      if (!d.active) continue;
      const p = d.pool;
      d.timer -= dt;
      if (d.timer <= 0) {
        d.timer = 2 + Math.random() * 5;
        d.yaw += (Math.random() - 0.5) * 2.6;
        d.speed = Math.random() < 0.25 ? 0 : 0.15 + Math.random() * 0.3;
      }
      d.x += -Math.sin(d.yaw) * d.speed * dt;
      d.z += -Math.cos(d.yaw) * d.speed * dt;
      const m = 0.9;
      if (d.x < p.minX + m) { d.x = p.minX + m; d.yaw = -d.yaw; }
      if (d.x > p.maxX - m) { d.x = p.maxX - m; d.yaw = -d.yaw; }
      if (d.z < p.minZ + m) { d.z = p.minZ + m; d.yaw = Math.PI - d.yaw; }
      if (d.z > p.maxZ - m) { d.z = p.maxZ - m; d.yaw = Math.PI - d.yaw; }
      const h = waveHeight(d.x, d.z, t);
      const gx = (waveHeight(d.x + 0.35, d.z, t) - waveHeight(d.x - 0.35, d.z, t)) / 0.7;
      const gz = (waveHeight(d.x, d.z + 0.35, t) - waveHeight(d.x, d.z - 0.35, t)) / 0.7;
      const mesh = d.mesh;
      mesh.position.set(d.x, h - 0.02 + Math.sin(t * 2.1 + d.phase) * 0.008, d.z);
      mesh.rotation.set(gz * 5 + Math.sin(t * 1.7 + d.phase) * 0.05, d.yaw, -gx * 5 + Math.cos(t * 1.3 + d.phase) * 0.05);
      const dx = d.x - px, dz = d.z - pz;
      if (dx * dx + dz * dz < 0.85 * 0.85 && py < 0.9 && py > -2.2) {
        d.active = false;
        mesh.visible = false;
        got++;
        if (onCollect) onCollect(d);
      }
    }
    return got;
  }
}

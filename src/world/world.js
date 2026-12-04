// World assembly: owns the geometry batches, the decal/window batches, the collision
// description used by the game, and turns everything into meshes when building is done.
import * as THREE from '../../vendor/three.min.js';
import { Batch, DecalBatch } from './builder.js';
import { LAYER } from '../core/layers.js';
import { DECK_Y, HALL, POOLS } from '../core/config.js';
import { makeSurfaceMaterial, makeWindowMaterial, makeDecalMaterial, makeContactShadowMaterial } from '../shaders/surface.js';
import { makeWaterMaterial } from '../shaders/water.js';
import { buildAtlas, Scoreboard } from './atlas.js';
import { buildHall } from './hall.js';
import { buildPools, buildWater } from './pools.js';
import { buildDiving } from './diving.js';
import { buildProps } from './props.js';

export class World {
  constructor(engine) {
    this.engine = engine;
    this.batches = new Map();
    this.windows = new DecalBatch();
    this.decals = new DecalBatch();
    this.contact = new DecalBatch();
    this.boardDecals = new DecalBatch();
    this.atlas = buildAtlas();
    this.scoreboard = new Scoreboard();
    // collision / gameplay description
    this.walk = [];     // walkable rectangles: {x0,x1,z0,z1,y0,y1,axis}
    this.walls = [];    // solid boxes: {x0,x1,z0,z1,y0,y1}
    this.ladders = [];  // climb-out points: {x,z,nx,nz,pool}
    this.boards = [];   // springboards
    this.spawn = { x: 30.5, y: DECK_Y, z: 0, yaw: Math.PI / 2 };
    this.duckSpawns = [];
  }

  batch(name, layer, opts) {
    let b = this.batches.get(name);
    if (!b) {
      b = new Batch(name);
      b.layer = layer === undefined ? LAYER.WORLD : layer;
      b.opts = opts || {};
      b.contact = this.contact;
      this.batches.set(name, b);
    }
    return b;
  }

  // Glowing frosted pane. p0..p3 bottom-left, bottom-right, top-right, top-left.
  pane(p0, p1, p2, p3, glow, facing) {
    const w = this.windows;
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const flip = facing && (nx * facing[0] + ny * facing[1] + nz * facing[2]) < 0;
    const base = w.n;
    const pts = flip ? [p1, p0, p3, p2] : [p0, p1, p2, p3];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];   // the shader only uses the uv for the edge gasket
    for (let i = 0; i < 4; i++) w.dv(pts[i][0], pts[i][1], pts[i][2], uvs[i][0], uvs[i][1], glow[0], glow[1], glow[2], i < 2 ? 0 : 1);
    w.quadI(base, base + 1, base + 2, base + 3);
  }

  // Printed decal from the atlas. `right` and `up` are unit vectors in world space.
  decal(name, c, right, up, width, height, tint, a) {
    const r = this.atlas.get(name);
    const t = tint || [1, 1, 1], al = a === undefined ? 1 : a;
    const hx = right[0] * width / 2, hy = right[1] * width / 2, hz = right[2] * width / 2;
    const vx = up[0] * height / 2, vy = up[1] * height / 2, vz = up[2] * height / 2;
    this.decals.rect(
      [c[0] - hx - vx, c[1] - hy - vy, c[2] - hz - vz], [c[0] + hx - vx, c[1] + hy - vy, c[2] + hz - vz],
      [c[0] + hx + vx, c[1] + hy + vy, c[2] + hz + vz], [c[0] - hx + vx, c[1] - hy + vy, c[2] - hz + vz],
      r.uv, t[0], t[1], t[2], al);
  }
  // Decal lying on the deck, rotated by `ang` (0 = readable when facing north).
  floorDecal(name, x, z, width, height, ang, y) {
    const cs = Math.cos(ang || 0), sn = Math.sin(ang || 0);
    this.decal(name, [x, (y === undefined ? DECK_Y : y) + 0.004, z], [cs, 0, -sn], [-sn, 0, -cs], width, height);
  }
  // Same, but sized by the letter height (width follows the atlas aspect ratio).
  floorDecalA(name, x, z, height, ang, y) {
    const r = this.atlas.get(name);
    this.floorDecal(name, x, z, height * r.w / r.h, height, ang, y);
  }
  // Upright decal on a wall. dir is the direction the sign faces: 'x+', 'x-', 'z+', 'z-'.
  wallDecal(name, x, y, z, width, height, dir, tint, a) {
    const R = { 'z-': [-1, 0, 0], 'z+': [1, 0, 0], 'x-': [0, 0, 1], 'x+': [0, 0, -1] }[dir];
    this.decal(name, [x, y, z], R, [0, 1, 0], width, height, tint, a);
  }

  // Walkable rectangle. Ramps (axis 'x' or 'z') interpolate from y0 at the low coordinate
  // to y1 at the high coordinate of that axis.
  addWalk(x0, x1, z0, z1, y0, y1, axis, extra) {
    if (y1 === undefined) y1 = y0;
    let xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
    if (axis === 'x' && x0 > x1) { const t = y0; y0 = y1; y1 = t; }
    if (axis === 'z' && z0 > z1) { const t = y0; y0 = y1; y1 = t; }
    const r = Object.assign({ x0: xa, x1: xb, z0: za, z1: zb, y0, y1, axis: axis || null }, extra || {});
    this.walk.push(r);
    return r;
  }
  addWall(x0, x1, z0, z1, y0, y1) {
    this.walls.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1 });
  }

  build() {
    buildHall(this);
    buildPools(this);
    buildDiving(this);
    buildProps(this);
    this.finish();
  }

  finish() {
    const engine = this.engine, q = engine.q, scene = engine.scene;
    const mk = (opts) => engine.registerMaterial(makeSurfaceMaterial(opts, q), 'surface', opts);
    const mWorld = mk({ name: 'world', defines: { STATIC_AO: 1 } });
    const mWobble = mk({ name: 'fittings', defines: { STATIC_AO: 1, WOBBLE: 1 } });
    const mPennant = mk({ name: 'pennants', defines: { PENNANT: 1 }, side: THREE.DoubleSide });
    const mats = { world: mWorld, wobble: mWobble, pennant: mPennant };

    for (const b of this.batches.values()) {
      if (!b.n) continue;
      const o = b.opts;
      let mat = mWorld;
      if (o.mat === 'wobble') mat = mWobble;
      else if (o.mat === 'pennant') mat = mPennant;
      else if (o.mat === 'rope') {
        mat = mk({ name: 'rope-' + b.name, defines: { LANE_ROPE: 1 }, uniforms: { uRopeRect: { value: new THREE.Vector4(o.minX, o.maxX, o.warm ? 1 : 0, 0) } } });
      } else if (o.mat === 'poolShell') {
        mat = mk({ name: 'shell-' + o.pool.id, defines: { POOL_INTERIOR: 1 }, uniforms: engine.poolData[o.poolIndex].uniforms });
      }
      const mesh = new THREE.Mesh(b.build(), mat);
      mesh.name = b.name;
      mesh.layers.set(b.layer);
      mesh.matrixAutoUpdate = false;
      mesh.userData.minDetail = o.minDetail || 0;
      if (o.minDetail && q.detail < o.minDetail) mesh.visible = false;
      scene.add(mesh);
      if (o.mat === 'poolShell') engine.poolShells.push(mesh);
    }

    // glowing windows
    const winMesh = new THREE.Mesh(this.windows.build(), makeWindowMaterial());
    winMesh.layers.set(LAYER.NOSHADOW);
    winMesh.matrixAutoUpdate = false;
    winMesh.name = 'windows';
    scene.add(winMesh);

    // printed decals + contact shadows
    const decalMat = makeDecalMaterial(this.atlas.texture());
    decalMat.side = THREE.DoubleSide;
    const dm = new THREE.Mesh(this.decals.build(), decalMat);
    dm.layers.set(LAYER.VIEWONLY);
    dm.matrixAutoUpdate = false;
    dm.renderOrder = 2;
    dm.name = 'decals';
    scene.add(dm);
    const cs = new THREE.Mesh(this.contact.build(), makeContactShadowMaterial());
    cs.layers.set(LAYER.VIEWONLY);
    cs.matrixAutoUpdate = false;
    cs.renderOrder = 1;
    cs.name = 'contactShadows';
    scene.add(cs);
    if (this.boardDecals.n) {
      const bm = new THREE.Mesh(this.boardDecals.build(), makeDecalMaterial(this.scoreboard.texture));
      bm.layers.set(LAYER.NOSHADOW);
      bm.matrixAutoUpdate = false;
      bm.name = 'scoreboard';
      scene.add(bm);
    }

    buildWater(this);
  }

  // Height of the ground the player can stand on at (x, z), given their current feet height.
  // The walkable rectangle that was chosen is left in this.lastRect.
  groundAt(x, z, feetY, stepUp) {
    let best = -1e9;
    this.lastRect = null;
    const pool = this.poolAt(x, z);
    if (pool) {
      const t = (x - pool.minX) / (pool.maxX - pool.minX);
      best = -(pool.depth0 + (pool.depth1 - pool.depth0) * t);
    } else if (x > HALL.minX + 0.3 && x < HALL.maxX - 0.3 && z > HALL.minZ + 0.3 && z < HALL.maxZ - 0.3) {
      best = DECK_Y;
    }
    const lim = feetY + (stepUp === undefined ? 0.5 : stepUp);
    for (let i = 0; i < this.walk.length; i++) {
      const r = this.walk[i];
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
      let y = r.y0;
      if (r.axis === 'x') y = r.y0 + (r.y1 - r.y0) * (x - r.x0) / (r.x1 - r.x0);
      else if (r.axis === 'z') y = r.y0 + (r.y1 - r.y0) * (z - r.z0) / (r.z1 - r.z0);
      if (y <= lim && y > best) { best = y; this.lastRect = r; }
    }
    return best;
  }

  poolAt(x, z) {
    for (let i = 0; i < POOLS.length; i++) {
      const p = POOLS[i];
      if (x > p.minX && x < p.maxX && z > p.minZ && z < p.maxZ) return p;
    }
    return null;
  }
}

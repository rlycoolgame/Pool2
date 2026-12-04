// The swimmer: capsule physics on the deck / platforms / springboards, buoyancy and
// drag in the water, dives with somersaults, and a small procedural rig animated in code.
import * as THREE from '../../vendor/three.min.js';
import { Batch, M, L } from '../world/builder.js';
import { LAYER } from '../core/layers.js';
import { DECK_Y, HALL, WATER_Y, waveHeight, poolAt, poolDepthAt, clamp, damp, angleDelta, lerp } from '../core/config.js';
import { U } from '../core/uniforms.js';
import { makeSurfaceMaterial } from '../shaders/surface.js';

export const HIPS = 0.95;      // hip height above the feet when standing
const R = 0.27;                // collision radius
const GRAV = 16;
const WALK = 4.3, WADE = 2.3, SWIM = 2.5, SWIM_DEEP = 2.1;
const STAND_DEPTH = 1.35;       // deeper than this the swimmer floats instead of standing

const SKIN = M(L.SKIN, 0xd9a27c, 0.6);
const SUIT = M(L.FABRIC, 0x16337a, 0.55);
const CAP = M(L.PLASTIC, 0xf2c21a, 0.32);
const DARK = M(L.PLASTIC, 0x15171b, 0.22);
const TRIM = M(L.PLASTIC, 0x58a6ee, 0.35);

// joint indices
const ARM_L = 0, ARM_LZ = 1, ELB_L = 2, ARM_R = 3, ARM_RZ = 4, ELB_R = 5, LEG_L = 6, KNEE_L = 7, LEG_R = 8, KNEE_R = 9, HEAD = 10, LEAN = 11;

function limb(b, len, r0, r1, mat) {
  const prof = [], n = 4;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([r1 * Math.sin(a), -len - r1 * Math.cos(a)]); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([r0 * Math.cos(a), r0 * Math.sin(a)]); }
  b.lathe(0, 0, 0, prof, 10, mat);
}

export class Player {
  constructor(engine, world) {
    this.engine = engine;
    this.world = world;
    this.pos = new THREE.Vector3();      // hip position
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI / 2;
    this.state = 'ground';
    this.rect = null;
    this.wading = false;
    this.diving = false;                 // launched as a dive (head-first)
    this.diveHeight = 0;
    this.flipAngle = 0;
    this.pitch = 0;                      // visual body pitch (forward somersault)
    this.sub = 0;                        // how far the swimmer has pulled themselves under
    this.plunge = 0;                     // how far the last entry dragged them under
    this.wet = 0;
    this.phase = 0; this.swimPhase = 0;
    this.stepSide = 0;
    this.rippleT = 0;
    this.climb = null;
    this.t = 0;
    this.pool = null;
    this.lastSplash = 0;
    this.joint = new Float32Array(12);
    this.target = new Float32Array(12);
    this.buildRig();
    this.reset();
  }

  reset() {
    const s = this.world.spawn;
    this.pos.set(s.x, s.y + HIPS, s.z);
    this.vel.set(0, 0, 0);
    this.yaw = s.yaw;
    this.state = 'ground';
    this.rect = null;
    this.diving = false; this.flipAngle = 0; this.pitch = 0; this.sub = 0; this.plunge = 0;
    this.climb = null;
  }

  // ------------------------------------------------------------------ rig
  buildRig() {
    const q = this.engine.q;
    const mat = makeSurfaceMaterial({ name: 'swimmer', defines: { DYNAMIC: 1, SKIN: 1 }, uniforms: { uWet: { value: 0 } } }, q);
    this.mat = this.engine.registerMaterial(mat, 'surface', { defines: { DYNAMIC: 1, SKIN: 1 } });
    const mk = (build) => {
      const b = new Batch('part');
      build(b);
      const m = new THREE.Mesh(b.build(), this.mat);
      m.layers.set(LAYER.DYNAMIC);
      m.frustumCulled = false;
      return m;
    };
    const root = this.root = new THREE.Group();
    root.rotation.order = 'YXZ';
    root.name = 'swimmer';
    const grp = (x, y, z, parent) => { const g = new THREE.Group(); g.position.set(x, y, z); (parent || root).add(g); return g; };

    root.add(mk((b) => {
      b.sphere(0, 0.30, 0, 0.185, 0.27, 0.115, 12, 8, SKIN);          // chest
      b.sphere(0, 0.10, 0, 0.172, 0.15, 0.118, 12, 6, SUIT);          // suit
      b.sphere(0, -0.02, 0, 0.165, 0.15, 0.115, 12, 6, SUIT);         // hips
      b.cyl(0, 0.50, 0, 0.046, 0.12, 8, SKIN);                        // neck
      for (const s of [-1, 1]) b.sphere(s * 0.195, 0.455, 0, 0.062, 0.058, 0.06, 8, 6, SKIN);
      b.box(0, 0.245, -0.118, 0.1, 0.035, 0.012, TRIM);
    }));
    const head = this.head = grp(0, 0.52, 0);
    head.add(mk((b) => {
      b.sphere(0, 0.19, 0, 0.098, 0.118, 0.104, 12, 8, SKIN);
      b.sphere(0, 0.228, 0.012, 0.102, 0.092, 0.108, 12, 8, CAP);     // swim cap
      for (const s of [-1, 1]) b.sphere(s * 0.04, 0.185, -0.09, 0.03, 0.02, 0.016, 8, 6, DARK);
      b.torus(0, 0.187, 0, 0.1, 0.007, 14, 5, DARK);                  // goggle strap
      b.sphere(0, 0.15, -0.1, 0.016, 0.022, 0.018, 6, 4, SKIN);       // nose
    }));
    const arm = (s) => {
      const sh = grp(s * 0.2, 0.455, 0);
      sh.add(mk((b) => limb(b, 0.27, 0.05, 0.042, SKIN)));
      const el = grp(0, -0.27, 0, sh);
      el.add(mk((b) => { limb(b, 0.25, 0.042, 0.033, SKIN); b.sphere(0, -0.28, 0, 0.036, 0.062, 0.026, 8, 6, SKIN); }));
      return [sh, el];
    };
    const leg = (s) => {
      const hp = grp(s * 0.09, -0.03, 0);
      hp.add(mk((b) => { limb(b, 0.43, 0.078, 0.056, SKIN); b.sphere(0, -0.1, 0, 0.079, 0.13, 0.079, 8, 6, SUIT); }));
      const kn = grp(0, -0.43, 0, hp);
      kn.add(mk((b) => { limb(b, 0.41, 0.055, 0.038, SKIN); b.rbox(0, -0.45, -0.05, 0.085, 0.05, 0.21, 0.02, SKIN); }));
      return [hp, kn];
    };
    [this.armL, this.elbL] = arm(-1);
    [this.armR, this.elbR] = arm(1);
    [this.legL, this.kneeL] = leg(-1);
    [this.legR, this.kneeR] = leg(1);
    this.engine.scene.add(root);
  }

  // ------------------------------------------------------------------ helpers
  collide(x, z, feetY) {
    const ws = this.world.walls;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i];
        if (feetY + 1.7 < w.y0 || feetY + 0.3 > w.y1) continue;
        const cx = clamp(x, w.x0, w.x1), cz = clamp(z, w.z0, w.z1);
        let dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2), k = (R - d) / d;
          x += dx * k; z += dz * k;
        } else {
          // centre is inside the box: leave through the nearest face
          const l = x - w.x0, r = w.x1 - x, n = z - w.z0, s = w.z1 - z;
          const m = Math.min(l, r, n, s);
          if (m === l) x = w.x0 - R; else if (m === r) x = w.x1 + R; else if (m === n) z = w.z0 - R; else z = w.z1 + R;
        }
      }
    }
    x = clamp(x, HALL.minX + R, HALL.maxX - R);
    z = clamp(z, HALL.minZ + R, HALL.maxZ - R);
    this.cx = x; this.cz = z;
  }

  boardShape(u) { return u * u * (3 - u) * 0.5; }

  enterWater(pool, impact, game) {
    const p = this.pos;
    const power = clamp(impact / 11, 0.18, 1.6);
    let headFirst = 0, flips = 0, quality = 0, points = 0, label = '';
    if (this.diving) {
      headFirst = -Math.cos(this.pitch);
      flips = Math.floor(this.flipAngle / (Math.PI * 2) + 0.3);
      if (headFirst > 0.55) { quality = 0.5 + 0.5 * headFirst; label = headFirst > 0.93 ? 'Perfect entry!' : 'Clean entry'; }
      else if (headFirst > -0.2) { quality = 0.3; label = 'Belly flop!'; }
      else { quality = 0.25; label = 'Feet first'; }
      points = Math.round(this.diveHeight * 20 * (1 + 0.5 * flips) * quality / 5) * 5;
    }
    const flop = this.diving && Math.abs(headFirst) < 0.55;
    game.onSplash(p.x, WATER_Y, p.z, power * (flop ? 1.35 : 1), pool, this.vel.x, this.vel.z);
    if (this.diving) game.onDive(this.diveHeight, flips, quality, points, label);
    this.diving = false; this.flipAngle = 0;
    this.state = 'swim';
    this.pool = pool;
    const depth = poolDepthAt(pool, p.x);
    const plunge = Math.min(Math.max(0.3, impact * 0.13), Math.max(0.2, depth - 0.9));
    this.vel.y *= 0.25;
    this.sub = 0;
    this.plunge = plunge;      // how far the entry drags the swimmer under
    this.wet = 1;
  }

  // ------------------------------------------------------------------ simulation
  update(dt, input, camYaw, game) {
    this.t += dt;
    const w = this.world, p = this.pos, v = this.vel;
    const mv = input.move;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let wx = fx * mv.y + rx * mv.x, wz = fz * mv.y + rz * mv.x;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }
    const moving = wl > 0.08;
    const jump = input.consumeJump(), dive = input.consumeDive();
    const poolHere = poolAt(p.x, p.z);
    const surf = WATER_Y + waveHeight(p.x, p.z, this.engine.time);
    this.wading = false;

    if (this.state === 'climb') {
      const c = this.climb;
      c.t += dt / 0.85;
      const k = Math.min(1, c.t), e = k * k * (3 - 2 * k);
      p.set(lerp(c.x0, c.x1, e), lerp(c.y0, c.y1, e) + Math.sin(k * Math.PI) * 0.25, lerp(c.z0, c.z1, e));
      this.yaw += angleDelta(this.yaw, c.yaw) * Math.min(1, dt * 10);
      if (k >= 1) { this.state = 'ground'; this.vel.set(0, 0, 0); this.rect = null; }
    } else if (this.state === 'ground') {
      const inPool = !!poolHere && p.y - HIPS < WATER_Y + 0.02;
      this.wading = inPool;
      if (inPool && surf - (p.y - HIPS) > STAND_DEPTH) {
        // too deep to stand: start swimming
        this.state = 'swim'; this.pool = poolHere; this.sub = 0; this.plunge = 0; this.rect = null;
      }
      const sp = inPool ? WADE : WALK;
      v.x = damp(v.x, wx * sp, 11, dt);
      v.z = damp(v.z, wz * sp, 11, dt);
      const feet = p.y - HIPS;
      this.collide(p.x + v.x * dt, p.z + v.z * dt, feet);
      const g = w.groundAt(this.cx, this.cz, feet, 0.45);
      if (g < feet - 0.4) { this.state = 'air'; this.rect = null; v.y = 0; this.diving = false; }
      else {
        p.x = this.cx; p.z = this.cz;
        this.rect = w.lastRect;
        let gy = g;
        const board = this.rect && this.rect.board;
        let bu = 0;
        if (board) { bu = clamp((board.x1 - p.x) / board.fulcrum, 0, 1); gy -= board.bend * this.boardShape(bu); }
        p.y = gy + HIPS;
        v.y = 0;
        // --- actions
        if (jump || dive) {
          const wantDive = dive && (board || (this.rect && this.rect.platform && p.x < this.rect.tipX + 2.6));
          if (wantDive) {
            v.x = -2.5; v.z = 0;
            v.y = board ? 4.9 : 3.2;
            if (board) { board.vel += 2.2; v.y += clamp(-board.vel * this.boardShape(bu) * 0.9, -0.5, 2.5); game.audio.boing(); }
            this.diving = true;
            this.diveHeight = board ? board.y : this.rect.platform;
            this.yaw = Math.PI / 2;
            this.flipAngle = 0;
          } else {
            v.y = inPool ? 3.4 : 5.3;
            if (board) {
              v.y = 5.0 + clamp(-board.vel * this.boardShape(bu) * 1.4, -0.6, 3.2);
              board.vel += 1.6;
              game.audio.boing();
              this.diving = true; this.diveHeight = board.y; this.flipAngle = 0;
            }
            if (dive && moving) { v.x += wx * 2.6; v.z += wz * 2.6; }
          }
          this.state = 'air';
          this.rect = null;
          game.audio.step(true);
        }
      }
    } else if (this.state === 'air') {
      v.y -= GRAV * dt;
      if (!this.diving) {
        if (moving) { v.x = damp(v.x, wx * 3.4, 1.4, dt); v.z = damp(v.z, wz * 3.4, 1.4, dt); }
      } else if (input.flip) {
        this.flipAngle += 7.2 * dt;
      }
      const feet = p.y - HIPS;
      this.collide(p.x + v.x * dt, p.z + v.z * dt, feet);
      p.x = this.cx; p.z = this.cz;
      p.y += v.y * dt;
      const pool = poolAt(p.x, p.z);
      if (pool && p.y < surf + 0.02 && v.y < 0) {
        this.enterWater(pool, -v.y, game);
      } else {
        const g = w.groundAt(p.x, p.z, p.y - HIPS, 0.25);
        if (v.y <= 0 && p.y - HIPS <= g) {
          const impact = -v.y;
          p.y = g + HIPS;
          this.rect = w.lastRect;
          const board = this.rect && this.rect.board;
          if (board) board.vel += clamp(impact * 0.16, 0, 1.8);
          this.state = 'ground';
          this.diving = false; this.flipAngle = 0;
          v.y = 0;
          if (impact > 3) game.audio.step(false);
        }
      }
      if (p.y < -30) this.reset();
    } else if (this.state === 'swim') {
      const pool = poolHere || this.pool;
      const depth = pool ? poolDepthAt(pool, p.x) : 2;
      const floorY = -(depth);
      // go under / come back up
      if (this.plunge > 0) { this.plunge = Math.max(0, this.plunge - dt * (1.3 + this.plunge * 1.6)); }
      if (input.diveHeld && this.plunge <= 0) this.sub = Math.min(this.sub + 1.7 * dt, Math.max(0, depth - 1.15));
      else this.sub = Math.max(0, this.sub - 1.4 * dt);
      const spd = Math.hypot(v.x, v.z);
      const prone = clamp(spd / 1.3, 0, 1);
      const surfaceY = surf - lerp(0.44, 0.17, prone);
      // never lower than standing on the bottom of the pool
      const targetY = Math.max(floorY + HIPS, surfaceY - Math.max(this.sub, this.plunge));
      if (p.y < targetY) p.y = Math.min(targetY, p.y + (1.6 + (targetY - p.y) * 2.2) * dt);
      else p.y = damp(p.y, targetY, 5, dt);
      v.y = 0;
      const sp = this.sub > 0.5 ? SWIM_DEEP : SWIM;
      v.x = damp(v.x, wx * sp, 3.2, dt);
      v.z = damp(v.z, wz * sp, 3.2, dt);
      let nx = p.x + v.x * dt, nz = p.z + v.z * dt;
      if (pool) {
        nx = clamp(nx, pool.minX + 0.32, pool.maxX - 0.32);
        nz = clamp(nz, pool.minZ + 0.32, pool.maxZ - 0.32);
      }
      // shallow water or steps: stand up (never on the bottom of a deep pool)
      const g = w.groundAt(nx, nz, p.y - HIPS + 0.5, 0.2);
      if (surf - g < STAND_DEPTH && g > p.y - HIPS - 0.18) {
        p.x = nx; p.z = nz;
        p.y = g + HIPS;
        this.state = 'ground';
        this.sub = 0; this.plunge = 0; this.pool = null;
        this.rect = w.lastRect;
      } else {
        p.x = nx; p.z = nz;
        this.rect = null;
        // climb out at a ladder
        if (jump) {
          const ls = w.ladders;
          for (let i = 0; i < ls.length; i++) {
            const l = ls[i];
            const ddx = p.x - l.x, ddz = p.z - l.z;
            if (ddx * ddx + ddz * ddz < 1.7) {
              this.climb = { t: 0, x0: p.x, y0: p.y, z0: p.z, x1: l.x + l.nx * 1.1, y1: DECK_Y + HIPS, z1: l.z + l.nz * 1.1, yaw: Math.atan2(l.nx, l.nz) };
              this.state = 'climb';
              this.sub = 0; this.plunge = 0; this.pool = null;
              game.audio.step(true);
              break;
            }
          }
        }
      }
      // wake
      this.rippleT -= dt;
      if (this.rippleT <= 0 && pool && (spd > 0.5 || this.plunge > 0.2)) {
        this.rippleT = spd > 1.5 ? 0.16 : 0.3;
        this.engine.addDrop(pool.id, p.x, p.z, 0.5, 0.012 + spd * 0.004, spd > 1.5 ? 0.22 : 0.1);
      }
      if (this.sub > 0.8 && Math.random() < dt * 5) game.particles.bubbles(p.x, p.y, p.z, 1, 0.25);
    }

    // ---- springboards
    const bs = w.boards;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      let target = 0;
      if (this.state === 'ground' && this.rect && this.rect.board === b) {
        const u = clamp((b.x1 - p.x) / b.fulcrum, 0, 1);
        target = 0.30 * Math.pow(u, 1.5);
      }
      b.vel += (-210 * (b.bend - target) - 3.4 * b.vel) * dt;
      b.bend += b.vel * dt;
      b.mat.uniforms.uBend.value = b.bend;
    }

    // ---- facing
    if (this.state !== 'climb' && !this.diving && this.state !== 'air') {
      if (moving) {
        const want = Math.atan2(-wx, -wz);
        this.yaw += angleDelta(this.yaw, want) * Math.min(1, dt * 10);
      }
    }

    // ---- water shader hook-up
    this.wet = (this.state === 'swim' || this.wading) ? 1 : Math.max(0, this.wet - dt / 22);
    this.mat.uniforms.uWet.value = this.wet;
    const inWater = this.state === 'swim' || this.wading;
    const spd = Math.hypot(v.x, v.z);
    U.uPlayerPos.value.set(p.x, p.y, p.z, 0.3);
    U.uPlayerFx.value.set(inWater ? clamp(0.35 + spd * 0.3 + this.plunge, 0, 1) : 0, spd, inWater ? 1 : 0, 0);
    this.engine.focus.copy(p);

    this.animate(dt, input, surf);
  }

  // ------------------------------------------------------------------ animation
  animate(dt, input, surf) {
    const T = this.target, J = this.joint, v = this.vel, p = this.pos;
    const sp = Math.hypot(v.x, v.z), t = this.t;
    let pitchT = 0, pitchRate = 10;
    T.fill(0);
    T[ARM_LZ] = -0.1; T[ARM_RZ] = 0.1;
    if (this.state === 'ground') {
      const a = Math.min(1, sp / 3.0);
      const prev = Math.sin(this.phase);
      this.phase += dt * (sp > 0.25 ? 4.6 + sp * 1.25 : 0);
      const sn = Math.sin(this.phase), cs = Math.cos(this.phase);
      T[LEG_L] = sn * 0.85 * a; T[LEG_R] = -sn * 0.85 * a;
      T[KNEE_L] = -Math.max(0, cs) * 1.15 * a - 0.04; T[KNEE_R] = -Math.max(0, -cs) * 1.15 * a - 0.04;
      T[ARM_L] = -sn * 0.75 * a; T[ARM_R] = sn * 0.75 * a;
      T[ELB_L] = 0.2 + 0.55 * a; T[ELB_R] = 0.2 + 0.55 * a;
      T[ARM_LZ] = -0.1 - (this.wading ? 0.5 : 0); T[ARM_RZ] = 0.1 + (this.wading ? 0.5 : 0);
      pitchT = 0.09 * a;
      // footsteps
      if (sp > 0.6 && prev * sn < 0 && this.onStep) this.onStep(this.wading);
    } else if (this.state === 'air') {
      if (this.diving) {
        const fwd = -(v.x * Math.sin(this.yaw) + v.z * Math.cos(this.yaw));   // speed along the facing direction
        const base = Math.atan2(fwd, v.y);
        pitchT = base + this.flipAngle;
        pitchRate = 16;
        if (input.flip) {
          T[ARM_L] = 1.25; T[ARM_R] = 1.25; T[ELB_L] = 1.9; T[ELB_R] = 1.9;
          T[LEG_L] = 1.9; T[LEG_R] = 1.9; T[KNEE_L] = -2.1; T[KNEE_R] = -2.1;
        } else {
          T[ARM_L] = 3.08; T[ARM_R] = 3.08; T[ELB_L] = 0.04; T[ELB_R] = 0.04;
          T[ARM_LZ] = -0.12; T[ARM_RZ] = 0.12;
          T[LEG_L] = 0.03; T[LEG_R] = -0.03;
        }
      } else {
        const up = v.y > 0 ? 1 : 0;
        T[ARM_L] = 2.5; T[ARM_R] = 2.5; T[ELB_L] = 0.2; T[ELB_R] = 0.2;
        T[ARM_LZ] = -0.25; T[ARM_RZ] = 0.25;
        T[LEG_L] = 0.45; T[KNEE_L] = -0.8 - 0.2 * up; T[LEG_R] = -0.12; T[KNEE_R] = -0.3;
        pitchT = 0.05;
      }
    } else if (this.state === 'swim') {
      const under = Math.max(this.sub, this.plunge) > 0.55;
      const a = clamp(sp / 1.2, 0, 1);
      if (under) {
        this.swimPhase += dt * 3.4;
        const s = Math.sin(this.swimPhase), c = Math.cos(this.swimPhase);
        const sweep = 0.5 + 0.5 * s;
        T[ARM_L] = 3.05 - sweep * 1.7; T[ARM_R] = 3.05 - sweep * 1.7;
        T[ARM_LZ] = -0.15 - 0.75 * sweep; T[ARM_RZ] = 0.15 + 0.75 * sweep;
        T[ELB_L] = 0.2 + 0.5 * sweep; T[ELB_R] = 0.2 + 0.5 * sweep;
        const k = Math.max(0, c);
        T[LEG_L] = 0.25 + 0.6 * k; T[LEG_R] = 0.25 + 0.6 * k; T[KNEE_L] = -0.4 - 1.1 * k; T[KNEE_R] = -0.4 - 1.1 * k;
        pitchT = Math.PI / 2 - 0.1;
      } else if (a > 0.15) {
        this.swimPhase += dt * (3.4 + sp * 1.5);
        const ph = this.swimPhase;
        const aL = Math.PI - ph, aR = Math.PI - ph + Math.PI;
        T[ARM_L] = aL; T[ARM_R] = aR;
        T[ELB_L] = 0.25 + 0.7 * Math.max(0, Math.sin(aL + 2.4)); T[ELB_R] = 0.25 + 0.7 * Math.max(0, Math.sin(aR + 2.4));
        T[ARM_LZ] = -0.1; T[ARM_RZ] = 0.1;
        const kick = Math.sin(ph * 3.1) * 0.3;
        T[LEG_L] = kick; T[LEG_R] = -kick; T[KNEE_L] = -0.18; T[KNEE_R] = -0.18;
        T[HEAD] = 0.55;
        pitchT = (Math.PI / 2 - 0.14) * a;
      } else {
        // treading water
        const s = Math.sin(t * 3.2);
        T[ARM_LZ] = -1.05 + s * 0.3; T[ARM_RZ] = 1.05 - s * 0.3;
        T[ARM_L] = 0.35; T[ARM_R] = 0.35; T[ELB_L] = 0.55; T[ELB_R] = 0.55;
        const k = Math.sin(t * 4.4) * 0.35;
        T[LEG_L] = 0.55 + k; T[LEG_R] = 0.55 - k; T[KNEE_L] = -1.0; T[KNEE_R] = -1.0;
        pitchT = 0;
      }
    } else if (this.state === 'climb') {
      const s = Math.sin(this.t * 9);
      T[ARM_L] = 2.5 + s * 0.3; T[ARM_R] = 2.5 - s * 0.3; T[ELB_L] = 0.6; T[ELB_R] = 0.6;
      T[LEG_L] = 0.8 - s * 0.5; T[LEG_R] = 0.8 + s * 0.5; T[KNEE_L] = -1.2; T[KNEE_R] = -1.2;
    }

    const k = 1 - Math.exp(-14 * dt);
    for (let i = 0; i < 12; i++) J[i] += angleDelta(J[i], T[i]) * k;
    this.pitch += angleDelta(this.pitch, pitchT) * (1 - Math.exp(-pitchRate * dt));

    const r = this.root;
    r.position.copy(p);
    r.rotation.y = this.yaw;
    r.rotation.x = -(this.pitch + J[LEAN]);
    this.head.rotation.x = J[HEAD];
    this.armL.rotation.set(J[ARM_L], 0, J[ARM_LZ]);
    this.armR.rotation.set(J[ARM_R], 0, J[ARM_RZ]);
    this.elbL.rotation.x = J[ELB_L];
    this.elbR.rotation.x = J[ELB_R];
    this.legL.rotation.x = J[LEG_L];
    this.legR.rotation.x = J[LEG_R];
    this.kneeL.rotation.x = J[KNEE_L];
    this.kneeR.rotation.x = J[KNEE_R];
  }
}

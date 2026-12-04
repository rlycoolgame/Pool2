// Game logic: ties the player, ducks, particles, camera, HUD and scoreboard together.
import * as THREE from '../../vendor/three.min.js';
import { Player } from './player.js';
import { Ducks } from './ducks.js';
import { Particles } from './particles.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { HALL, DECK_Y, WATER_Y, clamp, damp, poolAt, poolDepthAt } from '../core/config.js';

const DUCK_COUNT = 24;
const fmtTime = (s) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; };

export class Game {
  constructor(engine, world, ui) {
    this.engine = engine;
    this.world = world;
    this.ui = ui;
    this.audio = new Audio();
    this.particles = new Particles(engine, 900);
    this.player = new Player(engine, world);
    this.player.onStep = (wet) => this.audio.step(wet);
    this.ducks = new Ducks(engine, DUCK_COUNT);
    this.input = new Input(ui.stage, ui.stick, ui.knob);
    this.input.onFirstGesture = () => this.audio.unlock();

    this.mode = 'menu';              // menu | play | paused
    this.score = 0;
    this.got = 0;
    this.round = 1;
    this.time = 0;
    this.best = parseFloat(localStorage.getItem('pool2.best') || '0') || 0;
    this.roundOver = 0;
    this.camYaw = 0; this.camPitch = 0.32; this.camDist = 4.3;
    this.camT = new THREE.Vector3();
    this.menuAngle = 0.6;
    this.hudT = 0; this.boardT = 0;
    this.cache = {};
    this.toastTimer = 0;

    const inp = this.input;
    inp.button(ui.btnJump, () => { inp.jump = true; inp.jumpHeld = true; }, () => { inp.jumpHeld = false; });
    inp.button(ui.btnDive, () => { inp.dive = true; inp.diveHeld = true; }, () => { inp.diveHeld = false; });
    inp.button(ui.btnFlip, () => { inp.flip = true; }, () => { inp.flip = false; });

    this.player.reset();
    this.camT.copy(this.player.pos);
    this.refreshHud(true);
  }

  // ------------------------------------------------------------------ flow
  start() {
    this.audio.unlock();
    this.mode = 'play';
    this.input.enabled = true;
    this.input.releaseAll();
    this.newRound(true);
    this.toast('Swim, walk or dive to collect all ' + DUCK_COUNT + ' ducks', 4.5);
  }
  pause() { if (this.mode === 'play') { this.mode = 'paused'; this.input.enabled = false; this.input.releaseAll(); } }
  resume() { if (this.mode === 'paused') { this.mode = 'play'; this.input.enabled = true; this.last = 0; } }
  newRound(first) {
    this.ducks.reset();
    this.got = 0; this.time = 0; this.roundOver = 0;
    if (first) {
      this.score = 0; this.round = 1; this.player.reset();
      this.camT.copy(this.player.pos);
      // start the camera behind the swimmer, looking where they face (the competition pool)
      this.camYaw = this.player.yaw; this.camPitch = 0.32;
    }
    this.refreshHud(true);
  }
  restart() { this.newRound(true); this.resume(); }

  toast(text, secs) {
    const el = this.ui.toast;
    el.textContent = text;
    el.classList.add('show');
    this.toastTimer = secs || 2.6;
  }

  onSplash(x, y, z, power, pool, vx, vz) {
    this.particles.splash(x, y, z, power, vx * 0.3, vz * 0.3);
    this.engine.addDrop(pool.id, x, z, 0.5 + power * 0.45, 0.03 + power * 0.06, 0.5 + power * 0.35);
    if (power > 0.6) this.engine.addDrop(pool.id, x, z, 1.2 + power * 0.5, 0.02 * power, 0.2);
    this.audio.splash(power);
    this.particles.bubbles(x, y, z, Math.round(14 * power), 0.5);
  }

  onDive(height, flips, quality, points, label) {
    if (points <= 0) { this.toast(label); return; }
    this.score += points;
    const f = flips === 1 ? '1 flip' : flips + ' flips';
    this.toast(height.toFixed(1).replace('.0', '') + ' m  ·  ' + f + '  ·  ' + label + '  +' + points, 3.2);
    this.audio.chime();
    this.refreshHud(true);
  }

  onDuck(d) {
    this.got++;
    this.score += 50;
    this.audio.quack();
    this.particles.splash(d.x, WATER_Y, d.z, 0.22, 0, 0);
    this.engine.addDrop(d.pool.id, d.x, d.z, 0.5, 0.03, 0.3);
    this.refreshHud(true);
  }

  refreshHud(force) {
    const c = this.cache, ui = this.ui;
    const set = (key, el, v) => { if (force || c[key] !== v) { c[key] = v; el.textContent = v; } };
    set('ducks', ui.hudDucks, this.got + ' / ' + DUCK_COUNT);
    set('score', ui.hudScore, String(this.score));
    set('time', ui.hudTime, fmtTime(this.time));
  }

  // ------------------------------------------------------------------ frame
  update(dt) {
    const engine = this.engine, inp = this.input, cam = engine.camera;
    if (this.mode === 'menu') {
      // attract mode: slow orbit over the competition pool
      this.menuAngle += dt * 0.05;
      const a = this.menuAngle;
      cam.position.set(Math.sin(a) * 30, 7.5 + Math.sin(a * 0.7) * 1.5, Math.cos(a) * 24);
      cam.lookAt(0, 0.5, 0);
      this.player.update(dt, { move: { x: 0, y: 0 }, flip: false, diveHeld: false, consumeJump: () => false, consumeDive: () => false }, 0, this);
      this.ducks.update(dt, engine.time, { pos: { x: 1e6, y: 0, z: 0 } }, null);
      this.particles.update(dt, WATER_Y);
      this.audio.setUnderwater(false);
      return;
    }
    if (this.mode === 'paused') return;

    inp.poll();
    const look = inp.consumeLook();
    this.camYaw -= look.x;
    this.camPitch = clamp(this.camPitch + look.y, -0.3, 1.3);

    this.player.update(dt, inp, this.camYaw, this);
    const got = this.ducks.update(dt, engine.time, this.player, (d) => this.onDuck(d));
    if (got) this.refreshHud(false);
    this.particles.update(dt, WATER_Y);

    // round timing
    if (this.roundOver > 0) {
      this.roundOver -= dt;
      if (this.roundOver <= 0) { this.round++; this.newRound(false); this.toast('Round ' + this.round + ' — go!', 2.5); this.audio.chime(); }
    } else {
      this.time += dt;
      if (this.got >= DUCK_COUNT) {
        const t = this.time;
        const record = !this.best || t < this.best;
        if (record) { this.best = t; try { localStorage.setItem('pool2.best', String(t)); } catch (e) { /* private mode */ } }
        this.score += record ? 500 : 200;
        this.toast('All ducks in ' + fmtTime(t) + (record ? '  —  new best!' : '  (best ' + fmtTime(this.best) + ')'), 4.5);
        this.audio.chime();
        this.roundOver = 4.6;
        this.refreshHud(true);
      }
    }

    this.updateCamera(dt);
    this.audio.setUnderwater(engine.underwater);

    // HUD + scoreboard
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.25; this.refreshHud(false); }
    this.boardT -= dt;
    if (this.boardT <= 0) {
      this.boardT = 0.5;
      this.world.scoreboard.draw('POOL 2 AQUATICS', String(this.score) + ' PTS', 'DUCKS ' + this.got + '/' + DUCK_COUNT, this.best ? 'BEST ' + fmtTime(this.best) : 'TIME ' + fmtTime(this.time));
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.ui.toast.classList.remove('show');
    }
  }

  updateCamera(dt) {
    const cam = this.engine.camera, pl = this.player, p = pl.pos;
    const air = pl.state === 'air';
    const want = air && pl.diving ? 5.4 : (pl.state === 'swim' ? 3.8 : 4.4);
    this.camDist = damp(this.camDist, want, 3, dt);
    const ty = p.y + (pl.state === 'swim' ? 0.3 : 0.62);
    const k = 1 - Math.exp(-16 * dt);
    this.camT.x += (p.x - this.camT.x) * k;
    this.camT.y += (ty - this.camT.y) * k;
    this.camT.z += (p.z - this.camT.z) * k;
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    let cx = this.camT.x + Math.sin(this.camYaw) * cp * this.camDist;
    let cy = this.camT.y + sp * this.camDist;
    let cz = this.camT.z + Math.cos(this.camYaw) * cp * this.camDist;
    cx = clamp(cx, HALL.minX + 0.7, HALL.maxX - 0.7);
    cz = clamp(cz, HALL.minZ + 0.7, HALL.maxZ - 0.7);
    const r = (cz - HALL.ridgeZ) / 24;
    cy = Math.min(cy, HALL.wallH + (HALL.ridgeH - HALL.wallH) * (1 - r * r) - 0.9);
    const pool = poolAt(cx, cz, 0.05);
    if (pool) {
      if (p.y < -0.75) cy = Math.max(cy, -poolDepthAt(pool, cx) + 0.35);
      else cy = Math.max(cy, 0.34);
    } else cy = Math.max(cy, DECK_Y + 0.34);
    cam.position.set(cx, cy, cz);
    cam.lookAt(this.camT);
  }
}

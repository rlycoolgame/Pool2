// Everything that makes the deck feel like a real natatorium: lifeguard chairs, benches,
// loungers, planters, showers, bins, wet-floor signs, life rings, pace clocks, kickboard
// racks, the lane-rope reel, vending machines, the first-aid room and the changing rooms.
import * as THREE from '../../vendor/three.min.js';
import { DECK_Y, HALL, POOLS } from '../core/config.js';
import { LAYER } from '../core/layers.js';
import { M, L } from './builder.js';
import { MAT } from './materials.js';
import { U } from '../core/uniforms.js';

const Y = DECK_Y;
const GLOW_ROOM = [1.5, 1.7, 2.0];
let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function solid(w, x0, x1, z0, z1, h) {
  w.addWall(x0, x1, z0, z1, Y, Y + h);
}

// ------------------------------------------------------------------ furniture
function bench(w, b, x, z, ry, len) {
  len = len || 2.0;
  b.at(x, Y, z, 0, ry, 0, (b) => {
    for (const sx of [-len / 2 + 0.18, 0, len / 2 - 0.18]) {
      if (len < 2.4 && sx === 0) continue;
      b.box(sx, 0.2, 0, 0.05, 0.4, 0.36, MAT.steelDark);
      b.box(sx, 0.02, 0, 0.09, 0.04, 0.44, MAT.steelDark);
    }
    for (let i = 0; i < 4; i++) b.rbox(0, 0.43, -0.165 + i * 0.11, len, 0.035, 0.095, 0.008, MAT.wood);
    // things people leave behind
    if (rnd() < 0.6) b.rbox(-len * 0.2, 0.46, 0.02, 0.34, 0.025, 0.26, 0.01, rnd() < 0.5 ? MAT.fabricBlue : MAT.fabricWhite);
    if (rnd() < 0.5) b.cyl(len * 0.22, 0.45, -0.05, 0.035, 0.2, 8, rnd() < 0.5 ? MAT.blueLight : MAT.orange);
  });
  const sx = Math.abs(Math.cos(ry)) * len + Math.abs(Math.sin(ry)) * 0.5, sz = Math.abs(Math.sin(ry)) * len + Math.abs(Math.cos(ry)) * 0.5;
  b.shadow(x, z, sx + 0.3, sz + 0.3, 0.38);
  solid(w, x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, 0.45);
}

function lifeguardChair(w, b, x, z, ry) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    const s = 0.022;
    for (const sx of [-1, 1]) {
      b.tube([[sx * 0.38, 0, -0.34], [sx * 0.3, 1.52, -0.26]], s, 6, MAT.whiteMetal);
      b.tube([[sx * 0.38, 0, 0.4], [sx * 0.3, 1.52, 0.3], [sx * 0.3, 2.12, 0.36]], s, 6, MAT.whiteMetal);
      b.tube([[sx * 0.33, 0.62, -0.31], [sx * 0.33, 0.62, 0.36]], s, 6, MAT.whiteMetal);
      b.tube([[sx * 0.3, 1.72, -0.26], [sx * 0.3, 1.72, 0.32]], 0.018, 6, MAT.whiteMetal, { caps: true });
      b.tube([[sx * 0.3, 1.52, -0.26], [sx * 0.3, 1.72, -0.26]], 0.018, 6, MAT.whiteMetal);
      b.tube([[sx * 0.33, 0.62, -0.31], [sx * 0.38, 0, 0.4]], 0.014, 5, MAT.whiteMetal);
    }
    for (const yy of [0.3, 0.6, 0.9, 1.2]) b.tube([[-0.34, yy, -0.32 + yy * 0.05], [0.34, yy, -0.32 + yy * 0.05]], 0.016, 6, MAT.whiteMetal);
    b.tube([[-0.38, 0.62, 0.38], [0.38, 0.62, 0.38]], s, 6, MAT.whiteMetal);
    b.rbox(0, 1.55, 0.03, 0.62, 0.05, 0.52, 0.015, MAT.white);
    b.at(0, 1.86, 0.33, 0.12, 0, 0, (b) => b.rbox(0, 0, 0, 0.6, 0.4, 0.035, 0.012, MAT.white));
    b.rbox(0, 1.07, -0.44, 0.66, 0.03, 0.2, 0.008, MAT.white);
    // rescue tube and a whistle lanyard
    b.rbox(0.4, 1.25, 0.05, 0.1, 0.14, 0.62, 0.04, MAT.red);
    b.tube([[0.4, 1.32, -0.26], [0.4, 1.5, -0.2]], 0.008, 4, MAT.black);
  });
  b.shadow(x, z, 1.25, 1.25, 0.42);
  solid(w, x - 0.45, x + 0.45, z - 0.5, z + 0.5, 2.1);
}

function lounger(w, b, det, x, z, ry, towel) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    for (const sx of [-0.3, 0.3]) {
      b.tube([[sx, 0.27, -0.95], [sx, 0.27, 0.5], [sx, 0.74, 0.95]], 0.02, 6, MAT.whiteMetal);
      for (const sz of [-0.85, 0.0, 0.8]) b.tube([[sx, 0, sz], [sx, 0.27, sz]], 0.018, 6, MAT.whiteMetal);
    }
    b.tube([[-0.3, 0.27, -0.95], [0.3, 0.27, -0.95]], 0.02, 6, MAT.whiteMetal);
    b.tube([[-0.3, 0.74, 0.95], [0.3, 0.74, 0.95]], 0.02, 6, MAT.whiteMetal);
    for (let i = 0; i < 10; i++) b.rbox(0, 0.285, -0.9 + i * 0.145, 0.58, 0.022, 0.115, 0.006, MAT.white);
    b.at(0, 0.505, 0.725, -0.83, 0, 0, (b) => { for (let i = 0; i < 4; i++) b.rbox(0, 0, -0.2 + i * 0.135, 0.58, 0.022, 0.115, 0.006, MAT.white); });
    b.rbox(0, 0.305, -0.3, 0.5, 0.02, 1.05, 0.008, towel);
    b.at(0, 0.52, 0.73, -0.83, 0, 0, (b) => b.rbox(0, 0.02, 0, 0.5, 0.02, 0.36, 0.008, towel));
    b.rbox(0, 0.36, -0.72, 0.36, 0.09, 0.22, 0.04, MAT.fabricWhite);
  });
  det.at(x + 0.62 * Math.cos(ry), Y, z - 0.62 * Math.sin(ry), 0, ry + 0.4, 0, (b) => {
    for (const s of [-1, 1]) {
      b.rbox(s * 0.06, 0.012, 0, 0.09, 0.022, 0.25, 0.01, MAT.blue);
      b.tube([[s * 0.06 - 0.035, 0.02, -0.11], [s * 0.06 - 0.035, 0.07, -0.02], [s * 0.06 + 0.035, 0.07, -0.02], [s * 0.06 + 0.035, 0.02, -0.11]], 0.008, 4, MAT.blue);
    }
  });
  const sx = Math.abs(Math.cos(ry)) * 0.75 + Math.abs(Math.sin(ry)) * 1.95, sz = Math.abs(Math.sin(ry)) * 0.75 + Math.abs(Math.cos(ry)) * 1.95;
  b.shadow(x, z, sx + 0.2, sz + 0.2, 0.3);
  solid(w, x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, 0.5);
}

function plant(b, x, y, z, kind, s) {
  s = s || 1;
  if (kind === 'palm') {
    b.tube([[x, y, z], [x + 0.03, y + 0.5 * s, z], [x + 0.08, y + 1.0 * s, z + 0.02]], 0.045 * s, 6, MAT.woodDark, { radii: [1.3, 1, 0.8] });
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(), len = (0.75 + rnd() * 0.35) * s, lift = 0.25 + rnd() * 0.3;
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5, r = len * t;
        pts.push([x + 0.08 + Math.cos(a) * r, y + 1.0 * s + lift * Math.sin(t * 2.4) * s - 0.55 * t * t * s, z + 0.02 + Math.sin(a) * r]);
      }
      b.tube(pts, 0.05 * s, 4, i % 2 ? MAT.leaf : MAT.leafDark, { radii: [0.35, 1, 1.1, 1, 0.6, 0.05] });
    }
  } else if (kind === 'snake') {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, r = rnd() * 0.12 * s, h = (0.5 + rnd() * 0.45) * s, lean = (rnd() - 0.5) * 0.25;
      b.tube([[x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(a) * r + lean * 0.4, y + h * 0.55, z + Math.sin(a) * r + lean * 0.3], [x + Math.cos(a) * r + lean, y + h, z + Math.sin(a) * r + lean * 0.7]],
        0.045 * s, 4, i % 3 ? MAT.leafDark : MAT.leaf, { radii: [0.7, 1, 0.05] });
    }
  } else {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd(), r = (0.1 + rnd() * 0.2) * s, rr = (0.2 + rnd() * 0.16) * s;
      b.sphere(x + Math.cos(a) * r, y + rr * 0.8 + rnd() * 0.15 * s, z + Math.sin(a) * r, rr, rr * 0.85, rr, 8, 6, i % 2 ? MAT.leaf : MAT.leafDark);
    }
  }
}

function planter(w, b, x, z, sx, sz, kind, h) {
  h = h || 0.55;
  b.rbox(x, Y + h / 2, z, sx, h, sz, 0.03, MAT.white);
  b.box(x, Y + h - 0.03, z, sx - 0.1, 0.02, sz - 0.1, MAT.soil, { no: 'b' });
  const n = Math.max(1, Math.round(sx / 0.7));
  for (let i = 0; i < n; i++) plant(b, x - sx / 2 + (i + 0.5) * sx / n, Y + h - 0.02, z + (rnd() - 0.5) * (sz - 0.3), kind, 1.0);
  b.shadow(x, z, sx + 0.35, sz + 0.35, 0.42);
  solid(w, x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, 1.2);
}

function shower(b, x, z, out) {
  // out: unit vector pointing away from the wall
  const ox = out[0], oz = out[1];
  b.tube([[x, Y, z], [x, Y + 2.25, z], [x + ox * 0.12, Y + 2.4, z + oz * 0.12], [x + ox * 0.42, Y + 2.38, z + oz * 0.42]], 0.024, 7, MAT.steel, { caps: true });
  b.cyl(x + ox * 0.42 - oz * 0, Y + 2.31, z + oz * 0.42, 0.09, 0.05, 10, MAT.steel, { r2: 0.05 });
  b.cyl(x, Y, z, 0.06, 0.02, 10, MAT.steel);
  b.box(x + ox * 0.3, Y + 0.004, z + oz * 0.3, 0.7 - Math.abs(ox) * 0.3, 0.008, 0.7 - Math.abs(oz) * 0.3, MAT.grate, { no: 'b' });
  b.tube([[x - oz * 0.1, Y + 1.1, z + ox * 0.1], [x + oz * 0.1, Y + 1.1, z - ox * 0.1]], 0.014, 6, MAT.steel, { caps: true });
}

function towelBin(w, b, x, z, mat) {
  b.cyl(x, Y, z, 0.3, 0.72, 14, mat || MAT.blue);
  b.cyl(x, Y + 0.72, z, 0.32, 0.05, 14, MAT.white);
  b.cyl(x, Y + 0.77, z, 0.1, 0.04, 10, MAT.steel);
  b.shadow(x, z, 0.85, 0.85, 0.4);
  solid(w, x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0.8);
}
function trashBin(w, b, x, z) {
  b.cyl(x, Y, z, 0.22, 0.75, 12, MAT.steelDark);
  b.cyl(x, Y + 0.75, z, 0.24, 0.06, 12, MAT.steel, { r2: 0.18 });
  b.shadow(x, z, 0.7, 0.7, 0.4);
  solid(w, x - 0.24, x + 0.24, z - 0.24, z + 0.24, 0.8);
}

function wetFloorSign(w, b, x, z, ry) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    b.at(0, 0.3, 0.1, -0.32, 0, 0, (b) => b.box(0, 0, 0, 0.3, 0.62, 0.014, MAT.yellow));
    b.at(0, 0.3, -0.1, 0.32, 0, 0, (b) => b.box(0, 0, 0, 0.3, 0.62, 0.014, MAT.yellow));
  });
  const cs = Math.cos(ry), sn = Math.sin(ry);
  // decals on both outer faces
  const n1 = [sn * 0.95, 0.31, cs * 0.95], n2 = [-sn * 0.95, 0.31, -cs * 0.95];
  const up1 = [-sn * 0.31, 0.95, -cs * 0.31], up2 = [sn * 0.31, 0.95, cs * 0.31];
  w.decal('warn', [x + n1[0] * 0.012, Y + 0.3 + n1[1] * 0.012, z + n1[2] * 0.012], [cs, 0, -sn], up1, 0.2, 0.2);
  w.decal('warn', [x + n2[0] * 0.012, Y + 0.3 + n2[1] * 0.012, z + n2[2] * 0.012], [-cs, 0, sn], up2, 0.2, 0.2);
  b.shadow(x, z, 0.5, 0.5, 0.3);
}

function lifeRing(w, b, x, z, ry) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    b.cyl(0, 0, 0, 0.2, 0.03, 12, MAT.steelDark);
    b.tube([[0, 0, 0], [0, 1.45, 0], [0, 1.5, -0.08], [0, 1.42, -0.16]], 0.022, 7, MAT.whiteMetal, { caps: true });
    b.at(0, 1.02, -0.1, Math.PI / 2, 0, 0, (b) => {
      b.torus(0, 0, 0, 0.3, 0.065, 18, 8, MAT.orange);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        b.at(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 0, -a, 0, (b) => b.torus(0, 0, 0, 0.068, 0.012, 6, 6, MAT.white));
      }
    });
  });
  b.shadow(x, z, 0.6, 0.6, 0.32);
  solid(w, x - 0.12, x + 0.12, z - 0.12, z + 0.12, 1.5);
}

function paceClock(w, b, x, z, ry) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.tube([[Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38], [0, 0.75, 0]], 0.016, 6, MAT.steelDark, { caps: true });
    }
    b.tube([[0, 0.7, 0], [0, 1.35, 0]], 0.022, 7, MAT.steelDark);
    b.rbox(0, 1.62, 0, 0.6, 0.6, 0.09, 0.02, MAT.black);
  });
  const cs = Math.cos(ry), sn = Math.sin(ry);
  const fx = sn * 0.05, fz = cs * 0.05;   // local +z in world
  w.decal('clock', [x + fx, Y + 1.62, z + fz], [cs, 0, -sn], [0, 1, 0], 0.54, 0.54, [1, 1, 1], 1.25);
  w.decal('clock', [x - fx, Y + 1.62, z - fz], [-cs, 0, sn], [0, 1, 0], 0.54, 0.54, [1, 1, 1], 1.25);
  b.shadow(x, z, 0.8, 0.8, 0.3);
  solid(w, x - 0.15, x + 0.15, z - 0.15, z + 0.15, 1.9);
}

function kickboardRack(w, b, x, z, ry) {
  const cols = [MAT.red, MAT.yellow, MAT.blue, MAT.green, MAT.orange, MAT.blueLight];
  b.at(x, Y, z, 0, ry, 0, (b) => {
    const hx = 0.55, hz = 0.28, h = 0.85;
    for (const sx of [-hx, hx]) for (const sz of [-hz, hz]) b.tube([[sx, 0, sz], [sx, h, sz]], 0.014, 5, MAT.steel);
    for (const yy of [0.12, 0.5, h]) {
      b.tube([[-hx, yy, -hz], [hx, yy, -hz], [hx, yy, hz], [-hx, yy, hz], [-hx, yy, -hz]], 0.012, 5, MAT.steel);
    }
    for (let i = 0; i < 9; i++) {
      b.at(-hx + 0.1 + i * 0.11, 0.14, 0, 0.1, 0, 0.06, (b) => b.rbox(0, 0.2, 0, 0.035, 0.42, 0.3, 0.012, cols[i % cols.length]));
    }
    for (let i = 0; i < 4; i++) b.cyl(-0.3 + i * 0.2, h, -0.05, 0.055, 0.16, 8, cols[(i + 2) % cols.length], { axis: 'z' });
  });
  const sx = Math.abs(Math.cos(ry)) * 1.2 + Math.abs(Math.sin(ry)) * 0.7, sz = Math.abs(Math.sin(ry)) * 1.2 + Math.abs(Math.cos(ry)) * 0.7;
  b.shadow(x, z, sx, sz, 0.3);
  solid(w, x - sx / 2 + 0.05, x + sx / 2 - 0.05, z - sz / 2 + 0.05, z + sz / 2 - 0.05, 0.9);
}

function laneReel(w, b, x, z) {
  b.at(x, Y, z, 0, 0, 0, (b) => {
    for (const s of [-1, 1]) {
      b.tube([[s * 0.62, 0, -0.5], [s * 0.62, 0.95, 0], [s * 0.62, 0, 0.5]], 0.03, 6, MAT.steelDark);
      b.cyl(s * 0.5, 0.95, 0, 0.62, 0.04, 20, MAT.whiteMetal, { axis: 'x' });
      b.cyl(s * 0.62, 0.95, 0, 0.07, 0.1, 10, MAT.steel, { axis: 'x' });
    }
    b.cyl(-0.5, 0.95, 0, 0.05, 1.0, 8, MAT.steelDark, { axis: 'x' });
    const cols = [MAT.fabricRed, MAT.fabricWhite, MAT.fabricBlue, MAT.fabricYellow];
    for (let i = 0; i < 12; i++) b.at(-0.42 + i * 0.075, 0.95, 0, 0, 0, Math.PI / 2, (b) => b.torus(0, 0, 0, 0.34 + (i % 3) * 0.05, 0.04, 18, 6, cols[Math.floor(i / 3) % 4]));
    b.tube([[0.72, 0.95, 0], [0.82, 0.95, 0], [0.82, 0.8, 0]], 0.016, 5, MAT.steel, { caps: true });
  });
  b.shadow(x, z, 1.9, 1.5, 0.45);
  solid(w, x - 0.7, x + 0.7, z - 0.55, z + 0.55, 1.6);
}

function waterCooler(w, b, x, z, ry) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    b.rbox(0, 0.5, 0, 0.36, 1.0, 0.36, 0.02, MAT.white);
    b.cyl(0, 1.0, 0, 0.14, 0.38, 12, MAT.blueLight, { r2: 0.12 });
    b.cyl(0, 1.38, 0, 0.12, 0.03, 12, MAT.blueLight);
    b.box(0, 0.72, 0.185, 0.2, 0.12, 0.01, MAT.steelDark);
    b.cyl(0.24, 0.55, 0, 0.04, 0.4, 8, MAT.white);
  });
  b.shadow(x, z, 0.7, 0.7, 0.4);
  solid(w, x - 0.22, x + 0.22, z - 0.22, z + 0.22, 1.4);
}

function vending(w, b, x, z, ry) {
  b.at(x, Y, z, 0, ry, 0, (b) => {
    b.rbox(0, 0.95, 0, 0.95, 1.9, 0.8, 0.02, MAT.blueDark);
    b.box(0, 0.06, 0.02, 0.9, 0.12, 0.76, MAT.black);
  });
  const cs = Math.cos(ry), sn = Math.sin(ry);
  w.decal('vend', [x + sn * 0.405, Y + 0.97, z + cs * 0.405], [cs, 0, -sn], [0, 1, 0], 0.9, 1.58, [1, 1, 1], 1.5);
  b.shadow(x, z, 1.3, 1.1, 0.5);
  const sx = Math.abs(Math.cos(ry)) * 0.95 + Math.abs(Math.sin(ry)) * 0.8, sz = Math.abs(Math.sin(ry)) * 0.95 + Math.abs(Math.cos(ry)) * 0.8;
  solid(w, x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, 1.9);
}

// A low building against the hall wall. doors: [{x, z, w, dir}] glowing door panes.
function room(w, b, x0, x1, z0, z1, h, doors, mat) {
  const T = 0.2;
  // roof
  b.boxMM(x0 - 0.15, Y + h, z0 - 0.15, x1 + 0.15, Y + h + 0.18, z1 + 0.15, MAT.concrete);
  // walls: split around the door openings
  const dirs = {};
  for (const d of doors) (dirs[d.dir] = dirs[d.dir] || []).push(d);
  const wallX = (z, face) => {   // wall running along x at z
    const segs = (dirs[face] || []).slice().sort((p, q) => p.x - q.x);
    let cur = x0;
    const put = (xa, xb, y0, y1) => { if (xb - xa > 0.01) b.boxMM(xa, y0, Math.min(z, z + face * T), xb, y1, Math.max(z, z + face * T), mat); };
    for (const d of segs) {
      put(cur, d.x - d.w / 2, Y, Y + h);
      put(d.x - d.w / 2, d.x + d.w / 2, Y + 2.25, Y + h);
      cur = d.x + d.w / 2;
    }
    put(cur, x1, Y, Y + h);
  };
  const wallZ = (x, face) => {   // wall running along z at x
    const segs = (dirs[face] || []).slice().sort((p, q) => p.z - q.z);
    let cur = z0;
    const put = (za, zb, y0, y1) => { if (zb - za > 0.01) b.boxMM(Math.min(x, x + face * T), y0, za, Math.max(x, x + face * T), y1, zb, mat); };
    for (const d of segs) {
      put(cur, d.z - d.w / 2, Y, Y + h);
      put(d.z - d.w / 2, d.z + d.w / 2, Y + 2.25, Y + h);
      cur = d.z + d.w / 2;
    }
    put(cur, z1, Y, Y + h);
  };
  wallX(z1, 1); wallX(z0, -1); wallZ(x1, 1); wallZ(x0, -1);
  for (const d of doors) {
    const out = { 'z+': [0, 0, 1], 'z-': [0, 0, -1], 'x+': [1, 0, 0], 'x-': [-1, 0, 0] }[d.dir];
    const along = Math.abs(out[0]) > 0.5 ? [0, 0, 1] : [1, 0, 0];
    const R = [out[2], 0, -out[0]];
    const P = (u, y, o) => [d.x + along[0] * u + out[0] * o, Y + y, d.z + along[2] * u + out[2] * o];
    const fr = 0.08, o = -0.06;
    const bx = (u0, u1, y0, y1, o0, o1, m) => {
      const p = P(u0, y0, o0), q = P(u1, y1, o1);
      b.boxMM(Math.min(p[0], q[0]), p[1], Math.min(p[2], q[2]), Math.max(p[0], q[0]), q[1], Math.max(p[2], q[2]), m);
    };
    bx(-d.w / 2 - fr, -d.w / 2, 0, 2.25 + fr, o, o + 0.1, MAT.mullion);
    bx(d.w / 2, d.w / 2 + fr, 0, 2.25 + fr, o, o + 0.1, MAT.mullion);
    bx(-d.w / 2, d.w / 2, 2.25, 2.25 + fr, o, o + 0.1, MAT.mullion);
    w.pane(P(-d.w / 2, 0.1, o + 0.02), P(d.w / 2, 0.1, o + 0.02), P(d.w / 2, 2.25, o + 0.02), P(-d.w / 2, 2.25, o + 0.02), GLOW_ROOM, out);
    bx(-d.w / 2, d.w / 2, 0, 0.1, o, o + 0.08, MAT.steel);
    bx(-0.07, 0.07, 1.0, 1.08, o + 0.02, o + 0.1, MAT.steel);
    const c = P(0, 2.25 + 0.42, T + 0.012);
    w.decal(d.sign, c, R, [0, 1, 0], d.sw || 1.1, (d.sw || 1.1) * 0.3, [1, 1, 1], 1.6);
  }
  solid(w, x0, x1, z0, z1, h);
}

// ------------------------------------------------------------------ puddles
function puddleMap() {
  const W = 1024, H = 336;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const sx = W / (HALL.maxX - HALL.minX), sz = H / (HALL.maxZ - HALL.minZ);
  const blob = (wx, wz, r, a) => {
    const px = (wx - HALL.minX) * sx, pz = (wz - HALL.minZ) * sz, pr = r * sx;
    const g = x.createRadialGradient(px, pz, 0, px, pz, pr);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.6, `rgba(255,255,255,${a * 0.55})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(px - pr, pz - pr, pr * 2, pr * 2);
  };
  let s = 99;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const p of POOLS) {
    const n = Math.round((p.maxX - p.minX + p.maxZ - p.minZ) / 1.6);
    for (let i = 0; i < n; i++) {
      const side = Math.floor(r() * 4), t = r(), off = 0.45 + r() * 1.5;
      let wx, wz;
      if (side === 0) { wx = p.minX + (p.maxX - p.minX) * t; wz = p.minZ - off; }
      else if (side === 1) { wx = p.minX + (p.maxX - p.minX) * t; wz = p.maxZ + off; }
      else if (side === 2) { wx = p.minX - off; wz = p.minZ + (p.maxZ - p.minZ) * t; }
      else { wx = p.maxX + off; wz = p.minZ + (p.maxZ - p.minZ) * t; }
      blob(wx, wz, 0.45 + r() * 1.0, 0.5 + r() * 0.5);
    }
  }
  // places where water really collects
  const spots = [[26.4, 0, 2.2], [26.6, 6, 1.6], [26.6, -6, 1.6], [-21, 13.6, 1.4], [21, 13.6, 1.4], [-21, -13.6, 1.4], [21, -13.6, 1.4],
    [-55.5, -14.9, 2.0], [-36.2, 9.6, 1.3], [-36.2, -9.6, 1.3], [-4, 20.6, 1.2], [4, 20.6, 1.2], [36.6, 0, 1.6], [-33.5, 0, 1.5], [29.5, 9, 1.3], [64.5, 0, 1.2]];
  for (const [wx, wz, rr] of spots) blob(wx, wz, rr, 1);
  for (let i = 0; i < 26; i++) blob(HALL.minX + 4 + r() * (HALL.maxX - HALL.minX - 8), HALL.minZ + 3 + r() * (HALL.maxZ - HALL.minZ - 6), 0.4 + r() * 0.8, 0.35 + r() * 0.4);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export function buildProps(w) {
  const b = w.batch('props');
  const det = w.batch('propsDetail', LAYER.DETAIL, { minDetail: 1 });
  U.uPuddleMap.value = puddleMap();

  // ---------------- south side of the competition pool ----------------
  lifeguardChair(w, b, -12, 16.2, 0);
  lifeguardChair(w, b, -27.5, -15.3, Math.PI);
  lifeguardChair(w, b, 64.6, 0, Math.PI / 2);
  lifeguardChair(w, b, -50, 16.4, 0);
  for (const x of [-48, -28, 24, 44]) bench(w, b, x, 20.75, 0, 2.2);
  for (const x of [-60, -36, -20, 12, 36, 52]) planter(w, b, x, 21.25, 1.7, 0.6, x === -36 || x === 12 ? 'palm' : (x === 52 ? 'snake' : 'bush'));
  for (const x of [-4, 4]) shower(b, x, 21.55, [0, -1]);
  towelBin(w, b, -8, 21.0, MAT.blue);
  towelBin(w, b, 8, 21.0, MAT.red);
  trashBin(w, b, -66.5, 21.2);
  trashBin(w, b, 66.5, 21.2);
  wetFloorSign(w, b, -17, 17.2, 0.4);
  wetFloorSign(w, b, 28.5, 9.5, -0.5);
  wetFloorSign(w, b, -33, -14.2, 0.9);
  lifeRing(w, b, 27.5, 15.6, 0);
  lifeRing(w, b, 20, -15.4, Math.PI);
  lifeRing(w, b, -64.5, 14.2, Math.PI / 2);
  paceClock(w, b, 31.5, -14.6, -Math.PI / 2);
  paceClock(w, b, 63.6, 10.5, -Math.PI / 2);
  kickboardRack(w, b, 31, 17.2, 0);
  laneReel(w, b, -31.5, -15.6);
  waterCooler(w, b, 33.5, 20.9, Math.PI);
  bench(w, b, 30.5, -15.4, 0, 2.0);
  bench(w, b, 48.5, 11.2, 0, 2.4);
  bench(w, b, 66.6, 6.5, Math.PI / 2, 2.0);
  bench(w, b, -70.2, 3, Math.PI / 2, 2.2);
  bench(w, b, -66, -23.6, 0, 2.4);
  bench(w, b, -58, -23.6, 0, 2.4);
  bench(w, b, -46, -23.6, 0, 2.4);
  planter(w, b, -74.6, 9.5, 0.7, 1.8, 'palm', 0.6);
  planter(w, b, -74.6, -3.5, 0.7, 1.8, 'bush', 0.6);
  planter(w, b, 68.6, 13.5, 0.7, 1.8, 'palm', 0.6);
  planter(w, b, 68.6, -13.5, 0.7, 1.8, 'snake', 0.6);
  planter(w, b, -40, -24.6, 2.4, 0.7, 'bush', 0.6);
  planter(w, b, 33.5, -24.6, 1.6, 0.7, 'palm', 0.6);

  // sun loungers by the warm-up pool
  const towels = [MAT.fabricBlue, MAT.fabricYellow, MAT.fabricRed, MAT.fabricTeal, MAT.fabricPink, MAT.fabricOrange];
  for (let i = 0; i < 6; i++) {
    lounger(w, b, det, 39.5 + i * 3.6, 17.6, 0, towels[i]);
    if (i % 2 === 0) {
      b.at(41.3 + i * 3.6, Y, 18.6, 0, 0, 0, (b) => {
        b.cyl(0, 0, 0, 0.22, 0.42, 12, MAT.white);
        b.cyl(0, 0.42, 0, 0.25, 0.03, 12, MAT.wood);
        b.cyl(0.08, 0.45, 0.03, 0.035, 0.14, 8, MAT.blueLight);
      });
      b.shadow(41.3 + i * 3.6, 18.6, 0.7, 0.7, 0.3);
      solid(w, 41.08 + i * 3.6, 41.52 + i * 3.6, 18.38, 18.82, 0.5);
    }
  }

  // ---------------- first aid room (north-west corner) ----------------
  room(w, b, -75.6, -68.5, -19.5, -11.5, 3.1, [{ x: -68.5, z: -15.5, w: 1.25, dir: 'x+', sign: 'sFirstAid', sw: 1.5 }], MAT.wallHigh);
  w.wallDecal('sAED', -68.28, Y + 1.6, -13.9, 0.62, 0.3, 'x+', [1, 1, 1], 1.5);
  b.rbox(-68.23, Y + 1.35, -12.8, 0.14, 0.5, 0.42, 0.02, MAT.white);
  w.wallDecal('sAED', -68.155, Y + 1.36, -12.8, 0.34, 0.16, 'x+', [1, 1, 1], 1.0);
  w.wallDecal('rules', -68.28, Y + 1.6, -17.4, 0.9, 1.2, 'x+');

  // ---------------- changing rooms (north-east corner) ----------------
  room(w, b, 36, 64, -25.6, -18.6, 3.2, [
    { x: 42, z: -18.6, w: 1.3, dir: 'z+', sign: 'sShowers', sw: 1.5 },
    { x: 52, z: -18.6, w: 1.3, dir: 'z+', sign: 'sLockers', sw: 1.5 },
    { x: 61, z: -18.6, w: 1.3, dir: 'z+', sign: 'sStaff', sw: 1.4 },
  ], MAT.wallHigh);
  vending(w, b, 46.3, -17.95, 0);
  vending(w, b, 47.5, -17.95, 0);
  w.wallDecal('sNoRunning', 56.5, Y + 1.7, -18.38, 1.5, 0.33, 'z+');
  w.wallDecal('rules', 38.4, Y + 1.6, -18.38, 0.9, 1.2, 'z+');
  bench(w, b, 57, -17.6, 0, 2.0);

  // ---------------- signage on the tower and the stands ----------------
  w.wallDecal('sDive', -35.35, Y + 2.0, 1.01, 1.3, 0.35, 'z+');
  w.wallDecal('sDive', -35.35, Y + 2.0, -1.01, 1.3, 0.35, 'z-');
  w.wallDecal('sNoDiving', -29.8, 3.2, -25.48, 2.6, 0.57, 'z+');
  w.wallDecal('sDeep', 25.5, 2.2, -16.48, 2.4, 0.41, 'z+');
  w.wallDecal('sShallow', -25.5, 2.2, -16.48, 2.6, 0.39, 'z+');

  // towels and bottles left on the starting blocks and the pool edge
  const tb = [MAT.fabricBlue, MAT.fabricRed, MAT.fabricYellow, MAT.fabricWhite, MAT.fabricGreen];
  for (let i = 0; i < 10; i += 2) det.rbox(26.9, Y + 0.014, -11.25 + i * 2.5, 0.42, 0.028, 0.3, 0.01, tb[(i / 2) % tb.length]);
  for (let i = 1; i < 10; i += 2) det.cyl(26.6 + (i % 3) * 0.1, Y, -11.3 + i * 2.5, 0.034, 0.2, 8, i % 4 === 1 ? MAT.orange : MAT.blueLight);
  // kickboards and pull buoys stacked at the warm-up pool
  for (let i = 0; i < 5; i++) det.rbox(35.2, Y + 0.02 + i * 0.045, 6.4 + (i % 2) * 0.03, 0.3, 0.04, 0.44, 0.012, [MAT.red, MAT.yellow, MAT.blue, MAT.green, MAT.orange][i]);
}

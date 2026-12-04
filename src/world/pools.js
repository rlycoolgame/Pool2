// Pools: deck, coping, gutters, the tiled shells, painted markings (canvas masks), lane
// ropes, starting blocks, ladders, backstroke flags, touch pads and deck lettering.
import * as THREE from '../../vendor/three.min.js';
import { DECK_Y, HALL, POOLS, WATER_Y } from '../core/config.js';
import { LAYER } from '../core/layers.js';
import { M, L } from './builder.js';
import { MAT } from './materials.js';
import { makeWaterMaterial } from '../shaders/water.js';

const lin = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
const css = (r, g, b) => `rgb(${lin(r)},${lin(g)},${lin(b)})`;
const LINE = css(0.02, 0.07, 0.30);
const LINE_WARM = css(0.03, 0.10, 0.34);
const BAND = css(0.035, 0.12, 0.42);

function maskTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  return [c, x];
}

function waterlineBand(x, w, h, pxm) {
  x.fillStyle = BAND; x.fillRect(0, 0, w, 0.3 * pxm);
  x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(0, 0.3 * pxm, w, 0.012 * pxm);
  x.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < w; i += 0.05 * pxm) x.fillRect(i, 0, Math.max(1, 0.006 * pxm), 0.3 * pxm);
  for (let j = 0; j < 0.3 * pxm; j += 0.05 * pxm) x.fillRect(0, j, w, Math.max(1, 0.006 * pxm));
}

function drawFloorMask(pool) {
  const sx = pool.maxX - pool.minX, sz = pool.maxZ - pool.minZ;
  const W = sx >= 40 ? 2048 : 1024, H = Math.round(W * sz / sx);
  const [cv, x] = mkCanvas(W, H);
  const px = W / sx, pz = H / sz;
  const X = (v) => (v - pool.minX) * px, Z = (v) => (v - pool.minZ) * pz;
  if (pool.lanes > 0) {
    const lw = pool.id === 'main' ? 2.0 : 1.5;   // distance of the T from the wall
    x.fillStyle = pool.id === 'main' ? LINE : LINE_WARM;
    const width = pool.id === 'main' ? 0.25 : 0.2, tl = pool.id === 'main' ? 1.0 : 0.8;
    for (let i = 0; i < pool.lanes; i++) {
      const zc = pool.minZ + (sz / pool.lanes) * (i + 0.5);
      x.fillRect(X(pool.minX + lw), Z(zc - width / 2), (sx - 2 * lw) * px, width * pz);
      x.fillRect(X(pool.minX + lw - width / 2), Z(zc - tl / 2), width * px, tl * pz);
      x.fillRect(X(pool.maxX - lw - width / 2), Z(zc - tl / 2), width * px, tl * pz);
    }
  }
  // main drains
  const drains = pool.id === 'main' ? [[-12.5, 0], [12.5, 0]] : [[(pool.minX + pool.maxX) / 2, 0]];
  for (const [dx, dz] of drains) {
    x.fillStyle = css(0.55, 0.57, 0.6);
    x.beginPath(); x.arc(X(dx), Z(dz), 0.34 * px, 0, 6.3); x.fill();
    x.fillStyle = css(0.04, 0.045, 0.05);
    x.beginPath(); x.arc(X(dx), Z(dz), 0.28 * px, 0, 6.3); x.fill();
    x.strokeStyle = css(0.5, 0.52, 0.55); x.lineWidth = Math.max(1, 0.03 * px);
    for (let k = -4; k <= 4; k++) {
      const o = k * 0.065 * px, r = Math.sqrt(Math.max(0, (0.28 * px) ** 2 - o * o));
      x.beginPath(); x.moveTo(X(dx) - r, Z(dz) + o); x.lineTo(X(dx) + r, Z(dz) + o); x.stroke();
      x.beginPath(); x.moveTo(X(dx) + o, Z(dz) - r); x.lineTo(X(dx) + o, Z(dz) + r); x.stroke();
    }
  }
  return maskTexture(cv);
}

function drawEndWallMask(pool) {
  const sz = pool.maxZ - pool.minZ;
  const W = 2048, H = Math.max(64, Math.round(W * pool.wallH / sz));
  const [cv, x] = mkCanvas(W, H);
  const pu = W / sz, pv = H / pool.wallH;
  waterlineBand(x, W, H, pv);
  const lanes = pool.lanes;
  for (let i = 0; i < lanes; i++) {
    const zc = (sz / lanes) * (i + 0.5) * pu;
    if (pool.id === 'main') {
      // electronic timing pad
      x.fillStyle = css(0.86, 0.60, 0.03); x.fillRect(zc - 1.2 * pu, 0, 2.4 * pu, 0.6 * pv);
      x.fillStyle = css(0.03, 0.03, 0.035); x.fillRect(zc - 1.2 * pu, 0.52 * pv, 2.4 * pu, 0.08 * pv);
      x.fillRect(zc - 1.2 * pu, 0, 0.04 * pu, 0.6 * pv); x.fillRect(zc + 1.16 * pu, 0, 0.04 * pu, 0.6 * pv);
      x.fillStyle = css(0.86, 0.60, 0.03);
      for (let k = -5; k <= 5; k++) x.fillRect(zc + k * 0.2 * pu - 0.03 * pu, 0.1 * pv, 0.06 * pu, 0.34 * pv);
    }
    // target cross
    x.fillStyle = LINE;
    x.fillRect(zc - 0.125 * pu, 0.78 * pv, 0.25 * pu, 1.0 * pv);
    x.fillRect(zc - 0.5 * pu, 1.03 * pv, 1.0 * pu, 0.25 * pv);
  }
  if (pool.id === 'dive') {
    x.fillStyle = LINE; x.font = `700 ${Math.round(0.5 * pv)}px Helvetica, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('5.0 m', W * 0.25, 1.0 * pv); x.fillText('5.0 m', W * 0.75, 1.0 * pv);
  }
  return maskTexture(cv);
}

function drawSideWallMask(pool) {
  const sx = pool.maxX - pool.minX;
  const W = sx >= 40 ? 2048 : 1024, H = Math.max(64, Math.round(W * pool.wallH / sx));
  const [cv, x] = mkCanvas(W, H);
  const pu = W / sx, pv = H / pool.wallH;
  waterlineBand(x, W, H, pv);
  // recessed under-water lights
  const depth = Math.min(1.1, pool.wallH * 0.45);
  for (let v = pool.minX + 2.5; v < pool.maxX; v += 5) {
    const cx = (v - pool.minX) * pu, cy = depth * pv, r = 0.16 * pv;
    x.fillStyle = css(0.6, 0.63, 0.66); x.beginPath(); x.arc(cx, cy, r * 1.35, 0, 6.3); x.fill();
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(cx, cy, r, 0, 6.3); x.fill();
  }
  return maskTexture(cv);
}

// ---------------------------------------------------------------------------------------
function buildDeck(w) {
  const b = w.batch('deck');
  const xs = [HALL.minX, HALL.maxX], zs = [HALL.minZ, HALL.maxZ];
  const special = [];
  const add = (x0, x1, z0, z1, mat, prio) => {
    special.push({ x0, x1, z0, z1, mat, prio });
    xs.push(x0, x1); zs.push(z0, z1);
  };
  for (const p of POOLS) {
    add(p.minX - 2.1, p.maxX + 2.1, p.minZ - 2.1, p.maxZ + 2.1, MAT.mosaic, 1);
    add(p.minX - 0.55, p.maxX + 0.55, p.minZ - 0.55, p.maxZ + 0.55, MAT.grate, 2);
    add(p.minX - 0.3, p.maxX + 0.3, p.minZ - 0.3, p.maxZ + 0.3, MAT.coping, 3);
    add(p.minX, p.maxX, p.minZ, p.maxZ, null, 4);
  }
  // square floor drains
  const drains = [[-31, 15.5], [-31, -15.5], [30.5, 15.5], [30.5, -15.5], [0, 17.5], [-68, 0], [48, 11], [48, -11], [-49.5, 16], [66, 0]];
  for (const [dx, dz] of drains) add(dx - 0.15, dx + 0.15, dz - 0.15, dz + 0.15, MAT.grate, 5);
  const uniq = (a) => { a.sort((p, q) => p - q); const r = []; for (const v of a) if (!r.length || v - r[r.length - 1] > 1e-4) r.push(v); return r; };
  const X = uniq(xs), Z = uniq(zs);
  const y = DECK_Y;
  for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
    const cx = (X[i] + X[i + 1]) / 2, cz = (Z[j] + Z[j + 1]) / 2;
    let best = null;
    for (const s of special) if (cx > s.x0 && cx < s.x1 && cz > s.z0 && cz < s.z1 && (!best || s.prio > best.prio)) best = s;
    if (best && !best.mat) continue;
    b.quad([X[i], y, Z[j]], [X[i], y, Z[j + 1]], [X[i + 1], y, Z[j + 1]], [X[i + 1], y, Z[j]], best ? best.mat : MAT.deck);
  }
  // wall strip between the water line and the coping
  for (const p of POOLS) {
    const y0 = WATER_Y - 0.02, y1 = DECK_Y;
    b.quad([p.minX, y0, p.minZ], [p.minX, y0, p.maxZ], [p.minX, y1, p.maxZ], [p.minX, y1, p.minZ], MAT.mosaic, true);
    b.quad([p.maxX, y0, p.minZ], [p.maxX, y0, p.maxZ], [p.maxX, y1, p.maxZ], [p.maxX, y1, p.minZ], MAT.mosaic, true);
    b.quad([p.minX, y0, p.minZ], [p.maxX, y0, p.minZ], [p.maxX, y1, p.minZ], [p.minX, y1, p.minZ], MAT.mosaic, true);
    b.quad([p.minX, y0, p.maxZ], [p.maxX, y0, p.maxZ], [p.maxX, y1, p.maxZ], [p.minX, y1, p.maxZ], MAT.mosaic, true);
  }
}

function laneRope(b, x0, x1, z, y, detailed) {
  b.use(MAT.white);
  if (!detailed) { b.cyl(x0, y, z, 0.05, x1 - x0, 6, MAT.white, { axis: 'x', caps: 'none' }); return; }
  const fl = 0.18, n = Math.round((x1 - x0) / fl), seg = 5;
  const base = b.n;
  for (let i = 0; i <= n * 2; i++) {
    const x = x0 + (i * fl) / 2, r = i % 2 === 0 ? 0.034 : 0.058;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      b.v(x, y + Math.cos(a) * r, z + Math.sin(a) * r, 0, Math.cos(a), Math.sin(a));
    }
  }
  const wd = seg + 1;
  for (let i = 0; i < n * 2; i++) for (let s = 0; s < seg; s++) {
    const a = base + i * wd + s;
    b.quadI(a, a + 1, a + wd + 1, a + wd);
  }
}

// dir: which wall the ladder hangs on: 's' (deck to the south), 'n', 'e' (deck to the east), 'w'.
function ladder(w, x, z, dir, pool) {
  const b = w.batch('fittings', LAYER.WORLD, { mat: 'wobble' });
  const ry = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[dir];
  const zi = -0.09, zd = 0.55, yTop = DECK_Y + 0.62, R = 0.3;
  b.at(x, 0, z, 0, ry, 0, (b) => {
    for (const dx of [-0.25, 0.25]) {
      const pts = [[dx, -0.95, zi], [dx, yTop, zi]];
      for (let i = 1; i < 8; i++) {
        const a = (i / 8) * Math.PI;
        pts.push([dx, yTop + Math.sin(a) * R, (zi + zd) / 2 - Math.cos(a) * (zd - zi) / 2]);
      }
      pts.push([dx, yTop, zd], [dx, DECK_Y, zd]);
      b.tube(pts, 0.021, 7, MAT.steel, { caps: true });
      b.cyl(dx, DECK_Y, zd, 0.055, 0.014, 10, MAT.steel);
      b.cyl(dx, -0.97, zi, 0.03, 0.05, 8, MAT.steelDark);
    }
    for (const y of [-0.26, -0.54, -0.82]) b.rbox(0, y, zi, 0.5, 0.035, 0.11, 0.008, MAT.white);
  });
  const cs = Math.cos(ry), sn = Math.sin(ry);
  // local (0, -0.5) -> world: rotate about Y
  const px = x + sn * -0.5, pz = z + cs * -0.5;
  w.ladders.push({ x: px, z: pz, nx: sn, nz: cs, pool });
  const ex = Math.abs(sn) * 0.63 + Math.abs(cs) * 0.3, ez = Math.abs(cs) * 0.63 + Math.abs(sn) * 0.3;
  const cx = x + sn * 0.315, cz = z + cs * 0.315;
  w.addWall(cx - ex, cx + ex, cz - ez, cz + ez, DECK_Y, DECK_Y + 1.0);
}

function startingBlock(w, b, x, z, num) {
  b.at(x, DECK_Y, z, 0, 0, 0, (b) => {
    b.rbox(0.36, 0.02, 0, 0.62, 0.04, 0.56, 0.01, MAT.steelDark);
    b.extrude([[0.20, 0.04], [0.50, 0.04], [0.44, 0.50], [0.10, 0.44]], -0.17, 0.17, MAT.white);
    b.at(0.28, 0.56, 0, 0, 0, 0.16, (b) => {
      b.rbox(0, 0, 0, 0.74, 0.06, 0.56, 0.012, MAT.white);
      b.box(0, 0.034, 0, 0.66, 0.012, 0.48, MAT.rubberBlue, { no: 'b' });
      b.rbox(0.345, 0.055, 0, 0.035, 0.07, 0.5, 0.008, MAT.yellow);
    });
    b.tube([[-0.05, 0.45, -0.2], [-0.10, 0.40, -0.2], [-0.10, 0.40, 0.2], [-0.05, 0.45, 0.2]], 0.014, 6, MAT.steel, { caps: true });
    for (const s of [-1, 1]) b.tube([[0.28, 0.50, s * 0.2], [0.28, 0.43, s * 0.27], [0.46, 0.47, s * 0.27], [0.46, 0.53, s * 0.2]], 0.012, 6, MAT.steel, { caps: true });
  });
  b.shadow(x + 0.36, z, 1.0, 0.95, 0.42);
  w.wallDecal('num' + num, x + 0.105, DECK_Y + 0.27, z, 0.2, 0.2, 'x-');
  w.wallDecal('num' + num, x + 0.485, DECK_Y + 0.27, z, 0.2, 0.2, 'x+');
  w.addWalk(x - 0.06, x + 0.66, z - 0.28, z + 0.28, DECK_Y + 0.535, DECK_Y + 0.655, 'x');
  w.floorDecal('num' + num, x + 1.15, z, 0.42, 0.42, Math.PI / 2);
}

function backstrokeFlags(w, x) {
  const b = w.batch('mainPool');
  const y = DECK_Y + 1.95, zA = -13.45, zB = 13.45;
  for (const z of [zA, zB]) {
    b.cyl(x, DECK_Y, z, 0.16, 0.03, 12, MAT.steelDark);
    b.tube([[x, DECK_Y, z], [x, y + 0.08, z]], 0.03, 8, MAT.steel, { caps: true });
    b.shadow(x, z, 0.6, 0.6, 0.35);
  }
  b.tube([[x, y, zA], [x, y, zB]], 0.006, 4, MAT.white);
  const pen = w.batch('flagPennants', LAYER.DETAIL, { mat: 'pennant', uv: true, minDetail: 1 });
  pen.hasUV = true;
  const cols = [MAT.fabricBlue, MAT.fabricWhite, MAT.fabricRed];
  const n = 88;
  for (let i = 0; i < n; i++) {
    const za = zA + (zB - zA) * (i + 0.1) / n, zb = zA + (zB - zA) * (i + 0.9) / n, zm = (za + zb) / 2;
    pen.use(cols[Math.floor(i / 3) % 3]);
    const i0 = pen.vuv(x, y, za, 1, 0, 0, 0, 0), i1 = pen.vuv(x, y, zb, 1, 0, 0, 1, 0), i2 = pen.vuv(x, y - 0.4, zm, 1, 0, 0, 0.5, 1);
    pen.tri(i0, i1, i2);
  }
}

export function buildPools(w) {
  buildDeck(w);
  const main = POOLS[0], dive = POOLS[1], warm = POOLS[2];
  const b = w.batch('mainPool');
  const fit = w.batch('fittings', LAYER.WORLD, { mat: 'wobble' });

  // ---- lane ropes ----
  const ropes = w.batch('ropeMain', LAYER.DETAIL, { mat: 'rope', minX: main.minX, maxX: main.maxX, minDetail: 1 });
  const ropesLow = w.batch('ropeMainLow', LAYER.DETAIL, { mat: 'rope', minX: main.minX, maxX: main.maxX });
  const ropesW = w.batch('ropeWarm', LAYER.DETAIL, { mat: 'rope', minX: warm.minX, maxX: warm.maxX, warm: true, minDetail: 1 });
  const ropesWLow = w.batch('ropeWarmLow', LAYER.DETAIL, { mat: 'rope', minX: warm.minX, maxX: warm.maxX, warm: true });
  for (let j = 1; j < main.lanes; j++) {
    const z = main.minZ + 2.5 * j;
    laneRope(ropes, main.minX + 0.03, main.maxX - 0.03, z, WATER_Y, true);
    laneRope(ropesLow, main.minX + 0.03, main.maxX - 0.03, z, WATER_Y, false);
    for (const x of [main.minX, main.maxX]) b.cyl(x + (x === main.minX ? -0.02 : 0.0), WATER_Y - 0.02, z, 0.03, 0.06, 8, MAT.steel, { axis: 'x' });
  }
  for (let j = 1; j < warm.lanes; j++) {
    const z = warm.minZ + 3.0 * j;
    laneRope(ropesW, warm.minX + 0.03, warm.maxX - 0.03, z, WATER_Y, true);
    laneRope(ropesWLow, warm.minX + 0.03, warm.maxX - 0.03, z, WATER_Y, false);
  }

  // ---- starting blocks, touch pads, numbers (east end of the competition pool) ----
  for (let i = 0; i < main.lanes; i++) {
    const z = main.minZ + 2.5 * (i + 0.5);
    startingBlock(w, b, main.maxX, z, i + 1);
    b.boxMM(main.maxX - 0.014, WATER_Y - 0.01, z - 1.2, main.maxX, DECK_Y - 0.004, z + 1.2, MAT.yellow);
  }
  backstrokeFlags(w, main.minX + 5);
  backstrokeFlags(w, main.maxX - 5);

  // ---- ladders ----
  ladder(w, -21, main.maxZ, 's', main);
  ladder(w, 21, main.maxZ, 's', main);
  ladder(w, -21, main.minZ, 'n', main);
  ladder(w, 21, main.minZ, 'n', main);
  ladder(w, 40, warm.maxZ, 's', warm);
  ladder(w, 57, warm.minZ, 'n', warm);
  ladder(w, dive.maxX, -11.3, 'e', dive);
  ladder(w, dive.maxX, 11.3, 'e', dive);

  // ---- walk-in steps in the warm-up pool (shallow end) ----
  const st = w.batch('warmSteps', LAYER.WORLD, { mat: 'wobble' });
  const nSteps = 4, rise = (warm.depth0 + DECK_Y) / nSteps, run = 0.32, zs0 = -2.2, zs1 = 2.2;
  for (let i = 0; i < nSteps; i++) {
    const xa = warm.minX + i * run, top = DECK_Y - rise * (i + 1);
    st.boxMM(xa, -warm.depth0, zs0, xa + run, top, zs1, MAT.coping, { no: 'b' });
  }
  w.addWalk(warm.minX - 0.3, warm.minX + nSteps * run, zs0, zs1, DECK_Y, -warm.depth0, 'x');
  for (const z of [zs0 + 0.05, zs1 - 0.05]) {
    const path = [[warm.minX + 0.3, DECK_Y, z], [warm.minX + 0.3, DECK_Y + 0.9, z], [warm.minX + 0.5, DECK_Y + 0.92, z], [warm.minX + nSteps * run + 0.1, DECK_Y - nSteps * rise + 0.9, z], [warm.minX + nSteps * run + 0.1, -warm.depth0, z]];
    st.tube(path, 0.022, 7, MAT.steel, { caps: true });
  }

  // ---- deck lettering ----
  for (const [name, x] of [['d22', -24], ['d26', 0], ['d30', 24]]) {
    w.floorDecalA(name, x, main.maxZ + 1.0, 0.4, 0);
    w.floorDecalA(name, x, main.minZ - 1.0, 0.4, Math.PI);
  }
  w.floorDecalA('deepEnd', 21.5, main.maxZ + 2.9, 0.5, 0);
  w.floorDecalA('shallowEnd', -20.5, main.maxZ + 2.9, 0.5, 0);
  w.floorDecalA('noDiving', main.minX - 1.0, 0, 0.5, -Math.PI / 2);
  w.floorDecalA('compPool', 0, main.maxZ + 6.5, 0.6, 0);
  w.floorDecalA('m50', main.minX + 25, main.minZ - 2.9, 0.55, Math.PI);
  w.floorDecalA('d50', dive.minX - 1.0, dive.maxZ + 1.0, 0.4, 0);
  w.floorDecalA('d50', dive.maxX + 1.0, dive.minZ - 1.0, 0.4, Math.PI);
  w.floorDecalA('diveWell', -49.5, dive.maxZ + 2.9, 0.6, 0);
  w.floorDecalA('d11', 37.2, warm.maxZ + 1.0, 0.4, 0);
  w.floorDecalA('d15', 59.8, warm.maxZ + 1.0, 0.4, 0);
  w.floorDecalA('warmUp', 48.5, warm.maxZ + 2.9, 0.56, 0);

  // ---- masks + shells ----
  const engine = w.engine;
  POOLS.forEach((p, i) => {
    const pd = engine.poolData[i];
    pd.uniforms.uFloorMask.value = drawFloorMask(p);
    pd.uniforms.uWallMask.value = drawEndWallMask(p);
    pd.uniforms.uSideMask.value = drawSideWallMask(p);
    const sh = w.batch('shell-' + p.id, LAYER.VIEWONLY, { mat: 'poolShell', pool: p, poolIndex: i });
    const f0 = -p.depth0, f1 = -p.depth1;
    sh.quad([p.minX, f0, p.minZ], [p.minX, f0, p.maxZ], [p.maxX, f1, p.maxZ], [p.maxX, f1, p.minZ], MAT.white);
    sh.quad([p.minX, f0, p.minZ], [p.minX, WATER_Y, p.minZ], [p.minX, WATER_Y, p.maxZ], [p.minX, f0, p.maxZ], MAT.white, true);
    sh.quad([p.maxX, f1, p.minZ], [p.maxX, WATER_Y, p.minZ], [p.maxX, WATER_Y, p.maxZ], [p.maxX, f1, p.maxZ], MAT.white, true);
    sh.quad([p.minX, f0, p.minZ], [p.maxX, f1, p.minZ], [p.maxX, WATER_Y, p.minZ], [p.minX, WATER_Y, p.minZ], MAT.white, true);
    sh.quad([p.minX, f0, p.maxZ], [p.maxX, f1, p.maxZ], [p.maxX, WATER_Y, p.maxZ], [p.minX, WATER_Y, p.maxZ], MAT.white, true);
  });
}

// Water surfaces (and registering the shell meshes with the engine).
export function buildWater(w) {
  const engine = w.engine;
  POOLS.forEach((p, i) => {
    const m = 0.12;
    const x0 = p.minX - m, x1 = p.maxX + m, z0 = p.minZ - m, z1 = p.maxZ + m;
    const nx = Math.round((x1 - x0) / 0.5), nz = Math.round((z1 - z0) / 0.5);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    const idx = new Uint32Array(nx * nz * 6);
    let k = 0;
    for (let j = 0; j <= nz; j++) for (let i2 = 0; i2 <= nx; i2++) {
      pos[k++] = x0 + (x1 - x0) * i2 / nx; pos[k++] = WATER_Y; pos[k++] = z0 + (z1 - z0) * j / nz;
    }
    k = 0;
    for (let j = 0; j < nz; j++) for (let i2 = 0; i2 < nx; i2++) {
      const a = j * (nx + 1) + i2;
      idx[k++] = a; idx[k++] = a + nx + 1; idx[k++] = a + 1;
      idx[k++] = a + 1; idx[k++] = a + nx + 1; idx[k++] = a + nx + 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const mat = engine.registerMaterial(makeWaterMaterial(engine.poolData[i].uniforms, engine.q, p.id), 'water', { pool: p });
    const mesh = new THREE.Mesh(g, mat);
    mesh.layers.set(LAYER.VIEWONLY);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = -20;
    mesh.frustumCulled = false;
    mesh.name = 'water-' + p.id;
    engine.scene.add(mesh);
    engine.waterMeshes.push(mesh);
  });
}

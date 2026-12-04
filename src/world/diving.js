// Diving well: a full-height concrete tower with platforms at 10 m, 7.5 m, 5 m and 3 m,
// 1 m and 3 m springboards on their own stands, stairs, handrails, and a hot tub.
import * as THREE from '../../vendor/three.min.js';
import { DECK_Y, POOLS } from '../core/config.js';
import { LAYER } from '../core/layers.js';
import { M, L, Batch } from './builder.js';
import { MAT } from './materials.js';
import { makeSurfaceMaterial } from '../shaders/surface.js';

const ANTIFLEX = M(L.RUBBER, 0x3b6ea8, 0.92);
const BOARD = M(L.RUBBER, 0x2f6fbf, 0.95);

function rail(b, pts, mat) {
  b.tube(pts, 0.022, 7, mat || MAT.steel, { caps: true });
}

// A flight of open-grating steps running along z. walkable as a ramp.
function flight(w, b, xa, xb, z0, z1, y0, y1, n) {
  const rise = (y1 - y0) / n, run = Math.abs(z1 - z0) / n, d = Math.sign(z1 - z0);
  for (let i = 1; i < n; i++) {
    const za = z0 + d * (i - 1) * run, zb = z0 + d * i * run;
    b.boxMM(xa, y0 + rise * i - 0.02, Math.min(za, zb), xb, y0 + rise * i + 0.02, Math.max(za, zb), MAT.grate);
  }
  for (const x of [xa, xb]) {
    rail(b, [[x, y0 + 0.95, z0], [x, y1 + 0.95, z1]]);
    b.tube([[x, y0 - 0.08, z0], [x, y1 - 0.08, z1]], 0.035, 5, MAT.steelDark);
    for (let i = 0; i <= 3; i++) {
      const t = i / 3, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t;
      rail(b, [[x, y, z], [x, y + 0.95, z]]);
    }
  }
  w.addWalk(xa, xb, z0, z1, y0, y1, 'z', { ramp: true });
}

function landing(w, b, x0, x1, z0, z1, y, rails) {
  b.boxMM(x0, y - 0.06, z0, x1, y, z1, MAT.grate);
  for (const r of rails || []) railRun(w, b, r[0], r[1], r[2], r[3], y);
  w.addWalk(x0, x1, z0, z1, y);
}

// A run of guard rail from (xa, za) to (xb, zb) standing on a surface at height y.
function railRun(w, b, xa, za, xb, zb, y) {
  const len = Math.hypot(xb - xa, zb - za);
  if (len < 0.1) return;
  rail(b, [[xa, y + 1.0, za], [xb, y + 1.0, zb]]);
  rail(b, [[xa, y + 0.5, za], [xb, y + 0.5, zb]]);
  const n = Math.max(1, Math.round(len / 1.15));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = xa + (xb - xa) * t, z = za + (zb - za) * t;
    rail(b, [[x, y, z], [x, y + 1.0, z]]);
  }
  w.addWall(Math.min(xa, xb) - 0.06, Math.max(xa, xb) + 0.06, Math.min(za, zb) - 0.06, Math.max(za, zb) + 0.06, y, y + 1.1);
}

function platform(w, b, x0, x1, z0, z1, y, gate, gapS) {
  b.boxMM(x0, y - 0.22, z0, x1, y, z1, MAT.concrete, { no: 'b' });
  b.boxMM(x0 - 0.02, y - 0.3, z0 - 0.02, x1 + 0.02, y - 0.22, z1 + 0.02, MAT.steelDark);
  b.boxMM(x0, y, z0, x1, y + 0.012, z1, ANTIFLEX, { no: 'b' });
  w.addWalk(x0, x1, z0, z1, y, y, null, { platform: y, tipX: x0 });
  // guard rails on both sides and across the back (east), with gaps where stairs connect
  railRun(w, b, x0 + 0.5, z0 + 0.05, x1 - 0.1, z0 + 0.05, y);
  if (gapS) {
    railRun(w, b, x0 + 0.5, z1 - 0.05, gapS[0], z1 - 0.05, y);
    railRun(w, b, gapS[1], z1 - 0.05, x1 - 0.1, z1 - 0.05, y);
  } else railRun(w, b, x0 + 0.5, z1 - 0.05, x1 - 0.1, z1 - 0.05, y);
  if (gate) {
    railRun(w, b, x1 - 0.1, z0 + 0.05, x1 - 0.1, gate[0], y);
    railRun(w, b, x1 - 0.1, gate[1], x1 - 0.1, z1 - 0.05, y);
  } else railRun(w, b, x1 - 0.1, z0 + 0.05, x1 - 0.1, z1 - 0.05, y);
}

export function buildDiving(w) {
  const dive = POOLS[1];
  const b = w.batch('diving');
  const det = w.batch('divingDetail', LAYER.DETAIL, { minDetail: 1 });

  // ---------------- tower ----------------
  // The column stands beside the east wall of the well; platforms reach west over the water.
  const cx0 = dive.maxX + 0.7, cx1 = cx0 + 1.9, cz = 0, colH = 1.0, halfW = 1.75;
  const top = 10.0;
  b.boxMM(cx0, DECK_Y, cz - colH, cx1, top - 0.22, cz + colH, MAT.concrete);
  b.shadow((cx0 + cx1) / 2, cz, 2.9, 3.2, 0.6);
  w.addWall(cx0, cx1, cz - colH, cz + colH, -1, top - 0.3);

  const plat = (y, reach, gate, gapS) => {
    const x0 = dive.maxX - reach, x1 = cx1, z0 = cz - halfW, z1 = cz + halfW;
    platform(w, b, x0, x1, z0, z1, y, gate, gapS);
    for (const s of [-0.9, 0.9]) b.tube([[cx0, y - 1.5, cz + s], [x0 + 0.8, y - 0.28, cz + s * 0.5]], 0.075, 8, MAT.whiteMetal);
  };
  const s3a = cx0 + 0.2, s3b = cx0 + 1.0;   // x-range of the 3 m platform's own stair
  plat(10.0, 6.0, [1.2, 1.7]);
  plat(7.5, 5.0, [-colH, 1.7]);
  plat(5.0, 5.0, [-colH, 1.7]);
  plat(3.0, 4.2, null, [s3a - 0.05, s3b + 0.05]);

  // Rear stairs: two lanes of switchback flights up the east face of the column,
  // with a half landing on the north side and a level landing on the south side.
  const sx0 = cx1 + 0.05, sx1 = cx1 + 1.0, lx = (sx0 + sx1) / 2, fz = 1.2;
  const levels = [DECK_Y, 2.5, 5.0, 7.5, 10.0];
  for (let i = 0; i < 4; i++) {
    const y0 = levels[i], y1 = levels[i + 1], ym = (y0 + y1) / 2;
    flight(w, b, lx - 0.47, lx, cz + fz, cz - fz, y0, ym, 7);
    landing(w, b, sx0, sx1, cz - fz - 0.9, cz - fz, ym, [
      [sx0, cz - fz - 0.9, sx1, cz - fz - 0.9],
      [sx1, cz - fz - 0.9, sx1, cz - fz],
      [sx0, cz - fz - 0.9, sx0, cz - fz],
    ]);
    flight(w, b, lx, lx + 0.47, cz - fz, cz + fz, ym, y1, 7);
    landing(w, b, sx0, sx1, cz + fz, cz + fz + 0.9, y1, [
      [sx1, cz + fz, sx1, cz + fz + 0.9],
      [sx0, cz + fz + 0.9, sx1, cz + fz + 0.9],
    ].concat(i === 0 ? [[sx0, cz + fz, sx0, cz + fz + 0.9]] : []));
  }

  // 3 m platform: its own stair straight up from the deck, south of the column
  {
    const y = 3.0, zb = cz + 6.2;
    flight(w, b, s3a, s3b, zb, cz + halfW, DECK_Y, y, 16);
  }

  // ---------------- springboards ----------------
  const boards = [];
  const stand = (z, yBoard, len, name) => {
    const x0 = dive.maxX - len, x1 = dive.maxX + 1.5;
    const base = DECK_Y, standH = yBoard - 0.12;
    const xs = [dive.maxX + 0.35, dive.maxX + 1.25];
    for (const x of xs) {
      b.boxMM(x - 0.16, base, z - 0.5, x + 0.16, standH - 0.1, z + 0.5, MAT.concrete);
      b.shadow(x, z, 0.7, 1.5, 0.45);
    }
    b.boxMM(xs[0] - 0.25, standH - 0.1, z - 0.42, xs[1] + 0.25, standH, z + 0.42, MAT.steelDark);
    b.cyl(xs[0] - 0.02, standH + 0.035, z, 0.04, 0.9, 10, MAT.steel, { axis: 'z' });
    b.cyl(xs[1], standH + 0.06, z, 0.045, 0.12, 10, MAT.steelDark, { axis: 'z' });
    // steps + handrails on the south side of the stand
    const za = z + 0.5, zb = z + 1.5, n = Math.max(2, Math.round((standH - base) / 0.2));
    for (let i = 1; i <= n; i++) {
      const yb = standH - 0.1 - (standH - base) * i / n;
      b.boxMM(xs[1] - 0.15, yb - 0.015, za + (zb - za) * (i - 1) / n, xs[1] + 0.25, yb + 0.015, za + (zb - za) * i / n + 0.04, MAT.grate);
    }
    for (const x of [xs[1] - 0.15, xs[1] + 0.25]) {
      rail(b, [[x, base + 0.9, zb], [x, standH + 0.95, za]]);
      rail(b, [[x, base, zb], [x, base + 0.9, zb]]);
      rail(b, [[x, standH, za], [x, standH + 0.95, za]]);
      rail(b, [[x, standH + 0.95, za], [x, standH + 0.95, za - 1.2]]);
      rail(b, [[x, standH + 0.95, za - 1.2], [x, standH, za - 1.2]]);
    }
    w.addWalk(xs[1] - 0.15, xs[1] + 0.25, za, zb, standH, base, 'z', { ramp: true });
    w.addWalk(xs[1] - 0.2, xs[1] + 0.3, z - 0.5, z + 0.55, standH);
    w.addWall(xs[1] - 0.2, xs[1] + 0.3, z - 0.56, z - 0.5, standH, standH + 1.1);

    // The board itself is a separate mesh so it can flex under the diver.
    const g = new Batch('board-' + name);
    g.hasUV = true;
    g.use(BOARD);
    const N = 28, thick = 0.045, wd = 0.52, ful = xs[0] - x0, bl = x1 - x0;
    const v0 = g.n;
    for (let i = 0; i <= N; i++) {
      const x = -bl + bl * (i / N);                                     // local x: 0 at the rear anchor
      const u = Math.min(1, Math.max(0, (-x - ful) / (bl - ful)));      // 0 at the fulcrum, 1 at the tip
      const h = wd / 2;
      // 0,1: top (+z, -z)   2,3: bottom (+z, -z)   4,5: +z side (top, bottom)   6,7: -z side (top, bottom)
      g.vuv(x, 0, h, 0, 1, 0, u, 0); g.vuv(x, 0, -h, 0, 1, 0, u, 0);
      g.vuv(x, -thick, h, 0, -1, 0, u, 1); g.vuv(x, -thick, -h, 0, -1, 0, u, 1);
      g.vuv(x, 0, h, 0, 0, 1, u, 0); g.vuv(x, -thick, h, 0, 0, 1, u, 1);
      g.vuv(x, 0, -h, 0, 0, -1, u, 0); g.vuv(x, -thick, -h, 0, 0, -1, u, 1);
    }
    for (let i = 0; i < N; i++) {
      const a = v0 + i * 8, b = a + 8;
      g.quadI(a, a + 1, b + 1, b);             // top
      g.quadI(a + 2, a + 3, b + 3, b + 2);     // bottom
      g.quadI(a + 4, a + 5, b + 5, b + 4);     // +z side
      g.quadI(a + 6, a + 7, b + 7, b + 6);     // -z side
    }
    // end caps (their own vertices so the winding test has a usable normal)
    for (const [x, nx] of [[-bl, -1], [0, 1]]) {
      const c = g.n;
      g.v(x, 0, wd / 2, nx, 0, 0); g.v(x, 0, -wd / 2, nx, 0, 0); g.v(x, -thick, wd / 2, nx, 0, 0); g.v(x, -thick, -wd / 2, nx, 0, 0);
      g.quadI(c, c + 1, c + 3, c + 2);
    }
    const mat = makeSurfaceMaterial({
      name: 'board-' + name, defines: { SPRINGBOARD: 1 },
      uniforms: { uBend: { value: 0 }, uBoardLen: { value: ful } },
    }, w.engine.q);
    const mesh = new THREE.Mesh(g.build(), mat);
    mesh.position.set(x1, yBoard, z);
    mesh.layers.set(LAYER.DYNAMIC);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.name = 'board-' + name;
    w.engine.scene.add(mesh);
    w.engine.registerMaterial(mat, 'surface', { defines: { SPRINGBOARD: 1 } });
    const walk = w.addWalk(x0, x1, z - 0.26, z + 0.26, yBoard, yBoard, null, { board: true });
    boards.push({ name, x0, x1, z, y: yBoard, fulcrum: ful, len: bl, mesh, mat, walk, bend: 0, vel: 0, load: 0 });
    walk.board = boards[boards.length - 1];
  };
  stand(8.0, DECK_Y + 1.0, 4.6, '1m');
  stand(-8.0, DECK_Y + 3.0, 4.6, '3m');

  // ---------------- hot tub on the north side of the well ----------------
  const hx0 = -58.5, hx1 = -52.5, hz0 = -19.8, hz1 = -15.8, ht = DECK_Y + 0.78;
  b.boxMM(hx0, DECK_Y, hz0, hx1, ht, hz0 + 0.32, MAT.mosaic);
  b.boxMM(hx0, DECK_Y, hz1 - 0.32, hx1, ht, hz1, MAT.mosaic);
  b.boxMM(hx0, DECK_Y, hz0 + 0.32, hx0 + 0.32, ht, hz1 - 0.32, MAT.mosaic);
  b.boxMM(hx1 - 0.32, DECK_Y, hz0 + 0.32, hx1, ht, hz1 - 0.32, MAT.mosaic);
  b.boxMM(hx0 - 0.08, ht, hz0 - 0.08, hx1 + 0.08, ht + 0.05, hz0 + 0.36, MAT.coping);
  b.boxMM(hx0 - 0.08, ht, hz1 - 0.36, hx1 + 0.08, ht + 0.05, hz1 + 0.08, MAT.coping);
  b.boxMM(hx0 - 0.08, ht, hz0 + 0.36, hx0 + 0.36, ht + 0.05, hz1 - 0.36, MAT.coping);
  b.boxMM(hx1 - 0.36, ht, hz0 + 0.36, hx1 + 0.08, ht + 0.05, hz1 - 0.36, MAT.coping);
  b.boxMM(hx0 + 0.32, DECK_Y, hz0 + 0.32, hx1 - 0.32, ht - 0.5, hz1 - 0.32, MAT.mosaic, { no: 't' });
  for (const z of [hz0 + 0.34, hz1 - 0.34]) b.boxMM(hx0 + 0.32, DECK_Y, z - 0.02, hx1 - 0.32, ht - 0.5, z + 0.02, MAT.coping, { no: 'b' });
  for (const x of [hx0 + 0.34, hx1 - 0.34]) b.boxMM(x - 0.02, DECK_Y, hz0 + 0.32, x + 0.02, ht - 0.5, hz1 - 0.32, MAT.coping, { no: 'b' });
  b.boxMM(hx0 + 2.2, DECK_Y, hz1, hx0 + 3.8, DECK_Y + 0.26, hz1 + 0.6, MAT.mosaic);
  b.boxMM(hx0 + 2.2, DECK_Y, hz1 + 0.6, hx0 + 3.8, DECK_Y + 0.52, hz1 + 1.2, MAT.mosaic);
  w.addWalk(hx0 + 2.2, hx0 + 3.8, hz1, hz1 + 0.6, DECK_Y + 0.26);
  w.addWalk(hx0 + 2.2, hx0 + 3.8, hz1 + 0.6, hz1 + 1.2, DECK_Y + 0.52);
  w.addWall(hx0 + 2.2, hx0 + 3.8, hz1 - 0.32, hz1, DECK_Y, ht + 0.05);
  w.addWall(hx0, hx1, hz0, hz0 + 0.32, DECK_Y, ht + 0.05);
  w.addWall(hx0, hx0 + 0.32, hz0, hz1, DECK_Y, ht + 0.05);
  w.addWall(hx1 - 0.32, hx1, hz0, hz1, DECK_Y, ht + 0.05);
  w.addWall(hx0, hx0 + 2.2, hz1 - 0.32, hz1, DECK_Y, ht + 0.05);
  w.addWall(hx0 + 3.8, hx1, hz1 - 0.32, hz1, DECK_Y, ht + 0.05);
  w.addWalk(hx0 + 0.36, hx1 - 0.36, hz0 + 0.36, hz1 - 0.36, ht - 0.5);
  rail(b, [[hx0 + 2.4, DECK_Y + 0.52, hz1 + 0.75], [hx0 + 2.4, ht + 0.55, hz1 + 0.75], [hx0 + 2.4, ht + 0.55, hz1 - 0.2], [hx0 + 2.4, ht - 0.3, hz1 - 0.2]]);
  rail(b, [[hx0 + 3.6, DECK_Y + 0.52, hz1 + 0.75], [hx0 + 3.6, ht + 0.55, hz1 + 0.75], [hx0 + 3.6, ht + 0.55, hz1 - 0.2], [hx0 + 3.6, ht - 0.3, hz1 - 0.2]]);
  for (let x = hx0 + 0.9; x < hx1 - 0.6; x += 0.75) det.cyl(x, ht - 0.2, hz0 + 0.325, 0.05, 0.02, 10, MAT.steel, { axis: 'z' });
  w.hotTub = { minX: hx0 + 0.32, maxX: hx1 - 0.32, minZ: hz0 + 0.32, maxZ: hz1 - 0.32, y: ht - 0.06, floor: ht - 0.5 };
  w.boards = boards;
}

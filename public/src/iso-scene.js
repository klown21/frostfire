// iso-scene.js - builds every 3D model of the snow camp from simple shapes and draws the
// whole scene with about ten draw calls. Draws only; all rules live in isocamp.js.

import { ISO, PAD_IDS, TREES, markerTile, padCost, stackCap } from './isocamp.js';
import { ball, box, cyl, finish, ground, newGeo, push, writer } from './iso-mesh.js';

const C = {
  snow: [0.95, 0.97, 1.0],
  dirt: [0.83, 0.62, 0.38],
  dirt2: [0.74, 0.53, 0.31],
  green: [0.24, 0.56, 0.3],
  greenLight: [0.42, 0.74, 0.42],
  stone: [0.52, 0.55, 0.6],
  stoneDark: [0.42, 0.45, 0.5],
  wood: [0.66, 0.42, 0.22],
  woodLight: [0.86, 0.66, 0.4],
  woodDark: [0.45, 0.28, 0.15],
  pine: [0.1, 0.4, 0.36],
  pine2: [0.16, 0.52, 0.44],
  trunk: [0.42, 0.28, 0.18],
  snowCap: [0.96, 0.97, 1.0],
  parka: [0.16, 0.44, 0.86],
  parka2: [0.1, 0.3, 0.66],
  fur: [0.96, 0.88, 0.7],
  skin: [0.93, 0.7, 0.52],
  boot: [0.14, 0.18, 0.3],
  bear: [0.96, 0.97, 0.99],
  nose: [0.14, 0.15, 0.2],
  fish: [0.4, 0.72, 0.94],
  fishLight: [0.82, 0.92, 1.0],
  water: [0.12, 0.52, 0.9],
  waterLight: [0.28, 0.68, 0.98],
  red: [1.0, 0.2, 0.16],
  white: [1, 1, 1],
  fire: [1.0, 0.56, 0.12],
  fireHot: [1.0, 0.86, 0.34],
  padGreen: [0.36, 0.95, 0.46],
  padGrey: [0.55, 0.64, 0.82],
};

function buildGround() {
  const g = newGeo();
  // soft snow field
  ground(
    g,
    (x, z) => {
      const n = Math.sin(x * 0.55 + z * 0.4) * 0.5 + Math.sin(z * 0.85 - x * 0.3) * 0.5;
      const v = 0.93 + n * 0.035;
      return [v * 0.95, v * 0.98, v * 1.03];
    },
    -40, -40, 40, 40, 0, 30, 30, 0.16,
  );
  // river
  ground(
    g,
    (x, z) => {
      const w = Math.sin(z * 1.1 + x * 0.9) + Math.sin(z * 0.4 - x * 1.6) * 0.6;
      return w > 0.7 ? C.waterLight : C.water;
    },
    ISO.riverX0, -ISO.riverZ, ISO.riverX1, ISO.riverZ, 0.42, 5, 30, 0,
  );
  // snow banks at both river edges
  box(g, C.snow, ISO.riverX0 - 0.15, 0.22, 0, 0.5, 0.5, ISO.riverZ * 2);
  box(g, C.snow, ISO.riverX1 + 0.15, 0.22, 0, 0.5, 0.5, ISO.riverZ * 2);
  // warm dirt yard inside the palisade
  cyl(g, C.dirt, 0, 0.06, 0, ISO.yardR, 0.36, 28, 1, 0, 0, 0, C.dirt);
  cyl(g, C.dirt2, 0, 0.252, 0, 5.6, 0.012, 24, 1, 0, 0, 0, C.dirt2);
  return g;
}

function buildCamp() {
  const g = newGeo();
  // green foundation tiles with a light rim
  const tile = (x, z, w) => {
    box(g, C.green, x, 0.3, z, w, 0.14, w);
    box(g, C.greenLight, x, 0.385, z, w - 0.28, 0.05, w - 0.28);
  };
  tile(ISO.stackPos.x, ISO.stackPos.z, 2.3);
  tile(ISO.rackPos.x, ISO.rackPos.z, 2.3);
  for (const id of PAD_IDS) tile(ISO.pads[id].x, ISO.pads[id].z, 2.05);

  // stone furnace
  const fx = ISO.furnacePos.x, fz = ISO.furnacePos.z;
  cyl(g, C.stoneDark, fx, 0.42, fz, 1.75, 0.4, 14, 1, 0, 0, 0, C.stone);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    box(g, C.stone, fx + Math.cos(a) * 1.35, 0.78, fz + Math.sin(a) * 1.35, 0.56, 0.46, 0.5, -a + Math.PI / 2);
  }
  cyl(g, C.stone, fx, 1.5, fz, 1.1, 1.3, 12, 0.86, 0, 0, 0, C.stoneDark);
  cyl(g, C.stoneDark, fx, 2.2, fz, 1.02, 0.24, 12, 1, 0, 0, 0, C.stoneDark);
  box(g, [0.16, 0.1, 0.08], fx, 1.28, fz + 0.98, 0.72, 0.66, 0.5);
  box(g, [0.9, 0.36, 0.08], fx, 1.05, fz + 1.14, 0.5, 0.3, 0.28);

  // benches around the fire
  const bench = (x, z, ry) => {
    box(g, C.wood, x, 0.78, z, 1.7, 0.14, 0.5, ry);
    for (const s of [-0.62, 0.62]) {
      box(g, C.woodDark, x + Math.cos(ry) * s, 0.5, z - Math.sin(ry) * s, 0.16, 0.52, 0.44, ry);
    }
  };
  bench(-2.7, 1.7, 0.25);
  bench(2.7, 1.5, -0.3);
  bench(0.1, 2.9, 0.05);

  // work table
  box(g, C.woodLight, 3.0, 1.02, 0.2, 1.5, 0.13, 0.85, 0.1);
  for (const sx of [-0.6, 0.6]) for (const sz of [-0.3, 0.3]) box(g, C.woodDark, 3.0 + sx, 0.66, 0.2 + sz, 0.14, 0.7, 0.14);

  // crates and barrels near the rack
  box(g, C.woodLight, 6.2, 0.62, -4.9, 0.9, 0.8, 0.9, 0.2);
  box(g, C.wood, 6.2, 1.25, -4.9, 0.92, 0.14, 0.92, 0.2);
  box(g, C.woodLight, 5.3, 0.56, -5.3, 0.75, 0.66, 0.75, -0.3);
  cyl(g, C.woodDark, 6.9, 0.68, -3.9, 0.38, 0.9, 9, 0.9, 0, 0, 0, C.woodLight);

  // fish rack posts
  const rx = ISO.rackPos.x, rz = ISO.rackPos.z;
  for (const s of [-1.0, 1.0]) box(g, C.wood, rx + s, 1.05, rz - 0.78, 0.16, 1.5, 0.16);
  box(g, C.wood, rx, 1.72, rz - 0.78, 2.3, 0.15, 0.16);
  return g;
}

function buildTree() {
  const g = newGeo();
  cyl(g, C.trunk, 0, 0.95, 0, 0.3, 1.9, 7, 0.8);
  for (const [y, r, h] of [[2.0, 1.75, 2.2], [3.2, 1.36, 1.9], [4.35, 0.98, 1.65]]) {
    cyl(g, C.pine, 0, y, 0, r, h, 8, 0, 0, 0, 0, C.pine2);
    cyl(g, C.snowCap, 0, y + h * 0.32, 0, r * 0.62, h * 0.56, 8, 0);
  }
  return g;
}

function buildLog() {
  const g = newGeo();
  cyl(g, C.wood, 0, 0, 0, 0.21, 1.5, 9, 1, 0, 0, Math.PI / 2, C.woodLight);
  return g;
}

function buildFish() {
  const g = newGeo();
  ball(g, C.fish, 0, 0, 0, 0.4, 0.17, 0.13, 8, 5);
  ball(g, C.fishLight, 0.05, -0.02, 0, 0.28, 0.11, 0.12, 6, 4);
  cyl(g, C.fish, -0.52, 0, 0, 0.18, 0.32, 6, 0, 0, 0, Math.PI / 2);
  return g;
}

function buildWorker() {
  const g = newGeo();
  box(g, C.boot, -0.15, 0.15, 0.03, 0.17, 0.3, 0.24);
  box(g, C.boot, 0.15, 0.15, 0.03, 0.17, 0.3, 0.24);
  ball(g, C.parka, 0, 0.64, 0, 0.37, 0.44, 0.35, 10, 6);
  ball(g, C.parka2, -0.4, 0.66, 0.08, 0.14, 0.21, 0.15, 7, 5);
  ball(g, C.parka2, 0.4, 0.66, 0.2, 0.14, 0.21, 0.15, 7, 5);
  cyl(g, C.fur, 0, 1.1, 0, 0.32, 0.16, 10, 1, 0, 0, 0, C.fur);
  ball(g, C.fur, 0, 1.16, -0.02, 0.3, 0.27, 0.3, 10, 5);
  ball(g, C.skin, 0, 1.12, 0.21, 0.19, 0.17, 0.13, 8, 5);
  box(g, C.woodLight, 0.42, 0.9, 0.32, 0.07, 0.78, 0.07);
  box(g, C.stone, 0.42, 1.24, 0.36, 0.26, 0.16, 0.1);
  return g;
}

function buildHero() {
  const g = newGeo();
  const red = [0.92, 0.2, 0.18];
  const blue = [0.2, 0.52, 0.96];
  box(g, C.boot, -0.17, 0.16, 0.03, 0.19, 0.32, 0.27);
  box(g, C.boot, 0.17, 0.16, 0.03, 0.19, 0.32, 0.27);
  ball(g, blue, 0, 0.7, 0, 0.43, 0.5, 0.4, 10, 6);
  ball(g, C.parka2, -0.48, 0.72, 0.08, 0.16, 0.24, 0.17, 7, 5);
  ball(g, C.parka2, 0.48, 0.72, 0.2, 0.16, 0.24, 0.17, 7, 5);
  cyl(g, red, 0, 1.02, 0, 0.36, 0.14, 10, 1, 0, 0, 0, red);
  ball(g, C.fur, 0, 1.22, -0.02, 0.33, 0.3, 0.32, 10, 5);
  ball(g, C.skin, 0, 1.2, 0.23, 0.2, 0.18, 0.14, 8, 5);
  cyl(g, red, 0, 1.46, 0, 0.3, 0.26, 10, 0.8, 0, 0, 0, red);
  ball(g, C.white, 0, 1.63, 0, 0.11, 0.1, 0.11, 7, 5);
  box(g, C.woodLight, 0.5, 1.0, 0.32, 0.08, 0.85, 0.08);
  box(g, C.stone, 0.5, 1.37, 0.36, 0.3, 0.18, 0.11);
  return g;
}

function buildBear() {
  const g = newGeo();
  ball(g, C.bear, 0, 0.74, 0, 0.6, 0.5, 0.86, 11, 6);
  ball(g, C.bear, 0, 0.98, 0.32, 0.47, 0.42, 0.5, 10, 5);
  ball(g, C.bear, 0, 1.02, 0.86, 0.37, 0.34, 0.37, 10, 6);
  ball(g, C.nose, 0, 0.94, 1.17, 0.18, 0.14, 0.2, 8, 5);
  ball(g, C.nose, 0, 1.05, 1.31, 0.07, 0.06, 0.06, 6, 4);
  ball(g, C.bear, -0.25, 1.28, 0.76, 0.12, 0.12, 0.1, 6, 4);
  ball(g, C.bear, 0.25, 1.28, 0.76, 0.12, 0.12, 0.1, 6, 4);
  for (const sx of [-0.36, 0.36]) for (const sz of [-0.52, 0.5]) cyl(g, C.bear, sx, 0.32, sz, 0.18, 0.64, 7, 0.9);
  ball(g, C.bear, 0, 0.9, -0.86, 0.17, 0.17, 0.17, 6, 4);
  return g;
}

function buildStakes() {
  const g = newGeo();
  for (let k = -2.5; k <= 2.5; k += 1) {
    const x = k * 1.0;
    const h = 2.55 - Math.abs(k) * 0.16;
    cyl(g, C.wood, x, 0.25 + h / 2, 0, 0.3, h, 8, 0.94);
    cyl(g, C.woodLight, x, 0.25 + h + 0.24, 0, 0.29, 0.48, 8, 0);
    box(g, C.woodDark, x, 1.45, 0.24, 0.56, 0.18, 0.12);
  }
  return g;
}

function buildPad() {
  const g = newGeo();
  cyl(g, C.white, 0, 0.06, 0, 1.3, 0.1, 18);
  return g;
}

function buildFlame() {
  const g = newGeo();
  cyl(g, C.white, 0, 0.7, 0, 0.5, 1.4, 7, 0);
  return g;
}

export function createIsoScene(gl) {
  if (!gl) return null;
  const m = {
    ground: gl.addMesh(finish(buildGround()), 1),
    camp: gl.addMesh(finish(buildCamp()), 1),
    tree: gl.addMesh(finish(buildTree()), TREES.length + 2),
    log: gl.addMesh(finish(buildLog()), 72),
    fish: gl.addMesh(finish(buildFish()), 48),
    worker: gl.addMesh(finish(buildWorker()), ISO.maxWorkers),
    hero: gl.addMesh(finish(buildHero()), 1),
    bear: gl.addMesh(finish(buildBear()), 4),
    stakes: gl.addMesh(finish(buildStakes()), ISO.wallCount),
    pad: gl.addMesh(finish(buildPad()), PAD_IDS.length + 2),
    flame: gl.addMesh(finish(buildFlame()), 14),
  };
  const w = {
    tree: writer(TREES.length + 2),
    log: writer(72),
    fish: writer(48),
    worker: writer(ISO.maxWorkers),
    hero: writer(1),
    bear: writer(4),
    stakes: writer(ISO.wallCount),
    pad: writer(PAD_IDS.length + 2),
    flame: writer(14),
  };
  const one = (col) => {
    const x = writer(1);
    push(x, 0, 0, 0, 0, 1, 1, 1, col);
    return x;
  };
  const wGround = one(C.white);
  const wCamp = one(C.white);
  // trees never move: fill once
  for (const t of TREES) push(w.tree, t.x, 0.04, t.z, t.i * 1.7, t.s, t.s, t.s, t.kind ? [0.86, 1.02, 1.08] : C.white);

  const draws = [
    { mesh: m.ground, data: wGround.data, count: 1 },
    { mesh: m.camp, data: wCamp.data, count: 1 },
    { mesh: m.tree, data: w.tree.data, count: w.tree.n },
    { mesh: m.stakes, data: w.stakes.data, count: 0 },
    { mesh: m.pad, data: w.pad.data, count: 0 },
    { mesh: m.log, data: w.log.data, count: 0 },
    { mesh: m.fish, data: w.fish.data, count: 0 },
    { mesh: m.worker, data: w.worker.data, count: 0 },
    { mesh: m.bear, data: w.bear.data, count: 0 },
    { mesh: m.flame, data: w.flame.data, count: 0 },
    { mesh: m.hero, data: w.hero.data, count: 0 },
  ];
  const byMesh = new Map(draws.map((d) => [d.mesh, d]));

  return {
    gl,
    render(camp, time, skin = 'skin_ember') {
      w.stakes.n = 0;
      w.pad.n = 0;
      w.log.n = 0;
      w.fish.n = 0;
      w.worker.n = 0;
      w.bear.n = 0;
      w.flame.n = 0;
      w.hero.n = 0;

      // palisade wall tiles: shorter and redder as they take damage
      for (const t of camp.tiles) {
        if (!t.built) continue;
        const s = 0.4 + 0.6 * (t.hp / ISO.tileHp);
        const hit = t.hit || 0;
        push(w.stakes, t.x, 0.04, t.z, t.angle + Math.PI / 2, 1, s, 1, [1 + hit * 0.5, 1 - hit * 0.4, 1 - hit * 0.4]);
      }

      // ground pads: green = you can afford it, blue-grey = not yet; red mark on the next wall tile
      for (const id of PAD_IDS) {
        const cost = padCost(camp, id);
        if (cost == null) continue;
        const p = ISO.pads[id];
        const ok = camp.money >= cost;
        const pulse = ok ? 0.18 + 0.12 * Math.sin(time * 4 + p.x) : 0;
        push(w.pad, p.x, 0.4, p.z, 0, 1, 1, 1, ok ? C.padGreen : C.padGrey, pulse);
      }
      const mi = markerTile(camp);
      if (mi != null) {
        const a = camp.tiles[mi].angle;
        const r = ISO.wallRadius - 1.35;
        push(w.pad, Math.cos(a) * r, 0.42, Math.sin(a) * r, 0, 0.72, 1, 0.72, C.red, 0.45 + 0.4 * Math.sin(time * 6));
      }

      // log stack: every delivered log shows up in the tower (two logs per row)
      const logs = Math.min(camp.stack.logs, 42);
      for (let k = 0; k < logs; k++) {
        const row = Math.floor(k / 2);
        const side = k % 2 ? 1 : -1;
        push(w.log, ISO.stackPos.x + 0.07 * Math.sin(k * 1.7), 0.63 + row * 0.4, ISO.stackPos.z + side * 0.27, 0.04 * Math.sin(k * 2.3), 1, 1, 1, C.white);
      }
      // logs dropped at the trees by the auto-chop hero, waiting for the haul helper
      const pile = camp.pile;
      if (pile && pile.logs > 0) {
        for (let k = 0; k < Math.min(pile.logs, ISO.pileMax); k++) {
          const ox = ((k % 3) - 1) * 0.44;
          const oz = Math.floor(k / 3) * 0.44 - 0.18;
          push(w.log, pile.x + ox, 0.3, pile.z + oz, 0.25 + 0.4 * k, 1, 1, 1, C.white);
        }
      }
      // fish stack on the rack
      const fish = Math.min(camp.rack.fish, 24);
      for (let k = 0; k < fish; k++) {
        const row = Math.floor(k / 2);
        const side = k % 2 ? 1 : -1;
        push(w.fish, ISO.rackPos.x + 0.06 * Math.sin(k * 1.3), 0.6 + row * 0.3, ISO.rackPos.z + side * 0.19, 0.08 * Math.sin(k * 1.9), 1, 1, 1, C.white);
      }

      // workers, with the log or fish they carry
      for (const wk of camp.workers) {
        const busyMove = wk.state === 'toTree' || wk.state === 'toStack' || wk.state === 'toRack' || wk.state === 'toRiver' || wk.state === 'toPile' || wk.state === 'toStack' || (wk.state === 'task' && wk.task && wk.task.phase === 'go');
        const bob = busyMove ? Math.abs(Math.sin(wk.bob * 9)) * 0.1 : Math.sin(wk.bob * 3.2) * 0.02;
        let rot = wk.facing;
        if (wk.state === 'chop' || wk.state === 'fish' || (wk.state === 'task' && wk.task && wk.task.phase === 'work')) rot += Math.sin(wk.bob * 13) * 0.3;
        const onYard = Math.hypot(wk.x, wk.z) < ISO.yardR ? 0.24 : 0.06;
        const carrier = wk.state === 'task' && wk.task && wk.task.phase === 'work' ? Math.sin(wk.bob * 13) * 0.08 : 0;
        const wtint = wk.job === 'fish' ? [0.86, 1.04, 1.12] : wk.job === 'foreman' ? [1.2, 1.12, 0.62] : wk.job === 'haul' ? [1.18, 0.92, 0.78] : C.white;
        push(w.worker, wk.x, onYard + bob, wk.z, rot, wk.job === 'foreman' ? 1.12 : 1, wk.job === 'foreman' ? 1.12 : 1, wk.job === 'foreman' ? 1.12 : 1, wtint);
        if (wk.carry === 'log') push(w.log, wk.x - Math.sin(rot) * 0.05, onYard + 1.3 + bob, wk.z - Math.cos(rot) * 0.05, rot + Math.PI / 2, 0.8, 0.85, 1, C.white);
        if (wk.carry === 'fish') push(w.fish, wk.x, onYard + 1.32 + bob, wk.z, rot + Math.PI / 2, 0.85, 0.9, 0.9, C.white);
        if (carrier) {
          push(w.flame, wk.x + Math.sin(rot) * 0.5, onYard + 1.2 + carrier, wk.z + Math.cos(rot) * 0.5, rot, 0.14, 0.16, 0.14, C.fireHot, 1);
        }
      }

      // the main character: bigger, red hat and scarf, with a soft ring under the feet
      const h = camp.hero;
      if (h) {
        const moving = h.state === 'walk';
        const hbob = moving ? Math.abs(Math.sin(h.bob * 10)) * 0.11 : Math.sin(h.bob * 3.2) * 0.02;
        let hrot = h.facing;
        if (h.state === 'chop' || h.state === 'fish' || h.state === 'build' || h.state === 'repair') hrot += Math.sin(h.bob * 14) * 0.35;
        const hYard = Math.hypot(h.x, h.z) < ISO.yardR ? 0.24 : 0.07;
        push(w.pad, h.x, 0.11, h.z, 0, 0.86, 1, 0.86, [1.0, 0.86, 0.22], 0.45 + 0.25 * Math.sin(time * 5));
        push(w.hero, h.x, hYard + hbob, h.z, hrot, 1.16, 1.16, 1.16, C.white);
        if (h.carry === 'log') push(w.log, h.x - Math.sin(hrot) * 0.05, hYard + 1.78 + hbob, h.z - Math.cos(hrot) * 0.05, hrot + Math.PI / 2, 0.92, 0.96, 1.12, C.white);
        if (h.carry === 'fish') push(w.fish, h.x, hYard + 1.8 + hbob, h.z, hrot + Math.PI / 2, 0.95, 1.0, 1.0, C.white);
      }

      // polar bears
      for (const b of camp.bears) {
        const moving = b.state !== 'attack';
        const bob = moving ? Math.abs(Math.sin(b.bob * 7)) * 0.07 : 0;
        const lunge = b.state === 'attack' ? Math.max(0, Math.sin(b.bob * 6)) * 0.22 : 0;
        push(w.bear, b.x + Math.sin(b.facing) * lunge, 0.06 + bob, b.z + Math.cos(b.facing) * lunge, b.facing, 1, 1, 1, C.white);
      }

      // furnace flames and light
      const heat = camp.heat / ISO.heatMax;
      const fl = 0.75 + 0.25 * Math.sin(time * 11) + (camp.burnFlash || 0) * 0.5;
      push(w.flame, 0, 1.9, 0, 0, 1.5 * fl, 1.6 * (0.7 + heat * 0.4) * fl, 1.5 * fl, C.fire, 1);
      push(w.flame, 0, 1.85, 0.05, 0.5, 0.95 * fl, 1.05 * fl, 0.95 * fl, C.fireHot, 1);
      push(w.flame, -0.42, 1.85, -0.14, 1.2, 0.7 * fl, 0.9 * fl, 0.7 * fl, C.fire, 1);
      push(w.flame, 0.44, 1.88, -0.12, 2.1, 0.65 * fl, 0.85 * fl, 0.65 * fl, C.fire, 1);
      const k = (0.25 + 0.75 * heat) * (0.88 + 0.12 * Math.sin(time * 9));
      const tint = skin === 'skin_polar' ? [0.8, 0.9, 1.0] : skin === 'skin_aurora' ? [0.9, 1.0, 0.95] : [1, 1, 1];
      gl.setPoint(0, 2.2, 0, 1.0 * tint[0], 0.58 * tint[1], 0.22 * tint[2], k * 0.9);
      draws[2].count = w.tree.n;
      draws[3].count = w.stakes.n;
      draws[4].count = w.pad.n;
      draws[5].count = w.log.n;
      draws[6].count = w.fish.n;
      draws[7].count = w.worker.n;
      draws[8].count = w.bear.n;
      draws[9].count = w.flame.n;
      draws[10].count = w.hero.n;
      gl.render(draws, skin === 'skin_polar' ? 0.94 : 1);
      void byMesh;
    },
    project(x, y, z) {
      return gl.project(x, y, z);
    },
    ground(px, py) {
      return gl.ground(px, py);
    },
  };
}

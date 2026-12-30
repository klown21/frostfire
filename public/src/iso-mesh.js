// iso-mesh.js - tiny procedural geometry builder. Every model in the 3D camp is assembled
// from boxes, cylinders, cones and low-poly balls with flat vertex colours. No model files.

export function newGeo() {
  return { p: [], n: [], c: [], i: [] };
}

// rotate a vector by rx (around X), then ry (around Y), then rz (around Z)
function turn(v, rx, ry, rz) {
  let [x, y, z] = v;
  if (rx) {
    const c = Math.cos(rx), s = Math.sin(rx);
    [y, z] = [y * c - z * s, y * s + z * c];
  }
  if (ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    [x, z] = [x * c + z * s, -x * s + z * c];
  }
  if (rz) {
    const c = Math.cos(rz), s = Math.sin(rz);
    [x, y] = [x * c - y * s, x * s + y * c];
  }
  return [x, y, z];
}

function put(g, v, n, idx, col, x, y, z, rx, ry, rz) {
  const base = g.p.length / 3;
  for (let k = 0; k < v.length; k++) {
    const p = turn(v[k], rx, ry, rz);
    const q = turn(n[k], rx, ry, rz);
    g.p.push(p[0] + x, p[1] + y, p[2] + z);
    g.n.push(q[0], q[1], q[2]);
    g.c.push(col[0], col[1], col[2]);
  }
  for (const k of idx) g.i.push(base + k);
}

// box: centre (x, y, z), full size w, h, d
export function box(g, col, x, y, z, w, h, d, ry = 0) {
  const a = w / 2, b = h / 2, e = d / 2;
  const F = [
    [[a, -b, e], [a, b, e], [-a, b, e], [-a, -b, e], [0, 0, 1]],
    [[-a, -b, -e], [-a, b, -e], [a, b, -e], [a, -b, -e], [0, 0, -1]],
    [[a, -b, -e], [a, b, -e], [a, b, e], [a, -b, e], [1, 0, 0]],
    [[-a, -b, e], [-a, b, e], [-a, b, -e], [-a, -b, -e], [-1, 0, 0]],
    [[-a, b, e], [a, b, e], [a, b, -e], [-a, b, -e], [0, 1, 0]],
    [[-a, -b, -e], [a, -b, -e], [a, -b, e], [-a, -b, e], [0, -1, 0]],
  ];
  const v = [], n = [], idx = [];
  for (const f of F) {
    const o = v.length;
    for (let k = 0; k < 4; k++) {
      v.push(f[k]);
      n.push(f[4]);
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  put(g, v, n, idx, col, x, y, z, 0, ry, 0);
}

// cylinder / cone along Y, centred at (x, y, z): bottom radius r, top radius r * taper
export function cyl(g, col, x, y, z, r, h, seg = 10, taper = 1, rx = 0, ry = 0, rz = 0, capCol = null) {
  const v = [], n = [], idx = [];
  const b = h / 2;
  const slope = (r - r * taper) / h;
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const nl = Math.hypot(c, slope, s);
    v.push([c * r, -b, s * r], [c * r * taper, b, s * r * taper]);
    n.push([c / nl, slope / nl, s / nl], [c / nl, slope / nl, s / nl]);
  }
  for (let k = 0; k < seg; k++) {
    const o = k * 2;
    idx.push(o, o + 1, o + 2, o + 1, o + 3);
  }
  put(g, v, n, idx, col, x, y, z, rx, ry, rz);
  // caps
  for (const top of [true, false]) {
    const rr = top ? r * taper : r;
    if (rr < 1e-4) continue;
    const cv = [], cn = [], ci = [];
    cv.push([0, top ? b : -b, 0]);
    cn.push([0, top ? 1 : -1, 0]);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      cv.push([Math.cos(a) * rr, top ? b : -b, Math.sin(a) * rr]);
      cn.push([0, top ? 1 : -1, 0]);
    }
    for (let k = 1; k <= seg; k++) {
      if (top) ci.push(0, k + 1, k);
      else ci.push(0, k, k + 1);
    }
    put(g, cv, cn, ci, capCol || col, x, y, z, rx, ry, rz);
  }
}

// low-poly ball (ellipsoid) centred at (x, y, z)
export function ball(g, col, x, y, z, rx, ry, rz, seg = 10, lat = 7) {
  const v = [], n = [], idx = [];
  for (let j = 0; j <= lat; j++) {
    const ph = (j / lat) * Math.PI;
    for (let k = 0; k <= seg; k++) {
      const th = (k / seg) * Math.PI * 2;
      const nx = Math.sin(ph) * Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(th);
      v.push([nx * rx, ny * ry, nz * rz]);
      const l = Math.hypot(nx / rx, ny / ry, nz / rz) || 1;
      n.push([(nx / rx) / l, (ny / ry) / l, (nz / rz) / l]);
    }
  }
  for (let j = 0; j < lat; j++) {
    for (let k = 0; k < seg; k++) {
      const a = j * (seg + 1) + k, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  put(g, v, n, idx, col, x, y, z, 0, 0, 0);
}

// height-displaced ground patch (grid on the XZ plane), colour as [r,g,b] or fn(x,z)->[r,g,b]
export function ground(g, col, x0, z0, x1, z1, y, nx, nz, bump = 0) {
  const v = [], n = [], c = [], idx = [];
  const h = (i, k) => {
    const u = i / nx, w = k / nz;
    return bump * (Math.sin(u * 11.3 + w * 4.1) * 0.5 + Math.sin(w * 9.7 - u * 5.3) * 0.5);
  };
  const at = (i, k) => [x0 + ((x1 - x0) * i) / nx, y + h(i, k), z0 + ((z1 - z0) * k) / nz];
  for (let i = 0; i <= nx; i++) {
    for (let k = 0; k <= nz; k++) {
      const p = at(i, k);
      v.push(p);
      const px = at(i + (i < nx ? 1 : -1), k), pz = at(i, k + (k < nz ? 1 : -1));
      const p0 = at(i - (i > 0 ? 1 : 0), k), q0 = at(i, k - (k > 0 ? 1 : 0));
      const dx = [px[0] - p0[0], px[1] - p0[1], px[2] - p0[2]];
      const dz = [pz[0] - q0[0], pz[1] - q0[1], pz[2] - q0[2]];
      let a = dz[1] * dx[2] - dz[2] * dx[1], b = dz[2] * dx[0] - dz[0] * dx[2], d = dz[0] * dx[1] - dz[1] * dx[0];
      if (b < 0) { a = -a; b = -b; d = -d; }
      const l = Math.hypot(a, b, d) || 1;
      n.push([a / l, b / l, d / l]);
      const cc = typeof col === 'function' ? col(p[0], p[2]) : col;
      c.push(cc[0], cc[1], cc[2]);
    }
  }
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const a = i * (nz + 1) + k, b = a + nz + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const base = g.p.length / 3;
  for (let k = 0; k < v.length; k++) {
    g.p.push(v[k][0], v[k][1], v[k][2]);
    g.n.push(n[k][0], n[k][1], n[k][2]);
    g.c.push(c[k * 3], c[k * 3 + 1], c[k * 3 + 2]);
  }
  for (const k of idx) g.i.push(base + k);
}

export function finish(g) {
  return {
    pos: new Float32Array(g.p),
    nor: new Float32Array(g.n),
    col: new Float32Array(g.c),
    idx: new Uint16Array(g.i),
  };
}

// instance buffer writer: 13 floats per instance
export function writer(max) {
  return { data: new Float32Array(max * 13), n: 0, max };
}
export function push(w, x, y, z, rot, sx, sy, sz, col, emis = 0) {
  if (w.n >= w.max) return;
  const o = w.n * 13;
  const d = w.data;
  d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = rot;
  d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz;
  d[o + 7] = col[0]; d[o + 8] = col[1]; d[o + 9] = col[2];
  d[o + 10] = emis; d[o + 11] = 0; d[o + 12] = 0;
  w.n++;
}

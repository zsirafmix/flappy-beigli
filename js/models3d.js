// 3D geometry + models for the hand-written WebGL renderer (js/gl3d.js).
// No external libraries: matrix math, primitive builders, merged low-poly
// models (obstacles / food / environment) and canvas-generated textures.
// Coordinate system: X right, Y up, Z toward the camera. The gameplay
// plane is z = 0; the snow ground is y = 0.

// ---------------------------------------------------------------- matrices
export function m4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
export function m4Mul(a, b) { // a * b (column-major)
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
      a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function m4Perspective(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0,
    0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function m4LookAt(eye, center, up) {
  const z = norm3([eye[0] - center[0], eye[1] - center[1], eye[2] - center[2]]);
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
    -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
    -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1];
}
// Compose T * Rz * Ry * Rx * S from position / Euler angles / scale.
export function m4TRS(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const cx = Math.cos(rx), sxn = Math.sin(rx), cy = Math.cos(ry), syn = Math.sin(ry);
  const cz = Math.cos(rz), szn = Math.sin(rz);
  // R = Rz * Ry * Rx
  const r00 = cz * cy, r01 = cz * syn * sxn - szn * cx, r02 = cz * syn * cx + szn * sxn;
  const r10 = szn * cy, r11 = szn * syn * sxn + cz * cx, r12 = szn * syn * cx - cz * sxn;
  const r20 = -syn, r21 = cy * sxn, r22 = cy * cx;
  return [r00 * sx, r10 * sx, r20 * sx, 0,
    r01 * sy, r11 * sy, r21 * sy, 0,
    r02 * sz, r12 * sz, r22 * sz, 0, px, py, pz, 1];
}
export function m4Basis(right, up, fwd, pos, scale) {
  return [right[0] * scale, right[1] * scale, right[2] * scale, 0,
    up[0] * scale, up[1] * scale, up[2] * scale, 0,
    fwd[0] * scale, fwd[1] * scale, fwd[2] * scale, 0,
    pos[0], pos[1], pos[2], 1];
}
export function m4TransformPoint(m, x, y, z) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]];
}

// ------------------------------------------------------------------- color
const _hexCache = new Map();
export function col4(color, alpha = 1) {
  if (Array.isArray(color)) return [color[0], color[1], color[2], color.length > 3 ? color[3] : alpha];
  let rgb = _hexCache.get(color);
  if (!rgb) {
    const n = parseInt(String(color).replace('#', ''), 16);
    rgb = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    _hexCache.set(color, rgb);
  }
  return [rgb[0], rgb[1], rgb[2], alpha];
}
export function mixCol(a, b, t, alpha = 1) {
  const ca = col4(a), cb = col4(b);
  return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t,
    ca[2] + (cb[2] - ca[2]) * t, alpha];
}
// Deterministic RNG (stable decoration per seed).
export function rng3(seed) {
  let s = (Math.abs(Math.floor(seed * 9973)) % 2147483646) + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// ------------------------------------------------------------- geo builder
// Accumulates transformed primitives into one indexed geometry with
// per-vertex color + uv. `color` may be a hex string, [r,g,b,a], or a
// function (x,y,z,nx,ny,nz) => [r,g,b,a] evaluated in LOCAL space
// (used for snow caps, belly shading, stripes...).
export class Geo {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; }
  get vertexCount() { return this.pos.length / 3; }
  add(prim, matrix, color = '#ffffff') {
    const base = this.vertexCount;
    const m = matrix || m4Identity();
    const colorFn = typeof color === 'function' ? color : null;
    const flat = colorFn ? null : col4(color);
    for (let i = 0; i < prim.pos.length; i += 3) {
      const x = prim.pos[i], y = prim.pos[i + 1], z = prim.pos[i + 2];
      const p = m4TransformPoint(m, x, y, z);
      this.pos.push(p[0], p[1], p[2]);
      let nx = prim.nor[i], ny = prim.nor[i + 1], nz = prim.nor[i + 2];
      const tx = m[0] * nx + m[4] * ny + m[8] * nz;
      const ty = m[1] * nx + m[5] * ny + m[9] * nz;
      const tz = m[2] * nx + m[6] * ny + m[10] * nz;
      const l = Math.hypot(tx, ty, tz) || 1;
      this.nor.push(tx / l, ty / l, tz / l);
      const c = colorFn ? colorFn(x, y, z, nx, ny, nz) : flat;
      this.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
      const vi = i / 3;
      this.uv.push(prim.uv ? prim.uv[vi * 2] : 0, prim.uv ? prim.uv[vi * 2 + 1] : 0);
    }
    for (const ix of prim.idx) this.idx.push(base + ix);
    return this;
  }
  // Raw triangle soup helper for custom shapes (flat normals computed).
  tri(a, b, c, color = '#ffffff', uvs = null) {
    const base = this.vertexCount;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = norm3([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
    const col = typeof color === 'function' ? null : col4(color);
    [a, b, c].forEach((p, i) => {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      const cc = col || color(p[0], p[1], p[2], n[0], n[1], n[2]);
      this.col.push(cc[0], cc[1], cc[2], cc.length > 3 ? cc[3] : 1);
      this.uv.push(uvs ? uvs[i][0] : 0, uvs ? uvs[i][1] : 0);
    });
    this.idx.push(base, base + 1, base + 2);
    return this;
  }
  quad(a, b, c, d, color, uvs) { // a-b-c-d around
    const u = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.tri(a, b, c, color, [u[0], u[1], u[2]]);
    this.tri(a, c, d, color, [u[0], u[2], u[3]]);
    return this;
  }
  build() {
    return {
      pos: new Float32Array(this.pos), nor: new Float32Array(this.nor),
      col: new Float32Array(this.col), uv: new Float32Array(this.uv),
      idx: (this.vertexCount > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx)),
    };
  }
}

// A model = list of parts grouped by material (texture / emissive / alpha).
export class ModelBuilder {
  constructor() { this.parts = new Map(); }
  part(key, mat = {}) {
    if (!this.parts.has(key)) this.parts.set(key, { geo: new Geo(), mat });
    return this.parts.get(key).geo;
  }
  add(key, mat, prim, matrix, color) { this.part(key, mat).add(prim, matrix, color); return this; }
  build() {
    const out = [];
    for (const { geo, mat } of this.parts.values()) {
      if (geo.vertexCount) out.push({ geo: geo.build(), mat });
    }
    return out;
  }
}

// -------------------------------------------------------------- primitives
// All primitives are centered at the origin unless noted.
export function primBox(w = 1, h = 1, d = 1) {
  const x = w / 2, y = h / 2, z = d / 2;
  const faces = [
    // [normal, 4 corners CCW seen from outside]
    [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]],
    [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]],
    [[1, 0, 0], [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]],
    [[-1, 0, 0], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]],
    [[0, 1, 0], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]],
    [[0, -1, 0], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]]],
  ];
  const g = new Geo();
  for (const [n, cs] of faces) {
    const base = g.vertexCount;
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    cs.forEach((c, i) => {
      g.pos.push(c[0], c[1], c[2]); g.nor.push(n[0], n[1], n[2]);
      g.col.push(1, 1, 1, 1); g.uv.push(uvs[i][0], uvs[i][1]);
    });
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos: g.pos, nor: g.nor, uv: g.uv, idx: g.idx };
}
export function primSphere(r = 1, wSeg = 14, hSeg = 10) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j <= hSeg; j++) {
    const phi = (j / hSeg) * Math.PI, y = Math.cos(phi), ring = Math.sin(phi);
    for (let i = 0; i <= wSeg; i++) {
      const th = (i / wSeg) * Math.PI * 2;
      const x = ring * Math.cos(th), z = ring * Math.sin(th);
      pos.push(x * r, y * r, z * r); nor.push(x, y, z);
      uv.push(i / wSeg, 1 - j / hSeg);
    }
  }
  for (let j = 0; j < hSeg; j++) for (let i = 0; i < wSeg; i++) {
    const a = j * (wSeg + 1) + i, b = a + wSeg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos, nor, uv, idx };
}
export function primCone(r = 1, h = 1, seg = 12, cap = true) {
  // Apex at +h/2, base circle at -h/2.
  const pos = [], nor = [], uv = [], idx = [];
  const slope = r / h;
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const n = norm3([c, slope, s]);
    pos.push(c * r, -h / 2, s * r); nor.push(n[0], n[1], n[2]); uv.push(i / seg, 0);
    pos.push(0, h / 2, 0); nor.push(n[0], n[1], n[2]); uv.push(i / seg, 1);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1); }
  if (cap) {
    const center = pos.length / 3;
    pos.push(0, -h / 2, 0); nor.push(0, -1, 0); uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      pos.push(c * r, -h / 2, s * r); nor.push(0, -1, 0);
      uv.push(0.5 + c * 0.5, 0.5 + s * 0.5);
    }
    for (let i = 0; i < seg; i++) idx.push(center, center + 2 + i, center + 1 + i);
  }
  return { pos, nor, uv, idx };
}
export function primCylinder(rTop = 1, rBot = 1, h = 1, seg = 14, caps = true) {
  const pos = [], nor = [], uv = [], idx = [];
  const slope = (rBot - rTop) / h;
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const n = norm3([c, slope, s]);
    pos.push(c * rBot, -h / 2, s * rBot); nor.push(n[0], n[1], n[2]); uv.push(i / seg, 0);
    pos.push(c * rTop, h / 2, s * rTop); nor.push(n[0], n[1], n[2]); uv.push(i / seg, 1);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  if (caps) {
    for (const [r, y, ny] of [[rTop, h / 2, 1], [rBot, -h / 2, -1]]) {
      if (r <= 0.001) continue;
      const center = pos.length / 3;
      pos.push(0, y, 0); nor.push(0, ny, 0); uv.push(0.5, 0.5);
      for (let i = 0; i <= seg; i++) {
        const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        pos.push(c * r, y, s * r); nor.push(0, ny, 0);
        uv.push(0.5 + c * 0.5, 0.5 + s * 0.5);
      }
      for (let i = 0; i < seg; i++) {
        if (ny > 0) idx.push(center, center + 1 + i, center + 2 + i);
        else idx.push(center, center + 2 + i, center + 1 + i);
      }
    }
  }
  return { pos, nor, uv, idx };
}
export function primTorus(R = 1, r = 0.28, seg = 18, tubeSeg = 10) {
  // Ring in the XY plane, axis = Z.
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, cx = Math.cos(th) * R, cy = Math.sin(th) * R;
    for (let j = 0; j <= tubeSeg; j++) {
      const ph = (j / tubeSeg) * Math.PI * 2;
      const nx = Math.cos(th) * Math.cos(ph), ny = Math.sin(th) * Math.cos(ph), nz = Math.sin(ph);
      pos.push(cx + nx * r, cy + ny * r, nz * r);
      nor.push(nx, ny, nz);
      uv.push(i / seg, j / tubeSeg);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < tubeSeg; j++) {
    const a = i * (tubeSeg + 1) + j, b = a + tubeSeg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos, nor, uv, idx };
}
export function primDisc(r = 1, seg = 20) {
  // Facing +Z, uv mapped as a circle (for spiral beigli ends).
  const pos = [0, 0, 0], nor = [0, 0, 1], uv = [0.5, 0.5], idx = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    pos.push(c * r, s * r, 0); nor.push(0, 0, 1);
    uv.push(0.5 + c * 0.5, 0.5 + s * 0.5);
  }
  for (let i = 0; i < seg; i++) idx.push(0, 1 + i, 2 + i);
  return { pos, nor, uv, idx };
}
export function primPlane(w = 1, h = 1) {
  const x = w / 2, y = h / 2;
  return {
    pos: [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0],
    nor: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    uv: [0, 0, 1, 0, 1, 1, 0, 1],
    idx: [0, 1, 2, 0, 2, 3],
  };
}
export function primPrism(w = 1, h = 1, d = 1) {
  // Roof prism: ridge along Z at top center, gable ends at +/-Z.
  const x = w / 2, y = h / 2, z = d / 2;
  const g = new Geo();
  const A = [-x, -y, z], B = [x, -y, z], C = [0, y, z];
  const A2 = [-x, -y, -z], B2 = [x, -y, -z], C2 = [0, y, -z];
  g.tri(A, B, C); g.tri(B2, A2, C2);
  g.quad(B, B2, C2, C); g.quad(A2, A, C, C2);
  g.quad(A2, B2, B, A);
  return { pos: g.pos, nor: g.nor, uv: g.uv, idx: g.idx };
}
export function primStar(R = 1, depth = 0.35, inner = 0.48, points = 5) {
  const g = new Geo();
  const ring = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? R : R * inner;
    const a = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2;
    ring.push([Math.cos(a) * r, -Math.sin(a) * r]);
  }
  const zf = depth / 2, zb = -depth / 2;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    g.tri([0, 0, zf], [p[0], p[1], zf], [q[0], q[1], zf], '#ffffff',
      [[0.5, 0.5], [0.5 + p[0] / (2 * R), 0.5 + p[1] / (2 * R)], [0.5 + q[0] / (2 * R), 0.5 + q[1] / (2 * R)]]);
    g.tri([0, 0, zb], [q[0], q[1], zb], [p[0], p[1], zb]);
    g.quad([p[0], p[1], zb], [q[0], q[1], zb], [q[0], q[1], zf], [p[0], p[1], zf]);
  }
  return { pos: g.pos, nor: g.nor, uv: g.uv, idx: g.idx };
}
// Extruded heart outline (parametric curve), glossy pickup shape.
// Outline fits roughly x[-1,1], y[-0.95,0.75]; depth along Z.
export function primHeart(depth = 0.44, seg = 36) {
  const g = new Geo();
  const ring = [];
  for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    ring.push([x / 17, y / 17]);
  }
  const zf = depth / 2, zb = -depth / 2, cy = -0.05;
  for (let i = 0; i < seg; i++) {
    const p = ring[i], q = ring[(i + 1) % seg];
    g.tri([0, cy, zf], [p[0], p[1], zf], [q[0], q[1], zf]);
    g.tri([0, cy, zb], [q[0], q[1], zb], [p[0], p[1], zb]);
    g.quad([p[0], p[1], zb], [q[0], q[1], zb], [q[0], q[1], zf], [p[0], p[1], zf]);
  }
  return { pos: g.pos, nor: g.nor, uv: g.uv, idx: g.idx };
}
export function primLathe(profile, seg = 16) {
  // profile: [[radius, y], ...] bottom -> top, revolved around Y.
  const pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j < profile.length; j++) {
    const [r, y] = profile[j];
    const [r0, y0] = profile[Math.max(0, j - 1)];
    const [r1, y1] = profile[Math.min(profile.length - 1, j + 1)];
    const dr = r1 - r0, dy = y1 - y0;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const n = norm3([c * dy, -dr, s * dy]);
      pos.push(c * r, y, s * r); nor.push(n[0], n[1], n[2]);
      uv.push(i / seg, j / (profile.length - 1));
    }
  }
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos, nor, uv, idx };
}
// Tube along a spine in the XY plane (z = 0). points: [{x,y}], radii per
// point. colorFn(ringT, angle, nx, ny, nz) => [r,g,b,a].
export function tubeGeometry(points, radii, radialSeg = 12, colorFn = null) {
  const n = points.length;
  const pos = [], nor = [], col = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x, dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const px = -dy, py = dx; // in-plane normal
    for (let j = 0; j <= radialSeg; j++) {
      const th = (j / radialSeg) * Math.PI * 2;
      const cn = Math.cos(th), sn = Math.sin(th);
      const nx = px * cn, ny = py * cn, nz = sn;
      const r = radii[i];
      pos.push(points[i].x + nx * r, points[i].y + ny * r, nz * r);
      nor.push(nx, ny, nz);
      const c = colorFn ? colorFn(i / Math.max(1, n - 1), th, nx, ny, nz, i) : [1, 1, 1, 1];
      col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
      uv.push(j / radialSeg, i / Math.max(1, n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radialSeg; j++) {
    const a = i * (radialSeg + 1) + j, b = a + radialSeg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  // Tail cap fan.
  const tail = points[n - 1], center = pos.length / 3;
  const a = points[n - 2] || tail;
  let dx = tail.x - a.x, dy = tail.y - a.y;
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  pos.push(tail.x + dx * radii[n - 1] * 0.9, tail.y + dy * radii[n - 1] * 0.9, 0);
  nor.push(dx, dy, 0);
  const c = colorFn ? colorFn(1, 0, dx, dy, 0, n - 1) : [1, 1, 1, 1];
  col.push(c[0], c[1], c[2], 1); uv.push(0.5, 1);
  const ringStart = (n - 1) * (radialSeg + 1);
  for (let j = 0; j < radialSeg; j++) idx.push(ringStart + j, ringStart + j + 1, center);
  return {
    pos: new Float32Array(pos), nor: new Float32Array(nor),
    col: new Float32Array(col), uv: new Float32Array(uv),
    idx: new Uint16Array(idx),
  };
}
// Flattened feather wing: extends toward -X, slight camber in Z.
// Double-sided material recommended.
export function primWing(len = 1, wid = 0.42) {
  const g = new Geo();
  const rows = 6;
  const spine = [], edge = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const x = -t * len;
    const y = Math.sin(t * Math.PI * 0.62) * wid * 0.55 - t * t * wid * 0.35;
    const wdt = wid * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.72) * (1 - t * 0.25);
    spine.push([x, y, 0.03 * Math.sin(t * Math.PI)]);
    edge.push([x - wid * 0.10, y - wdt, -0.02]);
  }
  for (let i = 0; i < rows; i++) {
    g.quad(spine[i], spine[i + 1], edge[i + 1], edge[i], '#ffffff',
      [[i / rows, 1], [(i + 1) / rows, 1], [(i + 1) / rows, 0], [i / rows, 0]]);
  }
  return { pos: g.pos, nor: g.nor, uv: g.uv, idx: g.idx };
}

// ------------------------------------------------------- canvas textures
function makeTexture(size, draw) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx, size);
  return c;
}
export function spiralTexture(filling, crust) {
  return makeTexture(256, (ctx, s) => {
    ctx.fillStyle = crust; ctx.fillRect(0, 0, s, s);
    const cx = s / 2, cy = s / 2;
    // Dough disc
    const g = ctx.createRadialGradient(cx - 30, cy - 36, 10, cx, cy, s * 0.5);
    g.addColorStop(0, '#f3d9a4'); g.addColorStop(0.75, '#e3ba7d'); g.addColorStop(1, crust);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.495, 0, Math.PI * 2); ctx.fill();
    // Spiral filling
    ctx.strokeStyle = filling; ctx.lineCap = 'round';
    for (const [wdt, col] of [[26, filling], [13, filling]]) {
      ctx.lineWidth = wdt; ctx.globalAlpha = wdt === 26 ? 0.92 : 1;
      ctx.beginPath();
      for (let t = 0; t <= Math.PI * 7.2; t += 0.08) {
        const r = 6 + t * (s * 0.42) / (Math.PI * 7.2);
        const x = cx + Math.cos(t + 0.6) * r, y = cy + Math.sin(t + 0.6) * r;
        t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Speckles
    const rnd = rng3(filling.length * 31 + 7);
    ctx.fillStyle = 'rgba(255,244,214,.5)';
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * s * 0.46;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    // Crust rim shading
    ctx.strokeStyle = 'rgba(90,50,16,.55)'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.475, 0, Math.PI * 2); ctx.stroke();
  });
}
export function brickTexture() {
  return makeTexture(256, (ctx, s) => {
    ctx.fillStyle = '#8d7d72'; ctx.fillRect(0, 0, s, s);
    const rnd = rng3(4242);
    const bh = 32, bw = 64;
    for (let row = 0; row < s / bh; row++) {
      const off = row % 2 ? -bw / 2 : 0;
      for (let col = -1; col < s / bw + 1; col++) {
        const tone = 0.82 + rnd() * 0.36;
        ctx.fillStyle = `rgb(${Math.round(158 * tone)},${Math.round(74 * tone)},${Math.round(58 * tone)})`;
        ctx.fillRect(off + col * bw + 3, row * bh + 3, bw - 6, bh - 6);
        ctx.fillStyle = 'rgba(255,220,190,.16)';
        ctx.fillRect(off + col * bw + 3, row * bh + 3, bw - 6, 5);
      }
    }
  });
}
export function woodTexture() {
  return makeTexture(256, (ctx, s) => {
    ctx.fillStyle = '#c99a5f'; ctx.fillRect(0, 0, s, s);
    const rnd = rng3(777);
    for (let i = 0; i < 42; i++) {
      ctx.strokeStyle = `rgba(${120 + rnd() * 60},${72 + rnd() * 36},30,${0.16 + rnd() * 0.25})`;
      ctx.lineWidth = 1 + rnd() * 3;
      const y = rnd() * s;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= s; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 4);
      ctx.stroke();
    }
  });
}
export function stripesTexture(a, b) {
  return makeTexture(128, (ctx, s) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = b;
    for (let i = -2; i < 8; i++) {
      ctx.save(); ctx.translate(i * 32, 0); ctx.rotate(0.5);
      ctx.fillRect(0, -s * 0.4, 15, s * 1.8); ctx.restore();
    }
  });
}
export function giftTexture(base, dot) {
  return makeTexture(128, (ctx, s) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = dot;
    const rnd = rng3(base.length * 13 + 5);
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      ctx.arc(rnd() * s, rnd() * s, 3 + rnd() * 4, 0, Math.PI * 2); ctx.fill();
    }
  });
}
export function glowTexture() {
  return makeTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
}

// ---------------------------------------------------------- obstacle models
// Local space: origin at the gap edge (center x), column extends +Y away
// from the gap. Renderer flips bottom obstacles with a PI rotation about X.
// Silhouette width stays within `width` (tiny decorative overhang only),
// and nothing protrudes below y = 0 into the gap.
const BULBS = ['#ef476f', '#ffd60a', '#4cc9f0', '#80ed99', '#ff9f5a'];
export function buildObstacleModel(type, width, height, seed) {
  const mb = new ModelBuilder();
  const rnd = rng3(seed * 17 + 3);
  const w = width, H = Math.max(height, 60);
  const solid = (key = 'solid', mat = {}) => mb.part(key, mat);
  const emis = () => mb.part('emis', { emissive: 0.85 });
  const sphere = primSphere(1, 10, 7), box = primBox(1, 1, 1);
  const cone = primCone(1, 1, 10), cyl = primCylinder(1, 1, 1, 11);
  const torus = primTorus(1, 0.16, 14, 7);

  if (type === 'tree') {
    // Star at the gap edge, stacked snowy cone tiers widening away.
    mb.part('emis', { emissive: 0.9 }).add(primStar(1, 0.3, 0.48),
      m4TRS(0, w * 0.30, 0, 0, 0, 0, w * 0.30), '#ffd60a');
    let y = w * 0.28;
    let tier = 0;
    while (y < H + w) {
      const r = Math.min(w * 0.52, w * (0.30 + tier * 0.075));
      const th = w * 1.05;
      solid().add(cone, m4TRS(0, y + th / 2, 0, 0, tier * 0.4, 0, r, th, r * 0.92),
        (x, ly) => mixCol('#14532d', '#2e7d4f', Math.max(0, ly + 0.5)));
      // Snow dusting ring near tier top
      solid().add(cone, m4TRS(0, y + th * 0.86, 0, 0, tier * 0.4, 0, r * 0.42, th * 0.30, r * 0.40), '#b7cde4');
      // Ornaments + bulbs around the tier
      for (let i = 0; i < 6; i++) {
        const a = rnd() * Math.PI * 2, rr = r * (0.45 + rnd() * 0.4);
        const oy = y + th * (0.18 + rnd() * 0.55);
        const px = Math.cos(a) * rr, pz = Math.sin(a) * rr * 0.92;
        if (Math.abs(px) > w * 0.5) continue;
        if (i % 2) emis().add(sphere, m4TRS(px, oy, pz, 0, 0, 0, 3.4), BULBS[Math.floor(rnd() * BULBS.length)]);
        else solid('gloss', { spec: 0.9, shininess: 42 }).add(sphere,
          m4TRS(px, oy, pz, 0, 0, 0, 4.6), BULBS[Math.floor(rnd() * BULBS.length)]);
      }
      y += th * 0.62; tier++;
    }
    solid().add(cyl, m4TRS(0, H + w * 0.4, 0, 0, 0, 0, w * 0.13, w * 1.4, w * 0.13), '#6b4423');
  } else if (type === 'ornament') {
    let y = 0, i = 0;
    while (y < H + w) {
      const r = w * (i === 0 ? 0.46 : 0.40);
      const col = BULBS[Math.floor(rnd() * BULBS.length)];
      solid('gloss', { spec: 1.1, shininess: 60 }).add(sphere,
        m4TRS(0, y + r, 0, 0, 0, 0, r, r * 1.04, r * 0.92), col);
      // Glossy highlight blob + snow cap
      emis().add(sphere, m4TRS(-r * 0.38, y + r * 1.42, r * 0.72, 0, 0, 0, r * 0.16, r * 0.22, r * 0.08), '#ffffff');
      solid().add(sphere, m4TRS(0, y + r * 1.86, 0, 0, 0, 0, r * 0.55, r * 0.20, r * 0.5), '#c3d8ec');
      solid('metal', { spec: 0.8, shininess: 36 }).add(cyl,
        m4TRS(0, y + r * 2.02, 0, 0, 0, 0, r * 0.30, r * 0.30, r * 0.30), '#c9a227');
      solid().add(cyl, m4TRS(0, y + r * 2.02 + w * 0.22, 0, 0, 0, 0, 1.6, w * 0.44, 1.6), '#8a93a6');
      y += r * 2.1 + w * 0.42; i++;
    }
  } else if (type === 'gift') {
    const wraps = [['#c9184a', '#ffd60a'], ['#4361ee', '#ffffff'], ['#2a9d8f', '#ffe29a'], ['#7b2cbf', '#ffd6ff']];
    let y = 0, i = 0;
    while (y < H + w) {
      const bh = w * (0.78 + rnd() * 0.2), bw = w * (0.92 - (i % 2) * 0.07);
      const [base, dot] = wraps[Math.floor(rnd() * wraps.length)];
      const rot = (rnd() - 0.5) * 0.07;
      mb.part(`gift${base}`, { tex: `gift:${base}:${dot}` }).add(box,
        m4TRS(0, y + bh / 2, 0, 0, rot, 0, bw, bh, bw * 0.86), '#ffffff');
      // Ribbon cross + lid
      const rib = BULBS[Math.floor(rnd() * BULBS.length)];
      solid().add(box, m4TRS(0, y + bh / 2, 0, 0, rot, 0, bw * 0.20, bh * 1.005, bw * 0.875), rib);
      solid().add(box, m4TRS(0, y + bh / 2, 0, 0, rot, 0, bw * 1.005, bh * 0.20, bw * 0.875), rib);
      solid().add(box, m4TRS(0, y + bh * 0.97, 0, 0, rot, 0, bw * 1.02, bh * 0.10, bw * 0.90), rib);
      if (i === 0) { // bow at the gap edge
        for (const s of [-1, 1]) {
          solid().add(torus, m4TRS(s * w * 0.17, y + bh + w * 0.05, 0, 0.4, s * 0.7, s * 0.5,
            w * 0.17, w * 0.12, w * 0.17), rib);
        }
        solid().add(sphere, m4TRS(0, y + bh + w * 0.03, 0, 0, 0, 0, w * 0.09), '#ffffff');
      }
      // Snow on lid edges
      solid().add(box, m4TRS(0, y + bh * 1.005, 0, 0, rot, 0, bw * 0.7, 3.5, bw * 0.6), '#c3d8ec');
      y += bh; i++;
    }
  } else if (type === 'gingerbread') {
    // Flattened gingerbread man at the edge, cookie discs behind.
    const dough = '#a8662f', icing = '#fff6e8';
    const flat = 0.42;
    solid().add(sphere, m4TRS(0, w * 0.34, 0, 0, 0, 0, w * 0.30, w * 0.32, w * 0.30 * flat), dough); // head
    solid().add(cyl, m4TRS(0, w * 0.95, 0, 0, 0, 0, w * 0.34, w * 0.72, w * 0.34 * flat), dough); // body
    for (const s of [-1, 1]) {
      solid().add(cyl, m4TRS(s * w * 0.32, w * 0.82, 0, 0, 0, s * 1.05, w * 0.11, w * 0.42, w * 0.11 * flat), dough);
      solid().add(cyl, m4TRS(s * w * 0.20, w * 1.52, 0, 0, 0, s * 0.42, w * 0.12, w * 0.55, w * 0.12 * flat), dough);
    }
    const fz = w * 0.30 * flat + 1.5;
    for (const s of [-1, 1]) emis().add(sphere, m4TRS(s * w * 0.11, w * 0.28, fz, 0, 0, 0, 2.6), '#2e2a33');
    solid().add(torus, m4TRS(0, w * 0.40, fz, 0, 0, Math.PI, w * 0.11, w * 0.11, w * 0.11), icing);
    for (let i = 0; i < 3; i++) {
      emis().add(sphere, m4TRS(0, w * (0.78 + i * 0.22), w * 0.34 * flat + 1.5, 0, 0, 0, 3.2), BULBS[i % BULBS.length]);
    }
    solid().add(torus, m4TRS(0, w * 0.60, fz * 0.7, Math.PI / 2.4, 0, 0, w * 0.20, w * 0.20, w * 0.20), '#c9184a'); // bowtie-ish collar
    let y = w * 1.85;
    while (y < H + w) {
      const r = w * 0.44;
      solid().add(cyl, m4TRS(0, y + r, 0, Math.PI / 2, 0, 0, r, w * 0.30, r), dough);
      solid().add(torus, m4TRS(0, y + r, w * 0.16, 0, 0, 0, r * 0.78, r * 0.78, r * 0.78), icing);
      for (let i = 0; i < 5; i++) {
        const a = rnd() * Math.PI * 2;
        emis().add(sphere, m4TRS(Math.cos(a) * r * 0.5, y + r + Math.sin(a) * r * 0.5, w * 0.17, 0, 0, 0, 3),
          BULBS[Math.floor(rnd() * BULBS.length)]);
      }
      y += r * 2.02;
    }
  } else if (type === 'rollingpin') {
    let y = 0, i = 0;
    while (y < H + w) {
      const r = w * 0.30, len = w * 0.96;
      const tilt = (i % 2 ? -1 : 1) * 0.06;
      mb.part('wood', { tex: 'wood' }).add(cyl,
        m4TRS(0, y + r + 2, 0, 0, 0, Math.PI / 2 + tilt, r, len * 0.72, r), '#ffffff');
      for (const s of [-1, 1]) {
        solid().add(cyl, m4TRS(s * len * 0.435, y + r + 2 - s * tilt * len * 0.4, 0,
          0, 0, Math.PI / 2 + tilt, r * 0.42, len * 0.17, r * 0.42), '#8a5a2b');
        solid().add(sphere, m4TRS(s * len * 0.50, y + r + 2 - s * tilt * len * 0.5, 0, 0, 0, 0, r * 0.46), '#6b4423');
      }
      // Flour dusting
      solid().add(sphere, m4TRS(0, y + r * 1.72, 0, 0, 0, 0, len * 0.30, r * 0.22, r * 0.8), '#ffffff');
      y += r * 2.05; i++;
    }
  } else if (type === 'candycane') {
    // One big cane: hook at the gap edge, striped column away.
    const pts = [];
    const hookR = w * 0.26;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI - (i / 10) * Math.PI; // over the top of the hook
      pts.push({ x: -hookR + Math.cos(a) * hookR + hookR * 0.0, y: w * 0.34 + Math.sin(a) * hookR });
    }
    // pts currently sweep x from -2*hookR..0; shift so column sits at x=+hookR*0.4
    for (const p of pts) p.x += hookR * 1.15;
    const colX = pts[pts.length - 1].x;
    for (let y = w * 0.34; y < H + w; y += w * 0.3) pts.push({ x: colX, y });
    const radii = pts.map(() => w * 0.18);
    const geo = tubeGeometry(pts, radii, 12, () => [1, 1, 1, 1]);
    const part = mb.part('cane', { tex: 'cane', spec: 0.7, shininess: 38 });
    // Merge tube geometry manually (already in local space).
    const base = part.vertexCount;
    for (let i = 0; i < geo.pos.length; i += 3) {
      part.pos.push(geo.pos[i], geo.pos[i + 1], geo.pos[i + 2]);
      part.nor.push(geo.nor[i], geo.nor[i + 1], geo.nor[i + 2]);
      part.col.push(1, 1, 1, 1);
      const vi = i / 3;
      part.uv.push(geo.uv[vi * 2] * 2, geo.uv[vi * 2 + 1] * Math.max(2, H / w));
    }
    for (const ix of geo.idx) part.idx.push(base + ix);
    // Second thinner cane behind for depth
    solid().add(cyl, m4TRS(-w * 0.34, (H + w) / 2, -w * 0.22, 0, 0, 0, w * 0.13, H + w, w * 0.13), '#b7cde4');
    emis().add(sphere, m4TRS(pts[0].x, pts[0].y, 0, 0, 0, 0, w * 0.10), '#ffd60a');
  } else if (type === 'snowman') {
    // Head at the gap edge (carrot toward camera-right), body spheres away.
    let y = 0, i = 0;
    while (y < H + w) {
      const r = w * (i === 0 ? 0.36 : 0.46);
      solid().add(sphere, m4TRS(0, y + r, 0, 0, 0, 0, r, r * 0.96, r * 0.9),
        (x, ly, z, nx, ny) => mixCol('#8fb0d0', '#c3d6ea', 0.35 + ny * 0.45));
      if (i === 0) {
        solid().add(cone, m4TRS(r * 0.95, y + r * 0.92, r * 0.35, 0, 0, -Math.PI / 2.15, r * 0.20, r * 0.95, r * 0.20), '#f77f00');
        for (const s of [-1, 1]) {
          solid().add(sphere, m4TRS(s * r * 0.34, y + r * 1.22, r * 0.82, 0, 0, 0, 3), '#1d2430');
          solid().add(cyl, m4TRS(s * r * 0.92, y + r * 2.5, 0, 0, 0, s * 0.9, 2.2, r * 0.95, 2.2), '#6b4423');
        }
        solid().add(torus, m4TRS(0, y + r * 1.78, 0, Math.PI / 2, 0, 0, r * 0.82, r * 0.82, r * 0.82), '#c9184a');
        solid().add(box, m4TRS(r * 0.55, y + r * 2.25, r * 0.55, 0.2, 0, 0.15, r * 0.42, r * 0.95, 3), '#e05252');
        // Smile dots
        for (let k = -2; k <= 2; k++) {
          solid().add(sphere, m4TRS(k * r * 0.20, y + r * (0.62 - Math.abs(k) * 0.05), r * 0.88, 0, 0, 0, 1.9), '#1d2430');
        }
      } else {
        for (let k = 0; k < 3; k++) {
          solid().add(sphere, m4TRS(0, y + r * (0.55 + k * 0.45), r * 0.88, 0, 0, 0, 3.2), '#1d2430');
        }
      }
      y += r * 1.86; i++;
    }
  } else if (type === 'chimney') {
    const bw = w * 0.94;
    mb.part('brick', { tex: 'brick' }).add(box,
      m4TRS(0, (H + w) / 2 + w * 0.16, 0, 0, 0, 0, bw, H + w, bw * 0.84), '#ffffff');
    // Stone cap slab + dark opening with embers at the gap edge
    solid().add(box, m4TRS(0, w * 0.09, 0, 0, 0, 0, w * 1.0, w * 0.18, w * 0.92), '#9aa5b1');
    solid().add(box, m4TRS(0, w * 0.20, 0, 0, 0, 0, bw * 0.62, w * 0.10, bw * 0.55), '#241a16');
    for (let i = 0; i < 7; i++) {
      emis().add(sphere, m4TRS((rnd() - 0.5) * bw * 0.5, w * 0.26, (rnd() - 0.5) * bw * 0.42, 0, 0, 0, 2.4 + rnd() * 2),
        rnd() < 0.5 ? '#ff8500' : '#ffd60a');
    }
    // Snow ledges down the column
    for (let y = w * 1.1; y < H; y += w * 1.15) {
      solid().add(box, m4TRS(0, y, bw * 0.30, 0, 0, 0, bw * 0.96, 5, bw * 0.30), '#c3d8ec');
    }
    // Icicles under the cap rim
    for (let i = 0; i < 5; i++) {
      const ix = -w * 0.4 + i * w * 0.2;
      const ilen = w * (0.16 + rnd() * 0.14);
      mb.part('ice', { alpha: 0.75, spec: 1, shininess: 70 }).add(cone,
        m4TRS(ix, ilen / 2, w * 0.40, Math.PI, 0, 0, 3.6, ilen, 3.6), '#bfe9ff');
    }
  } else if (type === 'icicle') {
    // Translucent ice slab column + icicle cluster tips at the gap edge.
    const ice = () => mb.part('ice', { alpha: 0.78, spec: 1.1, shininess: 80 });
    ice().add(box, m4TRS(0, (H + w) / 2 + w * 0.5, -w * 0.06, 0, 0, 0, w * 0.96, H + w, w * 0.72),
      (x, y) => mixCol('#7fc4ea', '#dff4ff', 0.5 + Math.sin(y * 0.05) * 0.22));
    for (let i = 0; i < 7; i++) {
      const ix = -w * 0.42 + (i / 6) * w * 0.84;
      const len = w * (0.55 + rnd() * 0.75);
      const r = w * (0.10 + rnd() * 0.07);
      ice().add(cone, m4TRS(ix, len / 2 + w * 0.30, (rnd() - 0.5) * w * 0.4, Math.PI, 0, 0, r, len, r),
        (x, y) => mixCol('#6fa8d8', '#bcd9f2', Math.max(0, 0.5 - y)));
      emis().add(sphere, m4TRS(ix, w * 0.30 + len * 0.02, w * 0.30, 0, 0, 0, 2.2), '#dff6ff');
    }
    // Snow cap where icicles root
    solid().add(box, m4TRS(0, w * 0.62, 0, 0, 0, 0, w * 1.0, w * 0.30, w * 0.86), '#c3d8ec');
    for (let y = w * 1.6; y < H; y += w * 1.3) {
      ice().add(cone, m4TRS((rnd() - 0.5) * w * 0.5, y, w * 0.34, Math.PI, 0, 0, w * 0.09, w * 0.7, w * 0.09), '#cdefff');
    }
  } else { // beigliroll — giant roll column, spiral cap at the gap edge
    let y = 0, i = 0;
    while (y < H + w) {
      const r = w * 0.47, len = w * 1.15;
      const crust = i % 2 ? '#a8662f' : '#b5793b';
      solid().add(cyl, m4TRS(0, y + len / 2, 0, 0, 0, 0, r, len, r * 0.94),
        (x, ly, z, nx, ny, nz) => mixCol('#8a5a2b', crust, 0.45 + nz * 0.4));
      // Scoring rings
      for (let k = 1; k <= 3; k++) {
        solid().add(torus, m4TRS(0, y + (len * k) / 4, 0, Math.PI / 2, 0, 0, r * 0.99, r * 0.93, r * 0.99), '#7c4a21');
      }
      if (i === 0) {
        // Spiral end facing the gap (disc rotated to face -Y)
        mb.part('spiral', { tex: 'spiral:roll' }).add(primDisc(1, 22),
          m4TRS(0, 1.5, 0, Math.PI / 2, 0, 0, r * 0.99, r * 0.94, 1), '#ffffff');
        solid().add(torus, m4TRS(0, 7, 0, Math.PI / 2, 0, 0, r * 0.97, r * 0.92, r * 0.97), '#8a5a2b');
      }
      y += len * 0.99; i++;
    }
  }
  return mb.build();
}

// -------------------------------------------------------------- food models
// Unit radius ~1, centered. Renderer scales by food radius and animates.
export function buildFoodModel(type, def) {
  const mb = new ModelBuilder();
  const sphere = primSphere(1, 12, 8), cyl = primCylinder(1, 1, 1, 16);
  const torus = primTorus(1, 0.14, 16, 7), cone = primCone(1, 1, 10);
  const solid = (k = 'solid', m = {}) => mb.part(k, m);

  if (type === 'heart') {
    // Glossy red heart: main extrusion, lighter inset face, white highlight.
    mb.part('heart', { emissive: 0.32, spec: 0.95, shininess: 55 }).add(
      primHeart(0.46), m4TRS(0, 0.02, 0), '#e63946');
    mb.part('heartFace', { emissive: 0.38, spec: 0.9, shininess: 60 }).add(
      primHeart(0.20), m4TRS(0, 0.04, 0.20, 0, 0, 0, 0.78, 0.78, 1), '#ff5d7e');
    solid('shine', { emissive: 0.85, spec: 1, shininess: 80 }).add(sphere,
      m4TRS(-0.34, 0.38, 0.34, 0, 0, -0.5, 0.20, 0.11, 0.06), '#ffffff');
    solid('shine', { emissive: 0.7 }).add(sphere,
      m4TRS(-0.16, 0.52, 0.34, 0, 0, 0, 0.07, 0.07, 0.05), '#fff0f3');
  } else if (type === 'star') {
    mb.part('star', { emissive: 0.75, spec: 0.6, shininess: 30 }).add(
      primStar(1.05, 0.42, 0.48), m4TRS(0, 0, 0), def.color);
    for (const s of [-1, 1]) {
      solid().add(sphere, m4TRS(s * 0.20, 0.08, 0.24, 0, 0, 0, 0.085), '#7a4a00');
      solid().add(sphere, m4TRS(s * 0.40, -0.14, 0.22, 0, 0, 0, 0.13, 0.09, 0.05), '#ff8296');
    }
    solid().add(torus, m4TRS(0, -0.06, 0.24, 0, 0, Math.PI, 0.20, 0.20, 0.20), '#7a4a00');
  } else if (type === 'soda') {
    // Glass bottle (lathe), liquid, label, cap, straw.
    const bottle = primLathe([[0.01, -1.0], [0.52, -1.0], [0.58, -0.86], [0.58, 0.18],
      [0.40, 0.55], [0.27, 0.78], [0.27, 1.02], [0.33, 1.08]], 18);
    mb.part('glass', { alpha: 0.42, spec: 1.2, shininess: 80 }).add(bottle, m4TRS(0, 0, 0), '#bfe9ff');
    const liquid = primLathe([[0.01, -0.96], [0.50, -0.96], [0.54, -0.82], [0.54, 0.05], [0.01, 0.05]], 16);
    solid('liquid', { spec: 0.5 }).add(liquid, m4TRS(0, 0, 0), def.color);
    mb.part('label', { tex: 'label' }).add(primCylinder(0.595, 0.595, 0.52, 18, false),
      m4TRS(0, -0.42, 0), '#ffffff');
    solid().add(cyl, m4TRS(0, 1.14, 0, 0, 0, 0, 0.34, 0.16, 0.34), '#ffd60a');
    mb.part('straw', { tex: 'cane' }).add(cyl,
      m4TRS(0.34, 1.05, 0, 0, 0, -0.62, 0.10, 1.15, 0.10), '#ffffff');
    // Foam bubbles at the liquid surface
    const rnd = rng3(99);
    for (let i = 0; i < 8; i++) {
      const a = rnd() * Math.PI * 2, rr = rnd() * 0.38;
      solid().add(sphere, m4TRS(Math.cos(a) * rr, 0.08, Math.sin(a) * rr, 0, 0, 0, 0.07 + rnd() * 0.06), '#ffffff');
    }
  } else if (type === 'tea') {
    const cup = primLathe([[0.01, -0.62], [0.42, -0.62], [0.55, -0.50], [0.72, 0.28], [0.76, 0.42]], 18);
    solid('ceramic', { spec: 0.8, shininess: 46 }).add(cup, m4TRS(0, 0, 0), '#fff8e6');
    solid().add(primDisc(0.68, 18), m4TRS(0, 0.34, 0, -Math.PI / 2, 0, 0), '#b5651d'); // tea surface
    solid('ceramic', { spec: 0.8, shininess: 46 }).add(torus,
      m4TRS(0.82, -0.05, 0, 0, 0, 0, 0.34, 0.40, 0.34), '#fff8e6'); // handle
    const saucer = primLathe([[0.01, -0.78], [0.55, -0.78], [0.92, -0.62], [0.98, -0.54]], 18);
    solid('ceramic', { spec: 0.8, shininess: 46 }).add(saucer, m4TRS(0, 0, 0), '#ffe9c9');
    // Lemon slice on the rim + mint
    solid().add(cyl, m4TRS(-0.55, 0.48, 0.30, 0.5, 0, 0.7, 0.30, 0.09, 0.30), '#ffe95e');
    solid().add(sphere, m4TRS(0.18, 0.46, 0.42, 0, 0, 0.5, 0.20, 0.07, 0.12), '#2f9e44');
    solid().add(torus, m4TRS(0, 0.42, 0, Math.PI / 2, 0, 0, 0.76, 0.76, 0.76), '#e05252');
  } else if (type === 'roll') {
    // Whole roll lying sideways, spiral ends.
    solid().add(cyl, m4TRS(0, 0, 0, 0, 0, Math.PI / 2, 0.78, 1.9, 0.78),
      (x, y, z, nx, ny, nz) => mixCol('#8a5a2b', def.color, 0.5 + nz * 0.35));
    for (const s of [-1, 1]) {
      mb.part('spiral', { tex: 'spiral:roll' }).add(primDisc(0.76, 22),
        m4TRS(s * 0.96, 0, 0, 0, s * Math.PI / 2, 0), '#ffffff');
    }
    for (const fx of [-0.55, 0, 0.55]) {
      solid().add(torus, m4TRS(fx, 0, 0, 0, Math.PI / 2, 0, 0.79, 0.79, 0.79), '#7c4a21');
    }
  } else {
    // Beigli slice: crust side + spiral faces (front readable).
    const golden = type === 'golden', burnt = type === 'burnt';
    const crustMat = golden ? { emissive: 0.55, spec: 0.9, shininess: 50 } : { spec: 0.45, shininess: 26 };
    mb.part('crust', crustMat).add(primCylinder(0.94, 0.94, 0.58, 20, false),
      m4TRS(0, 0, 0, Math.PI / 2, 0, 0),
      (x, y, z, nx, ny, nz) => mixCol(burnt ? '#241611' : '#8a5a2b', def.color, 0.55 + ny * 0.3));
    mb.part('spiral', { tex: `spiral:${type}`, ...(golden ? { emissive: 0.5 } : {}) })
      .add(primDisc(0.94, 24), m4TRS(0, 0, 0.30), '#ffffff');
    mb.part('spiral', { tex: `spiral:${type}` })
      .add(primDisc(0.94, 24), m4TRS(0, 0, -0.30, 0, Math.PI, 0), '#ffffff');
    // Toppings per type
    const rnd = rng3(type.length * 41 + 3);
    if (type === 'walnut') {
      solid().add(sphere, m4TRS(0, 0.92, 0, 0, 0, 0.4, 0.30, 0.20, 0.30), '#6b4423');
      solid().add(sphere, m4TRS(0.34, 0.82, 0.18, 0, 0, -0.4, 0.20, 0.14, 0.20), '#8a5a2b');
    } else if (type === 'poppy') {
      for (let i = 0; i < 14; i++) {
        const a = rnd() * Math.PI * 2;
        solid().add(sphere, m4TRS(Math.cos(a) * 0.9, Math.sin(a) * 0.9, (rnd() - 0.5) * 0.4, 0, 0, 0, 0.045), '#2e2a33');
      }
    } else if (type === 'chestnut') {
      for (let i = 0; i < 5; i++) {
        solid().add(sphere, m4TRS((rnd() - 0.5) * 1.1, 0.88, (rnd() - 0.5) * 0.4, 0, 0, rnd(), 0.16, 0.11, 0.16), '#e8c98a');
      }
    } else if (golden) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        mb.part('emis', { emissive: 1 }).add(primStar(0.16, 0.06, 0.4),
          m4TRS(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0.1, 0, 0, a), '#fff3b0');
      }
    } else if (burnt) {
      for (let i = 0; i < 6; i++) {
        mb.part('emis', { emissive: 0.9 }).add(sphere,
          m4TRS((rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.3, 0.32, 0, 0, 0, 0.05 + rnd() * 0.05), '#ff8500');
      }
    }
    void cone;
  }
  return mb.build();
}

// -------------------------------------------------------- environment models
// Repeating segments; renderer draws copies offset by scroll * parallax.
export const ENV_SEGMENTS = { mountains: 2600, forest: 1700, village: 1900, foreground: 2100, drifts: 1500 };

function pineInto(mb, x, z, s, rnd, dark = false) {
  const cone = primCone(1, 1, 9), cyl = primCylinder(1, 1, 1, 7);
  const trunkH = 26 * s;
  mb.part('solid').add(cyl, m4TRS(x, trunkH / 2, z, 0, 0, 0, 5 * s, trunkH, 5 * s), '#4a3220');
  let y = trunkH * 0.7;
  for (let t = 0; t < 3; t++) {
    const r = (52 - t * 13) * s, h = 78 * s;
    mb.part('solid').add(cone, m4TRS(x, y + h / 2, z, 0, rnd() * 3, 0, r, h, r),
      (lx, ly) => mixCol(dark ? '#0d2f22' : '#14532d', dark ? '#17452f' : '#2e7d4f', Math.max(0, ly + 0.5)));
    mb.part('solid').add(cone, m4TRS(x, y + h * 0.88, z, 0, 0, 0, r * 0.40, h * 0.30, r * 0.40), '#9dbfdd');
    y += h * 0.58;
  }
  return y + 30 * s;
}

export function buildEnvironment() {
  const out = {};
  // --- Mountains: flattened snow-capped cones, two depth rows in one mesh
  {
    const mb = new ModelBuilder(); const rnd = rng3(2024);
    const cone = primCone(1, 1, 7);
    for (let row = 0; row < 2; row++) {
      const z = row === 0 ? -190 : 0;
      const base = row === 0 ? '#33567f' : '#2a4a73';
      let x = -200;
      while (x < ENV_SEGMENTS.mountains + 200) {
        const wdt = 420 + rnd() * 380, hgt = (row === 0 ? 380 : 300) + rnd() * 190;
        mb.part('solid').add(cone, m4TRS(x + wdt / 2, hgt / 2 - 14, z, 0, rnd() * 3, 0, wdt / 2, hgt, wdt * 0.30),
          (lx, ly) => (ly > 0.34 ? mixCol('#9dbfdd', '#dbe9f6', Math.min(1, (ly - 0.34) * 2.2))
            : mixCol(base, '#4a6f9c', Math.max(0, ly + 0.5) * 0.7)));
        x += wdt * (0.62 + rnd() * 0.25);
      }
    }
    out.mountains = mb.build();
  }
  // --- Pine forest
  {
    const mb = new ModelBuilder(); const rnd = rng3(555);
    for (let x = -60; x < ENV_SEGMENTS.forest + 60; x += 46 + rnd() * 54) {
      pineInto(mb, x, -70 - rnd() * 60, 0.85 + rnd() * 0.55, rnd);
    }
    for (let x = -30; x < ENV_SEGMENTS.forest + 30; x += 74 + rnd() * 70) {
      pineInto(mb, x, 6 - rnd() * 26, 1.15 + rnd() * 0.7, rnd);
    }
    out.forest = mb.build();
  }
  // --- Village: houses, emissive windows, string-light points
  {
    const mb = new ModelBuilder(); const rnd = rng3(31337);
    const box = primBox(1, 1, 1), prism = primPrism(1, 1, 1), cyl = primCylinder(1, 1, 1, 8);
    const walls = ['#5d4a6e', '#6e5468', '#4f5878', '#71584a', '#546e5d'];
    const roofs = ['#7c3542', '#5f2833', '#6e3b2a', '#46355e'];
    const lightPts = []; // [x,y,z,colorHex]
    const houseTops = [];
    let x = -40;
    while (x < ENV_SEGMENTS.village + 80) {
      const hw = 96 + rnd() * 66, hh = 74 + rnd() * 58, hd = 78 + rnd() * 30;
      const z = -34 + rnd() * 58;
      const wall = walls[Math.floor(rnd() * walls.length)];
      const roof = roofs[Math.floor(rnd() * roofs.length)];
      mb.part('solid').add(box, m4TRS(x + hw / 2, hh / 2, z, 0, 0, 0, hw, hh, hd), wall);
      mb.part('solid').add(prism, m4TRS(x + hw / 2, hh + hh * 0.26, z, 0, 0, 0, hw * 1.14, hh * 0.52, hd * 1.12), roof);
      // Snow on roof ridge
      mb.part('solid').add(box, m4TRS(x + hw / 2, hh + hh * 0.52 + 2, z, 0, 0, 0, 12, 6, hd * 1.05), '#c3d8ec');
      // Chimney
      const chx = x + hw * (0.24 + rnd() * 0.5);
      mb.part('brick', { tex: 'brick' }).add(box,
        m4TRS(chx, hh + hh * 0.52, z, 0, 0, 0, 17, 44, 17), '#ffffff');
      mb.part('solid').add(box, m4TRS(chx, hh + hh * 0.52 + 23, z, 0, 0, 0, 21, 5, 21), '#c3d8ec');
      // Windows (emissive) + door + wreath
      const cols = Math.max(2, Math.floor(hw / 38)), rows = hh > 104 ? 2 : 1;
      for (let cxI = 0; cxI < cols; cxI++) for (let ry = 0; ry < rows; ry++) {
        const wx = x + hw * (0.18 + (cxI / Math.max(1, cols - 1 || 1)) * 0.64);
        const wy = hh * (rows === 2 ? 0.34 + ry * 0.38 : 0.55);
        const lit = rnd() < 0.82;
        mb.part(lit ? 'window' : 'solid', lit ? { emissive: 0.80 } : {})
          .add(box, m4TRS(wx, wy, z + hd / 2 + 1.2, 0, 0, 0, 17, 23, 2.4),
            lit ? (rnd() < 0.5 ? '#ffd97a' : '#fff0b8') : '#2c3550');
        mb.part('solid').add(box, m4TRS(wx, wy, z + hd / 2 + 2.6, 0, 0, 0, 2.4, 23, 1), '#3a2c20');
        mb.part('solid').add(box, m4TRS(wx, wy, z + hd / 2 + 2.6, 0, 0, 0, 17, 2.4, 1), '#3a2c20');
      }
      const doorX = x + hw * 0.5;
      mb.part('solid').add(box, m4TRS(doorX, 24, z + hd / 2 + 1.2, 0, 0, 0, 24, 48, 2.6), '#4a3220');
      mb.part('solid').add(primTorus(1, 0.30, 12, 6),
        m4TRS(doorX, 36, z + hd / 2 + 4, 0, 0, 0, 8, 8, 8), '#1e6b3a');
      mb.part('emis', { emissive: 1 }).add(primSphere(1, 8, 6),
        m4TRS(doorX, 36, z + hd / 2 + 6, 0, 0, 0, 2.6), '#ef476f');
      // Icicles along the eave
      for (let i = 0; i < 5; i++) {
        mb.part('ice', { alpha: 0.8, spec: 1, shininess: 70 }).add(primCone(1, 1, 6),
          m4TRS(x + hw * (0.08 + i * 0.21), hh - 7, z + hd / 2 + 5, Math.PI, 0, 0, 2.6, 15 + rnd() * 12, 2.6), '#cdefff');
      }
      houseTops.push([x + hw / 2, hh + hh * 0.42, z + hd / 2 + 8]);
      // Occasional yard pine / snowman / lamp
      const roll = rnd();
      if (roll < 0.34) pineInto(mb, x + hw + 26, z + 26, 0.62 + rnd() * 0.3, rnd);
      else if (roll < 0.52) {
        const sx = x + hw + 30, sz = z + hd / 2 + 22;
        mb.part('solid').add(primSphere(1, 10, 8), m4TRS(sx, 17, sz, 0, 0, 0, 19, 17, 17), '#b9cfe6');
        mb.part('solid').add(primSphere(1, 10, 8), m4TRS(sx, 42, sz, 0, 0, 0, 12.5, 12, 11.5), '#ffffff');
        mb.part('solid').add(primCone(1, 1, 7), m4TRS(sx + 13, 41, sz + 4, 0, 0, -Math.PI / 2.1, 3.4, 17, 3.4), '#f77f00');
        mb.part('solid').add(primTorus(1, 0.3, 12, 6), m4TRS(sx, 33, sz, Math.PI / 2, 0, 0, 11, 11, 11), '#c9184a');
      } else if (roll < 0.72) {
        const lx = x + hw + 24, lz = z + hd / 2 + 30;
        mb.part('solid').add(cyl, m4TRS(lx, 42, lz, 0, 0, 0, 2.6, 84, 2.6), '#2c3550');
        mb.part('emis', { emissive: 0.85 }).add(primSphere(1, 10, 8), m4TRS(lx, 90, lz, 0, 0, 0, 8), '#ffe9a8');
        lightPts.push([lx, 90, lz, '#ffe9a8', 13]);
      }
      x += hw + 34 + rnd() * 52;
    }
    // String lights: catenaries between consecutive house tops
    for (let i = 0; i + 1 < houseTops.length; i++) {
      const [ax, ay, az] = houseTops[i], [bx, by, bz] = houseTops[i + 1];
      const n = 11;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const sag = Math.sin(t * Math.PI) * 26;
        lightPts.push([ax + (bx - ax) * t, ay + (by - ay) * t - sag, az + (bz - az) * t,
          BULBS[(i + k) % BULBS.length], 7]);
      }
    }
    out.village = mb.build();
    out.villageLights = lightPts;
  }
  // --- Foreground: low drifts + high pine boughs (center stays clear).
  // Split into two models so the renderer draws each only once.
  {
    const rnd = rng3(8080);
    const sphere = primSphere(1, 12, 8);
    const drifts = new ModelBuilder();
    for (let x = -80; x < ENV_SEGMENTS.foreground + 80; x += 150 + rnd() * 190) {
      const r = 90 + rnd() * 130;
      drifts.part('solid').add(sphere, m4TRS(x, -r * 0.30, 0, 0, rnd() * 3, 0, r, r * 0.62, r * 0.6),
        (lx, ly, lz, nx, ny) => mixCol('#7496ba', '#9dbfdd', 0.3 + ny * 0.55));
    }
    out.foregroundDrifts = drifts.build();
    const boughs = new ModelBuilder();
    for (let x = -40; x < ENV_SEGMENTS.foreground + 40; x += 430 + rnd() * 340) {
      const s = 1.05 + rnd() * 0.6;
      for (let t = 0; t < 3; t++) {
        const r = (86 - t * 22) * s, h = 120 * s;
        boughs.part('solid').add(primCone(1, 1, 10),
          m4TRS(x + (rnd() - 0.5) * 40, -t * 62 * s, (rnd() - 0.5) * 50, Math.PI, rnd() * 3, 0, r, h, r),
          (lx, ly) => mixCol('#0d2f22', '#1c4a3a', Math.max(0, 0.5 - ly)));
      }
    }
    out.foregroundBoughs = boughs.build();
  }
  // --- Ground drift decals (scroll at gameplay speed, sparkle points)
  {
    const mb = new ModelBuilder(); const rnd = rng3(60606);
    const sphere = primSphere(1, 10, 7);
    const sparkles = [];
    for (let x = -60; x < ENV_SEGMENTS.drifts + 60; x += 90 + rnd() * 130) {
      const z = -190 + rnd() * 330;
      const r = 46 + rnd() * 80;
      if (Math.abs(z) < 46) continue; // keep the gameplay lane clean
      mb.part('solid').add(sphere, m4TRS(x, -r * 0.30, z, 0, rnd() * 3, 0, r, r * 0.34, r * 0.55),
        (lx, ly, lz, nx, ny) => mixCol('#87a9c9', '#b3cbe2', 0.35 + ny * 0.5));
    }
    for (let i = 0; i < 130; i++) {
      sparkles.push([rnd() * ENV_SEGMENTS.drifts, 1.5, -230 + rnd() * 420, '#dcecff', 3 + rnd() * 3]);
    }
    out.drifts = mb.build();
    out.driftSparkles = sparkles;
  }
  return out;
}

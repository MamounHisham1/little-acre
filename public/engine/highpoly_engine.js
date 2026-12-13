(() => {
  "use strict";

  if (typeof THREE === "undefined") {
    throw new Error("three.min.js must be loaded before highpoly_engine.js");
  }

  // Quality tiers: "high" | "super" (default) | "ultra"
  const TIER_PRESETS = {
    high:  { segScale: 0.72, sdfScale: 0.78, instScale: 0.68, bevelSegs: 2, rockDetail: 3, texScale: 1.0 },
    super: { segScale: 1.00, sdfScale: 1.00, instScale: 1.00, bevelSegs: 3, rockDetail: 4, texScale: 1.0 },
    ultra: { segScale: 1.30, sdfScale: 1.24, instScale: 1.35, bevelSegs: 4, rockDetail: 4, texScale: 1.0 }
  };

  const savedTier = (() => {
    try {
      const q = new URLSearchParams(window.location && window.location.search || "").get("quality");
      if (q && TIER_PRESETS[q]) return q;
    } catch (_) {}
    return "super";
  })();

  const CONFIG = {
    tier: savedTier,
    enabled: true,
    rawDepth: 0,
    context: "default" // "default" | "tree" | "veggie" | "animal" | "place" | "element" | "decor"
  };

  function preset() {
    return TIER_PRESETS[CONFIG.tier] || TIER_PRESETS.super;
  }

  function raw(fn) {
    CONFIG.rawDepth++;
    try {
      return fn();
    } finally {
      CONFIG.rawDepth--;
    }
  }

  function withContext(ctx, fn) {
    const prev = CONFIG.context;
    CONFIG.context = ctx;
    try {
      return fn();
    } finally {
      CONFIG.context = prev;
    }
  }

  // ---------- Fast Deterministic 3D Noise & FBM ----------
  function hash3(ix, iy, iz) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) * (1 / 4294967296);
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = smoothstep(x - ix), fy = smoothstep(y - iy), fz = smoothstep(z - iz);
    const n000 = hash3(ix, iy, iz);
    const n100 = hash3(ix + 1, iy, iz);
    const n010 = hash3(ix, iy + 1, iz);
    const n110 = hash3(ix + 1, iy + 1, iz);
    const n001 = hash3(ix, iy, iz + 1);
    const n101 = hash3(ix + 1, iy, iz + 1);
    const n011 = hash3(ix, iy + 1, iz + 1);
    const n111 = hash3(ix + 1, iy + 1, iz + 1);
    const nx00 = n000 + (n100 - n000) * fx;
    const nx10 = n010 + (n110 - n010) * fx;
    const nx01 = n001 + (n101 - n001) * fx;
    const nx11 = n011 + (n111 - n011) * fx;
    const nxy0 = nx00 + (nx10 - nx00) * fy;
    const nxy1 = nx01 + (nx11 - nx01) * fy;
    return nxy0 + (nxy1 - nxy0) * fz;
  }

  function fbm3(x, y, z, octaves = 3) {
    let sum = 0, amp = 0.5, freq = 1.0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * (noise3(x * freq, y * freq, z * freq) * 2 - 1);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  function ridged3(x, y, z, octaves = 3) {
    let sum = 0, amp = 0.5, freq = 1.0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      const v = 1 - Math.abs(noise3(x * freq, y * freq, z * freq) * 2 - 1);
      sum += amp * v * v;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  }

  // ---------- Smooth SDF Primitives & Operators ----------
  function smin(a, b, k) {
    if (k <= 1e-6) return a < b ? a : b;
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return (a < b ? a : b) - h * h * k * 0.25;
  }

  function smax(a, b, k) {
    return -smin(-a, -b, k);
  }

  function sdSphere(px, py, pz, cx, cy, cz, r) {
    return Math.hypot(px - cx, py - cy, pz - cz) - r;
  }

  function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    const x0 = dx / rx, y0 = dy / ry, z0 = dz / rz;
    const k0 = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
    if (k0 < 1e-7) return -Math.min(rx, ry, rz);
    const x1 = x0 / rx, y1 = y0 / ry, z1 = z0 / rz;
    const k1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
    return k0 * (k0 - 1.0) / k1;
  }

  function sdEllipsoidRotX(px, py, pz, cx, cy, cz, rx, ry, rz, pitch) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    const c = Math.cos(pitch), s = Math.sin(pitch);
    const ly = c * dy + s * dz;
    const lz = -s * dy + c * dz;
    return sdEllipsoid(dx, ly, lz, 0, 0, 0, rx, ry, rz);
  }

  function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const denom = bax * bax + bay * bay + baz * baz;
    const h = denom > 1e-10 ? clamp((pax * bax + pay * bay + paz * baz) / denom, 0, 1) : 0;
    return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
  }

  // Exact tapered smooth capsule from A (radius r1) to B (radius r2)
  function sdRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = bax * bax + bay * bay + baz * baz;
    if (l2 < 1e-10) return Math.hypot(px - ax, py - ay, pz - az) - Math.max(r1, r2);
    const rr = r1 - r2;
    const a2 = l2 - rr * rr;
    if (a2 <= 1e-10) {
      return Math.min(
        Math.hypot(px - ax, py - ay, pz - az) - r1,
        Math.hypot(px - bx, py - by, pz - bz) - r2
      );
    }
    const il2 = 1.0 / l2;
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const y = pax * bax + pay * bay + paz * baz;
    const z = y - l2;
    const cx = pax * l2 - bax * y;
    const cy = pay * l2 - bay * y;
    const cz = paz * l2 - baz * y;
    const x2 = cx * cx + cy * cy + cz * cz;
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  }

  // Elliptical tapered capsule (scaleX, scaleZ cross-section around segment)
  function sdTaperedLimbSeg(px, py, pz, ax, ay, az, bx, by, bz, r1, r2, sx = 1.0) {
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = bax * bax + bay * bay + baz * baz;
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const t = l2 > 1e-10 ? clamp((pax * bax + pay * bay + paz * baz) / l2, 0, 1) : 0;
    const dx = (pax - bax * t) / sx;
    const dy = pay - bay * t;
    const dz = paz - baz * t;
    const r = r1 + (r2 - r1) * t;
    return (Math.sqrt(dx * dx + dy * dy + dz * dz) - r) * Math.min(1, sx);
  }

  // Fast coarse-block-skipped Smooth Surface Nets Isosurface Builder
  // Produces 100% watertight, manifold, smooth-normal, AO-baked organic meshes with zero seams.
  function buildSDFMesh(sdfFn, bounds, opts = {}) {
    const p = preset();
    const pad = opts.pad ?? 0.08;
    const minX = bounds.min[0] - pad, minY = bounds.min[1] - pad, minZ = bounds.min[2] - pad;
    const maxX = bounds.max[0] + pad, maxY = bounds.max[1] + pad, maxZ = bounds.max[2] + pad;
    const spanX = maxX - minX, spanY = maxY - minY, spanZ = maxZ - minZ;
    const maxSpan = Math.max(spanX, spanY, spanZ);

    const baseRes = Math.round((opts.resolution || 88) * p.sdfScale);
    const cell = maxSpan / Math.max(24, baseRes);
    const nx = Math.max(8, Math.ceil(spanX / cell));
    const ny = Math.max(8, Math.ceil(spanY / cell));
    const nz = Math.max(8, Math.ceil(spanZ / cell));
    const ox = minX + (spanX - nx * cell) * 0.5;
    const oy = minY + (spanY - ny * cell) * 0.5;
    const oz = minZ + (spanZ - nz * cell) * 0.5;

    const pNx = nx + 1, pNy = ny + 1, pNz = nz + 1;
    const pSlice = pNx * pNy;
    const cSlice = nx * ny;
    const totalPts = pNx * pNy * pNz;
    const totalCells = nx * ny * nz;

    const field = new Float32Array(totalPts);
    const evaluated = new Uint8Array(totalPts);
    const cellVert = new Int32Array(totalCells);
    cellVert.fill(-1);

    const sample = (ix, iy, iz) => {
      const idx = iz * pSlice + iy * pNx + ix;
      if (evaluated[idx]) return field[idx];
      const v = sdfFn(ox + ix * cell, oy + iy * cell, oz + iz * cell);
      field[idx] = v;
      evaluated[idx] = 1;
      return v;
    };

    const B = 4;
    const lipschitz = opts.lipschitz ?? 1.28;
    const blockRadius = cell * B * 0.8660254 * lipschitz + cell * 1.45;
    const positions = [];
    const activeCells = [];

    const edgeCorners = [
      [0, 1], [2, 3], [4, 5], [6, 7],
      [0, 2], [1, 3], [4, 6], [5, 7],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    const cornerOff = [
      [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
      [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]
    ];
    const cv = new Float32Array(8);

    // Coarse macro-block broad phase + dual vertex placement
    for (let bz = 0; bz < nz; bz += B) {
      const zEnd = Math.min(nz, bz + B);
      const cz = oz + (bz + zEnd) * 0.5 * cell;
      for (let by = 0; by < ny; by += B) {
        const yEnd = Math.min(ny, by + B);
        const cy = oy + (by + yEnd) * 0.5 * cell;
        for (let bx = 0; bx < nx; bx += B) {
          const xEnd = Math.min(nx, bx + B);
          const cx = ox + (bx + xEnd) * 0.5 * cell;
          const dc = sdfFn(cx, cy, cz);
          if (Math.abs(dc) > blockRadius) continue;

          // Keep 1-cell border empty so all 4 adjacent cells exist cleanly
          const xs = Math.max(1, bx), xe = Math.min(nx - 1, xEnd);
          const ys = Math.max(1, by), ye = Math.min(ny - 1, yEnd);
          const zs = Math.max(1, bz), ze = Math.min(nz - 1, zEnd);

          for (let iz = zs; iz < ze; iz++) {
            for (let iy = ys; iy < ye; iy++) {
              for (let ix = xs; ix < xe; ix++) {
                let mask = 0;
                cv[0] = sample(ix, iy, iz);         if (cv[0] < 0) mask |= 1;
                cv[1] = sample(ix + 1, iy, iz);     if (cv[1] < 0) mask |= 2;
                cv[2] = sample(ix, iy + 1, iz);     if (cv[2] < 0) mask |= 4;
                cv[3] = sample(ix + 1, iy + 1, iz); if (cv[3] < 0) mask |= 8;
                cv[4] = sample(ix, iy, iz + 1);     if (cv[4] < 0) mask |= 16;
                cv[5] = sample(ix + 1, iy, iz + 1); if (cv[5] < 0) mask |= 32;
                cv[6] = sample(ix, iy + 1, iz + 1); if (cv[6] < 0) mask |= 64;
                cv[7] = sample(ix + 1, iy + 1, iz + 1); if (cv[7] < 0) mask |= 128;
                if (mask === 0 || mask === 255) continue;

                let sx = 0, sy = 0, sz = 0, hits = 0;
                for (let e = 0; e < 12; e++) {
                  const a = edgeCorners[e][0], b = edgeCorners[e][1];
                  const va = cv[a], vb = cv[b];
                  if ((va < 0) === (vb < 0)) continue;
                  const t = clamp(va / (va - vb), 0.0, 1.0);
                  const oa = cornerOff[a], ob = cornerOff[b];
                  sx += oa[0] + (ob[0] - oa[0]) * t;
                  sy += oa[1] + (ob[1] - oa[1]) * t;
                  sz += oa[2] + (ob[2] - oa[2]) * t;
                  hits++;
                }
                const inv = hits > 0 ? 1 / hits : 0.5;
                const vIdx = positions.length / 3;
                positions.push(
                  ox + (ix + sx * inv) * cell,
                  oy + (iy + sy * inv) * cell,
                  oz + (iz + sz * inv) * cell
                );
                const cIdx = iz * cSlice + iy * nx + ix;
                cellVert[cIdx] = vIdx;
                activeCells.push(ix, iy, iz, cIdx);
              }
            }
          }
        }
      }
    }

    const vCount = positions.length / 3;
    const pos = new Float32Array(positions);
    const indices = [];

    const emitQuad = (v0, v1, v2, v3, flip) => {
      if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
      const d02 = (pos[v0*3]-pos[v2*3])**2 + (pos[v0*3+1]-pos[v2*3+1])**2 + (pos[v0*3+2]-pos[v2*3+2])**2;
      const d13 = (pos[v1*3]-pos[v3*3])**2 + (pos[v1*3+1]-pos[v3*3+1])**2 + (pos[v1*3+2]-pos[v3*3+2])**2;
      if (!flip) {
        if (d02 <= d13) indices.push(v0, v1, v2, v0, v2, v3);
        else indices.push(v0, v1, v3, v1, v2, v3);
      } else {
        if (d02 <= d13) indices.push(v0, v2, v1, v0, v3, v2);
        else indices.push(v0, v3, v1, v1, v3, v2);
      }
    };

    for (let i = 0; i < activeCells.length; i += 4) {
      const ix = activeCells[i], iy = activeCells[i + 1], iz = activeCells[i + 2];
      const v000 = field[iz * pSlice + iy * pNx + ix];
      const in0 = v000 < 0;

      // Edge along +X: (ix, iy, iz) -> (ix+1, iy, iz)
      if (iy > 1 && iz > 1) {
        const vx = field[iz * pSlice + iy * pNx + (ix + 1)];
        if (in0 !== (vx < 0)) {
          const c0 = cellVert[(iz - 1) * cSlice + (iy - 1) * nx + ix];
          const c1 = cellVert[(iz - 1) * cSlice + iy * nx + ix];
          const c2 = cellVert[iz * cSlice + iy * nx + ix];
          const c3 = cellVert[iz * cSlice + (iy - 1) * nx + ix];
          emitQuad(c0, c1, c2, c3, !in0);
        }
      }
      // Edge along +Y: (ix, iy, iz) -> (ix, iy+1, iz)
      if (ix > 1 && iz > 1) {
        const vy = field[iz * pSlice + (iy + 1) * pNx + ix];
        if (in0 !== (vy < 0)) {
          const c0 = cellVert[(iz - 1) * cSlice + iy * nx + (ix - 1)];
          const c1 = cellVert[iz * cSlice + iy * nx + (ix - 1)];
          const c2 = cellVert[iz * cSlice + iy * nx + ix];
          const c3 = cellVert[(iz - 1) * cSlice + iy * nx + ix];
          emitQuad(c0, c1, c2, c3, !in0);
        }
      }
      // Edge along +Z: (ix, iy, iz) -> (ix, iy, iz+1)
      if (ix > 1 && iy > 1) {
        const vz = field[(iz + 1) * pSlice + iy * pNx + ix];
        if (in0 !== (vz < 0)) {
          const c0 = cellVert[iz * cSlice + (iy - 1) * nx + (ix - 1)];
          const c1 = cellVert[iz * cSlice + (iy - 1) * nx + ix];
          const c2 = cellVert[iz * cSlice + iy * nx + ix];
          const c3 = cellVert[iz * cSlice + iy * nx + (ix - 1)];
          emitQuad(c0, c1, c2, c3, !in0);
        }
      }
    }

    // Verify outward winding via signed volume
    let vol6 = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
      const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (vol6 < 0) {
      for (let i = 0; i < indices.length; i += 3) {
        const tmp = indices[i + 1];
        indices[i + 1] = indices[i + 2];
        indices[i + 2] = tmp;
      }
    }

    // Volume-preserving Taubin smoothing (eliminates any grid faceting while keeping sharp anatomy)
    const smoothPasses = opts.smoothPasses ?? 3;
    if (smoothPasses > 0 && vCount > 0) {
      const acc = new Float32Array(vCount * 3);
      const deg = new Uint16Array(vCount);
      const stepTaubin = (factor) => {
        acc.fill(0);
        deg.fill(0);
        for (let i = 0; i < indices.length; i += 3) {
          const i0 = indices[i], i1 = indices[i + 1], i2 = indices[i + 2];
          const a0 = i0 * 3, a1 = i1 * 3, a2 = i2 * 3;
          acc[a0] += pos[a1] + pos[a2]; acc[a0+1] += pos[a1+1] + pos[a2+1]; acc[a0+2] += pos[a1+2] + pos[a2+2]; deg[i0] += 2;
          acc[a1] += pos[a0] + pos[a2]; acc[a1+1] += pos[a0+1] + pos[a2+1]; acc[a1+2] += pos[a0+2] + pos[a2+2]; deg[i1] += 2;
          acc[a2] += pos[a0] + pos[a1]; acc[a2+1] += pos[a0+1] + pos[a1+1]; acc[a2+2] += pos[a0+2] + pos[a1+2]; deg[i2] += 2;
        }
        for (let v = 0; v < vCount; v++) {
          const d = deg[v];
          if (!d) continue;
          const inv = 1 / d;
          const k = v * 3;
          pos[k]     += (acc[k] * inv - pos[k]) * factor;
          pos[k + 1] += (acc[k + 1] * inv - pos[k + 1]) * factor;
          pos[k + 2] += (acc[k + 2] * inv - pos[k + 2]) * factor;
        }
      };
      for (let it = 0; it < smoothPasses; it++) {
        stepTaubin(0.50);
        stepTaubin(-0.525);
      }
    }

    // Exact Newton projection onto zero isosurface + analytical gradient normals + 3D SDF ambient occlusion
    const eps = cell * 0.55;
    const inv2e = 0.5 / eps;
    const normals = new Float32Array(vCount * 3);
    const uvs = new Float32Array(vCount * 2);
    const uvScale = opts.uvScale ?? (2.4 / Math.max(0.2, maxSpan));
    const groundY = opts.groundY ?? 0.155;
    const computeAO = opts.ao !== false;
    const colorFn = opts.colorFn || null;
    const colors = colorFn ? new Float32Array(vCount * 3) : null;
    const tmpRGB = [1, 1, 1];
    const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

    const projectSteps = opts.projectSteps ?? 2;
    const aoR1 = cell * 1.9, aoR2 = cell * 4.2, aoR3 = cell * 8.0;

    for (let v = 0; v < vCount; v++) {
      const k = v * 3;
      let px = pos[k], py = pos[k + 1], pz = pos[k + 2];
      let gnx = 0, gny = 1, gnz = 0;

      const steps = Math.min(projectSteps, 1);
      for (let ps = 0; ps <= steps; ps++) {
        const f1 = sdfFn(px + eps, py - eps, pz - eps);
        const f2 = sdfFn(px - eps, py - eps, pz + eps);
        const f3 = sdfFn(px - eps, py + eps, pz - eps);
        const f4 = sdfFn(px + eps, py + eps, pz + eps);
        const gx = f1 - f2 - f3 + f4;
        const gy = -f1 - f2 + f3 + f4;
        const gz = -f1 + f2 - f3 + f4;
        const gl = Math.hypot(gx, gy, gz) || 1;
        gnx = gx / gl; gny = gy / gl; gnz = gz / gl;
        if (ps < steps) {
          const d = clamp((f1 + f2 + f3 + f4) * 0.25, -cell * 0.45, cell * 0.45);
          px -= d * gnx;
          py -= d * gny;
          pz -= d * gnz;
        }
      }
      pos[k] = px; pos[k + 1] = py; pos[k + 2] = pz;
      normals[k] = gnx; normals[k + 1] = gny; normals[k + 2] = gnz;

      // Dominant-axis triplanar UV with gentle scale for procedural fur/skin micro-normal detail
      const ax = Math.abs(gnx), ay = Math.abs(gny), az = Math.abs(gnz);
      if (ax >= ay && ax >= az) {
        uvs[v * 2] = pz * uvScale;
        uvs[v * 2 + 1] = py * uvScale;
      } else if (ay >= az) {
        uvs[v * 2] = px * uvScale;
        uvs[v * 2 + 1] = pz * uvScale;
      } else {
        uvs[v * 2] = px * uvScale;
        uvs[v * 2 + 1] = py * uvScale;
      }

      if (colorFn) {
        let ao = 1.0;
        if (computeAO) {
          const d1 = sdfFn(px + gnx * aoR1, py + gny * aoR1, pz + gnz * aoR1);
          const d2 = sdfFn(px + gnx * aoR2, py + gny * aoR2, pz + gnz * aoR2);
          const d3 = sdfFn(px + gnx * aoR3, py + (gny + 0.35) * aoR3, pz + gnz * aoR3);
          const occ = (aoR1 - Math.min(aoR1, d1)) / aoR1 * 0.48 +
                      (aoR2 - Math.min(aoR2, d2)) / aoR2 * 0.34 +
                      (aoR3 - Math.min(aoR3, d3)) / aoR3 * 0.18;
          const groundAO = 0.80 + 0.20 * smoothstep(clamp((py - groundY) / (maxSpan * 0.16), 0, 1));
          const hemiAO = 0.86 + 0.14 * (gny * 0.5 + 0.5);
          ao = clamp((1.0 - occ * 0.68) * groundAO * hemiAO, 0.38, 1.0);
        }
        colorFn(px, py, pz, gnx, gny, gnz, ao, tmpRGB);
        colors[k]     = srgbToLin(clamp(tmpRGB[0] * ao, 0, 1));
        colors[k + 1] = srgbToLin(clamp(tmpRGB[1] * ao, 0, 1));
        colors[k + 2] = srgbToLin(clamp(tmpRGB[2] * ao, 0, 1));
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    if (colors) geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const idxArr = vCount > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- Save Original Three.js Geometry Constructors ----------
  const Orig = {
    BoxGeometry: THREE.BoxGeometry,
    SphereGeometry: THREE.SphereGeometry,
    CylinderGeometry: THREE.CylinderGeometry,
    ConeGeometry: THREE.ConeGeometry,
    TorusGeometry: THREE.TorusGeometry,
    TorusKnotGeometry: THREE.TorusKnotGeometry,
    TubeGeometry: THREE.TubeGeometry,
    CapsuleGeometry: THREE.CapsuleGeometry,
    LatheGeometry: THREE.LatheGeometry,
    DodecahedronGeometry: THREE.DodecahedronGeometry,
    IcosahedronGeometry: THREE.IcosahedronGeometry,
    OctahedronGeometry: THREE.OctahedronGeometry,
    ExtrudeGeometry: THREE.ExtrudeGeometry,
    CircleGeometry: THREE.CircleGeometry,
    RingGeometry: THREE.RingGeometry,
    PlaneGeometry: THREE.PlaneGeometry,
    ShapeGeometry: THREE.ShapeGeometry
  };

  // ---------- True Chamfered/Rounded Beveled Box Geometry ----------
  function createBeveledBox(w = 1, h = 1, d = 1, radius, bevelSegs = 2, sx = 1, sy = 1, sz = 1) {
    w = Math.abs(w); h = Math.abs(h); d = Math.abs(d);
    const minDim = Math.min(w, h, d);
    const maxDim = Math.max(w, h, d);
    if (minDim < 1e-4) return new Orig.BoxGeometry(w, h, d, sx, sy, sz);
    const r = radius !== undefined
      ? Math.min(radius, minDim * 0.44)
      : Math.min(minDim * 0.12, Math.max(0.0025, maxDim * 0.022));
    const bs = Math.max(1, Math.round(bevelSegs));
    const segs = bs * 2 + 1;

    // Subdivided cube mapped smoothly to rounded box core + radius * unitNormal
    const nx = segs + Math.max(0, sx - 1);
    const ny = segs + Math.max(0, sy - 1);
    const nz = segs + Math.max(0, sz - 1);

    // Build custom clustered 1D coordinate distributions so vertices concentrate cleanly on the curved bevels
    const axisCoords = (dim, rad, bSeg, midSeg) => {
      const half = dim * 0.5;
      const inner = Math.max(0, half - rad);
      const pts = [];
      for (let i = 0; i < bSeg; i++) {
        const ang = (i / bSeg) * (Math.PI * 0.5);
        pts.push(-inner - Math.cos(ang) * rad);
      }
      for (let i = 0; i <= midSeg; i++) {
        pts.push(-inner + (2 * inner) * (i / midSeg));
      }
      for (let i = 1; i <= bSeg; i++) {
        const ang = (i / bSeg) * (Math.PI * 0.5);
        pts.push(inner + Math.sin(ang) * rad);
      }
      return pts;
    };

    const mX = Math.max(1, sx), mY = Math.max(1, sy), mZ = Math.max(1, sz);
    const ax = axisCoords(w, r, bs, mX);
    const ay = axisCoords(h, r, bs, mY);
    const az = axisCoords(d, r, bs, mZ);
    const ix = Math.max(0, w * 0.5 - r);
    const iy = Math.max(0, h * 0.5 - r);
    const iz = Math.max(0, d * 0.5 - r);

    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let baseVert = 0;

    const addFace = (uArr, vArr, mapFn, uSpan, vSpan) => {
      const nu = uArr.length, nv = vArr.length;
      for (let j = 0; j < nv; j++) {
        const vv = vArr[j];
        for (let i = 0; i < nu; i++) {
          const uu = uArr[i];
          const [px, py, pz] = mapFn(uu, vv);
          const cx = clamp(px, -ix, ix);
          const cy = clamp(py, -iy, iy);
          const cz = clamp(pz, -iz, iz);
          let dx = px - cx, dy = py - cy, dz = pz - cz;
          const dl = Math.hypot(dx, dy, dz);
          if (dl > 1e-8) {
            dx /= dl; dy /= dl; dz /= dl;
            positions.push(cx + dx * r, cy + dy * r, cz + dz * r);
            normals.push(dx, dy, dz);
          } else {
            const [fnx, fny, fnz] = mapFn(0, 0);
            const fl = Math.hypot(fnx, fny, fnz) || 1;
            positions.push(px, py, pz);
            normals.push(fnx / fl, fny / fl, fnz / fl);
          }
          uvs.push(uSpan > 0 ? (uu / uSpan + 0.5) : 0.5, vSpan > 0 ? (vv / vSpan + 0.5) : 0.5);
        }
      }
      for (let j = 0; j < nv - 1; j++) {
        for (let i = 0; i < nu - 1; i++) {
          const a = baseVert + j * nu + i;
          const b = a + 1;
          const c = a + nu + 1;
          const dIdx = a + nu;
          indices.push(a, b, c, a, c, dIdx);
        }
      }
      baseVert += nu * nv;
    };

    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const faceGroups = [];
    const pushFace = (matIdx, uArr, vArr, mapFn, uSpan, vSpan) => {
      const start = indices.length;
      addFace(uArr, vArr, mapFn, uSpan, vSpan);
      faceGroups.push([start, indices.length - start, matIdx]);
    };
    pushFace(0, az.slice().reverse(), ay, (u, v) => [hw, v, u], d, h);    // +X
    pushFace(1, az, ay, (u, v) => [-hw, v, u], d, h);                     // -X
    pushFace(2, ax, az.slice().reverse(), (u, v) => [u, hh, v], w, d);    // +Y
    pushFace(3, ax, az, (u, v) => [u, -hh, v], w, d);                     // -Y
    pushFace(4, ax, ay, (u, v) => [u, v, hd], w, h);                      // +Z
    pushFace(5, ax.slice().reverse(), ay, (u, v) => [u, v, -hd], w, h);   // -Z

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    for (const [start, count, matIdx] of faceGroups) {
      geo.addGroup(start, count, matIdx);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.type = "BoxGeometry";
    geo.parameters = { width: w, height: h, depth: d, widthSegments: nx, heightSegments: ny, depthSegments: nz };
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- High-Poly Filleted Cylinder with Subtle Rolled Rim Caps ----------
  function createFilletedCylinder(rt = 1, rb = 1, h = 1, radialSegs = 32, heightSegs = 2, bevel = 0) {
    const maxR = Math.max(rt, rb);
    const b = bevel > 0 ? bevel : Math.min(h * 0.08, maxR * 0.09);
    if (b < 1e-4 || rt < b * 1.35 || rb < b * 1.35 || h < b * 2.6) {
      return new Orig.CylinderGeometry(rt, rb, h, radialSegs, heightSegs, false);
    }
    const hh = h * 0.5;
    const pts = [];
    pts.push(new THREE.Vector2(0.0001, -hh));
    pts.push(new THREE.Vector2(Math.max(0.0002, rb - b), -hh));
    const bSteps = 3;
    for (let i = 1; i <= bSteps; i++) {
      const a = (i / bSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(rb - b + Math.sin(a) * b, -hh + b - Math.cos(a) * b));
    }
    const hs = Math.max(2, heightSegs);
    for (let i = 1; i < hs; i++) {
      const t = i / hs;
      pts.push(new THREE.Vector2(lerp(rb, rt, t), lerp(-hh + b, hh - b, t)));
    }
    for (let i = 0; i <= bSteps; i++) {
      const a = (i / bSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(rt - b + Math.cos(a) * b, hh - b + Math.sin(a) * b));
    }
    pts.push(new THREE.Vector2(0.0001, hh));

    const geo = new Orig.LatheGeometry(pts, radialSegs);
    geo.computeVertexNormals();
    // Weld radial seam normals
    const nAttr = geo.attributes.normal;
    const pLen = pts.length;
    for (let j = 0; j < pLen; j++) {
      const a = j, c = radialSegs * pLen + j;
      const nx = nAttr.getX(a) + nAttr.getX(c);
      const ny = nAttr.getY(a) + nAttr.getY(c);
      const nz = nAttr.getZ(a) + nAttr.getZ(c);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nAttr.setXYZ(a, nx / nl, ny / nl, nz / nl);
      nAttr.setXYZ(c, nx / nl, ny / nl, nz / nl);
    }
    nAttr.needsUpdate = true;
    // Regroup triangle indices into standard CylinderGeometry material slots (0:side, 1:top, 2:bottom)
    const sideIdx = [];
    const topIdx = [];
    const botIdx = [];
    const topFlatStart = pLen - 2; // last segment connects inner top rim to axis center
    for (let i = 0; i < radialSegs; i++) {
      for (let j = 0; j < pLen - 1; j++) {
        const a = i * pLen + j;
        const bIdx = (i + 1) * pLen + j;
        const c = (i + 1) * pLen + (j + 1);
        const d = i * pLen + (j + 1);
        const target = j === 0 ? botIdx : (j >= topFlatStart ? topIdx : sideIdx);
        target.push(a, bIdx, d, bIdx, c, d);
      }
    }
    const mergedIdx = sideIdx.concat(topIdx, botIdx);
    const cylIdxArr = geo.attributes.position.count > 65535 ? new Uint32Array(mergedIdx) : new Uint16Array(mergedIdx);
    geo.setIndex(new THREE.BufferAttribute(cylIdxArr, 1));
    geo.clearGroups();
    geo.addGroup(0, sideIdx.length, 0);
    geo.addGroup(sideIdx.length, topIdx.length, 1);
    geo.addGroup(sideIdx.length + topIdx.length, botIdx.length, 2);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.type = "CylinderGeometry";
    geo.parameters = { radiusTop: rt, radiusBottom: rb, height: h, radialSegments: radialSegs, heightSegments: heightSegs, openEnded: false };
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- Corner-Preserving Catmull-Rom Resampled LatheGeometry ----------
  function createSmoothLathe(points, radialSegs = 44, subSteps = 3, phiStart = 0, phiLength = Math.PI * 2) {
    if (!points || points.length < 3) {
      return new Orig.LatheGeometry(points, radialSegs, phiStart, phiLength);
    }
    const out = [];
    const n = points.length;
    const isSharp = new Uint8Array(n);
    isSharp[0] = 1;
    isSharp[n - 1] = 1;
    for (let i = 1; i < n - 1; i++) {
      const ax = points[i].x - points[i - 1].x, ay = points[i].y - points[i - 1].y;
      const bx = points[i + 1].x - points[i].x, by = points[i + 1].y - points[i].y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la < 1e-6 || lb < 1e-6 || (ax * bx + ay * by) / (la * lb) < 0.72) {
        isSharp[i] = 1;
      }
    }
    const catmull = (p0, p1, p2, p3, t) => {
      const t2 = t * t, t3 = t2 * t;
      return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
    for (let i = 0; i < n - 1; i++) {
      const p1 = points[i], p2 = points[i + 1];
      const p0 = isSharp[i] ? p1 : points[Math.max(0, i - 1)];
      const p3 = isSharp[i + 1] ? p2 : points[Math.min(n - 1, i + 2)];
      out.push(new THREE.Vector2(Math.max(0.0005, p1.x), p1.y));
      for (let s = 1; s < subSteps; s++) {
        const t = s / subSteps;
        const rx = isSharp[i] && isSharp[i + 1] ? lerp(p1.x, p2.x, t) : catmull(p0.x, p1.x, p2.x, p3.x, t);
        const ry = isSharp[i] && isSharp[i + 1] ? lerp(p1.y, p2.y, t) : catmull(p0.y, p1.y, p2.y, p3.y, t);
        out.push(new THREE.Vector2(Math.max(0.0005, rx), ry));
      }
    }
    out.push(new THREE.Vector2(Math.max(0.0005, points[n - 1].x), points[n - 1].y));

    const geo = new Orig.LatheGeometry(out, radialSegs, phiStart, phiLength);
    geo.computeVertexNormals();
    if (Math.abs(phiLength - Math.PI * 2) < 1e-3) {
      const nAttr = geo.attributes.normal;
      const pLen = out.length;
      for (let j = 0; j < pLen; j++) {
        const a = j, c = radialSegs * pLen + j;
        const nx = nAttr.getX(a) + nAttr.getX(c);
        const ny = nAttr.getY(a) + nAttr.getY(c);
        const nz = nAttr.getZ(a) + nAttr.getZ(c);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nAttr.setXYZ(a, nx / nl, ny / nl, nz / nl);
        nAttr.setXYZ(c, nx / nl, ny / nl, nz / nl);
      }
      nAttr.needsUpdate = true;
    }
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- High-Poly Organic Stratified Rock / Boulder Geometry ----------
  function createDisplacedRock(radius = 1, detail = 4, seed = 17, strataAmp = 0.08, ridgeAmp = 0.14) {
    const d = Math.min(4, Math.max(2, Math.round(detail)));
    const rawGeo = new Orig.IcosahedronGeometry(radius, d);
    // Weld coincident vertices by quantized key so normals are silky smooth without facets!
    const srcPos = rawGeo.attributes.position;
    const srcUv = rawGeo.attributes.uv;
    const vertMap = new Map();
    const newPos = [];
    const newUv = [];
    const indices = [];
    const ox = (seed * 17.31) % 97, oy = (seed * 31.17) % 89, oz = (seed * 47.53) % 83;
    const scaleKey = 10000 / Math.max(0.01, radius);

    for (let i = 0; i < srcPos.count; i++) {
      const vx = srcPos.getX(i), vy = srcPos.getY(i), vz = srcPos.getZ(i);
      const key = `${Math.round(vx * scaleKey)}_${Math.round(vy * scaleKey)}_${Math.round(vz * scaleKey)}`;
      let idx = vertMap.get(key);
      if (idx === undefined) {
        const len = Math.hypot(vx, vy, vz) || 1;
        const dx = vx / len, dy = vy / len, dz = vz / len;
        const macro = fbm3(dx * 1.45 + ox, dy * 1.45 + oy, dz * 1.45 + oz, 3);
        const ridge = ridged3(dx * 2.6 + oz, dy * 2.1 + ox, dz * 2.6 + oy, 3) - 0.52;
        const strata = Math.sin(dy * 9.5 + macro * 2.6) * strataAmp;
        const micro = fbm3(dx * 6.5 + oy, dy * 6.5 + oz, dz * 6.5 + ox, 2) * 0.025;
        const r = radius * (0.94 + macro * 0.14 + ridge * ridgeAmp + strata + micro);
        idx = newPos.length / 3;
        newPos.push(dx * r, dy * r, dz * r);
        newUv.push(srcUv ? srcUv.getX(i) : 0.5, srcUv ? srcUv.getY(i) : 0.5);
        vertMap.set(key, idx);
      }
      indices.push(idx);
    }
    rawGeo.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(newPos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(newUv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- Sculpted Botanical Curved Flower Petal Geometry ----------
  function createSculptedPetalGeo(len = 0.08, wid = 0.042, cup = 0.012, arch = 0.016, segU = 10, segV = 6) {
    const geo = new Orig.PlaneGeometry(wid, len, segV, segU);
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const v = clamp(y / Math.max(1e-4, len), 0, 1);
      const u = x / Math.max(1e-4, wid * 0.5); // -1..1
      // Organic obovate tapered petal silhouette
      const widthEnv = Math.sin(Math.pow(v, 0.62) * Math.PI) * (0.86 + 0.18 * Math.sin(v * Math.PI * 2));
      const xOut = x * widthEnv;
      const crease = (1 - Math.abs(u)) * cup * -0.22 * Math.sin(v * Math.PI);
      const cupZ = u * u * cup * Math.sin(v * Math.PI);
      const archZ = -Math.pow(v, 1.85) * arch;
      const ruffle = Math.sin(u * Math.PI * 2.5) * 0.002 * v * v;
      pos.setXYZ(i, xOut, y * (1 - 0.08 * v * v), cupZ + crease + archZ + ruffle);
    }
    geo.computeVertexNormals();
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- Shared Transparent High-Poly Geometry Upgrader ----------
  let rockSeedCounter = 101;
  function sc(val, mult, minV, maxV) {
    const target = Math.round(val * mult * preset().segScale);
    return clamp(target, minV, maxV);
  }

  function installGeometryUpgrader() {
    if (THREE.__HP_INSTALLED__) return;
    THREE.__HP_INSTALLED__ = true;

    THREE.SphereGeometry = function SphereGeometry(r = 1, ws = 32, hs = 16, ps, pl, ts, tl) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.SphereGeometry(r, ws, hs, ps, pl, ts, tl);
      }
      // Keep tiny decorative spheres crisp without wasteful over-tessellation
      const isHugeSky = r > 40;
      const maxW = isHugeSky ? 64 : (r < 0.03 ? 28 : 48);
      const maxH = isHugeSky ? 40 : (r < 0.03 ? 20 : 34);
      const minW = r < 0.03 ? 18 : 28;
      const minH = r < 0.03 ? 14 : 20;
      const nws = sc(ws, 2.2, minW, maxW);
      const nhs = sc(hs, 2.1, minH, maxH);
      return new Orig.SphereGeometry(r, nws, nhs, ps, pl, ts, tl);
    };
    THREE.SphereGeometry.prototype = Orig.SphereGeometry.prototype;

    THREE.CylinderGeometry = function CylinderGeometry(rt = 1, rb = 1, h = 1, rs = 32, hs = 1, open = false, ts = 0, tl = Math.PI * 2) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.CylinderGeometry(rt, rb, h, rs, hs, open, ts, tl);
      }
      const maxR = Math.max(Math.abs(rt), Math.abs(rb));
      // Ultra-thin stalks/wires/blades that might be heavily instanced or merged
      if (maxR < 0.014 && rs <= 6) {
        return new Orig.CylinderGeometry(rt, rb, h, sc(rs, 1.8, 8, 12), Math.max(hs, 2), open, ts, tl);
      }
      const fullCircle = Math.abs(tl - Math.PI * 2) < 1e-3;
      const nrs = sc(rs, 2.4, maxR < 0.04 ? 20 : 32, 56);
      const nhs = clamp(Math.max(hs, h > 0.3 ? 3 : 2), 1, 10);
      if (!open && fullCircle && rt > 0.016 && rb > 0.016 && h > 0.025 && preset().bevelSegs >= 2) {
        return createFilletedCylinder(rt, rb, h, nrs, nhs);
      }
      return new Orig.CylinderGeometry(rt, rb, h, nrs, nhs, open, ts, tl);
    };
    THREE.CylinderGeometry.prototype = Orig.CylinderGeometry.prototype;

    THREE.ConeGeometry = function ConeGeometry(r = 1, h = 1, rs = 32, hs = 1, open = false, ts = 0, tl = Math.PI * 2) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.ConeGeometry(r, h, rs, hs, open, ts, tl);
      }
      if (r < 0.015 && rs <= 4) {
        return new Orig.ConeGeometry(r, h, 8, Math.max(hs, 3), open, ts, tl);
      }
      const nrs = sc(rs, 2.4, r < 0.04 ? 20 : 32, 56);
      const nhs = clamp(Math.max(hs, h > 0.25 ? 4 : 2), 2, 10);
      return new Orig.ConeGeometry(r, h, nrs, nhs, open, ts, tl);
    };
    THREE.ConeGeometry.prototype = Orig.ConeGeometry.prototype;

    THREE.TorusGeometry = function TorusGeometry(r = 1, tube = 0.4, rs = 12, ts = 48, arc = Math.PI * 2) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.TorusGeometry(r, tube, rs, ts, arc);
      }
      const nrs = sc(rs, 2.2, 16, 28);
      const nts = sc(ts, 2.1, 36, 72);
      return new Orig.TorusGeometry(r, tube, nrs, nts, arc);
    };
    THREE.TorusGeometry.prototype = Orig.TorusGeometry.prototype;

    THREE.TubeGeometry = function TubeGeometry(path, ts = 64, r = 1, rs = 8, closed = false) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.TubeGeometry(path, ts, r, rs, closed);
      }
      const nts = sc(ts, 2.2, 20, 72);
      const nrs = sc(rs, 2.2, r < 0.012 ? 10 : 16, 28);
      return new Orig.TubeGeometry(path, nts, r, nrs, closed);
    };
    THREE.TubeGeometry.prototype = Orig.TubeGeometry.prototype;

    THREE.CapsuleGeometry = function CapsuleGeometry(r = 1, len = 1, cs = 4, rs = 8, hs = 1) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.CapsuleGeometry(r, len, cs, rs, hs);
      }
      return new Orig.CapsuleGeometry(r, len, sc(cs, 2.5, 10, 18), sc(rs, 2.5, 24, 44), clamp(Math.max(hs, 4), 2, 12));
    };
    THREE.CapsuleGeometry.prototype = Orig.CapsuleGeometry.prototype;

    THREE.LatheGeometry = function LatheGeometry(points, segs = 12, phiStart = 0, phiLength = Math.PI * 2) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.LatheGeometry(points, segs, phiStart, phiLength);
      }
      const nSegs = sc(segs, 2.2, 32, 60);
      const sub = points && points.length <= 12 ? 4 : (points && points.length <= 24 ? 2 : 1);
      if (sub > 1) {
        return createSmoothLathe(points, nSegs, sub, phiStart, phiLength);
      }
      return new Orig.LatheGeometry(points, nSegs, phiStart, phiLength);
    };
    THREE.LatheGeometry.prototype = Orig.LatheGeometry.prototype;

    THREE.DodecahedronGeometry = function DodecahedronGeometry(r = 1, detail = 0) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.DodecahedronGeometry(r, detail);
      }
      // Small repeated pebbles/florets vs hero rocks/boulders
      if (r < 0.055) {
        return createDisplacedRock(r, 2, rockSeedCounter++, 0.04, 0.09);
      }
      if (detail <= 1 && r >= 0.055) {
        const d = r >= 0.35 ? preset().rockDetail : Math.min(3, preset().rockDetail);
        return createDisplacedRock(r, d, rockSeedCounter++, 0.055, 0.11);
      }
      return new Orig.DodecahedronGeometry(r, Math.min(4, Math.max(detail + 2, 3)));
    };
    THREE.DodecahedronGeometry.prototype = Orig.DodecahedronGeometry.prototype;

    THREE.IcosahedronGeometry = function IcosahedronGeometry(r = 1, detail = 0) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.IcosahedronGeometry(r, detail);
      }
      if (detail <= 1 && r >= 0.06) {
        const d = r >= 0.35 ? preset().rockDetail : 3;
        return createDisplacedRock(r, d, rockSeedCounter++, 0.045, 0.095);
      }
      return new Orig.IcosahedronGeometry(r, Math.min(4, detail + 1));
    };
    THREE.IcosahedronGeometry.prototype = Orig.IcosahedronGeometry.prototype;

    THREE.CircleGeometry = function CircleGeometry(r = 1, segs = 32, ts, tl) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.CircleGeometry(r, segs, ts, tl);
      }
      return new Orig.CircleGeometry(r, sc(segs, 2.0, 32, 64), ts, tl);
    };
    THREE.CircleGeometry.prototype = Orig.CircleGeometry.prototype;

    THREE.RingGeometry = function RingGeometry(ir = 0.5, or = 1, ts = 32, ps = 1, ths, thl) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.RingGeometry(ir, or, ts, ps, ths, thl);
      }
      return new Orig.RingGeometry(ir, or, sc(ts, 2.0, 32, 64), Math.max(ps, 3), ths, thl);
    };
    THREE.RingGeometry.prototype = Orig.RingGeometry.prototype;

    THREE.ExtrudeGeometry = function ExtrudeGeometry(shapes, options = {}) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.ExtrudeGeometry(shapes, options);
      }
      const next = Object.assign({}, options);
      next.curveSegments = sc(next.curveSegments ?? 12, 2.0, 24, 44);
      const depth = typeof next.depth === "number" ? next.depth : 1;
      next.steps = Math.max(next.steps ?? 1, depth > 0.5 ? 6 : 2);
      if (next.bevelEnabled) {
        next.bevelSegments = Math.max(next.bevelSegments ?? 3, preset().bevelSegs + 2);
      } else if (!next.extrudePath && depth >= 0.04 && next.hpNoBevel !== true) {
        const bev = clamp(depth * 0.014, 0.002, 0.012);
        next.bevelEnabled = true;
        next.bevelThickness = bev;
        next.bevelSize = bev * 0.8;
        next.bevelSegments = Math.max(2, preset().bevelSegs);
      }
      return new Orig.ExtrudeGeometry(shapes, next);
    };
    THREE.ExtrudeGeometry.prototype = Orig.ExtrudeGeometry.prototype;

    THREE.BoxGeometry = function BoxGeometry(w = 1, h = 1, d = 1, sx = 1, sy = 1, sz = 1) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.BoxGeometry(w, h, d, sx, sy, sz);
      }
      // Keep tiny/paper-thin leaf/grass blade strips lightweight (they may be merged/instanced thousands of times)
      const minDim = Math.min(Math.abs(w), Math.abs(h), Math.abs(d));
      const maxDim = Math.max(Math.abs(w), Math.abs(h), Math.abs(d));
      if (minDim < 0.009 || (sx > 1 || sy > 1 || sz > 1)) {
        return new Orig.BoxGeometry(w, h, d, sx, sy, sz);
      }
      const bs = maxDim > 0.35 ? preset().bevelSegs : Math.max(1, preset().bevelSegs - 1);
      const midX = Math.abs(w) > 0.8 ? 3 : (Math.abs(w) > 0.25 ? 2 : 1);
      const midY = Math.abs(h) > 0.8 ? 3 : (Math.abs(h) > 0.25 ? 2 : 1);
      const midZ = Math.abs(d) > 0.8 ? 3 : (Math.abs(d) > 0.25 ? 2 : 1);
      return createBeveledBox(w, h, d, undefined, bs, midX, midY, midZ);
    };
    THREE.BoxGeometry.prototype = Orig.BoxGeometry.prototype;

    THREE.PlaneGeometry = function PlaneGeometry(w = 1, h = 1, ws = 1, hs = 1) {
      if (!CONFIG.enabled || CONFIG.rawDepth > 0) {
        return new Orig.PlaneGeometry(w, h, ws, hs);
      }
      // Don't explode caller loops that rewrite vertex indices assuming exact ws/hs when ws >= 20
      return new Orig.PlaneGeometry(w, h, ws, hs);
    };
    THREE.PlaneGeometry.prototype = Orig.PlaneGeometry.prototype;
  }

  // ---------- Procedural Tileable PBR Micro-Normal & Roughness Maps ----------
  const microCache = new Map();
  const derivedCache = new WeakMap();

  function hasRealCanvas2D() {
    try {
      const c = document.createElement("canvas");
      c.width = 4; c.height = 4;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 4, 4);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return d && d[0] > 200;
    } catch (_) {
      return false;
    }
  }
  const REAL_CANVAS = hasRealCanvas2D();

  function heightDataToNormalTexture(heights, w, h, strength = 2.2, repeatX = 1, repeatY = 1) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    const out = img.data;
    for (let y = 0; y < h; y++) {
      const ym = ((y - 1 + h) % h) * w;
      const y0 = y * w;
      const yp = ((y + 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1 + w) % w;
        const xp = (x + 1) % w;
        const tl = heights[ym + xm], tc = heights[ym + x], tr = heights[ym + xp];
        const ml = heights[y0 + xm],                       mr = heights[y0 + xp];
        const bl = heights[yp + xm], bc = heights[yp + x], br = heights[yp + xp];
        const dx = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * strength;
        const dy = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * strength;
        const dz = 1.0;
        const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const o = (y0 + x) * 4;
        out[o]     = clamp(Math.round((-dx * inv * 0.5 + 0.5) * 255), 0, 255);
        out[o + 1] = clamp(Math.round((-dy * inv * 0.5 + 0.5) * 255), 0, 255);
        out[o + 2] = clamp(Math.round((dz * inv * 0.5 + 0.5) * 255), 0, 255);
        out[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  function heightDataToRoughnessTexture(heights, w, h, base = 0.72, spread = 0.24, repeatX = 1, repeatY = 1) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    const out = img.data;
    for (let i = 0; i < w * h; i++) {
      // Crevices (low height) are slightly rougher than raised ridges
      const rVal = clamp(base + (0.5 - heights[i]) * spread, 0.06, 0.99);
      const b = Math.round(rVal * 255);
      const o = i * 4;
      out[o] = b; out[o + 1] = b; out[o + 2] = b; out[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  function getMicroPBR(kind, repeatX = 4, repeatY = 4) {
    const key = `${kind}_${repeatX}_${repeatY}`;
    if (microCache.has(key)) return microCache.get(key);
    const size = REAL_CANVAS ? 256 : 16;
    const h = new Float32Array(size * size);
    const tau = Math.PI * 2;
    const sampleTile = (u, v, fx, fy, seed) => {
      const a = Math.sin(u * fx * tau + seed) * Math.cos(v * fy * tau - seed * 0.7);
      const b = Math.cos((u * fx * 0.5 + v * fy) * tau + seed * 1.9);
      return 0.5 + 0.28 * a + 0.22 * b;
    };

    let strength = 1.6, roughBase = 0.78, roughSpread = 0.22;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const n1 = hash3(x, y, 13);
        let val = 0.5;
        if (kind === "fur") {
          const strand = Math.sin(u * 48 * tau + Math.sin(v * 6 * tau) * 1.8) * 0.28 +
                         Math.sin(u * 96 * tau + v * 12 * tau) * 0.14;
          const clumping = sampleTile(u, v, 10, 4, 1.3) * 0.35;
          val = 0.35 + clumping + strand + (n1 - 0.5) * 0.14;
          strength = 2.0; roughBase = 0.80; roughSpread = 0.22;
        } else if (kind === "wool") {
          const curl = Math.sin(u * 14 * tau + Math.cos(v * 14 * tau) * 2.2) *
                       Math.cos(v * 14 * tau - Math.sin(u * 14 * tau) * 2.2);
          const fine = sampleTile(u, v, 28, 28, 3.7);
          val = 0.5 + curl * 0.34 + (fine - 0.5) * 0.24 + (n1 - 0.5) * 0.12;
          strength = 3.0; roughBase = 0.93; roughSpread = 0.14;
        } else if (kind === "feather") {
          const barb = Math.sin((v * 54 + Math.abs(u - 0.5) * 32) * tau) * 0.32;
          const shaft = Math.exp(-Math.pow((u - 0.5) * 22, 2)) * 0.45;
          val = 0.48 + barb + shaft + (n1 - 0.5) * 0.08;
          strength = 2.1; roughBase = 0.62; roughSpread = 0.26;
        } else if (kind === "wood") {
          const grain = Math.sin(u * 26 * tau + Math.sin(v * 3 * tau) * 2.4) * 0.26 +
                        Math.sin(u * 62 * tau + v * 4 * tau) * 0.12;
          val = 0.5 + grain + (n1 - 0.5) * 0.1;
          strength = 1.9; roughBase = 0.82; roughSpread = 0.24;
        } else if (kind === "stone") {
          const c1 = sampleTile(u, v, 8, 8, 2.1);
          const c2 = sampleTile(u, v, 19, 23, 5.4);
          val = c1 * 0.48 + c2 * 0.32 + n1 * 0.20;
          strength = 2.6; roughBase = 0.88; roughSpread = 0.20;
        } else if (kind === "metal") {
          const brush = Math.sin(u * 80 * tau) * 0.08 + sampleTile(u, v, 6, 18, 4.1) * 0.18;
          val = 0.42 + brush + (n1 - 0.5) * 0.09;
          strength = 0.7; roughBase = 0.36; roughSpread = 0.18;
        } else if (kind === "leather") {
          const pebble = Math.sin(u * 28 * tau) * Math.sin(v * 28 * tau) * 0.24 +
                         Math.cos((u + v) * 20 * tau) * 0.14;
          val = 0.5 + pebble + (n1 - 0.5) * 0.18;
          strength = 2.4; roughBase = 0.28; roughSpread = 0.16;
        } else if (kind === "horn") {
          const rings = Math.sin(v * 34 * tau) * 0.32 + Math.sin(u * 40 * tau) * 0.10;
          val = 0.5 + rings + (n1 - 0.5) * 0.08;
          strength = 2.5; roughBase = 0.52; roughSpread = 0.24;
        } else if (kind === "water") {
          const w1 = Math.sin(u * 6 * tau + Math.cos(v * 5 * tau) * 1.6) * 0.3;
          const w2 = Math.cos(v * 9 * tau - Math.sin(u * 8 * tau) * 1.4) * 0.22;
          val = 0.5 + w1 + w2;
          strength = 1.1; roughBase = 0.06; roughSpread = 0.06;
        } else {
          val = sampleTile(u, v, 14, 14, 0.9) * 0.65 + n1 * 0.35;
          strength = 1.4; roughBase = 0.76; roughSpread = 0.2;
        }
        h[y * size + x] = clamp(val, 0, 1);
      }
    }

    const normalMap = heightDataToNormalTexture(h, size, size, strength, repeatX, repeatY);
    const roughnessMap = heightDataToRoughnessTexture(h, size, size, roughBase, roughSpread, repeatX, repeatY);
    const pair = { normalMap, roughnessMap };
    microCache.set(key, pair);
    return pair;
  }

  function derivePBRFromMap(tex, opts = {}) {
    if (!tex || !tex.image) return null;
    if (derivedCache.has(tex)) return derivedCache.get(tex);

    const img = tex.image;
    const iw = img.width || 0, ih = img.height || 0;
    const w = REAL_CANVAS ? Math.min(512, Math.max(64, iw || 256)) : 16;
    const h = REAL_CANVAS ? Math.min(512, Math.max(64, ih || 256)) : 16;
    const heights = new Float32Array(w * h);

    if (REAL_CANVAS && iw > 0 && ih > 0) {
      try {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        for (let i = 0; i < w * h; i++) {
          const o = i * 4;
          heights[i] = (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) / 255;
        }
      } catch (_) {
        derivedCache.set(tex, null);
        return null;
      }
    } else {
      for (let i = 0; i < w * h; i++) heights[i] = 0.5;
    }

    const rx = tex.repeat ? tex.repeat.x : 1;
    const ry = tex.repeat ? tex.repeat.y : 1;
    const normalMap = heightDataToNormalTexture(heights, w, h, opts.strength ?? 2.3, rx, ry);
    const roughnessMap = heightDataToRoughnessTexture(heights, w, h, opts.roughBase ?? 0.86, opts.roughSpread ?? 0.22, rx, ry);
    const res = { normalMap, roughnessMap };
    derivedCache.set(tex, res);
    return res;
  }

  // Upgrade materials, PBR reflection balance & safe vertex AO on any finished asset group
  function enhanceAssetGroup(group, opts = {}) {
    if (!group || group.userData.__hpEnhanced) return group;
    group.userData.__hpEnhanced = true;
    const seenMats = new Set();
    const seenGeos = new Set();
    const geoUseCount = new Map();
    const blockedVColMats = new Set();
    const matHasNoUV = new Set();
    const mirroredMats = new WeakMap();

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const minY = isFinite(box.min.y) ? box.min.y : 0;
    const maxY = isFinite(box.max.y) ? box.max.y : 1;
    const heightSpan = Math.max(0.25, maxY - minY);

    const applyAO = opts.vertexAO !== false;
    const cat = opts.category || "default";

    // Pass 1: count geometry reuse and block vertexColors on any shared material that touches an ineligible mesh
    const meshes = [];
    group.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || !obj.material) return;
      meshes.push(obj);
      const g = obj.geometry;
      geoUseCount.set(g, (geoUseCount.get(g) || 0) + 1);
    });

    for (const obj of meshes) {
      const g = obj.geometry;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const pos = g.attributes.position;
      const meshEligible = applyAO && !obj.isInstancedMesh && pos && g.attributes.normal &&
        !g.attributes.color && !g.userData.hpShared && pos.count <= 40000 && geoUseCount.get(g) === 1;
      const hasUV = !!g.attributes.uv;
      for (const m of mats) {
        if (!m) continue;
        if (!hasUV) matHasNoUV.add(m);
        if (!meshEligible || m.vertexColors || m.transparent || m.alphaTest > 0 ||
            (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.08) ||
            (m.userData && (m.userData.hpNoVCol || m.userData.hpSharedMat))) {
          blockedVColMats.add(m);
        }
      }
    }

    // Pass 2: calibrate PBR materials, protect mirrored scales & bounds, and bake safe vertex AO
    for (const obj of meshes) {
      const g = obj.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingSphere) g.computeBoundingSphere();
      let mats = Array.isArray(obj.material) ? obj.material : [obj.material];

      // Protect FrontSide meshes mirrored via negative scale from inside-out backface culling
      if (!obj.isInstancedMesh && obj.matrixWorld.determinant() < -1e-9) {
        const fixMirror = (m) => {
          if (!m || m.side === THREE.DoubleSide) return m;
          let clone = mirroredMats.get(m);
          if (!clone) {
            clone = m.clone();
            clone.side = THREE.DoubleSide;
            clone.userData = Object.assign({}, m.userData);
            mirroredMats.set(m, clone);
          }
          return clone;
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(fixMirror) : fixMirror(obj.material);
        mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      }

      let canVCol = applyAO && !obj.isInstancedMesh && g.attributes.position && g.attributes.normal &&
        !g.attributes.color && !g.userData.hpShared && g.attributes.position.count <= 40000 && geoUseCount.get(g) === 1;

      for (const m of mats) {
        if (!m) continue;
        if (blockedVColMats.has(m)) canVCol = false;

        // Guard against any pre-existing vertexColors=true material paired with a geometry lacking color attribute
        if (m.vertexColors && !g.attributes.color && g.attributes.position) {
          const ones = new Float32Array(g.attributes.position.count * 3);
          ones.fill(1.0);
          g.setAttribute("color", new THREE.BufferAttribute(ones, 3));
        }

        if (seenMats.has(m)) continue;
        seenMats.add(m);
        m.userData = m.userData || {};

        if (!m.userData.hpMatDone) {
          const baseRough = m.roughness ?? 0.85;
          if (m.isMeshStandardMaterial && !m.normalMap && !m.bumpMap && !matHasNoUV.has(m)) {
            if (m.map && m.alphaTest === 0 && !m.transparent) {
              const pbr = derivePBRFromMap(m.map, {
                strength: cat === "places" ? 2.5 : (cat === "veggies" ? 1.6 : 1.9),
                roughBase: clamp(baseRough, 0.30, 0.97),
                roughSpread: 0.20
              });
              if (pbr) {
                m.normalMap = pbr.normalMap;
                m.normalScale.set(cat === "places" ? 0.65 : 0.48, cat === "places" ? 0.65 : 0.48);
                if (!m.roughnessMap && baseRough > 0.35) {
                  m.roughnessMap = pbr.roughnessMap;
                  m.roughness = 1.0;
                }
                m.userData.hpBaseRough = baseRough;
                m.needsUpdate = true;
              }
            } else if (!m.map && !m.transparent && m.alphaTest === 0) {
              const isMetal = (m.metalness ?? 0) >= 0.35;
              const kind = isMetal ? "metal" : (cat === "places" ? "stone" : (cat === "elements" ? "wood" : "default"));
              const micro = getMicroPBR(kind, 3, 3);
              m.normalMap = micro.normalMap;
              m.normalScale.set(isMetal ? 0.14 : 0.18, isMetal ? 0.14 : 0.18);
              m.needsUpdate = true;
            }
          }
          if (m.map && m.map.isCanvasTexture) {
            m.map.anisotropy = 8;
          }
          m.userData.hpMatDone = true;
        }

        // Balance PBR reflections & clearcoat so opaque surfaces look solid and matte-natural rather than glassy
        if (m.isMeshStandardMaterial && !m.userData.hpPbrCalibrated) {
          const rEff = m.userData.hpBaseRough ?? (m.roughness ?? 0.8);
          const metal = m.metalness ?? 0;
          const cc = m.clearcoat ?? 0;
          if (m.transparent) {
            if (!m.userData.hpKeepEnv) {
              m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, 0.82);
            }
            if ((m.opacity ?? 1.0) < 0.72) {
              m.depthWrite = false;
            }
          } else if (metal >= 0.45) {
            if (!m.userData.hpKeepEnv) {
              m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, 0.88);
            }
            if (cc > 0.25) {
              m.clearcoat = cc * 0.45;
              m.clearcoatRoughness = Math.max(m.clearcoatRoughness ?? 0.2, 0.26);
            }
          } else {
            const isEyeOrWet = rEff <= 0.20 && cc >= 0.85;
            if (!m.userData.hpKeepEnv) {
              const cap = isEyeOrWet ? 0.62 : (rEff >= 0.65 ? 0.30 : (rEff >= 0.42 ? 0.38 : 0.48));
              m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, cap);
            }
            if (!isEyeOrWet && cc > 0.20) {
              m.clearcoat = cc * 0.38;
              m.clearcoatRoughness = Math.max(m.clearcoatRoughness ?? 0.22, 0.30);
            }
          }
          m.userData.hpPbrCalibrated = true;
        }
      }

      // Gentle ground-contact + directional cavity darkening via vertex colors (strictly safe shared-mat pass)
      if (canVCol && !seenGeos.has(g)) {
        seenGeos.add(g);
        const pos = g.attributes.position;
        const nrm = g.attributes.normal;
        const cols = new Float32Array(pos.count * 3);
        const mw = obj.matrixWorld.elements;
        const nm = new THREE.Matrix3().getNormalMatrix(obj.matrixWorld).elements;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const wy = mw[1] * x + mw[5] * y + mw[9] * z + mw[13];
          const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
          const wny = clamp(nm[1] * nx + nm[4] * ny + nm[7] * nz, -1, 1);
          const hFrac = clamp((wy - minY) / (heightSpan * 0.28), 0, 1);
          const groundShade = 0.80 + 0.20 * smoothstep(hFrac);
          const underShade = 0.86 + 0.14 * (wny * 0.5 + 0.5);
          const ao = groundShade * underShade;
          cols[i * 3] = ao;
          cols[i * 3 + 1] = ao;
          cols[i * 3 + 2] = ao;
        }
        g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
        for (const m of mats) {
          if (m && !m.vertexColors) {
            m.vertexColors = true;
            m.needsUpdate = true;
          }
        }
      }
    }

    return group;
  }

  // Compute live triangle / vertex / mesh stats for HUD
  function measureGroupStats(root) {
    let tris = 0, verts = 0, meshes = 0;
    if (!root) return { tris: 0, verts: 0, meshes: 0 };
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible || !obj.geometry) return;
      const g = obj.geometry;
      const pos = g.attributes.position;
      if (!pos) return;
      const mult = obj.isInstancedMesh ? obj.count : 1;
      const tc = g.index ? g.index.count / 3 : pos.count / 3;
      tris += tc * mult;
      verts += pos.count * mult;
      meshes++;
    });
    return { tris: Math.round(tris), verts: Math.round(verts), meshes };
  }

  installGeometryUpgrader();

  window.HP = {
    CONFIG,
    TIER_PRESETS,
    preset,
    raw,
    withContext,
    Orig,
    hash3,
    smoothstep,
    lerp,
    clamp,
    noise3,
    fbm3,
    ridged3,
    smin,
    smax,
    sdSphere,
    sdEllipsoid,
    sdEllipsoidRotX,
    sdCapsule,
    sdRoundCone,
    sdTaperedLimbSeg,
    buildSDFMesh,
    createBeveledBox,
    createFilletedCylinder,
    createSmoothLathe,
    createDisplacedRock,
    createSculptedPetalGeo,
    getMicroPBR,
    derivePBRFromMap,
    enhanceAssetGroup,
    measureGroupStats,
    REAL_CANVAS
  };
})();

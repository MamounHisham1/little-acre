(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const GROUND_Y = (H && typeof H.GROUND_Y === "number") ? H.GROUND_Y : 0.155;

  const {
    smin,
    smax,
    sdSphere,
    sdEllipsoid,
    sdCapsule,
    sdRoundCone,
    clamp,
    lerp,
    smoothstep,
    fbm3,
    hash3
  } = HP;

  // Fast Math.sqrt-only SDF primitives (mathematically equivalent to HP.*, avoiding slow variadic Math.hypot)
  function fSmin(a, b, k) {
    const diff = a - b;
    const h = k - (diff < 0 ? -diff : diff);
    if (h <= 0) return a < b ? a : b;
    const r = h / k;
    return (a < b ? a : b) - r * h * 0.25;
  }
  function fSmax(a, b, k) {
    const diff = b - a;
    const h = k - (diff < 0 ? -diff : diff);
    if (h <= 0) return a > b ? a : b;
    const r = h / k;
    return (a > b ? a : b) + r * h * 0.25;
  }
  function fSphere(px, py, pz, cx, cy, cz, r) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }
  function fEll(px, py, pz, cx, cy, cz, irx, iry, irz, minR) {
    const x0 = (px - cx) * irx, y0 = (py - cy) * iry, z0 = (pz - cz) * irz;
    const k0 = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
    if (k0 < 1e-7) return -minR;
    const x1 = x0 * irx, y1 = y0 * iry, z1 = z0 * irz;
    return k0 * (k0 - 1.0) / Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
  }
  function fCap(px, py, pz, ax, ay, az, bax, bay, baz, invL2, r) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    let h = (pax * bax + pay * bay + paz * baz) * invL2;
    if (h < 0) h = 0; else if (h > 1) h = 1;
    const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }
  function fRCone(px, py, pz, ax, ay, az, bax, bay, baz, l2, il2, rr, a2, r1, r2) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const y = pax * bax + pay * bay + paz * baz;
    const z = y - l2;
    const cx = pax * l2 - bax * y;
    const cy = pay * l2 - bay * y;
    const cz = paz * l2 - baz * y;
    const x2 = cx * cx + cy * cy + cz * cz;
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = (rr < 0 ? -1 : 1) * rr * rr * x2;
    if ((z < 0 ? -1 : 1) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if ((y < 0 ? -1 : 1) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  }
  function prepEll(rx, ry, rz) {
    return [1 / rx, 1 / ry, 1 / rz, Math.min(rx, ry, rz)];
  }
  function prepCap(ax, ay, az, bx, by, bz) {
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    return [bax, bay, baz, 1 / Math.max(1e-10, bax * bax + bay * bay + baz * baz)];
  }
  function prepRCone(ax, ay, az, bx, by, bz, r1, r2) {
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = Math.max(1e-10, bax * bax + bay * bay + baz * baz);
    const rr = r1 - r2;
    const a2 = Math.max(1e-10, l2 - rr * rr);
    return [bax, bay, baz, l2, 1 / l2, rr, a2];
  }

  const segScale = () => (HP && HP.preset ? HP.preset().segScale : 1.0);
  const rawGeo = (fn) => (HP && HP.raw ? HP.raw(fn) : fn());
  const makeBox = (w, h, d, sx = 1, sy = 1, sz = 1) => rawGeo(() => new HP.Orig.BoxGeometry(w, h, d, sx, sy, sz));
  const makeSphere = (r, ws = 20, hs = 14) => rawGeo(() => new HP.Orig.SphereGeometry(r, ws, hs));
  const makeCyl = (rt, rb, h, rs = 20, hs = 1, open = false) =>
    rawGeo(() => new HP.Orig.CylinderGeometry(rt, rb, h, rs, hs, open));
  const makeCone = (r, h, rs = 16, hs = 1) => rawGeo(() => new HP.Orig.ConeGeometry(r, h, rs, hs));
  const makeTorus = (r, t, rs = 12, ts = 28, arc = Math.PI * 2) =>
    rawGeo(() => new HP.Orig.TorusGeometry(r, t, rs, ts, arc));
  const makeTube = (pts, tSegs = 24, r = 0.01, rSegs = 10, closed = false) => {
    const vecs = pts.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
    return rawGeo(() => new HP.Orig.TubeGeometry(new THREE.CatmullRomCurve3(vecs, closed), tSegs, r, rSegs, closed));
  };

  function setGeoIndex(geo, indices, vertCount) {
    const arr = (indices.length > 65535 || vertCount > 65535)
      ? new Uint32Array(indices)
      : new Uint16Array(indices);
    geo.setIndex(new THREE.BufferAttribute(arr, 1));
  }

  function ensureOutwardWinding(geo) {
    const pos = geo.attributes.position.array;
    const idx = geo.index ? geo.index.array : null;
    if (!idx) return geo;
    let vol6 = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
      const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (vol6 < 0) {
      for (let i = 0; i < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
      geo.index.needsUpdate = true;
    }
    geo.computeVertexNormals();
    return geo;
  }

  function addMesh(parent, geo, mat, opts = {}) {
    const m = new THREE.Mesh(geo, mat);
    if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts.scale) {
      m.scale.set(
        Math.abs(opts.scale[0]),
        Math.abs(opts.scale[1]),
        Math.abs(opts.scale[2])
      );
    }
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    parent.add(m);
    return m;
  }

  // Strictly ascending bottom-to-top LatheGeometry guard
  function buildAscendingLathe(pairs, radialSegs = 32) {
    const rSegs = Math.max(14, Math.round(radialSegs * 0.80 * segScale()));
    const pts = [];
    let lastY = -Infinity;
    for (let i = 0; i < pairs.length; i++) {
      const r = Math.max(0.0005, pairs[i][0]);
      const y = i === 0 ? pairs[i][1] : Math.max(lastY, pairs[i][1]);
      lastY = y;
      pts.push(new THREE.Vector2(r, y));
    }
    if (pts.length >= 2 && pts[pts.length - 1].y <= pts[0].y) {
      pts[pts.length - 1].y = pts[0].y + 0.0004;
    }
    const geo = rawGeo(() => new HP.Orig.LatheGeometry(pts, rSegs));
    geo.computeVertexNormals();
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // Smooth UV-mapped anatomical garment loft (ascending rings bottom-to-top, optional domed caps)
  function buildGarmentLoft(rings, radialSegs = 44, opts = {}) {
    const rSegs = Math.max(14, Math.round(radialSegs * 0.62 * segScale()));
    const stride = rSegs + 1;
    const capBottom = opts.capBottom !== false;
    const capTop = opts.capTop !== false;
    const uvU = opts.uvU ?? 2.0;
    const uvV = opts.uvV ?? 2.0;
    const positions = [];
    const uvs = [];
    const indices = [];
    const yMin = rings[0].y;
    const ySpan = Math.max(0.001, rings[rings.length - 1].y - yMin);

    const evalRingPt = (ring, theta, scaleR = 1, yOff = 0) => {
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      let rx = ring.rx;
      let rz = ring.rz;
      let dy = 0;
      let dx = 0;
      let dz = 0;
      if (ring.mod) {
        const out = ring.mod(theta, ct, -st);
        if (typeof out === "number") {
          rx *= out;
          rz *= out;
        } else if (out) {
          rx *= out.sr ?? 1;
          rz *= out.sr ?? 1;
          dx += out.dx ?? 0;
          dy += out.dy ?? 0;
          dz += out.dz ?? 0;
        }
      }
      return [
        (ring.cx ?? 0) + (rx * ct + dx) * scaleR,
        ring.y + dy * scaleR + yOff,
        (ring.cz ?? 0) + (-rz * st + dz) * scaleR
      ];
    };

    const pushRing = (ring, scaleR, yOff, vFrac) => {
      for (let j = 0; j <= rSegs; j++) {
        const uFrac = j / rSegs;
        const theta = uFrac * Math.PI * 2;
        const p = evalRingPt(ring, theta, scaleR, yOff);
        positions.push(p[0], p[1], p[2]);
        uvs.push(uFrac * uvU, vFrac * uvV);
      }
    };

    let rowCount = 0;
    if (capBottom) {
      const r0 = rings[0];
      const drop = opts.bottomDrop ?? Math.min(r0.rx, r0.rz) * 0.24;
      pushRing(r0, 0.004, -drop, 0);
      pushRing(r0, 0.62, -drop * 0.58, 0.02);
      rowCount += 2;
    }

    for (let i = 0; i < rings.length; i++) {
      const vFrac = (rings[i].y - yMin) / ySpan;
      pushRing(rings[i], 1.0, 0, vFrac);
      rowCount++;
    }

    if (capTop) {
      const rt = rings[rings.length - 1];
      const rise = opts.topRise ?? Math.min(rt.rx, rt.rz) * 0.22;
      pushRing(rt, 0.64, rise * 0.56, 0.98);
      pushRing(rt, 0.004, rise, 1.0);
      rowCount += 2;
    }

    for (let i = 0; i < rowCount - 1; i++) {
      const a0 = i * stride;
      const b0 = (i + 1) * stride;
      for (let j = 0; j < rSegs; j++) {
        const i0 = a0 + j;
        const i1 = a0 + j + 1;
        const i2 = b0 + j + 1;
        const i3 = b0 + j;
        indices.push(i0, i1, i2, i0, i2, i3);
      }
    }

    const geo = new THREE.BufferGeometry();
    const vCount = positions.length / 3;
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
    setGeoIndex(geo, indices, vCount);
    if (capBottom && capTop) {
      ensureOutwardWinding(geo);
    } else {
      geo.computeVertexNormals();
    }
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // Watertight thick double-walled parametric shell (FrontSide outward-wound for hats, cloaks, aprons, bandanas, chaps)
  function buildThickShell(uSegsIn, vSegsIn, posFn, thickFn, opts = {}) {
    const uSegs = Math.max(10, Math.round(uSegsIn * 0.65 * segScale()));
    const vSegs = Math.max(8, Math.round(vSegsIn * 0.65 * segScale()));
    const wrapU = !!opts.wrapU;
    const uvU = opts.uvU ?? 2.0;
    const uvV = opts.uvV ?? 2.0;
    const cols = uSegs + 1;
    const rows = vSegs + 1;
    const gridN = cols * rows;

    const base = new Float32Array(gridN * 3);
    const nrm = new Float32Array(gridN * 3);
    const outPos = new Float32Array(gridN * 3);
    const inPos = new Float32Array(gridN * 3);
    const uvArr = new Float32Array(gridN * 2);
    const tmp = [0, 0, 0];

    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs;
      for (let iu = 0; iu <= uSegs; iu++) {
        const u = (wrapU && iu === uSegs) ? 0 : iu / uSegs;
        posFn(u, v, tmp);
        const k = (iv * cols + iu) * 3;
        base[k] = tmp[0];
        base[k + 1] = tmp[1];
        base[k + 2] = tmp[2];
        const uk = (iv * cols + iu) * 2;
        uvArr[uk] = (iu / uSegs) * uvU;
        uvArr[uk + 1] = v * uvV;
      }
    }

    for (let iv = 0; iv <= vSegs; iv++) {
      const ivm = Math.max(0, iv - 1);
      const ivp = Math.min(vSegs, iv + 1);
      for (let iu = 0; iu <= uSegs; iu++) {
        const ium = wrapU ? (iu - 1 + uSegs) % uSegs : Math.max(0, iu - 1);
        const iup = wrapU ? (iu + 1) % uSegs : Math.min(uSegs, iu + 1);
        const ku0 = (iv * cols + ium) * 3;
        const ku1 = (iv * cols + iup) * 3;
        const kv0 = (ivm * cols + iu) * 3;
        const kv1 = (ivp * cols + iu) * 3;
        const tux = base[ku1] - base[ku0];
        const tuy = base[ku1 + 1] - base[ku0 + 1];
        const tuz = base[ku1 + 2] - base[ku0 + 2];
        const tvx = base[kv1] - base[kv0];
        const tvy = base[kv1 + 1] - base[kv0 + 1];
        const tvz = base[kv1 + 2] - base[kv0 + 2];
        let nx = tuy * tvz - tuz * tvy;
        let ny = tuz * tvx - tux * tvz;
        let nz = tux * tvy - tuy * tvx;
        let len = Math.hypot(nx, ny, nz);
        if (len < 1e-8) {
          nx = 0; ny = 1; nz = 0; len = 1;
        }
        nx /= len; ny /= len; nz /= len;
        const k = (iv * cols + iu) * 3;
        nrm[k] = nx; nrm[k + 1] = ny; nrm[k + 2] = nz;
        const th = typeof thickFn === "function" ? thickFn(iu / uSegs, iv / vSegs) : thickFn;
        const half = th * 0.5;
        outPos[k] = base[k] + nx * half;
        outPos[k + 1] = base[k + 1] + ny * half;
        outPos[k + 2] = base[k + 2] + nz * half;
        inPos[k] = base[k] - nx * half;
        inPos[k + 1] = base[k + 1] - ny * half;
        inPos[k + 2] = base[k + 2] - nz * half;
      }
    }

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < gridN; i++) {
      positions.push(outPos[i * 3], outPos[i * 3 + 1], outPos[i * 3 + 2]);
      uvs.push(uvArr[i * 2], uvArr[i * 2 + 1]);
    }
    const inOff = gridN;
    for (let i = 0; i < gridN; i++) {
      positions.push(inPos[i * 3], inPos[i * 3 + 1], inPos[i * 3 + 2]);
      uvs.push(uvArr[i * 2], uvArr[i * 2 + 1]);
    }

    // Outer face
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = iv * cols + iu;
        const b = a + 1;
        const c = a + cols + 1;
        const d = a + cols;
        indices.push(a, b, c, a, c, d);
      }
    }
    // Inner face (reversed winding)
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = inOff + iv * cols + iu;
        const b = a + 1;
        const c = a + cols + 1;
        const d = a + cols;
        indices.push(a, c, b, a, d, c);
      }
    }

    const stitchEdge = (list) => {
      const start = positions.length / 3;
      for (let i = 0; i < list.length; i++) {
        const idx = list[i];
        positions.push(outPos[idx * 3], outPos[idx * 3 + 1], outPos[idx * 3 + 2]);
        uvs.push(uvArr[idx * 2], uvArr[idx * 2 + 1]);
        positions.push(inPos[idx * 3], inPos[idx * 3 + 1], inPos[idx * 3 + 2]);
        uvs.push(uvArr[idx * 2], uvArr[idx * 2 + 1]);
      }
      for (let i = 0; i < list.length - 1; i++) {
        const o0 = start + i * 2;
        const i0 = o0 + 1;
        const o1 = o0 + 2;
        const i1 = o0 + 3;
        indices.push(o0, i0, i1, o0, i1, o1);
      }
    };

    const eBot = [];
    for (let iu = 0; iu <= uSegs; iu++) eBot.push(iu);
    stitchEdge(eBot);

    const eTop = [];
    for (let iu = uSegs; iu >= 0; iu--) eTop.push(vSegs * cols + iu);
    stitchEdge(eTop);

    if (!wrapU) {
      const eLeft = [];
      for (let iv = vSegs; iv >= 0; iv--) eLeft.push(iv * cols);
      stitchEdge(eLeft);

      const eRight = [];
      for (let iv = 0; iv <= vSegs; iv++) eRight.push(iv * cols + uSegs);
      stitchEdge(eRight);
    }

    const geo = new THREE.BufferGeometry();
    const vCount = positions.length / 3;
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
    setGeoIndex(geo, indices, vCount);
    ensureOutwardWinding(geo);
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // ---------- Cached Procedural 256x256 PBR Textures (Standard Canvas 2D Paths Only) ----------
  const texCache = new Map();
  function cachedTex(key, w, h, drawFn, repX = 1, repY = 1) {
    const fullKey = `${key}_${repX}_${repY}`;
    if (texCache.has(fullKey)) return texCache.get(fullKey);
    const tex = H.makePaintedTexture(w, h, drawFn);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
    tex.anisotropy = 8;
    texCache.set(fullKey, tex);
    return tex;
  }

  function makePlaidFlannelTex(repX = 3, repY = 3) {
    return cachedTex("plaid_red_charcoal", 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(7101);
      ctx.fillStyle = "#9c2620";
      ctx.fillRect(0, 0, w, h);

      // Broad horizontal & vertical charcoal-black lumberjack plaid bands
      const bands = [0, 128];
      ctx.fillStyle = "rgba(26, 27, 32, 0.56)";
      for (const b of bands) {
        ctx.fillRect(b, 0, 56, h);
        ctx.fillRect(0, b, w, 56);
      }
      // Deepened overlap squares
      ctx.fillStyle = "rgba(18, 18, 22, 0.52)";
      for (const bx of bands) {
        for (const by of bands) {
          ctx.fillRect(bx, by, 56, 56);
        }
      }
      // Mid muted burgundy-charcoal secondary stripes
      ctx.fillStyle = "rgba(42, 20, 22, 0.42)";
      for (const s of [72, 102, 200, 230]) {
        ctx.fillRect(s, 0, 10, h);
        ctx.fillRect(0, s, w, 10);
      }
      // Crisp warm ivory-ochre double pin-stripes
      ctx.fillStyle = "rgba(228, 206, 174, 0.45)";
      for (const p of [26, 91, 154, 219]) {
        ctx.fillRect(p, 0, 2.5, h);
        ctx.fillRect(0, p, w, 2.5);
      }
      // Diagonal flannel twill weave lines
      ctx.strokeStyle = "rgba(255, 240, 228, 0.075)";
      ctx.lineWidth = 1;
      for (let i = -h; i < w + h; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(10, 8, 8, 0.08)";
      for (let i = -h; i < w + h; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i + 2, 0);
        ctx.lineTo(i + 2 + h, h);
        ctx.stroke();
      }
      // Soft brushed cotton nap specks
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = rng() < 0.5 ? "rgba(255,238,225,0.055)" : "rgba(12,10,12,0.06)";
        ctx.fillRect(rng() * w, rng() * h, 2, 1.2);
      }
    }, repX, repY);
  }

  function makeDenimTex(key, baseHex, weftHex, fadeHex, seed, repX = 3, repY = 3) {
    return cachedTex(`denim_${key}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      // Gentle weathered fading patches
      for (let i = 0; i < 18; i++) {
        const cx = rng() * w, cy = rng() * h, r = 24 + rng() * 48;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        g.addColorStop(0, fadeHex);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      // Subtle horizontal white/blue slub weft
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = rng() < 0.45 ? weftHex : "rgba(12, 20, 36, 0.09)";
        ctx.fillRect(0, y, w, 1.1);
      }
      // Classic diagonal denim twill ribs
      ctx.lineWidth = 1.2;
      for (let i = -h; i < w + h; i += 3.5) {
        ctx.strokeStyle = (Math.abs(Math.round(i)) % 7 === 0)
          ? "rgba(218, 228, 242, 0.14)"
          : "rgba(10, 18, 34, 0.12)";
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - h, h);
        ctx.stroke();
      }
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = rng() < 0.55 ? "rgba(225,232,245,0.06)" : "rgba(8,14,26,0.07)";
        ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 4, 1);
      }
    }, repX, repY);
  }

  function makeStrawWeaveTex(key, baseHex, lightHex, darkHex, seed, repX = 4, repY = 3) {
    return cachedTex(`straw_${key}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      const rowH = 12;
      const cellW = 16;
      for (let row = 0; row < h / rowH + 1; row++) {
        const y = row * rowH;
        const offset = (row % 2) * (cellW * 0.5);
        ctx.fillStyle = darkHex;
        ctx.fillRect(0, y, w, 1.8);
        for (let x = -cellW; x < w + cellW; x += cellW) {
          const sx = x + offset;
          const tone = rng();
          ctx.fillStyle = tone < 0.36 ? lightHex : (tone < 0.78 ? baseHex : darkHex);
          ctx.beginPath();
          ctx.moveTo(sx + 1, y + 2);
          ctx.lineTo(sx + cellW - 2, y + 2);
          ctx.lineTo(sx + cellW - 4, y + rowH - 1);
          ctx.lineTo(sx + 3, y + rowH - 1);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "rgba(88, 60, 22, 0.24)";
          ctx.lineWidth = 0.9;
          ctx.stroke();
          // Fine individual straw fiber lines
          ctx.strokeStyle = "rgba(255, 244, 206, 0.22)";
          ctx.beginPath();
          ctx.moveTo(sx + 2, y + 5);
          ctx.lineTo(sx + cellW - 3, y + 5);
          ctx.moveTo(sx + 3, y + 8);
          ctx.lineTo(sx + cellW - 4, y + 8);
          ctx.stroke();
        }
      }
    }, repX, repY);
  }

  function makeLinenTex(key, baseHex, lightRgba, darkRgba, seed, repX = 3, repY = 3) {
    return cachedTex(`linen_${key}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = rng() < 0.5 ? lightRgba : darkRgba;
        ctx.fillRect(0, y, w, 1.15);
      }
      for (let x = 0; x < w; x += 3) {
        ctx.fillStyle = rng() < 0.5 ? darkRgba : lightRgba;
        ctx.fillRect(x, 0, 1.15, h);
      }
      // Subtle slub yarns
      for (let i = 0; i < 320; i++) {
        ctx.fillStyle = rng() < 0.5 ? lightRgba : darkRgba;
        if (rng() < 0.5) ctx.fillRect(rng() * w, rng() * h, 8 + rng() * 20, 1.3);
        else ctx.fillRect(rng() * w, rng() * h, 1.3, 8 + rng() * 20);
      }
    }, repX, repY);
  }

  function makeStripedShirtTex(repX = 4, repY = 3) {
    return cachedTex("striped_blue_white", 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(7209);
      ctx.fillStyle = "#f1f3f5";
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = "#6c98c2";
        ctx.fillRect(x, 0, 7.5, h);
        ctx.fillStyle = "rgba(56, 94, 134, 0.28)";
        ctx.fillRect(x + 2, 0, 1.4, h);
        ctx.fillRect(x + 5, 0, 1.0, h);
      }
      // Fine oxford cross-weave
      for (let y = 0; y < h; y += 2.5) {
        ctx.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.16)" : "rgba(44,68,94,0.06)";
        ctx.fillRect(0, y, w, 1);
      }
    }, repX, repY);
  }

  function makeWoolCloakTex(key, baseHex, stripeHex, fleckLight, fleckDark, seed, repX = 3, repY = 3, withBorder = false) {
    return cachedTex(`wool_${key}_${withBorder ? 1 : 0}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      // Herringbone highland tweed weave
      const colW = 16;
      for (let x = 0; x < w; x += colW) {
        const dir = ((x / colW) % 2 === 0) ? 1 : -1;
        for (let y = -16; y < h + 16; y += 5) {
          ctx.strokeStyle = dir > 0 ? fleckDark : fleckLight;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + colW, y + dir * 7);
          ctx.stroke();
        }
      }
      // Organic wool heather flecks
      for (let i = 0; i < 2000; i++) {
        ctx.fillStyle = rng() < 0.52 ? fleckDark : fleckLight;
        ctx.fillRect(rng() * w, rng() * h, 1.6 + rng() * 2.4, 1.2 + rng() * 1.4);
      }
      if (withBorder) {
        ctx.fillStyle = stripeHex;
        ctx.fillRect(0, 14, w, 10);
        ctx.fillRect(0, 30, w, 3.5);
        ctx.fillRect(0, 6, w, 3.5);
      }
    }, repX, repY);
  }

  function makePaisleyBandanaTex() {
    return cachedTex("paisley_crimson", 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(7311);
      ctx.fillStyle = "#8f1d1b";
      ctx.fillRect(0, 0, w, h);
      // Border framing bands
      ctx.strokeStyle = "#f2e7d2";
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(19, 19, w - 38, h - 38);

      const drawPaisley = (cx, cy, sc, ang) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.scale(sc, sc);
        ctx.fillStyle = "#efe3cb";
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.bezierCurveTo(13, -15, 16, 4, 4, 15);
        ctx.bezierCurveTo(-5, 22, -16, 17, -14, 7);
        ctx.bezierCurveTo(-12, -2, -5, -1, -4, -8);
        ctx.bezierCurveTo(-3, -14, -6, -18, 0, -18);
        ctx.fill();
        ctx.fillStyle = "#7a1816";
        ctx.beginPath();
        ctx.arc(0, 6, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#efe3cb";
        ctx.beginPath();
        ctx.arc(0, 6, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      const pts = [
        [58, 60, 1.0, 0.4], [128, 56, 0.9, -0.5], [198, 62, 1.0, 2.5],
        [62, 128, 0.95, 1.7], [128, 128, 1.15, 0.2], [194, 130, 0.95, -1.4],
        [58, 196, 1.0, -0.8], [128, 198, 0.9, 2.8], [198, 194, 1.0, 0.9]
      ];
      for (const [x, y, s, a] of pts) drawPaisley(x, y, s, a);
      ctx.fillStyle = "rgba(244, 232, 208, 0.72)";
      for (let i = 0; i < 65; i++) {
        ctx.beginPath();
        ctx.arc(24 + rng() * (w - 48), 24 + rng() * (h - 48), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 1.4, 1.4);
  }

  function makeLeatherTex(key, baseHex, darkHex, seed, opts = {}) {
    const repX = opts.repX ?? 2;
    const repY = opts.repY ?? 2;
    return cachedTex(`leather_${key}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        const cx = rng() * w, cy = rng() * h, r = 18 + rng() * 44;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, "rgba(255, 224, 190, 0.08)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rng() < 0.55 ? darkHex : "rgba(255, 230, 200, 0.06)";
        ctx.beginPath();
        ctx.arc(rng() * w, rng() * h, 0.8 + rng() * 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle scuffs/creases
      ctx.strokeStyle = "rgba(28, 16, 8, 0.14)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 42; i++) {
        const x = rng() * w, y = rng() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + (rng() - 0.5) * 32, y + (rng() - 0.5) * 18, x + (rng() - 0.5) * 52, y + (rng() - 0.5) * 28);
        ctx.stroke();
      }
      if (opts.tooled) {
        ctx.strokeStyle = "rgba(38, 18, 6, 0.46)";
        ctx.lineWidth = 2.2;
        for (let x = 22; x < w; x += 44) {
          for (let y = 32; y < h; y += 64) {
            ctx.beginPath();
            ctx.arc(x, y, 13, 0, Math.PI * 1.6);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x + 6, y + 6, 7, 0.6, Math.PI * 2.1);
            ctx.stroke();
          }
        }
      }
      if (opts.muddyBottom) {
        const mg = ctx.createLinearGradient(0, 0, 0, h * 0.42);
        mg.addColorStop(0.0, "rgba(96, 76, 54, 0.74)");
        mg.addColorStop(0.55, "rgba(110, 88, 62, 0.40)");
        mg.addColorStop(1.0, "rgba(110, 88, 62, 0)");
        ctx.fillStyle = mg;
        ctx.fillRect(0, 0, w, h * 0.42);
        for (let i = 0; i < 240; i++) {
          ctx.fillStyle = "rgba(104, 84, 58, 0.34)";
          ctx.beginPath();
          ctx.arc(rng() * w, rng() * h * 0.46, 1.2 + rng() * 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, repX, repY);
  }

  function makeWickerTex(repX = 4, repY = 2) {
    return cachedTex("wicker_honey", 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(7417);
      ctx.fillStyle = "#56381c";
      ctx.fillRect(0, 0, w, h);
      const rows = 14, cols = 8;
      const rh = h / rows, cw = w / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw + ((r % 2) ? cw * 0.5 : 0);
          const y = r * rh;
          const g = ctx.createLinearGradient(x, y, x + cw, y);
          g.addColorStop(0.0, "#764d26");
          g.addColorStop(0.28, "#b78144");
          g.addColorStop(0.52, "#cfa060");
          g.addColorStop(0.76, "#b27b3f");
          g.addColorStop(1.0, "#6e4621");
          ctx.fillStyle = g;
          for (const wrap of [0, -w]) {
            ctx.fillRect(x + wrap + 1.2, y + 1.8, cw - 2.4, rh - 3.4);
            ctx.strokeStyle = "rgba(62, 36, 14, 0.32)";
            ctx.lineWidth = 1;
            ctx.strokeRect(x + wrap + 1.2, y + 1.8, cw - 2.4, rh - 3.4);
          }
          if (rng() < 0.35) {
            ctx.fillStyle = "rgba(255, 232, 185, 0.14)";
            ctx.fillRect(x + 4, y + 4, cw - 8, 2);
          }
        }
      }
    }, repX, repY);
  }

  function makeAshWoodTex(key, baseHex, grainHex, seed, repX = 2, repY = 4) {
    return cachedTex(`wood_${key}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = grainHex;
      for (let x = 0; x < w; x += 4.5) {
        ctx.lineWidth = 0.8 + rng() * 1.4;
        ctx.beginPath();
        const phase = rng() * Math.PI * 2;
        for (let y = 0; y <= h; y += 16) {
          const dx = Math.sin(y * 0.032 + phase) * 3.8;
          if (y === 0) ctx.moveTo(x + dx, y);
          else ctx.lineTo(x + dx, y);
        }
        ctx.stroke();
      }
      // Subtle wood knot ring
      for (let k = 0; k < 2; k++) {
        const kx = 48 + rng() * 160, ky = 48 + rng() * 160;
        ctx.strokeStyle = "rgba(64, 42, 22, 0.28)";
        for (let r = 3; r <= 12; r += 3) {
          ctx.beginPath();
          ctx.ellipse(kx, ky, r * 0.55, r * 1.6, 0.1, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }, repX, repY);
  }

  function makeGalvanizedTex() {
    return cachedTex("galv_steel", 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(7529);
      ctx.fillStyle = "#9da4aa";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 190; i++) {
        const cx = rng() * w, cy = rng() * h;
        const rad = 7 + rng() * 16;
        const sides = 4 + Math.floor(rng() * 3);
        const shade = Math.round(134 + rng() * 54);
        ctx.fillStyle = `rgb(${shade - 2},${shade},${shade + 4})`;
        ctx.beginPath();
        const a0 = rng() * Math.PI * 2;
        for (let s = 0; s < sides; s++) {
          const a = a0 + (s / sides) * Math.PI * 2 + (rng() - 0.5) * 0.28;
          const rr = rad * (0.72 + rng() * 0.42);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }, 2, 2);
  }

  function makeBrassRoseFaceTex() {
    return cachedTex("brass_rose_face", 256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c49a4c";
      ctx.fillRect(0, 0, w, h);
      const cx = 128, cy = 128;
      ctx.fillStyle = "#2b1e0c";
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      const rings = [[28, 7], [54, 13], [80, 19], [104, 24]];
      for (const [r, n] of rings) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 1, 1);
  }

  function makeSeedPacketTex() {
    return cachedTex("seed_packet", 256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#f2e8cf";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#4d6b44";
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = "#547649";
      ctx.fillRect(28, 28, w - 56, 36);
      ctx.fillStyle = "#f2e8cf";
      ctx.fillRect(48, 42, w - 96, 8);
      // Botanical blossom motif
      const cx = 128, cy = 148;
      ctx.strokeStyle = "#3f6536";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, 222);
      ctx.quadraticCurveTo(cx - 8, 186, cx, cy);
      ctx.stroke();
      ctx.fillStyle = "#527e44";
      ctx.beginPath();
      ctx.ellipse(cx - 22, 192, 18, 8, -0.5, 0, Math.PI * 2);
      ctx.ellipse(cx + 22, 186, 18, 8, 0.5, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.fillStyle = i % 2 === 0 ? "#d95b38" : "#e38f36";
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 16, 10, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#5a3218";
      ctx.beginPath();
      ctx.arc(cx, cy, 13, 0, Math.PI * 2);
      ctx.fill();
    }, 1, 1);
  }

  function makeAppleTex(variant = 0) {
    return cachedTex(`apple_skin_${variant}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(8101 + variant * 77);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      if (variant === 0) {
        g.addColorStop(0.0, "#d8a83e");
        g.addColorStop(0.28, "#c93826");
        g.addColorStop(0.76, "#a82018");
        g.addColorStop(1.0, "#cfa23d");
      } else if (variant === 1) {
        g.addColorStop(0.0, "#e5bc4b");
        g.addColorStop(0.45, "#d8592b");
        g.addColorStop(0.84, "#b8281c");
        g.addColorStop(1.0, "#e0b649");
      } else {
        g.addColorStop(0.0, "#e2c052");
        g.addColorStop(0.55, "#dfb040");
        g.addColorStop(0.82, "#d05a2e");
        g.addColorStop(1.0, "#c8a038");
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = rng() < 0.55 ? "rgba(145, 22, 16, 0.22)" : "rgba(244, 210, 102, 0.24)";
        ctx.fillRect(rng() * w, 0, 2 + rng() * 5, h);
      }
      ctx.fillStyle = "rgba(255, 242, 194, 0.34)";
      for (let i = 0; i < 160; i++) {
        ctx.fillRect(rng() * w, rng() * h, 1.4, 1.4);
      }
    }, 1, 1);
  }

  function makeHairTex(key, baseHex, streakHex, lightHex, seed) {
    return cachedTex(`hair_${key}`, 256, 256, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 2) {
        const t = rng();
        ctx.strokeStyle = t < 0.34 ? streakHex : (t < 0.62 ? lightHex : baseHex);
        ctx.lineWidth = 1.0 + rng() * 1.8;
        ctx.beginPath();
        const ph = rng() * Math.PI * 2;
        for (let y = 0; y <= h; y += 16) {
          const dx = Math.sin(y * 0.048 + ph) * 2.5;
          if (y === 0) ctx.moveTo(x + dx, y);
          else ctx.lineTo(x + dx, y);
        }
        ctx.stroke();
      }
    }, 2, 2);
  }

  function makeSkinForearmTex(key, baseHex, shadeHex, seed) {
    return cachedTex(`skin_${key}`, 128, 128, (ctx, w, h) => {
      const rng = H.mulberry32(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 36; i++) {
        const cx = rng() * w, cy = rng() * h, r = 10 + rng() * 24;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        g.addColorStop(0, shadeHex);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }, 1, 1);
  }

  function makeRopeTex() {
    return cachedTex("hemp_rope", 128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#b89b6e";
      ctx.fillRect(0, 0, w, h);
      for (let i = -h; i < w + h; i += 8) {
        ctx.strokeStyle = "rgba(84, 62, 34, 0.45)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
        ctx.strokeStyle = "rgba(232, 214, 178, 0.34)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(i + 3, 0);
        ctx.lineTo(i + 3 + h, h);
        ctx.stroke();
      }
    }, 18, 2);
  }

  // ---------- Opaque Calibrated PBR Material Factories (Zero Glassy/Plastic Glare!) ----------
  function sealMat(m) {
    m.transparent = false;
    m.opacity = 1.0;
    m.userData = m.userData || {};
    m.userData.hpMatDone = true;
    return m;
  }

  function makeSkinMat(sheenHex = 0xf4d8c8) {
    const pbr = HP.getMicroPBR("default", 6, 6);
    return sealMat(new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.16,
      sheenRoughness: 0.80,
      sheenColor: new THREE.Color(sheenHex),
      clearcoat: 0.0,
      envMapIntensity: 0.32,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.07, 0.07)
    }));
  }

  function makeForearmSkinMat(tex, sheenHex = 0xf4d8c8) {
    const pbr = HP.getMicroPBR("default", 5, 5);
    return sealMat(new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex,
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.16,
      sheenRoughness: 0.80,
      sheenColor: new THREE.Color(sheenHex),
      clearcoat: 0.0,
      envMapIntensity: 0.32,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.07, 0.07)
    }));
  }

  function makeFabricMat(opts = {}) {
    const pbr = HP.getMicroPBR(opts.micro || "default", opts.rep ?? 5, opts.rep ?? 5);
    return sealMat(new THREE.MeshPhysicalMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: clamp(opts.roughness ?? 0.90, 0.85, 0.95),
      metalness: 0.0,
      sheen: opts.sheen ?? 0.22,
      sheenRoughness: opts.sheenRoughness ?? 0.88,
      sheenColor: new THREE.Color(opts.sheenColor ?? 0xe8e0d6),
      clearcoat: 0.0,
      envMapIntensity: 0.28,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.nScale ?? 0.18, opts.nScale ?? 0.18),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    }));
  }

  function makeLeatherMat(opts = {}) {
    const pbr = HP.getMicroPBR("leather", opts.rep ?? 4, opts.rep ?? 4);
    return sealMat(new THREE.MeshPhysicalMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: clamp(opts.roughness ?? 0.68, 0.58, 0.84),
      metalness: 0.02,
      clearcoat: clamp(opts.clearcoat ?? 0.0, 0.0, 0.10),
      clearcoatRoughness: 0.58,
      envMapIntensity: 0.34,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.nScale ?? 0.20, opts.nScale ?? 0.20),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    }));
  }

  function makeOrganicMat(kind, opts = {}) {
    const pbr = HP.getMicroPBR(kind, opts.rep ?? 4, opts.rep ?? 4);
    return sealMat(new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: clamp(opts.roughness ?? 0.78, 0.58, 0.84),
      metalness: 0.02,
      envMapIntensity: 0.30,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.nScale ?? 0.22, opts.nScale ?? 0.22),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    }));
  }

  function makeRubberMat(hex) {
    const pbr = HP.getMicroPBR("default", 4, 4);
    return sealMat(new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.16,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.36,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.06, 0.06)
    }));
  }

  function makeMetalMat(hex, opts = {}) {
    const pbr = HP.getMicroPBR("metal", opts.rep ?? 4, opts.rep ?? 4);
    return sealMat(new THREE.MeshStandardMaterial({
      color: hex,
      map: opts.map || null,
      metalness: clamp(opts.metalness ?? 0.82, 0.78, 0.88),
      roughness: clamp(opts.roughness ?? 0.34, 0.28, 0.42),
      envMapIntensity: 0.86,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.nScale ?? 0.12, opts.nScale ?? 0.12)
    }));
  }

  function makeHairMat(tex, hex = 0xffffff) {
    const pbr = HP.getMicroPBR("fur", 4, 6);
    return sealMat(new THREE.MeshPhysicalMaterial({
      color: hex,
      map: tex,
      roughness: 0.76,
      metalness: 0.0,
      sheen: 0.20,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xdccbb8),
      clearcoat: 0.0,
      envMapIntensity: 0.30,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24)
    }));
  }

  // ---------- High-Poly Sculpted SDF Head + Neck + Ears (res 92–100) ----------
  function buildSculptedHead(cfg) {
    const fem = cfg.gender === "female";
    const s = fem ? 0.94 : 1.0;
    const jawSq = cfg.jawSquare ?? (fem ? 0.80 : 1.02);
    const browH = cfg.browHeavy ?? (fem ? 0.62 : 1.05);
    const noseL = cfg.noseLen ?? (fem ? 0.90 : 1.02);
    const noseW = cfg.noseWidth ?? (fem ? 0.84 : 1.02);
    const smile = cfg.smileLift ?? (fem ? 0.0046 : 0.0022);
    const age = cfg.ageLines ?? 0;
    const stubble = cfg.stubbleAmt ?? 0;
    const freck = cfg.freckles ?? 0;

    const base = cfg.skinBase;
    const blush = cfg.skinBlush;
    const shd = cfg.skinShadow;
    const lip = cfg.lipColor;
    const stub = cfg.stubbleColor || [0.36, 0.31, 0.29];

    const eyeX = 0.0305 * s;
    const eyeY = 0.0065 * s;
    const crRx = (fem ? 0.0715 : 0.0765);
    const crRy = (fem ? 0.084 : 0.0885);
    const crRz = (fem ? 0.087 : 0.0915);

    const jawAngX = (fem ? 0.049 : 0.059) * jawSq;
    const chinW = (fem ? 0.0155 : 0.0235) * jawSq;
    const chinY = fem ? -0.092 : -0.100;
    const chinZ = fem ? 0.056 : 0.062;
    const noseTipY = -0.0225 * s * noseL;
    const noseTipZ = (0.0985 + 0.006 * noseL) * s;
    const mouthY = fem ? -0.0525 : -0.0555;
    const mouthZ = fem ? 0.0815 : 0.0855;
    const neckRTop = fem ? 0.0405 : 0.0495;
    const neckRBot = fem ? 0.0485 : 0.0595;

    const crE = prepEll(crRx, crRy, crRz);
    const fhE = prepEll(crRx * 0.84, 0.044 * s, 0.054 * s);
    const fcR1 = 0.064 * s, fcR2 = fem ? 0.030 : 0.036;
    const fcP = prepRCone(0, 0.014 * s, 0.019 * s, 0, chinY + 0.016, chinZ - 0.016, fcR1, fcR2);
    const ckX = (fem ? 0.043 : 0.047) * s, ckY = (fem ? -0.012 : -0.016) * s, ckZ = 0.046 * s;
    const ckE = prepEll(0.029 * s, 0.023 * s, 0.029 * s);
    const bcX = (fem ? 0.036 : 0.041) * s, bcY = -0.043 * s, bcZ = 0.045 * s;
    const bcR = 0.026 * s;
    const jwP = prepCap(jawAngX, -0.049 * s, 0.002, chinW, chinY + 0.007, chinZ - 0.007);
    const jwR = fem ? 0.0175 : 0.0205;
    const chE = prepEll(fem ? 0.021 : 0.0265 * jawSq, 0.0165 * s, 0.0195 * s);
    const brP = prepCap(0.011 * s, 0.0225 * s, 0.077 * s, 0.044 * s, (fem ? 0.024 : 0.0205) * s, 0.068 * s);
    const brR = 0.0085 * browH, glR = 0.010 * browH;
    const orE = prepEll(0.0195 * s, 0.0128 * s, 0.0165 * s);
    const tmE = prepEll(0.016, 0.032, 0.028);
    const nbR1 = 0.0082 * noseW, nbR2 = 0.0092 * noseW;
    const nbP = prepRCone(0, 0.014 * s, 0.0785 * s, 0, noseTipY + 0.003, noseTipZ - 0.002, nbR1, nbR2);
    const ntE = prepEll(0.0102 * noseW, 0.0088 * s, 0.0102 * s);
    const alE = prepEll(0.0074 * noseW, 0.0062 * s, 0.0072 * s);
    const baE = prepEll(0.034 * s, 0.023 * s, 0.028 * s);
    const ulR1 = fem ? 0.0056 : 0.0050, ulP = prepRCone(0.0042 * s, mouthY + 0.0042, mouthZ + 0.0042, 0.0218 * s, mouthY + smile, mouthZ - 0.0082, ulR1, 0.0030);
    const llR1 = fem ? 0.0066 : 0.0058, llP = prepRCone(0.0, mouthY - 0.0058, mouthZ + 0.0032, 0.0188 * s, mouthY - 0.0018 + smile * 0.72, mouthZ - 0.0072, llR1, 0.0032);
    const smP = prepCap(0.0, mouthY - 0.0005, mouthZ + 0.0068, 0.0232 * s, mouthY + smile, mouthZ - 0.0075);
    const clE = prepEll(0.019 * s, 0.0065, 0.0085);
    const hasAge = age > 0.35;
    const wrP = prepCap(0, 0.044 * s, 0.080 * s, 0.034 * s, 0.043 * s, 0.072 * s);
    const wrR = 0.0014 * age;
    const ex = crRx - 0.002;
    const eTopP = prepCap(ex, 0.012 * s, -0.008, ex + 0.013, 0.009 * s, -0.021);
    const eMidP = prepCap(ex + 0.013, 0.009 * s, -0.021, ex + 0.011, -0.017 * s, -0.022);
    const eLowP = prepCap(ex + 0.011, -0.017 * s, -0.022, ex + 0.002, -0.032 * s, -0.009);
    const ePlE = prepEll(0.0052, 0.021 * s, 0.0125);
    const coE = prepEll(0.0062, 0.0125 * s, 0.0075);
    const nkP = prepRCone(0, -0.064 * s, -0.014, 0, -0.194, -0.004, neckRTop, neckRBot);
    const scmP = prepCap(0.039 * s, -0.072 * s, -0.018, 0.014 * s, -0.172, 0.034);
    const stE = prepEll(fem ? 0.068 : 0.078, 0.034, fem ? 0.052 : 0.060);

    const sdfFn = (px, py, pz) => {
      const ax = px < 0 ? -px : px;
      // Exact-safe coarse outer early-out to skip far broad-phase and distant AO taps
      const ody = (py + 0.034) * 0.56;
      const od = Math.sqrt(ax * ax + ody * ody + (pz - 0.004) * (pz - 0.004)) - 0.128;
      if (od > 0.040) return od;

      // Cranium & forehead vault
      let d = fEll(ax, py, pz, 0, 0.028 * s, -0.012 * s, crE[0], crE[1], crE[2], crE[3]);
      if (py > -0.028 && pz > -0.048) {
        d = fSmin(d, fEll(ax, py, pz, 0, 0.047 * s, 0.031 * s, fhE[0], fhE[1], fhE[2], fhE[3]), 0.024);
      }

      // Midface & zygomatic cheekbones
      if (py > -0.140 && pz > -0.070) {
        d = fSmin(d, fRCone(ax, py, pz, 0, 0.014 * s, 0.019 * s, fcP[0], fcP[1], fcP[2], fcP[3], fcP[4], fcP[5], fcP[6], fcR1, fcR2), 0.026);
        d = fSmin(d, fEll(ax, py, pz, ckX, ckY, ckZ, ckE[0], ckE[1], ckE[2], ckE[3]), 0.022);
        d = fSmin(d, fSphere(ax, py, pz, bcX, bcY, bcZ, bcR), 0.024);
        d = fSmin(d, fCap(ax, py, pz, jawAngX, -0.049 * s, 0.002, jwP[0], jwP[1], jwP[2], jwP[3], jwR), 0.021);
        d = fSmin(d, fEll(ax, py, pz, 0, chinY, chinZ, chE[0], chE[1], chE[2], chE[3]), 0.018);
      }

      // Brow ridge, glabella & orbital eye sockets
      if (py > -0.035 && py < 0.075 && pz > 0.025) {
        d = fSmin(d, fCap(ax, py, pz, 0.011 * s, 0.0225 * s, 0.077 * s, brP[0], brP[1], brP[2], brP[3], brR), 0.012);
        d = fSmin(d, fSphere(ax, py, pz, 0, 0.021 * s, 0.077 * s, glR), 0.011);
        d = fSmax(d, -fEll(ax, py, pz, eyeX, eyeY, 0.0845 * s, orE[0], orE[1], orE[2], orE[3]), 0.0115);
        if (hasAge) {
          d = fSmax(d, -fCap(ax, py, pz, 0, 0.044 * s, 0.080 * s, wrP[0], wrP[1], wrP[2], wrP[3], wrR), 0.0026);
        }
      }

      // Slight temple plane refinement
      if (ax > 0.045 && py > -0.030 && py < 0.080 && pz > -0.015) {
        d = fSmax(d, -fEll(ax, py, pz, crRx + 0.008, 0.024 * s, 0.036 * s, tmE[0], tmE[1], tmE[2], tmE[3]), 0.014);
      }

      // Sculpted nose bridge, tip, nostrils & under-nostril recesses
      if (ax < 0.046 && py > -0.062 && py < 0.042 && pz > 0.046) {
        d = fSmin(d, fRCone(ax, py, pz, 0, 0.014 * s, 0.0785 * s, nbP[0], nbP[1], nbP[2], nbP[3], nbP[4], nbP[5], nbP[6], nbR1, nbR2), 0.009);
        d = fSmin(d, fEll(ax, py, pz, 0, noseTipY, noseTipZ, ntE[0], ntE[1], ntE[2], ntE[3]), 0.008);
        d = fSmin(d, fEll(ax, py, pz, 0.0108 * noseW, noseTipY - 0.0045, noseTipZ - 0.0115, alE[0], alE[1], alE[2], alE[3]), 0.006);
        d = fSmax(d, -fSphere(ax, py, pz, 0.0062 * noseW, noseTipY - 0.0092, noseTipZ - 0.0095, 0.0036 * noseW), 0.003);
      }

      // Mouth barrel + sculpted Cupid's bow upper lip + lower lip + smile seam + mentolabial cleft
      if (ax < 0.068 && py > mouthY - 0.056 && py < mouthY + 0.052 && pz > mouthZ - 0.076) {
        d = fSmin(d, fEll(ax, py, pz, 0, mouthY, mouthZ - 0.024, baE[0], baE[1], baE[2], baE[3]), 0.018);
        d = fSmin(d, fRCone(ax, py, pz, 0.0042 * s, mouthY + 0.0042, mouthZ + 0.0042, ulP[0], ulP[1], ulP[2], ulP[3], ulP[4], ulP[5], ulP[6], ulR1, 0.0030), 0.0048);
        d = fSmin(d, fRCone(ax, py, pz, 0.0, mouthY - 0.0058, mouthZ + 0.0032, llP[0], llP[1], llP[2], llP[3], llP[4], llP[5], llP[6], llR1, 0.0032), 0.0052);
        d = fSmax(d, -fCap(ax, py, pz, 0.0, mouthY - 0.0005, mouthZ + 0.0068, smP[0], smP[1], smP[2], smP[3], 0.0022), 0.0024);
        d = fSmax(d, -fEll(ax, py, pz, 0, mouthY - 0.017, mouthZ + 0.002, clE[0], clE[1], clE[2], clE[3]), 0.007);
      }

      // Ears (helix C-rim + plate + concha hollow + earlobe)
      if (ax > ex - 0.036 && py > -0.070 && py < 0.050 && pz > -0.064 && pz < 0.032) {
        const eTop = fCap(ax, py, pz, ex, 0.012 * s, -0.008, eTopP[0], eTopP[1], eTopP[2], eTopP[3], 0.0056);
        const eMid = fCap(ax, py, pz, ex + 0.013, 0.009 * s, -0.021, eMidP[0], eMidP[1], eMidP[2], eMidP[3], 0.0054);
        const eLow = fCap(ax, py, pz, ex + 0.011, -0.017 * s, -0.022, eLowP[0], eLowP[1], eLowP[2], eLowP[3], 0.0060);
        const ePlate = fEll(ax, py, pz, ex + 0.006, -0.008 * s, -0.016, ePlE[0], ePlE[1], ePlE[2], ePlE[3]);
        let ear = fSmin(fSmin(eTop, eMid, 0.005), fSmin(eLow, ePlate, 0.006), 0.005);
        ear = fSmax(ear, -fEll(ax, py, pz, ex + 0.0095, -0.008 * s, -0.0105, coE[0], coE[1], coE[2], coE[3]), 0.0038);
        d = fSmin(d, ear, 0.0055);
      }

      // Neck column, sternocleidomastoid ridges & collar-tucked upper sternum flare
      if (py < -0.005) {
        d = fSmin(d, fRCone(ax, py, pz, 0, -0.064 * s, -0.014, nkP[0], nkP[1], nkP[2], nkP[3], nkP[4], nkP[5], nkP[6], neckRTop, neckRBot), 0.019);
        d = fSmin(d, fCap(ax, py, pz, 0.039 * s, -0.072 * s, -0.018, scmP[0], scmP[1], scmP[2], scmP[3], 0.011 * s), 0.013);
        d = fSmin(d, fEll(ax, py, pz, 0, -0.194, -0.003, stE[0], stE[1], stE[2], stE[3]), 0.020);
      }

      return d;
    };

    const colorFn = (px, py, pz, nx, ny, nz, ao, out) => {
      const ax = px < 0 ? -px : px;
      let r = base[0], g = base[1], b = base[2];

      // Subtle organic micro warmth
      const micro = fbm3(px * 44, py * 44, pz * 44, 2) * 0.015;
      r += micro;
      g += micro * 0.82;
      b += micro * 0.68;

      // Gentle rosy apples of cheeks
      const dxC = (ax - 0.041 * s) / (0.029 * s);
      const dyC = (py + 0.016 * s) / (0.021 * s);
      const dzC = (pz - 0.066 * s) / (0.032 * s);
      const cheekW = Math.exp(-(dxC * dxC + dyC * dyC + dzC * dzC)) * (fem ? 0.34 : 0.24);

      // Soft warm nose bridge / tip blush
      const dxN = ax / (0.018 * s);
      const dyN = (py - noseTipY) / (0.019 * s);
      const dzN = (pz - noseTipZ) / (0.025 * s);
      const noseW = Math.exp(-(dxN * dxN + dyN * dyN + dzN * dzN)) * (fem ? 0.18 : 0.22);

      // Ear helix rim warmth
      const earW = smoothstep(clamp((ax - crRx * 0.90) / 0.018, 0, 1)) * 0.22;

      const rosy = clamp(cheekW + noseW + earW, 0, 0.44);
      r = lerp(r, blush[0], rosy);
      g = lerp(g, blush[1], rosy);
      b = lerp(b, blush[2], rosy);

      // Warm subsurface shadow under brow, eyes, nose, chin & neck
      const dxE = (ax - eyeX) / (0.023 * s);
      const dyE = (py - eyeY) / (0.016 * s);
      const orbitS = (pz > 0.05) ? Math.exp(-(dxE * dxE + dyE * dyE)) * 0.24 : 0;
      const underNose = (pz > 0.065)
        ? Math.exp(-((ax / 0.017) ** 2 + ((py - (noseTipY - 0.012)) / 0.011) ** 2)) * 0.22
        : 0;
      const underJaw = smoothstep(clamp((-ny - 0.18) / 0.65, 0, 1)) *
        smoothstep(clamp((-0.05 - py) / 0.08, 0, 1)) * 0.30;
      const neckGrad = smoothstep(clamp((-0.11 - py) / 0.085, 0, 1)) * 0.14;
      const warmShade = clamp(orbitS + underNose + underJaw + neckGrad + (1 - ao) * 0.18, 0, 0.50);
      r = lerp(r, shd[0], warmShade);
      g = lerp(g, shd[1], warmShade);
      b = lerp(b, shd[2], warmShade);

      // Subtle cool-warm stubble shadow on lower face (male characters)
      if (stubble > 0.01 && pz > 0.005) {
        const ySt = smoothstep(clamp((-0.032 - py) / 0.022, 0, 1)) *
          smoothstep(clamp((py - (chinY - 0.022)) / 0.028, 0, 1));
        const xSt = smoothstep(clamp((0.064 - ax) / 0.024, 0, 1));
        const grain = 0.84 + 0.16 * hash3(Math.floor(px * 420), Math.floor(py * 420), Math.floor(pz * 420));
        const stW = ySt * xSt * stubble * grain;
        r = lerp(r, stub[0], stW);
        g = lerp(g, stub[1], stW);
        b = lerp(b, stub[2], stW);
      }

      // Natural lip color tint
      if (pz > mouthZ - 0.018) {
        const expectedY = mouthY + smile * smoothstep(clamp(ax / (0.023 * s), 0, 1));
        const lipSpan = 0.0225 * s;
        const arch = Math.sqrt(Math.max(0, 1 - (ax / lipSpan) ** 2));
        const halfH = (fem ? 0.0086 : 0.0074) * arch;
        if (halfH > 0.0005) {
          const dyL = Math.abs(py - expectedY) / halfH;
          const lipW = Math.exp(-dyL * dyL * 2.1) * (fem ? 0.62 : 0.38);
          r = lerp(r, lip[0], lipW);
          g = lerp(g, lip[1], lipW);
          b = lerp(b, lip[2], lipW);
        }
      }

      // Delicate weathered brow/nasolabial warmth lines
      if (age > 0.2 && pz > 0.055) {
        const fl1 = Math.exp(-Math.pow((py - 0.044 * s) / 0.0028, 2)) * smoothstep(clamp((0.038 - ax) / 0.012, 0, 1));
        const fl2 = Math.exp(-Math.pow((py - 0.056 * s) / 0.0028, 2)) * smoothstep(clamp((0.033 - ax) / 0.012, 0, 1));
        const nlX = 0.014 * s + smoothstep(clamp((noseTipY - py) / 0.038, 0, 1)) * 0.018 * s;
        const nl = Math.exp(-Math.pow((ax - nlX) / 0.0036, 2)) *
          smoothstep(clamp((noseTipY + 0.002 - py) / 0.008, 0, 1)) *
          smoothstep(clamp((py - (mouthY - 0.01)) / 0.012, 0, 1));
        const lineW = clamp((fl1 * 0.55 + fl2 * 0.4 + nl * 0.65) * age * 0.34, 0, 0.32);
        r = lerp(r, shd[0] * 0.88, lineW);
        g = lerp(g, shd[1] * 0.86, lineW);
        b = lerp(b, shd[2] * 0.85, lineW);
      }

      // Light natural warm cinnamon freckles across nose bridge & upper cheeks
      if (freck > 0.01 && pz > 0.052) {
        const bandY = Math.exp(-Math.pow((py + 0.0115 * s) / (0.0165 * s), 2));
        const bandX = smoothstep(clamp((0.058 * s - ax) / (0.016 * s), 0, 1));
        const mask = bandY * bandX * freck;
        if (mask > 0.08) {
          const cellS = 195;
          const gx = Math.floor(px * cellS);
          const gy = Math.floor(py * cellS);
          const gz = Math.floor(pz * cellS);
          const hVal = hash3(gx, gy, gz);
          if (hVal > 0.72) {
            const fx = (px * cellS - gx) - (0.3 + 0.4 * hash3(gx + 7, gy, gz));
            const fy = (py * cellS - gy) - (0.3 + 0.4 * hash3(gx, gy + 11, gz));
            const dist = Math.sqrt(fx * fx + fy * fy);
            const dot = smoothstep(clamp((0.36 - dist) / 0.18, 0, 1)) * mask * 0.48;
            r = lerp(r, 0.61, dot);
            g = lerp(g, 0.38, dot);
            b = lerp(b, 0.25, dot);
          }
        }
      }

      // Soft analytical hemisphere & facial cavity shading (zero specular glare, fast super-tier build)
      const hemi = 0.89 + 0.11 * (ny * 0.5 + 0.5);
      const earCav = (ax > crRx + 0.001 && pz < -0.002 && pz > -0.022 && py > -0.024 && py < 0.006 && nx > 0.3) ? 0.86 : 1.0;
      const shadeAO = hemi * earCav;
      out[0] = clamp(r * shadeAO, 0.04, 0.99);
      out[1] = clamp(g * shadeAO, 0.04, 0.99);
      out[2] = clamp(b * shadeAO, 0.04, 0.99);
    };

    const bounds = {
      min: [-0.104, -0.222, -0.108],
      max: [0.104, 0.120, 0.114]
    };

    const geo = HP.buildSDFMesh(sdfFn, bounds, {
      resolution: cfg.resolution ?? 92,
      pad: 0.008,
      lipschitz: 1.12,
      smoothPasses: 2,
      projectSteps: 0,
      ao: false,
      groundY: -1.4,
      uvScale: 6.5,
      colorFn
    });

    // Raymarch socket depth along -Z from eye center so H.makeEye nests accurately without bulging or clipping
    let zEyeSurf = 0.072 * s;
    for (let z = 0.112; z >= 0.048; z -= 0.0012) {
      if (sdfFn(eyeX, eyeY, z) <= 0) {
        zEyeSurf = z;
        break;
      }
    }
    const eyeR = cfg.eyeRadius ?? (fem ? 0.0124 : 0.0123);

    return {
      geo,
      s,
      crRx,
      crRy,
      crRz,
      eyeX,
      eyeY,
      eyeZ: zEyeSurf + eyeR * 0.26,
      eyeR,
      browY: eyeY + 0.0175 * s,
      browZ: zEyeSurf + 0.0108 * s,
      noseTipY,
      noseTipZ,
      mouthY,
      mouthZ,
      chinY,
      chinZ
    };
  }

  function addBrowsAndEyes(headGrp, hd, irisHex, lidHex, browMat, opts = {}) {
    const fem = !!opts.female;
    for (const side of [-1, 1]) {
      const eye = H.makeEye(hd.eyeR, irisHex, {
        lidColor: lidHex,
        pupilType: "round",
        lashes: !!opts.lashes,
        scleraColor: 0xf4eee4
      });
      eye.position.set(side * hd.eyeX, hd.eyeY, hd.eyeZ);
      eye.rotation.y = side * 0.11;
      headGrp.add(eye);

      if (fem) {
        // Soft curved dark upper lash-line rim
        const lashRim = makeTube([
          [side * (hd.eyeX - 0.0115), hd.eyeY + 0.0025, hd.eyeZ + 0.0055],
          [side * (hd.eyeX - 0.0015), hd.eyeY + 0.0098, hd.eyeZ + 0.0090],
          [side * (hd.eyeX + 0.0115), hd.eyeY + 0.0042, hd.eyeZ + 0.0046]
        ], 14, 0.0014, 6, false);
        addMesh(headGrp, lashRim, browMat, { cast: false });
      }

      const arch = fem ? 0.0058 : (opts.stern ? 0.0016 : 0.0032);
      const thick0 = opts.bushy ? 0.0052 : (fem ? 0.0027 : 0.0041);
      const thick1 = opts.bushy ? 0.0029 : (fem ? 0.0014 : 0.0022);
      const browPts = [
        [side * (hd.eyeX - 0.0165), hd.browY - (opts.stern ? 0.0022 : 0.0008), hd.browZ + 0.0045],
        [side * (hd.eyeX - 0.0015), hd.browY + arch, hd.browZ + 0.0052],
        [side * (hd.eyeX + 0.0145), hd.browY + arch * 0.45, hd.browZ - 0.0015],
        [side * (hd.eyeX + 0.0220), hd.browY - 0.0022, hd.browZ - 0.0095]
      ];
      const { geo: browGeo } = H.createTaperedLimb(browPts, thick0, thick1, 14, 10, {
        flatX: 0.72,
        flatZ: 1.15
      });
      addMesh(headGrp, browGeo, browMat);
    }
  }

  // ---------- High-Poly Sculpted SDF Hand (Wrist at local origin, extends along +Y, palm faces +Z) ----------
  function buildSculptedHandGeo(side, pose, skinCfg, scale = 1.0) {
    // side = -1 (right hand: thumb at +X when palm faces +Z), +1 (left hand: thumb at -X)
    const thumbDir = -side;
    const base = skinCfg.skinBase;
    const blush = skinCfg.skinBlush;
    const shd = skinCfg.skinShadow;

    const curl = pose === "gripVert" ? 1.12
      : pose === "gripHoriz" ? 1.05
      : pose === "cradle" ? 0.56
      : 0.42;

    const fingerSpecs = [
      { ox: thumbDir * 0.0255, len: 0.068, r: 0.0080, spread: thumbDir * 0.004, cMult: 0.94 },
      { ox: thumbDir * 0.0085, len: 0.075, r: 0.0082, spread: 0.0, cMult: 1.00 },
      { ox: -thumbDir * 0.0085, len: 0.070, r: 0.0078, spread: -thumbDir * 0.003, cMult: 1.06 },
      { ox: -thumbDir * 0.0245, len: 0.056, r: 0.0068, spread: -thumbDir * 0.006, cMult: 1.13 }
    ];

    const segs = [];
    for (let i = 0; i < 4; i++) {
      const f = fingerSpecs[i];
      const a1 = curl * 0.68 * f.cMult;
      const a2 = curl * 1.48 * f.cMult;
      const l1 = f.len * 0.48 * scale;
      const l2 = f.len * 0.52 * scale;
      const x0 = f.ox * scale;
      const y0 = 0.080 * scale;
      const z0 = 0.001 * scale;
      const x1 = (f.ox + f.spread * 0.6) * scale;
      const y1 = y0 + Math.cos(a1) * l1;
      const z1 = z0 + Math.sin(a1) * l1;
      const x2 = (f.ox + f.spread) * scale;
      const y2 = y1 + Math.cos(a2) * l2;
      const z2 = z1 + Math.sin(a2) * l2;
      segs.push([x0, y0, z0, x1, y1, z1, f.r * scale, f.r * 0.85 * scale]);
      segs.push([x1, y1, z1, x2, y2, z2, f.r * 0.84 * scale, f.r * 0.64 * scale]);
    }

    // Opposing thumb
    const tGrip = (pose === "gripVert" || pose === "gripHoriz");
    const tx0 = thumbDir * 0.026 * scale, ty0 = 0.032 * scale, tz0 = 0.009 * scale;
    const tx1 = thumbDir * (tGrip ? 0.044 : 0.046) * scale;
    const ty1 = (tGrip ? 0.068 : 0.064) * scale;
    const tz1 = (tGrip ? 0.030 : 0.024) * scale;
    const tx2 = thumbDir * (tGrip ? 0.017 : 0.040) * scale;
    const ty2 = (tGrip ? 0.095 : 0.092) * scale;
    const tz2 = (tGrip ? 0.046 : 0.034) * scale;
    const tr = 0.0098 * scale;

    const wrR1 = 0.027 * scale, wrR2 = 0.030 * scale;
    const wrP = prepRCone(0, -0.020 * scale, 0, 0, 0.022 * scale, 0, wrR1, wrR2);
    const plE = prepEll(0.038 * scale, 0.042 * scale, 0.0165 * scale);
    const knP = prepCap(-0.026 * scale, 0.080 * scale, 0.0, 0.026 * scale, 0.080 * scale, 0.0);
    const thE = prepEll(0.019 * scale, 0.025 * scale, 0.014 * scale);
    const fPre = segs.map((g) => prepRCone(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]));
    const t1P = prepRCone(tx0, ty0, tz0, tx1, ty1, tz1, tr, tr * 0.88);
    const t2P = prepRCone(tx1, ty1, tz1, tx2, ty2, tz2, tr * 0.86, tr * 0.68);
    const kFg = 0.0038 * scale, cyMid = 0.062 * scale, czMid = 0.018 * scale, outerR = 0.095 * scale;

    const sdfFn = (px, py, pz) => {
      const ody = (py - cyMid) * 0.66;
      const od = Math.sqrt(px * px + ody * ody + (pz - czMid) * (pz - czMid)) - outerR;
      if (od > 0.024 * scale) return od;
      let d = fRCone(px, py, pz, 0, -0.020 * scale, 0, wrP[0], wrP[1], wrP[2], wrP[3], wrP[4], wrP[5], wrP[6], wrR1, wrR2);
      d = fSmin(d, fEll(px, py, pz, 0, 0.049 * scale, 0.001 * scale, plE[0], plE[1], plE[2], plE[3]), 0.015 * scale);
      d = fSmin(d, fCap(px, py, pz, -0.026 * scale, 0.080 * scale, 0.0, knP[0], knP[1], knP[2], knP[3], 0.0135 * scale), 0.010 * scale);
      d = fSmin(d, fEll(px, py, pz, thumbDir * 0.020 * scale, 0.038 * scale, 0.012 * scale, thE[0], thE[1], thE[2], thE[3]), 0.012 * scale);
      if (py > 0.045 * scale) {
        for (let i = 0; i < 8; i++) {
          const g = segs[i], q = fPre[i];
          d = fSmin(d, fRCone(px, py, pz, g[0], g[1], g[2], q[0], q[1], q[2], q[3], q[4], q[5], q[6], g[6], g[7]), kFg);
        }
      }
      d = fSmin(d, fRCone(px, py, pz, tx0, ty0, tz0, t1P[0], t1P[1], t1P[2], t1P[3], t1P[4], t1P[5], t1P[6], tr, tr * 0.88), 0.008 * scale);
      d = fSmin(d, fRCone(px, py, pz, tx1, ty1, tz1, t2P[0], t2P[1], t2P[2], t2P[3], t2P[4], t2P[5], t2P[6], tr * 0.86, tr * 0.68), 0.0045 * scale);
      return d;
    };

    const colorFn = (px, py, pz, nx, ny, nz, ao, out) => {
      const palmTint = smoothstep(clamp(nz * 0.8 + 0.2, 0, 1)) * 0.24;
      const tipTint = smoothstep(clamp((py - 0.095 * scale) / (0.045 * scale), 0, 1)) * 0.20;
      const rosy = clamp(palmTint + tipTint, 0, 0.36);
      const shade = clamp((1 - ao) * 0.24 + (0.5 - ny * 0.5) * 0.14 + (nz > 0.2 ? 0.06 : 0), 0, 0.30);
      let r = lerp(base[0], blush[0], rosy);
      let g = lerp(base[1], blush[1], rosy);
      let b = lerp(base[2], blush[2], rosy);
      out[0] = clamp(lerp(r, shd[0], shade), 0.04, 0.99);
      out[1] = clamp(lerp(g, shd[1], shade), 0.04, 0.99);
      out[2] = clamp(lerp(b, shd[2], shade), 0.04, 0.99);
    };

    return HP.buildSDFMesh(sdfFn, {
      min: [-0.062 * scale, -0.036 * scale, -0.032 * scale],
      max: [0.062 * scale, 0.158 * scale, 0.078 * scale]
    }, {
      resolution: 32,
      pad: 0.006,
      lipschitz: 1.14,
      smoothPasses: 2,
      projectSteps: 0,
      ao: false,
      groundY: -1.0,
      uvScale: 9.0,
      colorFn
    });
  }

  // Place sculpted hand cleanly anchored at wrist along direction vector toward grip
  function attachHand(parent, wristPt, dirPt, side, pose, skinCfg, skinMat, scale = 1.0, rollAngle = 0) {
    const geo = buildSculptedHandGeo(side, pose, skinCfg, scale);
    const dir = new THREE.Vector3().subVectors(dirPt, wristPt).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rollAngle);
    q.multiply(qRoll);
    const m = new THREE.Mesh(geo, skinMat);
    m.position.copy(wristPt);
    m.quaternion.copy(q);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // ---------- Reusable Sculpted Ribbon Bow ----------
  function addRibbonBow(parent, pos, rot, solidMat, tailMat, scale = 1.0) {
    const grp = new THREE.Group();
    grp.position.set(pos[0], pos[1], pos[2]);
    grp.rotation.set(rot[0], rot[1], rot[2]);

    // Pinched center knot
    const knot = makeSphere(0.016 * scale, 16, 12);
    addMesh(grp, knot, solidMat, { scale: [1.1, 0.85, 0.78] });

    for (const s of [-1, 1]) {
      const loopPts = [
        [0, 0, 0],
        [s * 0.034 * scale, 0.026 * scale, 0.012 * scale],
        [s * 0.066 * scale, 0.012 * scale, 0.008 * scale],
        [s * 0.056 * scale, -0.022 * scale, 0.003 * scale],
        [s * 0.012 * scale, -0.006 * scale, 0.001 * scale]
      ];
      const { geo: lGeo } = H.createTaperedLimb(loopPts, 0.008 * scale, 0.007 * scale, 18, 12, {
        flatX: 0.46,
        flatZ: 1.65,
        bulgeFn: (t) => 0.7 + 0.75 * Math.sin(t * Math.PI)
      });
      addMesh(grp, lGeo, solidMat);

      // Draped ribbon tail (thin open-edged DoubleSide strip)
      const tailGeo = rawGeo(() => new HP.Orig.PlaneGeometry(0.024 * scale, 0.14 * scale, 4, 14));
      const tp = tailGeo.attributes.position;
      for (let i = 0; i < tp.count; i++) {
        const vx = tp.getX(i);
        const vy = tp.getY(i);
        const f = clamp((0.07 * scale - vy) / (0.14 * scale), 0, 1);
        const spreadX = s * (0.012 + 0.042 * f) * scale;
        const waveZ = (Math.sin(f * Math.PI * 1.9 + s * 0.5) * 0.012 + 0.010 * f) * scale;
        const flareW = 1 + 0.35 * f;
        tp.setXYZ(i, vx * flareW + spreadX, -f * 0.145 * scale, waveZ);
      }
      tailGeo.computeVertexNormals();
      addMesh(grp, tailGeo, tailMat);
    }

    parent.add(grp);
    return grp;
  }

  // ---------- Reusable Curved Stitched Patch Pocket ----------
  function addCurvedPocket(parent, opts) {
    const { cy, cz = 0, rx, rz, angCenter = 0, angHalf = 0.24, height = 0.105, thick = 0.009, mat, stitchMat, flap = false, buttonMat = null, bottomRound = 0.32 } = opts;
    const geo = buildThickShell(14, 12, (u, v, out) => {
      const su = (u - 0.5) * 2;
      const taper = 1 - bottomRound * Math.pow(Math.max(0, 1 - v * 2.2), 2);
      const a = angCenter + su * angHalf * taper;
      const sag = Math.sin(v * Math.PI) * 0.0045 * (1 - su * su);
      out[0] = Math.sin(a) * (rx + sag);
      out[1] = cy + (v - 0.5) * height;
      out[2] = cz + Math.cos(a) * (rz + sag);
    }, thick, { uvU: 0.7, uvV: 0.7 });
    addMesh(parent, geo, mat);

    // Top stitched hem rim
    const hemPts = [];
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      const a = angCenter + (f - 0.5) * 2 * angHalf;
      hemPts.push([Math.sin(a) * (rx + thick * 0.52), cy + height * 0.44, cz + Math.cos(a) * (rz + thick * 0.52)]);
    }
    addMesh(parent, makeTube(hemPts, 14, 0.0024, 6, false), stitchMat || mat, { cast: false });

    if (flap) {
      const fGeo = buildThickShell(12, 6, (u, v, out) => {
        const su = (u - 0.5) * 2;
        const a = angCenter + su * (angHalf * 1.04);
        const pointDip = (1 - Math.abs(su)) * height * 0.20 * (1 - v);
        out[0] = Math.sin(a) * (rx + thick * 0.78);
        out[1] = cy + height * 0.22 + v * height * 0.31 - pointDip;
        out[2] = cz + Math.cos(a) * (rz + thick * 0.78);
      }, 0.007, { uvU: 0.7, uvV: 0.3 });
      addMesh(parent, fGeo, mat);
      if (buttonMat) {
        addMesh(parent, makeSphere(0.0052, 10, 8), buttonMat, {
          pos: [Math.sin(angCenter) * (rx + thick * 1.25), cy + height * 0.14, cz + Math.cos(angCenter) * (rz + thick * 1.25)],
          scale: [1, 1, 0.48],
          cast: false
        });
      }
    }
  }

  // ---------- Reusable Waist Belt & Buckle ----------
  function addWaistBelt(parent, opts) {
    const { y, cx = 0, cz = 0, rx, rz, height = 0.044, thick = 0.012, mat, buckleMat, ovalRodeo = false, toolLoopSide = 0, keeperMat } = opts;
    const beltGeo = buildThickShell(44, 6, (u, v, out) => {
      const a = u * Math.PI * 2;
      const sag = -0.008 * Math.cos(a); // slight comfortable front drop
      out[0] = cx + Math.sin(a) * rx;
      out[1] = y + (v - 0.5) * height + sag;
      out[2] = cz + Math.cos(a) * rz;
    }, thick, { wrapU: true, uvU: 5, uvV: 0.5 });
    addMesh(parent, beltGeo, mat);

    const bz = cz + rz + thick * 0.65;
    const by = y - 0.008;
    if (ovalRodeo) {
      // Large antiqued brass oval rodeo belt buckle with beaded rope border & inner relief bar
      const plate = makeCyl(0.042, 0.042, 0.009, 28);
      addMesh(parent, plate, buckleMat, { pos: [cx, by, bz], rot: [Math.PI * 0.5, 0, 0], scale: [1.34, 1.0, 0.86] });
      const rim = makeTorus(0.041, 0.0055, 10, 32);
      addMesh(parent, rim, buckleMat, { pos: [cx, by, bz + 0.003], scale: [1.34, 0.86, 0.85] });
      const crest = makeSphere(0.017, 16, 12);
      addMesh(parent, crest, buckleMat, { pos: [cx, by, bz + 0.005], scale: [1.55, 0.82, 0.36] });
    } else {
      const bh = height * 1.18;
      const bw = height * 1.28;
      addMesh(parent, makeBox(bw, 0.008, 0.009), buckleMat, { pos: [cx, by + bh * 0.44, bz] });
      addMesh(parent, makeBox(bw, 0.008, 0.009), buckleMat, { pos: [cx, by - bh * 0.44, bz] });
      addMesh(parent, makeBox(0.008, bh, 0.009), buckleMat, { pos: [cx - bw * 0.46, by, bz] });
      addMesh(parent, makeBox(0.009, bh, 0.010), buckleMat, { pos: [cx + bw * 0.46, by, bz] });
      addMesh(parent, makeCyl(0.0025, 0.0025, bw * 0.58, 8), buckleMat, {
        pos: [cx + bw * 0.14, by, bz + 0.003],
        rot: [0, 0, Math.PI * 0.5]
      });
    }

    // Belt leather keeper loop
    addMesh(parent, makeBox(0.014, height * 1.16, 0.015), keeperMat || mat, {
      pos: [cx + 0.056, by + 0.002, bz - 0.006],
      rot: [0, 0.34, 0]
    });

    if (toolLoopSide !== 0) {
      const s = toolLoopSide;
      const loopPts = [
        [cx + s * (rx + 0.001), y - 0.008, cz + 0.025],
        [cx + s * (rx + 0.036), y - 0.058, cz + 0.015],
        [cx + s * (rx + 0.038), y - 0.088, cz - 0.008],
        [cx + s * (rx + 0.032), y - 0.056, cz - 0.034],
        [cx + s * (rx + 0.001), y - 0.008, cz - 0.042]
      ];
      addMesh(parent, makeTube(loopPts, 20, 0.0075, 8, false), mat);
    }
  }

  // ---------- Anatomical Sculpted Boots (Sole Bottom Strictly at y = 0.000, Zero Negative Scale!) ----------
  function buildBoot(side, style, mats) {
    const grp = new THREE.Group();
    const isFem = style === "ankle" || style === "welly";
    const isWest = style === "western";
    const isWelly = style === "welly";
    const isTrail = style === "trail";

    const footLen = isFem ? 0.248 : 0.282;
    const foreW = isFem ? 0.049 : (isWest ? 0.052 : 0.058);
    const heelW = isFem ? 0.034 : 0.040;
    const soleH = isWelly ? 0.024 : (isTrail ? 0.022 : 0.018);
    const heelLift = isWest ? 0.030 : (isFem ? 0.014 : 0.014);
    const toeZ = footLen * 0.65;
    const heelZ = -footLen * 0.35;
    const medial = -side; // big toe side

    // Rounded anatomical sole outline in XY (extruded along +Z, then rotated X = -PI/2 so Y is height from 0)
    const shape = new THREE.Shape();
    shape.moveTo(0, heelZ);
    shape.bezierCurveTo(side * heelW * 1.05, heelZ, side * heelW * 1.04, -0.02, side * foreW * 0.96, footLen * 0.24);
    shape.bezierCurveTo(
      side * foreW * 1.05, toeZ * 0.72,
      side * (isWest ? 0.016 : foreW * 0.56), toeZ,
      medial * 0.006, toeZ
    );
    shape.bezierCurveTo(
      medial * (isWest ? 0.020 : foreW * 0.72), toeZ,
      medial * foreW * 1.02, toeZ * 0.68,
      medial * foreW * 0.88, footLen * 0.20
    );
    shape.bezierCurveTo(medial * heelW * 0.80, -0.01, medial * heelW * 1.02, heelZ, 0, heelZ);

    const soleGeo = rawGeo(() => new HP.Orig.ExtrudeGeometry(shape, {
      depth: soleH,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
      curveSegments: 20
    }));
    soleGeo.rotateX(-Math.PI * 0.5);
    soleGeo.translate(0, 0.003 + (isWelly ? 0.006 : 0), 0);
    // Notice Extrude rotateX maps +y_shape -> -z_world! Flip via custom map if needed -> use +PI/2 so +y_shape -> +z_world!
    soleGeo.rotateX(Math.PI);
    soleGeo.computeBoundingBox();
    const sMinY = soleGeo.boundingBox.min.y;
    soleGeo.translate(0, -sMinY + (isWelly ? 0.005 : 0.003), 0);
    // Keep outward normals verified
    ensureOutwardWinding(soleGeo);
    addMesh(grp, soleGeo, mats.sole);

    // Distinct heel block seated flat at y = 0
    const heelGeo = makeCyl(heelW * (isWest ? 0.94 : 1.02), heelW * (isWest ? 0.78 : 1.0), soleH + heelLift * 0.65, 22);
    const hbH = soleH + heelLift * 0.65;
    addMesh(grp, heelGeo, mats.heel || mats.sole, {
      pos: [0, hbH * 0.5, heelZ + heelW * 1.08],
      scale: [1.0, 1.0, 1.18]
    });

    // Forefoot outsole lug cleats (extra pronounced on olive Wellies with cream lug soles)
    const lugCount = isWelly ? 6 : 4;
    const lugH = isWelly ? 0.008 : 0.005;
    for (let i = 0; i < lugCount; i++) {
      const f = i / (lugCount - 1);
      const lz = lerp(0.015, toeZ - 0.024, f);
      const lw = foreW * (1.76 - 0.58 * Math.pow(Math.abs(f - 0.35), 1.4));
      addMesh(grp, makeBox(lw, lugH, isWelly ? 0.015 : 0.013), mats.sole, {
        pos: [0, lugH * 0.5, lz],
        cast: false
      });
    }

    // Cream bumper foxing band around Welly base or welt ring on leather boots
    const weltPts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wz = sa >= 0 ? sa * (toeZ - 0.003) : sa * (-heelZ - 0.002);
      const wx = ca * lerp(heelW, foreW * (isWest ? (1 - 0.48 * Math.max(0, sa) ** 2) : 0.98), clamp(sa * 0.5 + 0.55, 0, 1));
      weltPts.push([wx, soleH + 0.007, wz]);
    }
    addMesh(grp, makeTube(weltPts, 32, isWelly ? 0.0075 : 0.0042, 8, true), mats.welt || mats.sole, { cast: false });

    // Sculpted anatomical vamp + toe box along Z using tapered limb
    const baseY = soleH + 0.006;
    const vampPts = [
      [0, baseY + heelLift * 0.38 + 0.034, heelZ + 0.036],
      [0, baseY + 0.039, 0.012],
      [medial * 0.002, baseY + (isWest ? 0.028 : 0.035), toeZ * 0.52],
      [medial * 0.005, baseY + (isWest ? 0.016 : 0.025), toeZ - (isWest ? 0.014 : 0.026)]
    ];
    const { geo: vampGeo } = H.createTaperedLimb(vampPts, heelW * 1.12, foreW * (isWest ? 0.44 : 0.78), 26, 24, {
      flatX: 1.06,
      flatZ: 0.72,
      bulgeFn: (t) => 0.94 + 0.16 * Math.sin(t * Math.PI * 0.85)
    });
    addMesh(grp, vampGeo, mats.upper);

    // Instep gusset ramp linking vamp smoothly into ankle shaft
    const instepPts = [
      [0, baseY + 0.030, toeZ * 0.44],
      [0, baseY + 0.064, 0.026],
      [0, baseY + 0.105, -0.002]
    ];
    const { geo: instGeo } = H.createTaperedLimb(instepPts, foreW * 0.78, heelW * 1.18, 16, 18, {
      flatX: 0.94,
      flatZ: 0.82
    });
    addMesh(grp, instGeo, mats.upper);

    // Strictly ascending LatheGeometry upper boot shaft
    const shaftTop = isWelly ? 0.345 : (isWest ? 0.285 : (isFem ? 0.185 : 0.205));
    const rAnk = isFem ? 0.044 : 0.052;
    const rTop = isWelly ? 0.066 : (isWest ? 0.068 : (isFem ? 0.051 : 0.059));
    const shaftGeo = buildAscendingLathe([
      [rAnk * 0.96, baseY + 0.018],
      [rAnk * 1.04, baseY + 0.055],
      [rAnk * 0.98, baseY + 0.095],
      [lerp(rAnk, rTop, 0.56), lerp(baseY + 0.095, shaftTop, 0.56)],
      [rTop, shaftTop - 0.012],
      [rTop * 1.04, shaftTop],
      [rTop * 0.84, shaftTop + 0.002]
    ], 30);
    addMesh(grp, shaftGeo, mats.shaft || mats.upper, { pos: [0, 0, -0.016], scale: [0.92, 1.0, 1.06] });

    // Rolled collar cuff
    addMesh(grp, makeTorus(rTop * 0.99, isWelly ? 0.0072 : 0.0095, 10, 28), mats.cuff || mats.upper, {
      pos: [0, shaftTop - 0.002, -0.016],
      rot: [Math.PI * 0.5, 0, 0],
      scale: [0.92, 1.06, 1.0]
    });

    // Style-specific details
    if (style === "work" || style === "ankle") {
      const laceRows = style === "work" ? 5 : 4;
      const laceMat = mats.lace || mats.sole;
      const eyeMat = mats.metal;
      // Soft front tongue strip
      const tPts = [
        [0, baseY + 0.052, 0.052],
        [0, baseY + 0.115, 0.036],
        [0, shaftTop + 0.006, 0.031]
      ];
      addMesh(grp, makeTube(tPts, 12, 0.017, 10, false), mats.tongue || mats.upper, { scale: [1.1, 1.0, 0.42] });
      for (let i = 0; i < laceRows; i++) {
        const f = i / (laceRows - 1);
        const ly = lerp(baseY + 0.068, shaftTop - 0.022, f);
        const lz = lerp(0.066, 0.044, f);
        const lx = lerp(0.023, 0.020, f);
        for (const es of [-1, 1]) {
          addMesh(grp, makeTorus(0.0034, 0.0014, 6, 10), eyeMat, {
            pos: [es * lx, ly, lz],
            rot: [0, es * 0.45, 0],
            cast: false
          });
        }
        addMesh(grp, makeTube([[-lx, ly, lz + 0.002], [0, ly + 0.006, lz + 0.007], [lx, ly, lz + 0.002]], 8, 0.0026, 6), laceMat, { cast: false });
      }
      // Small tied front lace bow
      addRibbonBow(grp, [0, shaftTop - 0.016, 0.049], [0.22, 0, 0], laceMat, laceMat, 0.36);
      // Cap-toe stitched cord on work boot
      if (style === "work") {
        const capPts = [];
        for (let i = 0; i <= 10; i++) {
          const a = lerp(-1.18, 1.18, i / 10);
          capPts.push([Math.sin(a) * foreW * 0.90, baseY + 0.014 + Math.cos(a) * 0.029, toeZ * 0.56 + Math.cos(a) * 0.018]);
        }
        addMesh(grp, makeTube(capPts, 14, 0.0026, 6, false), laceMat, { cast: false });
      }
    } else if (isWest) {
      // Western decorative V toe-stitching motif
      const vPts = [
        [-0.020, baseY + 0.036, 0.052],
        [0, baseY + 0.027, toeZ * 0.72],
        [0.020, baseY + 0.036, 0.052]
      ];
      addMesh(grp, makeTube(vPts, 12, 0.0021, 6), mats.stitch || mats.metal, { cast: false });
      // Metallic rear spur yoke, neck, tiny star rowel & leather heel spur strap
      const spurY = baseY + heelLift * 0.45 + 0.022;
      const yokePts = [];
      for (let i = 0; i <= 12; i++) {
        const a = lerp(Math.PI * 0.52, Math.PI * 1.48, i / 12);
        yokePts.push([Math.sin(a) * (heelW + 0.009), spurY, -0.024 + Math.cos(a) * 0.072]);
      }
      addMesh(grp, makeTube(yokePts, 16, 0.0038, 8), mats.metal);
      const strapPts = [
        [-heelW - 0.005, spurY + 0.002, -0.022],
        [0, spurY + 0.054, 0.046],
        [heelW + 0.005, spurY + 0.002, -0.022]
      ];
      addMesh(grp, makeTube(strapPts, 14, 0.0052, 8), mats.strap || mats.sole, { scale: [1, 1, 0.75] });
      addMesh(grp, makeCyl(0.0032, 0.0026, 0.028, 8), mats.metal, {
        pos: [0, spurY - 0.002, -0.106],
        rot: [Math.PI * 0.5, 0, 0]
      });
      // Tiny rowel disc with spokes
      addMesh(grp, makeCyl(0.011, 0.011, 0.0024, 8), mats.metal, {
        pos: [0, spurY - 0.002, -0.121],
        rot: [0, 0, Math.PI * 0.5]
      });
    } else if (isTrail) {
      // Twin strapped trail boot ankle straps with forged bronze buckles
      for (const sy of [baseY + 0.088, shaftTop - 0.032]) {
        addMesh(grp, makeTorus(rAnk * 1.07, 0.0068, 8, 26), mats.strap || mats.sole, {
          pos: [0, sy, -0.016],
          rot: [Math.PI * 0.5, 0, 0],
          scale: [0.94, 1.08, 1.45]
        });
        addMesh(grp, makeBox(0.007, 0.022, 0.024), mats.metal, {
          pos: [side * (rAnk * 1.03), sy, -0.008]
        });
      }
    } else if (isWelly) {
      // Tiny top outer-side rubber strap gusset & metallic side buckle
      const sy = shaftTop - 0.036;
      addMesh(grp, makeBox(0.012, 0.020, 0.044), mats.upper, {
        pos: [side * (rTop * 0.91), sy, -0.016]
      });
      addMesh(grp, makeBox(0.009, 0.023, 0.016), mats.metal, {
        pos: [side * (rTop * 0.96), sy, -0.006]
      });
      // Subtle rear mold seam ridge
      addMesh(grp, makeCyl(0.0036, 0.0032, shaftTop - baseY - 0.04, 8), mats.upper, {
        pos: [0, (shaftTop + baseY) * 0.5, -0.016 - rTop * 0.96],
        cast: false
      });
    }

    // Ensure bottom of boot rests squarely at y = 0.000
    grp.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(grp);
    if (isFinite(box.min.y)) grp.position.y -= box.min.y;
    return grp;
  }

  // ---------- Common Clothed Arm Builder (Sleeved Upper + Rolled Cuff + Exposed Forearm or Full Sleeve) ----------
  function buildClothedArm(parent, opts) {
    const {
      side, shoulder, elbow, wrist, gripDirPt,
      rShoulder, rElbow, rCuff, rWrist,
      sleeveMat, cuffMat, skinForearmMat, skinHandMat, skinCfg,
      rolled = true, handPose = "relaxed", handScale = 1.0, handRoll = 0,
      puffy = false, cuffTab = false
    } = opts;

    const sV = new THREE.Vector3(...shoulder);
    const eV = new THREE.Vector3(...elbow);
    const wV = new THREE.Vector3(...wrist);
    const gV = gripDirPt ? new THREE.Vector3(...gripDirPt) : wV.clone().add(wV.clone().sub(eV).normalize().multiplyScalar(0.12));

    // Rounded shoulder deltoid cap bridging neatly into torso
    addMesh(parent, makeSphere(rShoulder * 1.04, 22, 16), sleeveMat, {
      pos: [sV.x - side * 0.012, sV.y - 0.005, sV.z],
      scale: [1.05, 0.98, 1.04]
    });

    if (rolled) {
      const cuffPos = eV.clone().lerp(wV, opts.rollFrac ?? 0.24);
      const midUp = sV.clone().lerp(eV, 0.52).add(new THREE.Vector3(side * 0.012, -0.008, -0.012));
      const { geo: upGeo } = H.createTaperedLimb([sV, midUp, eV, cuffPos], rShoulder, rElbow, 20, 16, {
        bulgeFn: puffy
          ? (t) => 0.95 + 0.22 * Math.sin(t * Math.PI) + 0.035 * Math.sin(t * Math.PI * 5)
          : (t) => 0.97 + 0.065 * Math.sin(t * Math.PI) + 0.032 * Math.sin(t * Math.PI * 6)
      });
      addMesh(parent, upGeo, sleeveMat);

      // Chunky folded rolled-up cuff torus aligned orthogonal to forearm tangent
      const fDir = wV.clone().sub(eV).normalize();
      const qCuff = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fDir);
      const cuffMesh = new THREE.Mesh(makeTorus(rCuff ?? (rElbow * 0.96), 0.0145, 12, 26), cuffMat || sleeveMat);
      cuffMesh.position.copy(cuffPos);
      cuffMesh.quaternion.copy(qCuff);
      cuffMesh.scale.set(1.0, 1.0, 1.65);
      cuffMesh.castShadow = true;
      cuffMesh.receiveShadow = true;
      parent.add(cuffMesh);

      if (cuffTab) {
        const tab = new THREE.Mesh(makeBox(0.016, 0.044, 0.008), cuffMat || sleeveMat);
        tab.position.copy(cuffPos).add(new THREE.Vector3(side * (rElbow + 0.006), 0.018, 0.004));
        tab.castShadow = true;
        parent.add(tab);
      }

      // Exposed anatomical matte skin forearm
      const fStart = eV.clone().lerp(wV, (opts.rollFrac ?? 0.24) - 0.06);
      const fMid = fStart.clone().lerp(wV, 0.44);
      const { geo: foreGeo } = H.createTaperedLimb([fStart, fMid, wV], rElbow * 0.80, rWrist, 22, 20, {
        flatX: 0.95,
        flatZ: 1.05,
        bulgeFn: (t) => 0.96 + 0.10 * Math.sin(Math.pow(t, 0.65) * Math.PI)
      });
      addMesh(parent, foreGeo, skinForearmMat);
    } else {
      const midUp = sV.clone().lerp(eV, 0.5).add(new THREE.Vector3(side * 0.010, -0.006, -0.010));
      const midLo = eV.clone().lerp(wV, 0.52);
      const { geo: armGeo } = H.createTaperedLimb([sV, midUp, eV, midLo, wV], rShoulder, rCuff ?? (rWrist * 1.38), 30, 22, {
        bulgeFn: (t) => 0.96 + 0.07 * Math.sin(t * Math.PI * 2) + 0.038 * Math.sin(t * Math.PI * 8)
      });
      addMesh(parent, armGeo, sleeveMat);

      const fDir = wV.clone().sub(eV).normalize();
      const qCuff = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fDir);
      const cuffMesh = new THREE.Mesh(makeTorus(rCuff ?? (rWrist * 1.34), 0.010, 10, 24), cuffMat || sleeveMat);
      cuffMesh.position.copy(wV.clone().sub(fDir.clone().multiplyScalar(0.014)));
      cuffMesh.quaternion.copy(qCuff);
      cuffMesh.scale.set(1.0, 1.0, 1.35);
      cuffMesh.castShadow = true;
      parent.add(cuffMesh);
    }

    attachHand(parent, wV, gV, side, handPose, skinCfg, skinHandMat, handScale, handRoll);
  }

  // ---------- Hair Scalp Dome Helper ----------
  function addHairCap(headGrp, hd, mat, opts = {}) {
    const padR = opts.pad ?? 0.0085;
    const minTheta = opts.backDrop ?? 0.66; // fraction of PI from north pole
    const geo = buildThickShell(36, 20, (u, v, out) => {
      const az = u * Math.PI * 2; // 0 = +Z face front, PI = -Z back
      const frontMask = Math.max(0, Math.cos(az));
      const sideMask = Math.abs(Math.sin(az));
      const maxPol = Math.PI * lerp(minTheta, opts.frontLine ?? 0.34, Math.pow(frontMask, 1.35))
        - Math.PI * (opts.earNotch ?? 0.04) * Math.pow(sideMask, 3);
      const pol = 0.03 + v * (maxPol - 0.03);
      const wave = 1 + 0.018 * Math.sin(az * 7 + v * 4) * v;
      const rx = (hd.crRx + padR) * wave;
      const ry = (hd.crRy + padR * 1.05);
      const rz = (hd.crRz + padR) * wave;
      out[0] = Math.sin(pol) * Math.sin(az) * rx;
      out[1] = 0.028 * hd.s + Math.cos(pol) * ry;
      out[2] = -0.012 * hd.s + Math.sin(pol) * Math.cos(az) * rz;
    }, opts.thick ?? 0.011, { wrapU: true, uvU: 3, uvV: 2 });
    addMesh(headGrp, geo, mat);
  }

  // ---------- Common Grounding Wrapper ----------
  function finishCharacter(root, idleParts) {
    const group = new THREE.Group();
    group.add(root);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (isFinite(box.min.y)) {
      root.position.y += GROUND_Y - box.min.y;
    }
    group.updateMatrixWorld(true);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // ============================================================================
  // 1. FARMER — Plaid Flannel, Indigo Bib Overalls, Woven Straw Hat & Pitchfork
  // ============================================================================
  function buildFarmer() {
    const root = new THREE.Group();
    const idleParts = [];

    const skinCfg = {
      gender: "male",
      resolution: 92,
      skinBase: [0.85, 0.65, 0.52],
      skinBlush: [0.87, 0.53, 0.44],
      skinShadow: [0.64, 0.44, 0.34],
      lipColor: [0.69, 0.43, 0.37],
      stubbleColor: [0.34, 0.25, 0.19],
      stubbleAmt: 0.30,
      jawSquare: 1.04,
      browHeavy: 1.12,
      smileLift: 0.0028,
      ageLines: 0.42
    };

    const skinHeadMat = makeSkinMat(0xf4d6c2);
    const skinArmMat = makeForearmSkinMat(makeSkinForearmTex("farmer", "#d9a583", "rgba(182,118,86,0.12)", 101));
    const plaidMat = makeFabricMat({ map: makePlaidFlannelTex(3, 3), roughness: 0.92, sheen: 0.28, nScale: 0.20 });
    const undershirtMat = makeFabricMat({ map: makeLinenTex("henley_cream", "#e5dfd3", "rgba(255,255,255,0.12)", "rgba(90,82,70,0.08)", 102), roughness: 0.91 });
    const denimMat = makeFabricMat({
      map: makeDenimTex("farmer_indigo", "#2e486d", "rgba(198,212,232,0.16)", "rgba(96,126,166,0.22)", 103, 3, 4),
      roughness: 0.91, sheen: 0.22, nScale: 0.24
    });
    const denimCuffMat = makeFabricMat({
      map: makeDenimTex("farmer_cuff", "#566f92", "rgba(220,230,244,0.22)", "rgba(130,152,182,0.22)", 104, 3, 1.5),
      roughness: 0.92, sheen: 0.24, nScale: 0.24
    });
    const stitchMat = makeFabricMat({ color: 0xc99442, roughness: 0.88, sheen: 0.10 });
    const strawMat = makeOrganicMat("wood", { map: makeStrawWeaveTex("gold", "#d6b05c", "#e7ca7e", "#9e7730", 105, 5, 3), roughness: 0.81, nScale: 0.28 });
    const hatBandMat = makeFabricMat({ color: 0x3b2719, roughness: 0.92, sheen: 0.18 });
    const leatherMat = makeLeatherMat({ map: makeLeatherTex("farmer_belt", "#5e381e", "rgba(32,16,6,0.24)", 106), roughness: 0.68 });
    const bootMat = makeLeatherMat({
      map: makeLeatherTex("farmer_boot", "#5c3921", "rgba(32,18,8,0.26)", 107, { muddyBottom: true, repX: 2, repY: 1 }),
      roughness: 0.66, clearcoat: 0.05
    });
    const bootSoleMat = makeLeatherMat({ color: 0x2b231d, roughness: 0.84, clearcoat: 0.0 });
    const bootCuffMat = makeLeatherMat({ color: 0x3f2718, roughness: 0.74 });
    const laceMat = makeFabricMat({ color: 0x8d6c44, roughness: 0.90 });
    const brassMat = makeMetalMat(0xc49a45, { metalness: 0.84, roughness: 0.32 });
    const steelMat = makeMetalMat(0x5b6168, { metalness: 0.85, roughness: 0.38, nScale: 0.18 });
    const ashMat = makeOrganicMat("wood", { map: makeAshWoodTex("farmer_ash", "#b79263", "rgba(98,68,38,0.34)", 108, 2, 5), roughness: 0.71 });
    const hairMat = makeHairMat(makeHairTex("farmer_brn", "#4c3220", "#2f1d12", "#6e4b32", 109));
    const hairDarkMat = makeHairMat(makeHairTex("farmer_brn_d", "#3c2618", "#25160d", "#5a3c26", 110));

    // Boots planted flat at y = 0
    for (const s of [-1, 1]) {
      const boot = buildBoot(s, "work", {
        upper: bootMat,
        shaft: bootMat,
        sole: bootSoleMat,
        heel: bootSoleMat,
        welt: laceMat,
        cuff: bootCuffMat,
        tongue: bootCuffMat,
        lace: laceMat,
        metal: brassMat
      });
      boot.position.set(s * 0.118, 0, s < 0 ? 0.012 : -0.008);
      boot.rotation.y = s * 0.14;
      root.add(boot);
    }

    // Denim overall pelvis & sturdy legs with turned-up hem cuffs
    const pelvisGeo = buildGarmentLoft([
      { y: 0.79, rx: 0.158, rz: 0.114, cz: -0.005 },
      { y: 0.87, rx: 0.178, rz: 0.126, cz: -0.004 },
      { y: 0.95, rx: 0.175, rz: 0.123, cz: -0.002 },
      { y: 1.04, rx: 0.168, rz: 0.120, cz: 0.002 }
    ], 42, { uvU: 2.6, uvV: 1.2 });
    addMesh(root, pelvisGeo, denimMat);

    for (const s of [-1, 1]) {
      const legPts = [
        [s * 0.100, 0.86, 0.0],
        [s * 0.112, 0.56, 0.016],
        [s * 0.116, 0.30, -0.006],
        [s * 0.118, 0.175, s < 0 ? 0.004 : -0.014]
      ];
      const { geo: legGeo } = H.createTaperedLimb(legPts, 0.104, 0.078, 30, 26, {
        flatX: 0.96,
        flatZ: 1.04,
        uvU: 1.6,
        uvV: 2.8,
        bulgeFn: (t) => 1.0 + 0.045 * Math.sin(t * Math.PI * 5.5) - 0.05 * Math.exp(-Math.pow((t - 0.5) * 6, 2))
      });
      addMesh(root, legGeo, denimMat);

      // Rolled paler-indigo denim hem cuffs right over upper work boots
      const cuff = makeCyl(0.082, 0.084, 0.048, 28);
      addMesh(root, cuff, denimCuffMat, { pos: [s * 0.118, 0.178, s < 0 ? 0.002 : -0.016], rot: [0.03, 0, 0] });
      addMesh(root, makeTorus(0.082, 0.006, 8, 26), denimCuffMat, {
        pos: [s * 0.118, 0.201, s < 0 ? 0.003 : -0.015],
        rot: [Math.PI * 0.5, 0, 0],
        cast: false
      });

      // Side hip brass overall buttons (2 per side)
      for (const by of [0.975, 1.022]) {
        addMesh(root, makeCyl(0.009, 0.009, 0.006, 14), brassMat, {
          pos: [s * 0.177, by, 0.014],
          rot: [0, 0, Math.PI * 0.5]
        });
      }

      // Rear denim patch pockets
      addCurvedPocket(root, {
        cy: 0.90, cz: -0.008, rx: 0.172, rz: 0.123,
        angCenter: Math.PI - s * 0.42, angHalf: 0.27, height: 0.118,
        mat: denimMat, stitchMat, bottomRound: 0.36
      });
    }

    // Upper torso pivot (gentle breathing idle)
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, 1.02, 0);
    root.add(upperPivot);
    idleParts.push({ mesh: upperPivot, axis: "x", base: 0, freq: 1.25, amp: 0.010, phase: 0 });

    // Warm brown leather belt with brass buckle & left-hip hammer/tool loop
    addWaistBelt(upperPivot, {
      y: 0.012, rx: 0.173, rz: 0.125, height: 0.044, thick: 0.012,
      mat: leatherMat, buckleMat: brassMat, toolLoopSide: 1
    });

    // Red-and-charcoal plaid flannel torso (local y relative to waist 1.02)
    const torsoGeo = buildGarmentLoft([
      { y: -0.02, rx: 0.165, rz: 0.118, cz: 0.002 },
      { y: 0.09, rx: 0.171, rz: 0.123, cz: 0.004, mod: (t) => 1 + 0.018 * Math.sin(t * 7) },
      { y: 0.21, rx: 0.188, rz: 0.132, cz: 0.006, mod: (t, c, s) => 1 + 0.028 * Math.max(0, s) * (1 - c * c * 0.4) },
      { y: 0.32, rx: 0.204, rz: 0.128, cz: 0.004 },
      { y: 0.40, rx: 0.194, rz: 0.104, cz: -0.004 },
      { y: 0.445, rx: 0.088, rz: 0.072, cz: -0.004 }
    ], 48, { uvU: 2.6, uvV: 2.2 });
    addMesh(upperPivot, torsoGeo, plaidMat);

    // Subtle cream undershirt wedge peeking at unbuttoned flannel throat
    const teeGeo = makeSphere(0.064, 18, 14);
    addMesh(upperPivot, teeGeo, undershirtMat, { pos: [0, 0.398, 0.042], scale: [1.02, 0.95, 0.72] });

    // Unbuttoned spread flannel collar wings
    for (const s of [-1, 1]) {
      const colGeo = buildThickShell(12, 8, (u, v, out) => {
        const a = s * lerp(0.32, 2.55, u);
        const drop = (1 - v) * lerp(0.068, 0.036, u);
        const flare = (1 - v) * lerp(0.038, 0.024, u);
        out[0] = Math.sin(a) * (0.068 + flare);
        out[1] = 0.458 - drop - Math.cos(a) * 0.010;
        out[2] = -0.002 + Math.cos(a) * (0.064 + flare);
      }, 0.0085, { uvU: 1, uvV: 0.5 });
      addMesh(upperPivot, colGeo, plaidMat);
    }

    // Flannel center placket strip + top pearl-horn button
    addMesh(upperPivot, makeBox(0.030, 0.11, 0.010), plaidMat, { pos: [0, 0.355, 0.104], rot: [-0.42, 0, 0] });
    addMesh(upperPivot, makeCyl(0.0055, 0.0055, 0.004, 10), undershirtMat, { pos: [0, 0.345, 0.112], rot: [1.18, 0, 0] });

    // Indigo denim front chest overall bib
    const bibGeo = buildThickShell(22, 18, (u, v, out) => {
      const su = (u - 0.5) * 2;
      const halfAng = lerp(0.76, 0.49, smoothstep(v));
      const a = su * halfAng;
      const rx = lerp(0.175, 0.194, Math.pow(v, 0.72)) + 0.011;
      const rz = lerp(0.126, 0.132, Math.sin(v * Math.PI * 0.72)) + 0.012;
      out[0] = Math.sin(a) * rx;
      out[1] = 0.015 + v * 0.318;
      out[2] = 0.005 + Math.cos(a) * rz;
    }, 0.012, { uvU: 1.3, uvV: 1.3 });
    addMesh(upperPivot, bibGeo, denimMat);

    // Gold topstitch rim along bib top
    const bibRimPts = [];
    for (let i = 0; i <= 10; i++) {
      const a = lerp(-0.47, 0.47, i / 10);
      bibRimPts.push([Math.sin(a) * 0.207, 0.324, 0.006 + Math.cos(a) * 0.144]);
    }
    addMesh(upperPivot, makeTube(bibRimPts, 16, 0.0024, 6), stitchMat, { cast: false });

    // Stitched divided denim chest bib pocket + tucked brass-ferruled carpenter pencil
    addCurvedPocket(upperPivot, {
      cy: 0.225, cz: 0.009, rx: 0.202, rz: 0.144,
      angCenter: 0, angHalf: 0.32, height: 0.098,
      mat: denimMat, stitchMat, flap: false, bottomRound: 0.22
    });
    addMesh(upperPivot, makeCyl(0.0042, 0.0042, 0.088, 6), makeOrganicMat("wood", { color: 0xdca432, roughness: 0.65 }), {
      pos: [0.044, 0.282, 0.151],
      rot: [0.08, 0, -0.14]
    });

    // High back denim overall triangular shield panel
    const backBibGeo = buildThickShell(20, 14, (u, v, out) => {
      const su = (u - 0.5) * 2;
      const halfAng = lerp(0.84, 0.44, v);
      const a = Math.PI + su * halfAng;
      const rx = lerp(0.175, 0.198, v) + 0.009;
      const rz = lerp(0.125, 0.127, Math.sin(v * Math.PI * 0.6)) + 0.010;
      out[0] = Math.sin(a) * rx;
      out[1] = 0.015 + v * 0.315;
      out[2] = Math.cos(a) * rz;
    }, 0.011, { uvU: 1.3, uvV: 1.3 });
    addMesh(upperPivot, backBibGeo, denimMat);

    // Over-the-shoulder denim overall straps + brass buckle clasps
    for (const s of [-1, 1]) {
      const strapPts = [
        [s * 0.094, 0.326, 0.130],
        [s * 0.106, 0.405, 0.092],
        [s * 0.112, 0.436, 0.002],
        [s * 0.098, 0.402, -0.094],
        [s * 0.072, 0.312, -0.128]
      ];
      const strapCurve = new THREE.CatmullRomCurve3(strapPts.map((p) => new THREE.Vector3(...p)));
      const strapGeo = buildThickShell(4, 24, (u, v, out) => {
        const pt = strapCurve.getPoint(v);
        out[0] = pt.x + (u - 0.5) * 0.042;
        out[1] = pt.y;
        out[2] = pt.z;
      }, 0.009, { uvU: 0.4, uvV: 3.0 });
      addMesh(upperPivot, strapGeo, denimMat);

      // Brass overall slide clasp buckle + round shank stud button
      const bx = s * 0.095, by = 0.322, bz = 0.136;
      addMesh(upperPivot, makeBox(0.048, 0.007, 0.008), brassMat, { pos: [bx, by + 0.022, bz - 0.004], rot: [-0.24, s * 0.34, 0] });
      addMesh(upperPivot, makeBox(0.048, 0.007, 0.008), brassMat, { pos: [bx, by - 0.014, bz + 0.004], rot: [-0.24, s * 0.34, 0] });
      for (const bs of [-1, 1]) {
        addMesh(upperPivot, makeBox(0.007, 0.040, 0.008), brassMat, { pos: [bx + bs * 0.020, by + 0.004, bz], rot: [-0.24, s * 0.34, 0] });
      }
      addMesh(upperPivot, makeCyl(0.010, 0.010, 0.007, 16), brassMat, {
        pos: [bx, by - 0.016, bz + 0.008],
        rot: [Math.PI * 0.5 - 0.24, 0, -s * 0.34]
      });
    }

    // Arms (right arm -X grips upright pitchfork; left arm +X relaxed)
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.205, 0.388, -0.002);
    upperPivot.add(rightArmPivot);
    buildClothedArm(rightArmPivot, {
      side: -1,
      shoulder: [0, 0, 0],
      elbow: [-0.105, -0.248, 0.018],
      wrist: [-0.132, -0.348, 0.150],
      gripDirPt: [-0.145, -0.352, 0.265],
      rShoulder: 0.068,
      rElbow: 0.056,
      rCuff: 0.055,
      rWrist: 0.033,
      sleeveMat: plaidMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.22,
      handPose: "gripVert",
      handScale: 1.05,
      handRoll: 1.48
    });
    idleParts.push({ mesh: rightArmPivot, axis: "x", base: 0, freq: 1.25, amp: 0.007, phase: 0.4 });

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.205, 0.388, -0.002);
    upperPivot.add(leftArmPivot);
    buildClothedArm(leftArmPivot, {
      side: 1,
      shoulder: [0, 0, 0],
      elbow: [0.072, -0.265, -0.018],
      wrist: [0.056, -0.505, 0.055],
      gripDirPt: [0.040, -0.625, 0.078],
      rShoulder: 0.068,
      rElbow: 0.055,
      rCuff: 0.054,
      rWrist: 0.033,
      sleeveMat: plaidMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.22,
      handPose: "relaxed",
      handScale: 1.05,
      handRoll: -1.45
    });
    idleParts.push({ mesh: leftArmPivot, axis: "x", base: 0, freq: 1.28, amp: 0.022, phase: 1.8 });

    // Sculpted Head + Neck + Ears + Full Layered Beard + Woven Golden Straw Hat
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.455, 0.004);
    upperPivot.add(headPivot);

    const hd = buildSculptedHead(skinCfg);
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 0.168, 0.0);
    headPivot.add(headHolder);
    addMesh(headHolder, hd.geo, skinHeadMat);

    addBrowsAndEyes(headHolder, hd, 0x3b2818, 0xd49c7a, hairDarkMat, { bushy: true });
    addHairCap(headHolder, hd, hairMat, { pad: 0.009, backDrop: 0.72, frontLine: 0.33 });

    // Side & nape layered hair locks peeking underneath the straw hat
    const hRng = H.mulberry32(111);
    for (let i = 0; i < 18; i++) {
      const f = i / 17;
      const az = lerp(Math.PI * 0.42, Math.PI * 1.58, f);
      const sx = Math.sin(az), cz = Math.cos(az);
      const len = 0.058 + 0.026 * Math.pow(Math.max(0, -cz), 1.2) + hRng() * 0.012;
      const pts = [
        [sx * 0.078, 0.044, -0.010 + cz * 0.090],
        [sx * 0.086, 0.010, -0.012 + cz * 0.098],
        [sx * (0.081 + (hRng() - 0.5) * 0.008), 0.044 - len, -0.015 + cz * (0.093 + 0.012 * (-cz))]
      ];
      headHolder.add(H.createHairLock(pts, 0.0135, 0.0035, i % 2 === 0 ? hairMat : hairDarkMat, {
        tSegs: 9, rSegs: 6, twist: (hRng() - 0.5) * 1.2
      }));
    }

    // Full layered homestead beard (sculpted volume pad + 26 overlapping H.createHairLock strands + full mustache)
    const beardCore = makeSphere(0.068, 22, 16);
    addMesh(headHolder, beardCore, hairDarkMat, { pos: [0, -0.089, 0.036], scale: [0.94, 0.84, 0.88] });
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 15 : 11;
      for (let i = 0; i < count; i++) {
        const su = (i / (count - 1)) * 2 - 1;
        const a = su * (layer === 0 ? 1.24 : 0.92);
        const rBase = layer === 0 ? 0.064 : 0.069;
        const yTop = lerp(-0.060, -0.026, Math.abs(su)) - layer * 0.014;
        const drop = (0.078 - 0.034 * su * su) * (layer === 0 ? 1.0 : 0.86);
        const cx0 = Math.sin(a) * rBase;
        const cz0 = 0.020 + Math.cos(a) * (rBase * 0.98);
        const pts = [
          [cx0, yTop, cz0],
          [cx0 * 1.04, yTop - drop * 0.50, cz0 + 0.014 * (1 - Math.abs(su) * 0.6)],
          [cx0 * 0.68, yTop - drop, cz0 - 0.006 + 0.012 * (1 - su * su)]
        ];
        headHolder.add(H.createHairLock(pts, 0.0155, 0.0042, (i + layer) % 2 === 0 ? hairMat : hairDarkMat, {
          tSegs: 9, rSegs: 6, flatX: 1.35, flatZ: 0.72, twist: -su * 0.6
        }));
      }
    }
    // Layered bushy mustache parting naturally over upper lip
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const mPts = [
          [s * 0.003, hd.mouthY + 0.011 - k * 0.002, hd.mouthZ + 0.009 + k * 0.003],
          [s * 0.020, hd.mouthY + 0.008 - k * 0.003, hd.mouthZ + 0.005],
          [s * 0.038, hd.mouthY - 0.009 - k * 0.004, hd.mouthZ - 0.012]
        ];
        headHolder.add(H.createHairLock(mPts, 0.0105, 0.0036, k === 0 ? hairMat : hairDarkMat, { tSegs: 12, rSegs: 8 }));
      }
    }

    // Wide-brim woven golden straw hat (watertight thick closed parametric shell, tilted slightly back warmly)
    const hatGrp = new THREE.Group();
    hatGrp.position.set(0, 0.068, -0.010);
    hatGrp.rotation.x = -0.08;
    headHolder.add(hatGrp);

    const strawHatGeo = buildThickShell(52, 26, (u, v, out) => {
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let r, y;
      if (v <= 0.46) {
        // Outer wide brim inward to crown seam with soft organic homestead wave
        const t = v / 0.46;
        r = lerp(0.248, 0.095, t);
        const droop = -0.036 * Math.pow(1 - t, 1.45);
        const wave = (0.014 * Math.cos(a * 2) - 0.009 * Math.cos(a)) * Math.pow(1 - t, 1.2);
        y = droop + wave;
      } else if (v <= 0.86) {
        // Slightly tapered sun-hat crown wall
        const t = (v - 0.46) / 0.40;
        r = lerp(0.095, 0.079, Math.pow(t, 1.2));
        y = t * 0.108;
      } else {
        // Softly rounded flat-ish crown top with gentle center dip
        const t = (v - 0.86) / 0.14;
        r = lerp(0.079, 0.003, t);
        y = 0.108 + Math.sin(t * Math.PI * 0.85) * 0.013 - 0.006 * t * t;
      }
      out[0] = sa * r * 0.96;
      out[1] = y;
      out[2] = ca * r * 1.07;
    }, 0.0062, { wrapU: true, uvU: 4.5, uvV: 2.5 });
    addMesh(hatGrp, strawHatGeo, strawMat);

    // Dark brown woven cloth hatband + side fold knot
    const bandGeo = buildThickShell(44, 6, (u, v, out) => {
      const a = u * Math.PI * 2;
      const r = lerp(0.098, 0.094, v);
      out[0] = Math.sin(a) * r * 0.96;
      out[1] = 0.002 + v * 0.031;
      out[2] = Math.cos(a) * r * 1.07;
    }, 0.005, { wrapU: true, uvU: 4, uvV: 0.4 });
    addMesh(hatGrp, bandGeo, hatBandMat);
    addMesh(hatGrp, makeBox(0.012, 0.028, 0.032), hatBandMat, { pos: [0.095, 0.018, 0.018], rot: [0, 0.2, 0] });

    idleParts.push({ mesh: headPivot, axis: "y", base: 0, freq: 0.62, amp: 0.048, phase: 0.2 });
    idleParts.push({ mesh: headPivot, axis: "x", base: 0, freq: 0.98, amp: 0.014, phase: 1.1 });

    // Iconic Prop: Upright sculpted ash-wood 4-tine forged-steel pitchfork resting flat on ground beside right hand
    const forkGrp = new THREE.Group();
    forkGrp.position.y = 0.003;
    const fx = -0.348, fz = 0.228;
    const shaftPts = [
      [fx, 0.005, fz],
      [fx + 0.004, 0.52, fz - 0.006],
      [fx + 0.002, 1.06, fz - 0.002],
      [fx - 0.002, 1.44, fz - 0.010]
    ];
    const { geo: shaftGeo } = H.createTaperedLimb(shaftPts, 0.0165, 0.0185, 32, 18, {
      capEnds: true,
      bulgeFn: (t) => 1.0 + 0.035 * Math.sin(t * Math.PI * 3.5)
    });
    addMesh(forkGrp, shaftGeo, ashMat);

    // Flat rounded brass/iron butt cap touching y = 0.000
    addMesh(forkGrp, makeCyl(0.017, 0.017, 0.020, 16), steelMat, { pos: [fx, 0.010, fz] });

    // Forged steel tapered socket ferrule + collar band
    const ferGeo = buildAscendingLathe([
      [0.021, 1.38],
      [0.022, 1.43],
      [0.018, 1.49],
      [0.013, 1.535],
      [0.009, 1.56]
    ], 20);
    addMesh(forkGrp, ferGeo, steelMat, { pos: [fx - 0.002, 0, fz - 0.010] });

    // Curved forged shoulder crossbar
    const barPts = [];
    for (let i = 0; i <= 16; i++) {
      const su = (i / 16) * 2 - 1;
      barPts.push([
        fx - 0.002 + su * 0.118,
        1.558 + Math.pow(Math.abs(su), 2.1) * 0.038,
        fz - 0.010 + su * su * 0.008
      ]);
    }
    const { geo: barGeo } = H.createTaperedLimb(barPts, 0.0072, 0.0072, 22, 12, {
      bulgeFn: (t) => 0.92 + 0.36 * Math.sin(t * Math.PI)
    });
    addMesh(forkGrp, barGeo, steelMat);

    // 4 gracefully forward-swept forged steel tapered tines (top ~1.88 m)
    const tineXs = [-0.116, -0.039, 0.039, 0.116];
    for (let i = 0; i < 4; i++) {
      const ox = tineXs[i];
      const baseRise = (i === 0 || i === 3) ? 0.034 : 0.005;
      const tPts = [
        [fx - 0.002 + ox, 1.558 + baseRise, fz - 0.010 + (Math.abs(ox) * 0.07)],
        [fx - 0.002 + ox * 1.02, 1.675, fz - 0.018],
        [fx - 0.002 + ox * 1.01, 1.795, fz - 0.004],
        [fx - 0.002 + ox * 0.98, 1.882, fz + 0.028]
      ];
      const { geo: tGeo } = H.createTaperedLimb(tPts, 0.0068, 0.0014, 20, 12);
      addMesh(forkGrp, tGeo, steelMat);
    }
    root.add(forkGrp);

    return finishCharacter(root, idleParts);
  }

  // ============================================================================
  // 2. FARM WOMAN — Sun Hat, Side Braid, Cream Blouse, Olive Apron & Apple Basket
  // ============================================================================
  function buildFarmerWoman() {
    const root = new THREE.Group();
    const idleParts = [];

    const skinCfg = {
      gender: "female",
      resolution: 92,
      skinBase: [0.90, 0.73, 0.61],
      skinBlush: [0.90, 0.56, 0.49],
      skinShadow: [0.70, 0.51, 0.41],
      lipColor: [0.79, 0.43, 0.39],
      jawSquare: 0.79,
      browHeavy: 0.58,
      noseLen: 0.89,
      noseWidth: 0.82,
      smileLift: 0.0048
    };

    const skinHeadMat = makeSkinMat(0xf8dfd0);
    const skinArmMat = makeForearmSkinMat(makeSkinForearmTex("woman", "#e5b99b", "rgba(198,136,106,0.10)", 201));
    const blouseMat = makeFabricMat({
      map: makeLinenTex("cream_linen", "#f0e8d8", "rgba(255,255,255,0.22)", "rgba(148,132,108,0.10)", 202, 3, 3),
      roughness: 0.89, sheen: 0.25, nScale: 0.16
    });
    const apronMat = makeFabricMat({
      map: makeLinenTex("olive_sage", "#637250", "rgba(218,226,196,0.10)", "rgba(38,48,28,0.14)", 203, 3, 3),
      roughness: 0.91, sheen: 0.22, nScale: 0.22
    });
    const apronTailMat = makeFabricMat({ color: 0x5c6b4a, roughness: 0.91, sheen: 0.22, doubleSide: true });
    const apronStitchMat = makeFabricMat({ color: 0xb9bfa2, roughness: 0.90 });
    const denimMat = makeFabricMat({
      map: makeDenimTex("woman_indigo", "#294164", "rgba(196,210,232,0.15)", "rgba(86,114,154,0.18)", 204, 3, 4),
      roughness: 0.90, sheen: 0.20, nScale: 0.22
    });
    const strawMat = makeOrganicMat("wood", {
      map: makeStrawWeaveTex("sunhat", "#e1c176", "#f0d798", "#ac863c", 205, 5, 3),
      roughness: 0.80, nScale: 0.26
    });
    const terraMat = makeFabricMat({ color: 0xc25536, roughness: 0.87, sheen: 0.28 });
    const terraTailMat = makeFabricMat({ color: 0xc25536, roughness: 0.87, sheen: 0.28, doubleSide: true });
    const redRibbonMat = makeFabricMat({ color: 0xb52b28, roughness: 0.86, sheen: 0.30 });
    const redTailMat = makeFabricMat({ color: 0xb52b28, roughness: 0.86, sheen: 0.30, doubleSide: true });
    const cognacMat = makeLeatherMat({
      map: makeLeatherTex("cognac_boot", "#8d4e27", "rgba(56,26,10,0.22)", 206),
      roughness: 0.62, clearcoat: 0.08
    });
    const bootSoleMat = makeLeatherMat({ color: 0x322218, roughness: 0.84 });
    const laceMat = makeFabricMat({ color: 0x5a341b, roughness: 0.90 });
    const brassMat = makeMetalMat(0xc89f4e, { metalness: 0.84, roughness: 0.32 });
    const hairMat = makeHairMat(makeHairTex("chestnut", "#61361f", "#3f2011", "#8a5233", 207));
    const hairWarmMat = makeHairMat(makeHairTex("chestnut_w", "#724127", "#4c2816", "#9a603c", 208));
    const wickerMat = makeOrganicMat("wood", { map: makeWickerTex(4, 2.2), roughness: 0.82, nScale: 0.32 });
    const wickerInsideMat = makeOrganicMat("wood", { color: 0x4b3118, roughness: 0.84 });
    const stemMat = makeOrganicMat("wood", { color: 0x4c321b, roughness: 0.80 });
    const leafMat = makeFabricMat({ color: 0x477d34, roughness: 0.85, sheen: 0.14, doubleSide: true });
    const appleMats = [0, 1, 2].map((v) => sealMat(new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: makeAppleTex(v),
      roughness: 0.29,
      metalness: 0.0,
      clearcoat: 0.28,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.42
    })));

    // Laced cognac leather ankle boots flat at y = 0
    for (const s of [-1, 1]) {
      const boot = buildBoot(s, "ankle", {
        upper: cognacMat,
        shaft: cognacMat,
        sole: bootSoleMat,
        heel: bootSoleMat,
        welt: laceMat,
        cuff: makeLeatherMat({ color: 0x764020, roughness: 0.72 }),
        tongue: cognacMat,
        lace: laceMat,
        metal: brassMat
      });
      boot.position.set(s * 0.098, 0, s > 0 ? 0.015 : -0.008);
      boot.rotation.y = s * 0.12;
      root.add(boot);
    }

    // Fitted indigo denim farm trousers
    const hipGeo = buildGarmentLoft([
      { y: 0.76, rx: 0.148, rz: 0.106, cz: -0.004 },
      { y: 0.85, rx: 0.172, rz: 0.119, cz: -0.006 },
      { y: 0.93, rx: 0.160, rz: 0.111, cz: -0.003 },
      { y: 1.01, rx: 0.132, rz: 0.095, cz: 0.001 }
    ], 42, { uvU: 2.4, uvV: 1.2 });
    addMesh(root, hipGeo, denimMat);

    for (const s of [-1, 1]) {
      const legPts = [
        [s * 0.089, 0.84, -0.002],
        [s * 0.095, 0.54, 0.012],
        [s * 0.097, 0.28, -0.008],
        [s * 0.098, 0.165, s > 0 ? 0.004 : -0.016]
      ];
      const { geo: legGeo } = H.createTaperedLimb(legPts, 0.090, 0.060, 30, 26, {
        flatX: 0.96,
        flatZ: 1.04,
        uvU: 1.5,
        uvV: 2.8,
        bulgeFn: (t) => 1.0 + 0.032 * Math.sin(t * Math.PI * 5) - 0.04 * Math.exp(-Math.pow((t - 0.5) * 6.5, 2))
      });
      addMesh(root, legGeo, denimMat);
      addMesh(root, makeTorus(0.060, 0.007, 8, 24), denimMat, {
        pos: [s * 0.098, 0.170, s > 0 ? 0.002 : -0.017],
        rot: [Math.PI * 0.5, 0, 0],
        cast: false
      });
    }

    // Upper body pivot
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, 1.00, 0);
    root.add(upperPivot);
    idleParts.push({ mesh: upperPivot, axis: "x", base: 0, freq: 1.32, amp: 0.010, phase: 0.3 });

    // Belted olive-sage canvas harvest apron skirt (pleated wrap around hips to mid-thigh)
    const apronSkirtGeo = buildThickShell(42, 22, (u, v, out) => {
      const su = (u - 0.5) * 2;
      const a = su * 2.22; // wraps generously around front & sides, opening cleanly in back
      const drop = 1 - v;
      const pleat = Math.sin(su * Math.PI * 7) * 0.010 * Math.pow(drop, 0.78);
      const flare = 0.068 * Math.pow(drop, 0.85);
      const rx = lerp(0.136, 0.176, Math.sin(drop * Math.PI * 0.65)) + flare + pleat;
      const rz = lerp(0.100, 0.125, Math.sin(drop * Math.PI * 0.65)) + flare * 0.92 + pleat;
      out[0] = Math.sin(a) * rx;
      out[1] = -0.375 + v * 0.382;
      out[2] = -0.002 + Math.cos(a) * rz;
    }, 0.008, { uvU: 2.8, uvV: 1.8 });
    addMesh(upperPivot, apronSkirtGeo, apronMat);

    // Waistband sash encircling waist + sculpted rear waist tie bow
    const sashGeo = buildThickShell(44, 6, (u, v, out) => {
      const a = u * Math.PI * 2;
      out[0] = Math.sin(a) * 0.139;
      out[1] = 0.006 + (v - 0.5) * 0.044;
      out[2] = Math.cos(a) * 0.102;
    }, 0.010, { wrapU: true, uvU: 4, uvV: 0.4 });
    addMesh(upperPivot, sashGeo, apronMat);

    addRibbonBow(upperPivot, [0, -0.002, -0.108], [0.16, Math.PI, 0], apronMat, apronTailMat, 1.08);

    // Deep front double harvest apron pockets with stitched rims
    for (const s of [-1, 1]) {
      addCurvedPocket(upperPivot, {
        cy: -0.162, cz: 0.008, rx: 0.214, rz: 0.165,
        angCenter: s * 0.34, angHalf: 0.27, height: 0.140, thick: 0.009,
        mat: apronMat, stitchMat: apronStitchMat, bottomRound: 0.24
      });
    }

    // Cream woven linen blouse torso (feminine tailored waist, soft bust drape & delicate pleats)
    const blouseGeo = buildGarmentLoft([
      { y: -0.01, rx: 0.128, rz: 0.092, cz: 0.002, mod: (t) => 1 + 0.022 * Math.sin(t * 10) },
      { y: 0.09, rx: 0.138, rz: 0.098, cz: 0.004, mod: (t) => 1 + 0.018 * Math.sin(t * 10) },
      { y: 0.20, rx: 0.156, rz: 0.118, cz: 0.015, mod: (t, c, s) => 1 + 0.055 * Math.pow(Math.max(0, s), 1.4) * (0.78 + 0.28 * Math.cos(c * Math.PI * 2.2)) },
      { y: 0.29, rx: 0.166, rz: 0.108, cz: 0.008 },
      { y: 0.365, rx: 0.162, rz: 0.088, cz: -0.003 },
      { y: 0.408, rx: 0.072, rz: 0.062, cz: -0.003 }
    ], 48, { uvU: 2.5, uvV: 2.2 });
    addMesh(upperPivot, blouseGeo, blouseMat);

    // Rounded pleated collar (soft Peter-Pan silhouette) + tiny pearlescent front buttons
    for (const s of [-1, 1]) {
      const colGeo = buildThickShell(14, 8, (u, v, out) => {
        const a = s * lerp(0.14, 2.85, u);
        const drop = (1 - v) * (0.048 + 0.012 * Math.sin(u * Math.PI));
        const flare = (1 - v) * (0.040 + 0.008 * Math.sin(u * Math.PI));
        out[0] = Math.sin(a) * (0.056 + flare);
        out[1] = 0.416 - drop;
        out[2] = 0.0 + Math.cos(a) * (0.054 + flare);
      }, 0.0068, { uvU: 1.0, uvV: 0.5 });
      addMesh(upperPivot, colGeo, blouseMat);
    }
    for (let i = 0; i < 4; i++) {
      const by = 0.34 - i * 0.072;
      const bz = i === 1 ? 0.130 : (i === 2 ? 0.125 : 0.104);
      addMesh(upperPivot, makeSphere(0.0048, 10, 8), apronStitchMat, { pos: [0, by, bz], scale: [1, 1, 0.48], cast: false });
    }

    // Cradled braided woven wicker harvest basket at her left-front hip (+X, +Z) brimming with 9 red-and-gold apples
    const basketPivot = new THREE.Group();
    basketPivot.position.set(0.185, 0.018, 0.195);
    basketPivot.rotation.set(0.10, -0.32, -0.14);
    upperPivot.add(basketPivot);

    const bBodyGeo = buildThickShell(44, 18, (u, v, out) => {
      const a = u * Math.PI * 2;
      let r, y;
      if (v < 0.22) {
        const t = v / 0.22;
        r = lerp(0.004, 0.118, t);
        y = -0.105;
      } else {
        const t = (v - 0.22) / 0.78;
        r = lerp(0.118, 0.172, Math.pow(t, 0.78));
        y = lerp(-0.105, 0.090, t);
      }
      out[0] = Math.sin(a) * r * 1.12;
      out[1] = y;
      out[2] = Math.cos(a) * r * 0.90;
    }, 0.011, { wrapU: true, uvU: 4.5, uvV: 2.0 });
    addMesh(basketPivot, bBodyGeo, wickerMat);

    // Dark woven interior cushion bed seated beneath the apples
    addMesh(basketPivot, makeCyl(0.152, 0.128, 0.042, 26), wickerInsideMat, { pos: [0, 0.030, 0], scale: [1.10, 1.0, 0.88] });

    // Heavy braided rope lip rim + woven twist cord + low arched carrying handle resting slightly behind rim
    const rimPts = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      rimPts.push([Math.sin(a) * 0.192, 0.092, Math.cos(a) * 0.154]);
    }
    const { geo: rimGeo } = H.createTaperedLimb(rimPts, 0.014, 0.014, 42, 12, {
      fluteCount: 4, fluteAmp: 0.16, twist: 22
    });
    addMesh(basketPivot, rimGeo, wickerMat);
    addMesh(basketPivot, makeTorus(0.172, 0.013, 10, 38), wickerMat, {
      pos: [0, 0.092, 0], rot: [Math.PI * 0.5, 0, 0], scale: [1.12, 0.90, 1.0]
    });

    // Twin short side ear handles + graceful arched braided basket hoop
    for (const hs of [-1, 1]) {
      addMesh(basketPivot, makeTorus(0.030, 0.0075, 8, 16, Math.PI), wickerMat, {
        pos: [hs * 0.190, 0.072, 0], rot: [0, 0, -hs * Math.PI * 0.5]
      });
    }
    const archPts = [];
    for (let i = 0; i <= 16; i++) {
      const a = lerp(-Math.PI * 0.5, Math.PI * 0.5, i / 16);
      archPts.push([Math.sin(a) * 0.190, 0.090 + Math.cos(a) * 0.175, -0.025 * Math.cos(a)]);
    }
    const { geo: archGeo } = H.createTaperedLimb(archPts, 0.0105, 0.0105, 28, 12, {
      fluteCount: 4, fluteAmp: 0.15, twist: 14
    });
    addMesh(basketPivot, archGeo, wickerMat);

    // Exact 9 sculpted glossy red-and-gold apples with stems & crisp green leaves
    const appleProto = (r) => buildAscendingLathe([
      [0.002, -r * 0.72],
      [r * 0.54, -r * 0.90],
      [r * 0.94, -r * 0.45],
      [r * 1.02, r * 0.12],
      [r * 0.86, r * 0.68],
      [r * 0.46, r * 0.92],
      [0.003, r * 0.68]
    ], 22);

    const leafProto = () => {
      const g = rawGeo(() => new HP.Orig.PlaneGeometry(0.024, 0.042, 4, 6));
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i), vy = p.getY(i);
        const f = clamp((vy + 0.021) / 0.042, 0, 1);
        const w = Math.sin(f * Math.PI);
        p.setXYZ(i, vx * w, f * 0.038, -f * f * 0.012 + Math.abs(vx) * 0.22);
      }
      g.computeVertexNormals();
      return g;
    };

    const appleCoords = [
      // 6 outer brimming ring apples
      [-0.108, 0.088, 0.048, 0.043, 0, 0.22, 0.3],
      [-0.022, 0.092, 0.086, 0.044, 1, -0.18, 1.1],
      [0.084, 0.090, 0.068, 0.043, 2, 0.25, 2.0],
      [0.118, 0.088, -0.024, 0.042, 0, -0.20, 2.9],
      [0.024, 0.092, -0.074, 0.044, 1, 0.16, 4.1],
      [-0.092, 0.088, -0.048, 0.042, 2, -0.24, 5.2],
      // 3 piled top crown apples (total = 9)
      [-0.048, 0.146, 0.016, 0.044, 0, 0.14, 0.8],
      [0.048, 0.148, 0.018, 0.043, 1, -0.16, 2.4],
      [0.002, 0.156, -0.038, 0.044, 2, 0.12, 4.4]
    ];
    for (let i = 0; i < appleCoords.length; i++) {
      const [ax, ay, az, ar, mv, tilt, yaw] = appleCoords[i];
      const ag = new THREE.Group();
      ag.position.set(ax, ay, az);
      ag.rotation.set(tilt, yaw, tilt * 0.7);
      addMesh(ag, appleProto(ar), appleMats[mv]);
      addMesh(ag, makeTube([[0, ar * 0.66, 0], [0.004, ar * 1.05, 0.002], [0.009, ar * 1.24, 0.004]], 6, 0.0026, 6), stemMat, { cast: false });
      const lf = new THREE.Mesh(leafProto(), leafMat);
      lf.position.set(0.003, ar * 0.96, 0.002);
      lf.rotation.set(0.85, i * 1.1, -0.45);
      ag.add(lf);
      basketPivot.add(ag);
    }
    idleParts.push({ mesh: basketPivot, axis: "z", base: -0.14, freq: 1.32, amp: 0.016, phase: 0.5 });

    // Arms naturally cradling the harvest basket with pleated rolled mid-sleeves
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.170, 0.352, -0.002);
    upperPivot.add(leftArmPivot);
    buildClothedArm(leftArmPivot, {
      side: 1,
      shoulder: [0, 0, 0],
      elbow: [0.155, -0.228, 0.020],
      wrist: [0.132, -0.348, 0.195],
      gripDirPt: [0.015, -0.365, 0.275],
      rShoulder: 0.060,
      rElbow: 0.048,
      rCuff: 0.046,
      rWrist: 0.027,
      sleeveMat: blouseMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.16,
      puffy: true,
      cuffTab: true,
      handPose: "cradle",
      handScale: 0.90,
      handRoll: -0.65
    });

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.170, 0.352, -0.002);
    upperPivot.add(rightArmPivot);
    buildClothedArm(rightArmPivot, {
      side: -1,
      shoulder: [0, 0, 0],
      elbow: [-0.095, -0.232, 0.072],
      wrist: [0.152, -0.292, 0.292],
      gripDirPt: [0.278, -0.280, 0.258],
      rShoulder: 0.060,
      rElbow: 0.048,
      rCuff: 0.046,
      rWrist: 0.027,
      sleeveMat: blouseMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.16,
      puffy: true,
      cuffTab: true,
      handPose: "cradle",
      handScale: 0.90,
      handRoll: 2.25
    });

    // Sculpted Warm Female Head + Hazel/Green Eyes + Sweeping Side Braid + Sun Hat
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.415, 0.002);
    upperPivot.add(headPivot);

    const hd = buildSculptedHead(skinCfg);
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 0.158, 0);
    headPivot.add(headHolder);
    addMesh(headHolder, hd.geo, skinHeadMat);

    addBrowsAndEyes(headHolder, hd, 0x6b7c3e, 0xd9a88c, hairMat, { female: true, lashes: true });
    addHairCap(headHolder, hd, hairMat, { pad: 0.011, backDrop: 0.78, frontLine: 0.30, earNotch: 0.01 });

    // Soft side-parted face-framing chestnut front hair sweeps
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const fk = k / 3;
        const pts = [
          [s * (0.012 + fk * 0.026), 0.074 - fk * 0.008, 0.056 - fk * 0.016],
          [s * (0.064 + fk * 0.012), 0.028 - fk * 0.010, 0.046 - fk * 0.022],
          [s * (0.076 + fk * 0.004), -0.042 - fk * 0.016, 0.012 - fk * 0.026],
          [s * (0.054 - fk * 0.010), -0.098 - fk * 0.010, -0.044 - fk * 0.012]
        ];
        headHolder.add(H.createHairLock(pts, 0.0155, 0.0065, k % 2 === 0 ? hairMat : hairWarmMat, {
          tSegs: 16, rSegs: 10, twist: s * 0.8
        }));
      }
    }
    // Back layered chestnut sweep gathering toward her right shoulder (-X)
    for (let i = 0; i < 10; i++) {
      const f = i / 9;
      const startX = lerp(0.068, -0.056, f);
      const pts = [
        [startX, 0.036, -0.080],
        [lerp(startX, -0.068, 0.5), -0.042, -0.088],
        [-0.074, -0.106, -0.044]
      ];
      headHolder.add(H.createHairLock(pts, 0.018, 0.011, i % 2 === 0 ? hairMat : hairWarmMat, { tSegs: 14, rSegs: 8 }));
    }

    // Sculpted sweeping thick side braid draped forward over her right shoulder (-X) tied with a red ribbon
    const braidPivot = new THREE.Group();
    braidPivot.position.set(-0.074, -0.098, -0.038);
    headHolder.add(braidPivot);

    const braidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.034, -0.068, 0.042),
      new THREE.Vector3(-0.042, -0.154, 0.118),
      new THREE.Vector3(-0.026, -0.242, 0.158),
      new THREE.Vector3(-0.012, -0.312, 0.162)
    ]);
    const plaitCount = 13;
    for (let i = 0; i < plaitCount; i++) {
      const t = i / (plaitCount - 1);
      const sideB = i % 2 === 0 ? -1 : 1;
      const pt = braidCurve.getPoint(t);
      const tan = braidCurve.getTangent(t);
      const rad = lerp(0.024, 0.013, t);
      const lobe = makeSphere(rad, 14, 12);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), tan);
      const m = new THREE.Mesh(lobe, i % 2 === 0 ? hairMat : hairWarmMat);
      m.position.copy(pt).add(new THREE.Vector3(sideB * rad * 0.44, 0, 0.004));
      m.quaternion.copy(q);
      m.rotateZ(sideB * 0.46);
      m.scale.set(0.82, 1.38, 0.78);
      m.castShadow = true;
      braidPivot.add(m);
    }
    const tiePt = braidCurve.getPoint(1.0);
    addMesh(braidPivot, makeTorus(0.014, 0.0052, 8, 18), redRibbonMat, {
      pos: [tiePt.x, tiePt.y - 0.006, tiePt.z],
      rot: [Math.PI * 0.5, 0, 0]
    });
    addRibbonBow(braidPivot, [tiePt.x, tiePt.y - 0.008, tiePt.z + 0.013], [0.18, -0.2, 0], redRibbonMat, redTailMat, 0.54);
    // Wispy braided tail tassel below the red ribbon
    for (let k = 0; k < 3; k++) {
      const ox = (k - 1) * 0.008;
      braidPivot.add(H.createHairLock([
        [tiePt.x, tiePt.y - 0.008, tiePt.z],
        [tiePt.x + ox * 1.4, tiePt.y - 0.048, tiePt.z + 0.008],
        [tiePt.x + ox * 0.5, tiePt.y - 0.092, tiePt.z - 0.004]
      ], 0.011, 0.0022, k === 1 ? hairWarmMat : hairMat, { tSegs: 12, rSegs: 8 }));
    }
    idleParts.push({ mesh: braidPivot, axis: "z", base: 0, freq: 1.45, amp: 0.022, phase: 0.9 });

    // Graceful sloped wide-brim woven straw sun hat with terracotta sash ribbon
    const hatGrp = new THREE.Group();
    hatGrp.position.set(0, 0.060, -0.014);
    hatGrp.rotation.set(-0.14, 0, 0.05);
    headHolder.add(hatGrp);

    const sunHatGeo = buildThickShell(56, 28, (u, v, out) => {
      const a = u * Math.PI * 2;
      let r, y;
      if (v <= 0.52) {
        const t = v / 0.52;
        r = lerp(0.285, 0.092, t);
        const slope = -0.072 * Math.pow(1 - t, 1.38);
        const ripple = (0.018 * Math.sin(a * 3 + 0.4) + 0.010 * Math.cos(a * 2)) * Math.pow(1 - t, 1.5);
        y = slope + ripple;
      } else {
        const t = (v - 0.52) / 0.48;
        const pol = (1 - t) * Math.PI * 0.48;
        r = Math.max(0.003, Math.sin(pol) * 0.092);
        y = Math.cos(pol) * 0.098;
      }
      out[0] = Math.sin(a) * r * 0.98;
      out[1] = y;
      out[2] = Math.cos(a) * r * 1.05;
    }, 0.0056, { wrapU: true, uvU: 5.0, uvV: 2.8 });
    addMesh(hatGrp, sunHatGeo, strawMat);

    // Terracotta sash ribbon band + draped side knot bow
    const sashBandGeo = buildThickShell(44, 6, (u, v, out) => {
      const a = u * Math.PI * 2;
      const r = lerp(0.095, 0.091, v);
      out[0] = Math.sin(a) * r * 0.98;
      out[1] = 0.001 + v * 0.028;
      out[2] = Math.cos(a) * r * 1.05;
    }, 0.005, { wrapU: true, uvU: 4, uvV: 0.4 });
    addMesh(hatGrp, sashBandGeo, terraMat);
    addRibbonBow(hatGrp, [0.088, 0.014, -0.036], [0.18, Math.PI * 0.62, -0.18], terraMat, terraTailMat, 0.85);

    idleParts.push({ mesh: headPivot, axis: "y", base: -0.05, freq: 0.58, amp: 0.046, phase: 0.7 });
    idleParts.push({ mesh: headPivot, axis: "x", base: 0.03, freq: 1.04, amp: 0.014, phase: 1.6 });

    return finishCharacter(root, idleParts);
  }

  // ============================================================================
  // 3. RANCHER — Stetson Hat, Paisley Bandana, Fringed Chaps, Spurs & Lasso
  // ============================================================================
  function buildRancher() {
    const root = new THREE.Group();
    const idleParts = [];

    const skinCfg = {
      gender: "male",
      resolution: 92,
      skinBase: [0.81, 0.60, 0.46],
      skinBlush: [0.83, 0.49, 0.39],
      skinShadow: [0.59, 0.40, 0.29],
      lipColor: [0.65, 0.41, 0.34],
      stubbleColor: [0.27, 0.21, 0.17],
      stubbleAmt: 0.24,
      jawSquare: 1.11,
      browHeavy: 1.15,
      smileLift: 0.0015,
      ageLines: 0.36
    };

    const skinHeadMat = makeSkinMat(0xefcbb4);
    const skinArmMat = makeForearmSkinMat(makeSkinForearmTex("rancher", "#cf9975", "rgba(162,102,68,0.12)", 301));
    const shirtMat = makeFabricMat({
      map: makeLinenTex("sand_western", "#d9c4a3", "rgba(255,248,234,0.16)", "rgba(128,104,74,0.12)", 302, 3, 3),
      roughness: 0.90, sheen: 0.22, nScale: 0.18
    });
    const yokeMat = makeFabricMat({
      map: makeLinenTex("tan_yoke", "#bfa27a", "rgba(255,246,228,0.12)", "rgba(104,82,54,0.14)", 303, 3, 3),
      roughness: 0.91, sheen: 0.20, nScale: 0.20
    });
    const stitchMat = makeFabricMat({ color: 0x6f4a28, roughness: 0.90 });
    const pearlMat = makeOrganicMat("horn", { color: 0xf1ebe0, roughness: 0.58 });
    const bandanaMat = makeFabricMat({ map: makePaisleyBandanaTex(), roughness: 0.89, sheen: 0.24, nScale: 0.15 });
    const jeansMat = makeFabricMat({
      map: makeDenimTex("steel_jeans", "#4b6580", "rgba(216,226,238,0.18)", "rgba(130,152,174,0.25)", 304, 3, 4),
      roughness: 0.91, sheen: 0.20, nScale: 0.24
    });
    const chapsMat = makeLeatherMat({
      map: makeLeatherTex("chestnut_chaps", "#864622", "rgba(44,20,8,0.28)", 305, { tooled: true, repX: 2, repY: 3 }),
      roughness: 0.69, nScale: 0.24
    });
    const fringeMat = makeLeatherMat({ color: 0x7a3e1d, roughness: 0.74, doubleSide: true });
    const hatLeatherMat = makeLeatherMat({
      map: makeLeatherTex("stetson_dark", "#3e2414", "rgba(20,10,4,0.32)", 306),
      roughness: 0.72, nScale: 0.22
    });
    const beltMat = makeLeatherMat({
      map: makeLeatherTex("tooled_belt", "#4c2b16", "rgba(22,10,4,0.35)", 307, { tooled: true, repX: 4, repY: 1 }),
      roughness: 0.66
    });
    const bootMat = makeLeatherMat({
      map: makeLeatherTex("cowboy_boot", "#4f2715", "rgba(24,10,4,0.28)", 308),
      roughness: 0.60, clearcoat: 0.09
    });
    const heelWoodMat = makeOrganicMat("wood", { color: 0x2c1b11, roughness: 0.78 });
    const brassMat = makeMetalMat(0xc79d47, { metalness: 0.86, roughness: 0.30 });
    const steelMat = makeMetalMat(0xa5abb0, { metalness: 0.85, roughness: 0.30 });
    const horseLightMat = makeOrganicMat("wood", { color: 0xd9cbb4, roughness: 0.76 });
    const horseDarkMat = makeOrganicMat("wood", { color: 0x1f1712, roughness: 0.76 });
    const hairMat = makeHairMat(makeHairTex("rancher_esp", "#281c15", "#160f0b", "#443125", 309));
    const lassoMat = makeOrganicMat("wood", { map: makeRopeTex(), roughness: 0.82, nScale: 0.34 });

    // Pointed stacked-heel western cowboy boots with metallic rear spur straps flat at y = 0
    for (const s of [-1, 1]) {
      const boot = buildBoot(s, "western", {
        upper: bootMat,
        shaft: bootMat,
        sole: heelWoodMat,
        heel: heelWoodMat,
        welt: chapsMat,
        cuff: bootMat,
        stitch: brassMat,
        strap: beltMat,
        metal: steelMat
      });
      boot.position.set(s * 0.132, 0, s < 0 ? 0.010 : -0.012);
      boot.rotation.y = s * 0.18;
      root.add(boot);
    }

    // Worn steel-blue denim jeans
    const pelvisGeo = buildGarmentLoft([
      { y: 0.80, rx: 0.154, rz: 0.110, cz: -0.004 },
      { y: 0.88, rx: 0.172, rz: 0.120, cz: -0.003 },
      { y: 0.96, rx: 0.168, rz: 0.117, cz: -0.001 },
      { y: 1.05, rx: 0.162, rz: 0.113, cz: 0.002 }
    ], 42, { uvU: 2.5, uvV: 1.2 });
    addMesh(root, pelvisGeo, jeansMat);

    for (const s of [-1, 1]) {
      const zFoot = s < 0 ? 0.002 : -0.018;
      const legPts = [
        [s * 0.098, 0.87, 0.0],
        [s * 0.118, 0.56, 0.014],
        [s * 0.126, 0.30, -0.006],
        [s * 0.130, 0.135, zFoot]
      ];
      const legRes = H.createTaperedLimb(legPts, 0.099, 0.077, 30, 26, {
        flatX: 0.96, flatZ: 1.04, uvU: 1.5, uvV: 2.8,
        bulgeFn: (t) => 1.0 + 0.04 * Math.sin(t * Math.PI * 5.2)
      });
      addMesh(root, legRes.geo, jeansMat);

      // Sculpted fringed chestnut leather shotgun/batwing riding chaps wrapping front & outer flanks
      const legCurve = legRes.curve;
      const chapGeo = buildThickShell(22, 26, (u, v, out) => {
        // v = 0 near boot heel, v = 1 high outer hip wing
        const pt = legCurve.getPoint(1 - v * 0.94);
        const su = (u - 0.5) * 2; // 0 = outer side seam, -1 = inner front, +1 = inner rear
        const baseAng = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        const wrapSpan = lerp(2.38, 1.85, Math.pow(v, 1.5));
        const a = baseAng + su * wrapSpan * (s > 0 ? 1 : -1);
        const rBase = lerp(0.088, 0.111, v) + (1 - v) * 0.012;
        const wingOut = Math.pow(Math.max(0, 1 - Math.abs(su) * 2.2), 2) * (0.018 + 0.022 * (1 - v));
        const hipRise = v > 0.72 ? (v - 0.72) * 0.24 * Math.max(0, 1 - Math.abs(su) * 1.1) : 0;
        out[0] = pt.x + Math.sin(a) * rBase + s * wingOut;
        out[1] = pt.y + hipRise;
        out[2] = pt.z + Math.cos(a) * rBase * 1.03;
      }, 0.0085, { uvU: 1.4, uvV: 3.0 });
      addMesh(root, chapGeo, chapsMat);

      // Dense leather fringe tassels along the outer lateral chap seam + antiqued brass conchos
      const fCount = 24;
      for (let i = 0; i < fCount; i++) {
        const vf = 0.04 + (i / (fCount - 1)) * 0.88;
        const pt = legCurve.getPoint(1 - vf * 0.94);
        const rOut = lerp(0.098, 0.120, vf) + 0.016;
        const fLen = 0.068 + 0.016 * Math.sin(i * 1.3);
        const fg = rawGeo(() => new HP.Orig.PlaneGeometry(0.011, fLen, 1, 3));
        const fp = fg.attributes.position;
        for (let k = 0; k < fp.count; k++) {
          const vx = fp.getX(k), vy = fp.getY(k);
          const frac = clamp((fLen * 0.5 - vy) / fLen, 0, 1);
          fp.setXYZ(k, vx * (1 - frac * 0.55), -frac * fLen, Math.sin(frac * 2.4 + i) * 0.008);
        }
        fg.computeVertexNormals();
        addMesh(root, fg, fringeMat, {
          pos: [pt.x + s * rOut, pt.y + 0.012, pt.z - 0.004],
          rot: [0.06, Math.PI * 0.5, s * 0.28],
          cast: false
        });
      }
      for (const cy of [0.86, 0.62, 0.36]) {
        const vf = clamp((cy - 0.14) / 0.74, 0, 1);
        const pt = legCurve.getPoint(1 - vf * 0.94);
        addMesh(root, makeCyl(0.011, 0.011, 0.005, 14), brassMat, {
          pos: [pt.x + s * (lerp(0.096, 0.118, vf) + 0.012), cy, pt.z + 0.008],
          rot: [0, 0, Math.PI * 0.5]
        });
      }
    }

    // Upper body pivot
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, 1.03, 0);
    root.add(upperPivot);
    idleParts.push({ mesh: upperPivot, axis: "x", base: 0, freq: 1.22, amp: 0.010, phase: 0.5 });

    // Hand-tooled western leather belt with prominent oval antiqued brass rodeo buckle
    addWaistBelt(upperPivot, {
      y: 0.012, rx: 0.168, rz: 0.119, height: 0.048, thick: 0.013,
      mat: beltMat, buckleMat: brassMat, ovalRodeo: true
    });

    // Tan/sand western button-up shirt torso
    const torsoGeo = buildGarmentLoft([
      { y: -0.02, rx: 0.158, rz: 0.112, cz: 0.001 },
      { y: 0.10, rx: 0.166, rz: 0.118, cz: 0.004, mod: (t) => 1 + 0.018 * Math.sin(t * 8) },
      { y: 0.22, rx: 0.192, rz: 0.130, cz: 0.007, mod: (t, c, s) => 1 + 0.032 * Math.max(0, s) },
      { y: 0.33, rx: 0.208, rz: 0.125, cz: 0.004 },
      { y: 0.41, rx: 0.198, rz: 0.100, cz: -0.004 },
      { y: 0.452, rx: 0.086, rz: 0.070, cz: -0.004 }
    ], 48, { uvU: 2.5, uvV: 2.2 });
    addMesh(upperPivot, torsoGeo, shirtMat);

    // Darker stitched pointed western shoulder yoke (front twin peaks & rear pointed peak)
    const yokeGeo = buildThickShell(44, 12, (u, v, out) => {
      const a = u * Math.PI * 2; // 0 = front, PI = back
      const ca = Math.cos(a), sa = Math.sin(a);
      const frontPeaks = ca > 0 ? Math.pow(Math.sin(Math.abs(a) * 1.9), 2) * 0.064 * ca : 0;
      const rearPeak = ca < 0 ? Math.pow(-ca, 1.8) * 0.076 : 0;
      const yLow = 0.335 - frontPeaks - rearPeak;
      const y = lerp(yLow, 0.446, v);
      const rx = lerp(0.208, 0.089, Math.pow(v, 1.75)) + 0.006;
      const rz = lerp(0.125, 0.073, Math.pow(v, 1.65)) + 0.006;
      out[0] = sa * rx;
      out[1] = y;
      out[2] = ca * rz + lerp(0.004, -0.004, v);
    }, 0.007, { wrapU: true, uvU: 3.0, uvV: 1.0 });
    addMesh(upperPivot, yokeGeo, yokeMat);

    // Center placket with tiny cream pearl snap buttons
    addMesh(upperPivot, makeBox(0.028, 0.36, 0.009), shirtMat, { pos: [0, 0.21, 0.127], rot: [-0.07, 0, 0] });
    for (let i = 0; i < 4; i++) {
      addMesh(upperPivot, makeSphere(0.0052, 10, 8), pearlMat, { pos: [0, 0.09 + i * 0.074, 0.126 + (i === 2 ? 0.011 : 0.005)], scale: [1, 1, 0.45], cast: false });
    }

    // Twin western flap chest pockets with pearl snap buttons
    for (const s of [-1, 1]) {
      addCurvedPocket(upperPivot, {
        cy: 0.232, cz: 0.006, rx: 0.197, rz: 0.133,
        angCenter: s * 0.47, angHalf: 0.25, height: 0.092,
        mat: shirtMat, stitchMat, flap: true, buttonMat: pearlMat, bottomRound: 0.22
      });
    }

    // Shirt collar stand + folded crimson paisley neckerchief bandana knotted at throat
    const bandCollar = makeTorus(0.072, 0.017, 12, 30);
    addMesh(upperPivot, bandCollar, bandanaMat, { pos: [0, 0.432, 0.005], rot: [Math.PI * 0.5 + 0.16, 0, 0], scale: [1.02, 1.08, 1.15] });
    const bandanaGeo = buildThickShell(20, 16, (u, v, out) => {
      const su = (u - 0.5) * 2;
      const halfAng = lerp(0.06, 0.92, Math.pow(v, 0.72));
      const a = su * halfAng;
      const fold = Math.sin(su * Math.PI * 3.5) * 0.007 * (1 - v);
      const rx = lerp(0.118, 0.136, v);
      const rz = lerp(0.134, 0.094, v) + fold + 0.028;
      out[0] = Math.sin(a) * rx;
      out[1] = lerp(0.248, 0.428, v);
      out[2] = Math.cos(a) * rz;
    }, 0.0075, { uvU: 1.0, uvV: 1.0 });
    addMesh(upperPivot, bandanaGeo, bandanaMat);
    // Compact throat bandana knot
    addMesh(upperPivot, makeSphere(0.021, 14, 12), bandanaMat, { pos: [0, 0.408, 0.106], scale: [1.18, 0.88, 0.82] });

    // Right arm (-X) holding coiled multi-loop twisted hemp lasso against his hip/thigh
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.208, 0.394, -0.002);
    upperPivot.add(rightArmPivot);
    buildClothedArm(rightArmPivot, {
      side: -1,
      shoulder: [0, 0, 0],
      elbow: [-0.088, -0.258, -0.008],
      wrist: [-0.088, -0.478, 0.086],
      gripDirPt: [-0.096, -0.595, 0.115],
      rShoulder: 0.067,
      rElbow: 0.054,
      rCuff: 0.053,
      rWrist: 0.032,
      sleeveMat: shirtMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.24,
      handPose: "gripHoriz",
      handScale: 1.04,
      handRoll: 1.52
    });

    // Coiled multi-loop twisted hemp lasso bound by a leather strap
    const lassoPivot = new THREE.Group();
    lassoPivot.position.set(-0.102, -0.558, 0.096);
    lassoPivot.rotation.set(0.08, 0.32, -0.14);
    rightArmPivot.add(lassoPivot);

    const loopCount = 7;
    for (let i = 0; i < loopCount; i++) {
      const f = (i / (loopCount - 1)) - 0.5;
      const rx = 0.136 + Math.sin(i * 1.9) * 0.011;
      const ry = 0.188 + Math.cos(i * 1.4) * 0.012;
      const pts = [];
      for (let j = 0; j < 28; j++) {
        const a = (j / 28) * Math.PI * 2;
        const spread = Math.pow(Math.sin(a * 0.5), 1.4); // cinched tight at top inside hand!
        pts.push([
          f * (0.044 * (0.38 + spread * 0.95)) + Math.sin(a * 2 + i) * 0.004,
          -ry + Math.cos(a) * ry,
          Math.sin(a) * rx
        ]);
      }
      addMesh(lassoPivot, makeTube(pts, 44, 0.0086, 8, true), lassoMat);
    }
    // Leather saddle-tie keeper strap cinching coils just beside the grip + classic Honda loop eye
    addMesh(lassoPivot, makeTorus(0.028, 0.0072, 8, 22), beltMat, {
      pos: [0, -0.028, 0.058],
      rot: [0.62, 0.15, 0],
      scale: [1.18, 0.85, 1.55]
    });
    addMesh(lassoPivot, makeTorus(0.022, 0.007, 8, 18), lassoMat, {
      pos: [-0.022, -0.078, 0.118],
      rot: [0.3, 1.2, 0.2]
    });
    idleParts.push({ mesh: lassoPivot, axis: "z", base: -0.14, freq: 1.52, amp: 0.028, phase: 0.4 });
    idleParts.push({ mesh: rightArmPivot, axis: "x", base: 0, freq: 1.22, amp: 0.014, phase: 0.2 });

    // Left arm (+X) resting casually thumb-near-belt western stance
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.208, 0.394, -0.002);
    upperPivot.add(leftArmPivot);
    buildClothedArm(leftArmPivot, {
      side: 1,
      shoulder: [0, 0, 0],
      elbow: [0.112, -0.242, -0.012],
      wrist: [0.008, -0.376, 0.126],
      gripDirPt: [-0.075, -0.422, 0.165],
      rShoulder: 0.067,
      rElbow: 0.054,
      rCuff: 0.053,
      rWrist: 0.032,
      sleeveMat: shirtMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.24,
      handPose: "relaxed",
      handScale: 1.04,
      handRoll: -2.10
    });

    // Sculpted Rugged Male Head + Mustache + Short Sideburns + Pinched-Crown Leather Stetson
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.460, 0.004);
    upperPivot.add(headPivot);

    const hd = buildSculptedHead(skinCfg);
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 0.168, 0);
    headPivot.add(headHolder);
    addMesh(headHolder, hd.geo, skinHeadMat);

    addBrowsAndEyes(headHolder, hd, 0x2c1b10, 0xc48b67, hairMat, { stern: true });
    addHairCap(headHolder, hd, hairMat, { pad: 0.007, backDrop: 0.68, frontLine: 0.34 });

    // Crisp short sideburns + tidy short nape hair locks
    for (const s of [-1, 1]) {
      const sbPts = [
        [s * 0.072, 0.020, 0.016],
        [s * 0.073, -0.006, 0.013],
        [s * 0.069, -0.028, 0.011]
      ];
      headHolder.add(H.createHairLock(sbPts, 0.010, 0.006, hairMat, { tSegs: 10, rSegs: 8, flatX: 0.48, flatZ: 1.55 }));
    }
    for (let i = 0; i < 12; i++) {
      const az = lerp(Math.PI * 0.56, Math.PI * 1.44, i / 11);
      const sx = Math.sin(az), cz = Math.cos(az);
      headHolder.add(H.createHairLock([
        [sx * 0.076, 0.032, -0.012 + cz * 0.088],
        [sx * 0.079, -0.004, -0.013 + cz * 0.092],
        [sx * 0.072, -0.034, -0.015 + cz * 0.086]
      ], 0.012, 0.0038, hairMat, { tSegs: 10, rSegs: 8 }));
    }

    // Neat chevron-curve western mustache
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const fk = k / 2;
        headHolder.add(H.createHairLock([
          [s * (0.002 + fk * 0.004), hd.mouthY + 0.0115 - fk * 0.0018, hd.mouthZ + 0.0085 + (1 - fk) * 0.002],
          [s * (0.018 + fk * 0.005), hd.mouthY + 0.0095 - fk * 0.0025, hd.mouthZ + 0.0045 - fk * 0.002],
          [s * (0.032 + fk * 0.006), hd.mouthY - 0.0035 - fk * 0.0045, hd.mouthZ - 0.0095 - fk * 0.003]
        ], 0.0078, 0.0024, hairMat, { tSegs: 12, rSegs: 8, flatX: 1.2, flatZ: 0.72 }));
      }
    }

    // Classic pinched-crown upturned-brim dark saddle-leather cowboy hat (cattleman Stetson)
    const hatGrp = new THREE.Group();
    hatGrp.position.set(0, 0.064, -0.008);
    hatGrp.rotation.x = 0.05; // confident low front shade tilt
    headHolder.add(hatGrp);

    const stetsonGeo = buildThickShell(56, 30, (u, v, out) => {
      const a = u * Math.PI * 2;
      const sa = Math.sin(a), ca = Math.cos(a);
      let rx, rz, y;
      if (v <= 0.48) {
        const t = v / 0.48; // 0 = outer rim, 1 = crown base
        const fOut = 1 - t;
        rx = lerp(0.215, 0.090, t);
        rz = lerp(0.252, 0.109, t);
        // Steep curled taco upturned lateral sides + swooping dipped front/rear brim
        const sideCurl = Math.pow(Math.abs(sa), 1.6) * 0.088 * Math.pow(fOut, 1.55);
        const frontDip = -Math.pow(Math.max(0, ca), 1.8) * 0.038 * Math.pow(fOut, 1.35);
        const backDip = -Math.pow(Math.max(0, -ca), 1.8) * 0.024 * Math.pow(fOut, 1.35);
        const rollIn = Math.pow(Math.abs(sa), 2.2) * 0.032 * Math.pow(fOut, 2.2);
        rx -= rollIn;
        y = sideCurl + frontDip + backDip;
      } else if (v <= 0.86) {
        const t = (v - 0.48) / 0.38;
        const frontPinch = ca > 0.15
          ? Math.exp(-Math.pow((Math.abs(a) - 0.56) / 0.36, 2)) * 0.022 * Math.pow(Math.sin(t * Math.PI * 0.85), 1.2)
          : 0;
        rx = lerp(0.090, 0.072, Math.pow(t, 1.15)) - frontPinch;
        rz = lerp(0.109, 0.094, Math.pow(t, 1.12));
        y = t * 0.128;
      } else {
        const t = (v - 0.86) / 0.14;
        const radFrac = lerp(1.0, 0.03, t);
        rx = 0.072 * radFrac;
        rz = 0.094 * radFrac;
        const xNorm = sa * radFrac;
        // Authentic center cattleman crease trough running front-to-back
        const trough = -0.028 * Math.exp(-(xNorm * xNorm) / 0.22);
        const ridge = 0.014 * Math.exp(-Math.pow((Math.abs(xNorm) - 0.72) / 0.34, 2));
        y = 0.128 + trough + ridge;
      }
      out[0] = sa * rx;
      out[1] = y;
      out[2] = ca * rz;
    }, 0.0068, { wrapU: true, uvU: 4, uvV: 2.5 });
    addMesh(hatGrp, stetsonGeo, hatLeatherMat);

    // Braided horsehair hatband (twin intertwined alternating dark & cream helical strands + brass keeper)
    for (let strand = 0; strand < 2; strand++) {
      const bPts = [];
      const phase = strand * Math.PI;
      for (let i = 0; i < 64; i++) {
        const f = i / 64;
        const a = f * Math.PI * 2;
        const twist = f * Math.PI * 2 * 18 + phase;
        const rOff = 0.0032 * Math.cos(twist);
        const yOff = 0.0046 * Math.sin(twist);
        bPts.push([Math.sin(a) * (0.095 + rOff), 0.015 + yOff, Math.cos(a) * (0.114 + rOff)]);
      }
      addMesh(hatGrp, makeTube(bPts, 76, 0.0048, 7, true), strand === 0 ? horseDarkMat : horseLightMat);
    }
    addMesh(hatGrp, makeBox(0.012, 0.020, 0.024), brassMat, { pos: [0.096, 0.015, 0.018], rot: [0, 0.18, 0] });

    idleParts.push({ mesh: headPivot, axis: "y", base: 0.04, freq: 0.56, amp: 0.045, phase: 1.1 });
    idleParts.push({ mesh: headPivot, axis: "x", base: 0.01, freq: 0.94, amp: 0.012, phase: 0.3 });

    return finishCharacter(root, idleParts);
  }

  // ============================================================================
  // 4. SHEPHERD — Salt-and-Pepper Hair/Beard, Moss Tunic, Wool Cloak & Crook
  // ============================================================================
  function buildShepherd() {
    const root = new THREE.Group();
    const idleParts = [];

    const skinCfg = {
      gender: "male",
      resolution: 92,
      skinBase: [0.87, 0.70, 0.59],
      skinBlush: [0.86, 0.54, 0.47],
      skinShadow: [0.66, 0.49, 0.40],
      lipColor: [0.69, 0.46, 0.41],
      stubbleColor: [0.58, 0.56, 0.54],
      stubbleAmt: 0.22,
      jawSquare: 0.96,
      browHeavy: 1.06,
      smileLift: 0.0032,
      ageLines: 0.88
    };

    const skinHeadMat = makeSkinMat(0xf4dcd0);
    const tunicMat = makeFabricMat({
      map: makeLinenTex("moss_tunic", "#3b5237", "rgba(182,198,166,0.10)", "rgba(22,34,20,0.16)", 401, 3, 4),
      roughness: 0.93, sheen: 0.24, nScale: 0.26
    });
    const cloakMat = makeFabricMat({
      micro: "wool",
      map: makeWoolCloakTex("oatmeal_cloak", "#dfd5c1", "#6c5f4e", "rgba(255,250,240,0.22)", "rgba(116,102,84,0.18)", 402, 4, 3, true),
      roughness: 0.95, sheen: 0.42, sheenRoughness: 0.90, nScale: 0.34
    });
    const hoodMat = makeFabricMat({
      micro: "wool",
      map: makeWoolCloakTex("oatmeal_hood", "#dbd0bc", "#6c5f4e", "rgba(255,250,240,0.20)", "rgba(116,102,84,0.18)", 403, 3, 2, false),
      roughness: 0.95, sheen: 0.40, nScale: 0.34
    });
    const trouserMat = makeFabricMat({
      micro: "wool",
      map: makeWoolCloakTex("taupe_wool", "#746858", "#50463b", "rgba(220,210,196,0.14)", "rgba(56,48,38,0.16)", 404, 3, 4, false),
      roughness: 0.94, sheen: 0.32, nScale: 0.28
    });
    const gaiterMat = makeFabricMat({
      map: makeLinenTex("gaiter_linen", "#cbbda4", "rgba(248,240,224,0.16)", "rgba(110,96,76,0.16)", 405, 3, 4),
      roughness: 0.93, sheen: 0.22, nScale: 0.26
    });
    const leatherMat = makeLeatherMat({
      map: makeLeatherTex("shep_leather", "#5b3b23", "rgba(28,16,8,0.28)", 406),
      roughness: 0.72, nScale: 0.24
    });
    const leatherDarkMat = makeLeatherMat({ color: 0x3f2716, roughness: 0.74 });
    const bootMat = makeLeatherMat({
      map: makeLeatherTex("trail_boot", "#543621", "rgba(26,14,6,0.28)", 407, { muddyBottom: true, repX: 2, repY: 1 }),
      roughness: 0.67, clearcoat: 0.05
    });
    const soleMat = makeLeatherMat({ color: 0x2a211a, roughness: 0.84 });
    const bronzeMat = makeMetalMat(0xa97a3e, { metalness: 0.83, roughness: 0.36, nScale: 0.22 });
    const brassMat = makeMetalMat(0xbe9546, { metalness: 0.84, roughness: 0.34 });
    const crookMat = makeOrganicMat("wood", {
      map: makeAshWoodTex("crook_ash", "#8d6a45", "rgba(62,40,20,0.40)", 408, 2, 6),
      roughness: 0.74, nScale: 0.30
    });
    const hairSaltMat = makeHairMat(makeHairTex("salt_pep_a", "#9e9c98", "#4d4c4b", "#d8d6d1", 409));
    const hairPepMat = makeHairMat(makeHairTex("salt_pep_b", "#646362", "#3a3938", "#b9b7b2", 410));

    // Strapped brown leather trail boots planted flat at y = 0
    for (const s of [-1, 1]) {
      const boot = buildBoot(s, "trail", {
        upper: bootMat,
        shaft: bootMat,
        sole: soleMat,
        heel: soleMat,
        welt: leatherDarkMat,
        cuff: leatherDarkMat,
        strap: leatherDarkMat,
        metal: bronzeMat
      });
      boot.position.set(s * 0.116, 0, s < 0 ? 0.012 : -0.010);
      boot.rotation.y = s * 0.13;
      root.add(boot);
    }

    // Warm taupe wool trousers + rustic lower-leg linen gaiters & spiral leather thong bindings
    const pelvisGeo = buildGarmentLoft([
      { y: 0.79, rx: 0.156, rz: 0.112, cz: -0.004 },
      { y: 0.90, rx: 0.172, rz: 0.122, cz: -0.003 },
      { y: 1.03, rx: 0.165, rz: 0.118, cz: 0.001 }
    ], 38, { uvU: 2.4, uvV: 1.2 });
    addMesh(root, pelvisGeo, trouserMat);

    for (const s of [-1, 1]) {
      const zFoot = s < 0 ? 0.002 : -0.018;
      const legPts = [
        [s * 0.098, 0.87, 0.0],
        [s * 0.110, 0.56, 0.014],
        [s * 0.114, 0.30, -0.006],
        [s * 0.116, 0.165, zFoot]
      ];
      const { geo: legGeo, curve: legCurve } = H.createTaperedLimb(legPts, 0.100, 0.068, 24, 18, {
        uvU: 1.5, uvV: 2.8,
        bulgeFn: (t) => 1.0 + 0.042 * Math.sin(t * Math.PI * 6)
      });
      addMesh(root, legGeo, trouserMat);

      // Linen lower-leg gaiter wrap (y ≈ 0.19 -> 0.44)
      const gaitGeo = buildAscendingLathe([
        [0.066, 0.19],
        [0.068, 0.25],
        [0.077, 0.33],
        [0.079, 0.39],
        [0.075, 0.445]
      ], 26);
      const midP = legCurve.getPoint(0.76);
      addMesh(root, gaitGeo, gaiterMat, { pos: [midP.x, 0, midP.z - 0.006], scale: [0.96, 1.0, 1.04] });

      // Crisscrossing spiral leather gaiter bindings
      for (const dir of [-1, 1]) {
        const bindPts = [];
        for (let i = 0; i <= 26; i++) {
          const f = i / 26;
          const y = lerp(0.205, 0.432, f);
          const a = dir * f * Math.PI * 4.4;
          const r = lerp(0.069, 0.080, Math.sin(f * Math.PI * 0.72)) + 0.003;
          bindPts.push([midP.x + Math.sin(a) * r * 0.96, y, midP.z - 0.006 + Math.cos(a) * r * 1.04]);
        }
        addMesh(root, makeTube(bindPts, 38, 0.0044, 6), leatherDarkMat, { cast: false });
      }
    }

    // Upper body pivot
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, 1.02, 0);
    root.add(upperPivot);
    idleParts.push({ mesh: upperPivot, axis: "x", base: 0, freq: 1.15, amp: 0.009, phase: 0.2 });

    // Lower flared skirt of the deep moss-green coarse-woven linen tunic
    const tunicSkirtGeo = buildThickShell(46, 20, (u, v, out) => {
      const a = u * Math.PI * 2;
      const drop = 1 - v;
      const fold = (Math.sin(a * 8 + 0.3) * 0.012 + Math.cos(a * 5 - 0.7) * 0.008) * Math.pow(drop, 0.7);
      const rx = lerp(0.166, 0.232, Math.pow(drop, 0.85)) + fold;
      const rz = lerp(0.120, 0.172, Math.pow(drop, 0.85)) + fold * 0.85;
      out[0] = Math.sin(a) * rx;
      out[1] = -0.34 + v * 0.355;
      out[2] = Math.cos(a) * rz;
    }, 0.009, { wrapU: true, uvU: 3.0, uvV: 1.6 });
    addMesh(upperPivot, tunicSkirtGeo, tunicMat);

    // Upper moss-green linen tunic torso
    const torsoGeo = buildGarmentLoft([
      { y: -0.01, rx: 0.165, rz: 0.119, cz: 0.0, mod: (t) => 1 + 0.025 * Math.sin(t * 9) },
      { y: 0.11, rx: 0.176, rz: 0.126, cz: 0.004, mod: (t) => 1 + 0.020 * Math.sin(t * 7) },
      { y: 0.23, rx: 0.194, rz: 0.134, cz: 0.007 },
      { y: 0.34, rx: 0.204, rz: 0.126, cz: 0.004 },
      { y: 0.415, rx: 0.190, rz: 0.102, cz: -0.004 },
      { y: 0.452, rx: 0.088, rz: 0.072, cz: -0.004 }
    ], 46, { uvU: 2.6, uvV: 2.2 });
    addMesh(upperPivot, torsoGeo, tunicMat);

    // Leather lace-up V-notch collar trim at tunic throat
    for (const s of [-1, 1]) {
      addMesh(upperPivot, makeTube([
        [s * 0.072, 0.440, 0.028],
        [s * 0.036, 0.390, 0.104],
        [s * 0.011, 0.285, 0.137]
      ], 16, 0.0068, 8), leatherDarkMat);
    }
    for (let i = 0; i < 4; i++) {
      const f = i / 3;
      const ly = lerp(0.305, 0.386, f);
      const lx = lerp(0.012, 0.031, f);
      const lz = lerp(0.139, 0.114, f);
      addMesh(upperPivot, makeTube([[-lx, ly - 0.006, lz], [lx, ly + 0.006, lz + 0.002]], 6, 0.0028, 6), leatherMat, { cast: false });
      addMesh(upperPivot, makeTube([[lx, ly - 0.006, lz], [-lx, ly + 0.006, lz + 0.002]], 6, 0.0028, 6), leatherMat, { cast: false });
    }

    // Leather waist belt with forged bronze buckle
    addWaistBelt(upperPivot, {
      y: 0.010, rx: 0.172, rz: 0.125, height: 0.044, thick: 0.012,
      mat: leatherMat, buckleMat: bronzeMat
    });

    // Diagonal worn brown leather cross-body satchel strap & buckled pouch bag on left hip (+X)
    const satStrapPts = [
      [-0.148, 0.432, 0.035],
      [-0.045, 0.265, 0.145],
      [0.098, 0.085, 0.148],
      [0.218, -0.095, 0.042],
      [0.215, -0.102, -0.055],
      [0.102, 0.105, -0.145],
      [-0.048, 0.295, -0.140],
      [-0.148, 0.432, 0.035]
    ];
    const satCurve = new THREE.CatmullRomCurve3(satStrapPts.map((p) => new THREE.Vector3(...p)), true);
    const satStrapGeo = buildThickShell(4, 52, (u, v, out) => {
      const pt = satCurve.getPoint(v);
      const tan = satCurve.getTangent(v);
      const sideV = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(pt.x, 0, pt.z).normalize()).normalize();
      const off = (u - 0.5) * 0.034;
      out[0] = pt.x + sideV.x * off;
      out[1] = pt.y + sideV.y * off;
      out[2] = pt.z + sideV.z * off;
    }, 0.009, { uvU: 0.4, uvV: 6.0 });
    addMesh(upperPivot, satStrapGeo, leatherMat);

    const satchelGrp = new THREE.Group();
    satchelGrp.position.set(0.246, -0.185, -0.012);
    satchelGrp.rotation.set(0.06, 0.12, 0.18);
    upperPivot.add(satchelGrp);
    const pouchGeo = buildGarmentLoft([
      { y: -0.105, rx: 0.042, rz: 0.102 },
      { y: -0.055, rx: 0.052, rz: 0.118 },
      { y: 0.035, rx: 0.049, rz: 0.116 },
      { y: 0.092, rx: 0.042, rz: 0.108 }
    ], 28, { uvU: 2, uvV: 1.5 });
    addMesh(satchelGrp, pouchGeo, leatherMat);
    // Curved fold-over satchel flap + dual strap tabs & brass buckles
    const flapGeo = buildThickShell(16, 14, (u, v, out) => {
      const su = (u - 0.5) * 2;
      const a = lerp(-0.1, Math.PI * 0.62, v);
      const roundBot = (1 - v) * 0.018 * su * su;
      out[0] = Math.cos(a) * 0.056;
      out[1] = 0.052 + Math.sin(a) * 0.062 - (1 - v) * 0.095 + roundBot;
      out[2] = su * 0.118 * (1 - 0.12 * (1 - v) * su * su);
    }, 0.010, { uvU: 1.5, uvV: 1.2 });
    addMesh(satchelGrp, flapGeo, leatherDarkMat);
    for (const sz of [-0.058, 0.058]) {
      addMesh(satchelGrp, makeBox(0.009, 0.092, 0.020), leatherMat, { pos: [0.058, -0.025, sz] });
      addMesh(satchelGrp, makeBox(0.011, 0.024, 0.026), brassMat, { pos: [0.060, -0.046, sz] });
    }

    // Layered draped oatmeal-cream textured highland wool shepherd cloak/shawl with deep vertical folds
    const cloakPivot = new THREE.Group();
    cloakPivot.position.set(0, 0.425, 0);
    upperPivot.add(cloakPivot);

    const cloakGeo = buildThickShell(54, 30, (u, v, out) => {
      // Sweeps asymmetrically from right front clasp (-0.52 rad) around left chest, left shoulder, entire back, to right shoulder (-1.30 rad)
      const a = lerp(-0.46, Math.PI * 1.66, u);
      const drop = 1 - v;
      // Shorter diagonal cutaway over front-right hand holding the crook, full majestic knee drape across left & back
      const backness = smoothstep(clamp((-Math.cos(a) + 0.55) / 1.4, 0, 1));
      const leftness = smoothstep(clamp((Math.sin(a) + 0.35) / 1.1, 0, 1));
      const len = lerp(0.46, 1.06, Math.max(backness, leftness * 0.86));
      const yTop = 0.022 * Math.sin(Math.max(0, Math.sin(a)) * Math.PI) - 0.036 * Math.max(0, Math.cos(a));
      const fold = (
        Math.sin(u * Math.PI * 11) * 0.022 +
        Math.cos(u * Math.PI * 7 + 0.8) * 0.014
      ) * Math.pow(drop, 0.72);
      const rShoulderX = 0.242 * (1 - 0.48 * Math.pow(v, 2.2));
      const rShoulderZ = 0.164 * (1 - 0.42 * Math.pow(v, 2.2));
      const rx = lerp(0.365, rShoulderX, Math.pow(v, 0.76)) + fold;
      const rz = lerp(0.285, rShoulderZ, Math.pow(v, 0.76)) + fold * 0.88;
      out[0] = Math.sin(a) * rx + 0.018 * drop;
      out[1] = yTop - Math.pow(drop, 1.04) * len;
      out[2] = Math.cos(a) * rz - 0.048 * drop;
    }, 0.012, { uvU: 3.4, uvV: 2.2 });
    addMesh(cloakPivot, cloakGeo, cloakMat);

    // Draped shawl collar roll crossing upper chest to the hammered bronze penannular ring pin
    const shawlPts = [
      [-0.125, -0.068, 0.128],
      [-0.015, -0.095, 0.156],
      [0.145, -0.045, 0.132],
      [0.212, 0.008, 0.018],
      [0.148, 0.032, -0.118],
      [0.0, 0.036, -0.145],
      [-0.145, 0.028, -0.112],
      [-0.185, -0.012, 0.016],
      [-0.125, -0.068, 0.128]
    ];
    const { geo: shawlRollGeo } = H.createTaperedLimb(shawlPts, 0.032, 0.032, 34, 12, {
      flatX: 0.72, flatZ: 1.32,
      bulgeFn: (t) => 0.88 + 0.24 * Math.sin(t * Math.PI * 4)
    });
    addMesh(cloakPivot, shawlRollGeo, hoodMat);

    // Relaxed folded wool hood resting in soft bunched crescent ripples across the upper back
    for (let foldI = 0; foldI < 3; foldI++) {
      const f = foldI / 2;
      const hoodPts = [
        [-0.145 + f * 0.018, 0.018 - f * 0.022, -0.045 - f * 0.022],
        [-0.088 + f * 0.008, -0.055 - f * 0.038, -0.165 - f * 0.026],
        [0.0, -0.098 - f * 0.052, -0.205 - f * 0.024],
        [0.088 - f * 0.008, -0.055 - f * 0.038, -0.165 - f * 0.026],
        [0.145 - f * 0.018, 0.018 - f * 0.022, -0.045 - f * 0.022]
      ];
      const { geo: hGeo } = H.createTaperedLimb(hoodPts, 0.026, 0.026, 22, 12, {
        flatX: 0.78, flatZ: 1.28,
        bulgeFn: (t) => 0.65 + 0.62 * Math.sin(t * Math.PI)
      });
      addMesh(cloakPivot, hGeo, hoodMat);
    }

    // Hammered bronze penannular ring cloak pin clasped at right-front collarbone (-X)
    const pinGrp = new THREE.Group();
    pinGrp.position.set(-0.118, -0.068, 0.148);
    pinGrp.rotation.set(-0.22, -0.48, 0.26);
    cloakPivot.add(pinGrp);
    addMesh(pinGrp, makeTorus(0.027, 0.0056, 12, 28, Math.PI * 1.78), bronzeMat);
    addMesh(pinGrp, makeSphere(0.0082, 10, 8), bronzeMat, { pos: [0.027, 0, 0] });
    addMesh(pinGrp, makeSphere(0.0082, 10, 8), bronzeMat, { pos: [0.021, -0.017, 0] });
    addMesh(pinGrp, makeCyl(0.0026, 0.0044, 0.088, 10), bronzeMat, { pos: [0.004, 0.002, 0.006], rot: [0, 0, -0.92] });
    idleParts.push({ mesh: cloakPivot, axis: "x", base: 0, freq: 1.15, amp: 0.012, phase: 0.9 });

    // Full-sleeve moss-green tunic arms (right arm -X holds upright knotted shepherd's crook)
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.202, 0.388, 0.002);
    upperPivot.add(rightArmPivot);
    buildClothedArm(rightArmPivot, {
      side: -1,
      shoulder: [0, 0, 0],
      elbow: [-0.110, -0.242, 0.024],
      wrist: [-0.142, -0.342, 0.148],
      gripDirPt: [-0.154, -0.346, 0.268],
      rShoulder: 0.069,
      rElbow: 0.056,
      rCuff: 0.044,
      rWrist: 0.032,
      sleeveMat: tunicMat,
      cuffMat: leatherDarkMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: false,
      handPose: "gripVert",
      handScale: 1.02,
      handRoll: 1.48
    });
    idleParts.push({ mesh: rightArmPivot, axis: "x", base: 0, freq: 1.15, amp: 0.007, phase: 0.4 });

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.202, 0.388, 0.002);
    upperPivot.add(leftArmPivot);
    buildClothedArm(leftArmPivot, {
      side: 1,
      shoulder: [0, 0, 0],
      elbow: [0.072, -0.258, 0.012],
      wrist: [0.048, -0.495, 0.088],
      gripDirPt: [0.025, -0.610, 0.105],
      rShoulder: 0.069,
      rElbow: 0.056,
      rCuff: 0.044,
      rWrist: 0.032,
      sleeveMat: tunicMat,
      cuffMat: leatherDarkMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: false,
      handPose: "relaxed",
      handScale: 1.02,
      handRoll: -1.48
    });
    idleParts.push({ mesh: leftArmPivot, axis: "x", base: 0, freq: 1.18, amp: 0.018, phase: 1.7 });

    // Calm Elder-Adult Bearded Head + Wavy Salt-and-Pepper Hair & Full Trimmed Beard via H.createHairLock
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.456, 0.004);
    upperPivot.add(headPivot);

    const hd = buildSculptedHead(skinCfg);
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 0.168, 0);
    headPivot.add(headHolder);
    addMesh(headHolder, hd.geo, skinHeadMat);

    addBrowsAndEyes(headHolder, hd, 0x4b4638, 0xd3a388, hairSaltMat, { bushy: true });
    addHairCap(headHolder, hd, hairPepMat, { pad: 0.010, backDrop: 0.74, frontLine: 0.36 });

    // 32 layered wavy salt-and-pepper crown, temple & collar-length nape locks
    const sRng = H.mulberry32(411);
    for (let i = 0; i < 12; i++) {
      const f = i / 11;
      const sideH = f < 0.5 ? -1 : 1;
      const spread = (f - 0.44) * 2;
      const zStart = lerp(0.052, -0.058, Math.abs(spread) * 0.75);
      const pts = [
        [spread * 0.018, 0.118, zStart],
        [sideH * (0.062 + sRng() * 0.014), 0.095 - sRng() * 0.015, zStart - 0.025],
        [sideH * (0.088 + sRng() * 0.008), 0.028, zStart - 0.048],
        [sideH * (0.084 + sRng() * 0.008), -0.052 - sRng() * 0.024, zStart - 0.064]
      ];
      headHolder.add(H.createHairLock(pts, 0.019, 0.0055, i % 2 === 0 ? hairSaltMat : hairPepMat, {
        tSegs: 10, rSegs: 6, twist: sideH * (1.2 + sRng() * 0.9)
      }));
    }
    for (let i = 0; i < 20; i++) {
      const f = i / 19;
      const az = lerp(Math.PI * 0.34, Math.PI * 1.66, f);
      const sx = Math.sin(az), cz = Math.cos(az);
      const waveX = Math.sin(i * 1.9) * 0.010;
      const len = 0.095 + 0.048 * Math.pow(Math.max(0, -cz), 0.9) + sRng() * 0.020;
      const pts = [
        [sx * 0.076, 0.058, -0.012 + cz * 0.092],
        [sx * 0.091 + waveX, 0.006, -0.014 + cz * 0.105],
        [sx * 0.095 - waveX, 0.058 - len * 0.72, -0.016 + cz * 0.109],
        [sx * 0.088 + waveX, 0.058 - len, -0.018 + cz * 0.114]
      ];
      headHolder.add(H.createHairLock(pts, 0.0155, 0.0042, i % 3 === 0 ? hairPepMat : hairSaltMat, {
        tSegs: 9, rSegs: 6, twist: (sRng() - 0.5) * 1.8
      }));
    }

    // Full trimmed dignified salt-and-pepper beard via sculpted core + 28 H.createHairLock strands
    const beardCore = makeSphere(0.066, 22, 16);
    addMesh(headHolder, beardCore, hairPepMat, { pos: [0, -0.094, 0.036], scale: [0.91, 0.92, 0.85] });
    for (let layer = 0; layer < 2; layer++) {
      const cnt = layer === 0 ? 16 : 12;
      for (let i = 0; i < cnt; i++) {
        const su = (i / (cnt - 1)) * 2 - 1;
        const a = su * (layer === 0 ? 1.24 : 0.88);
        const rB = layer === 0 ? 0.062 : 0.067;
        const yTop = lerp(-0.058, -0.020, Math.abs(su)) - layer * 0.016;
        const drop = (0.096 - 0.046 * su * su) * (layer === 0 ? 1.0 : 0.88);
        const cx0 = Math.sin(a) * rB;
        const cz0 = 0.020 + Math.cos(a) * (rB * 0.96);
        headHolder.add(H.createHairLock([
          [cx0, yTop, cz0],
          [cx0 * 1.03, yTop - drop * 0.52, cz0 + 0.015 * (1 - Math.abs(su) * 0.5)],
          [cx0 * 0.62, yTop - drop, cz0 + 0.004 * (1 - su * su)]
        ], 0.015, 0.004, (i + layer) % 3 === 0 ? hairPepMat : hairSaltMat, {
          tSegs: 10, rSegs: 6, twist: -su * 0.85
        }));
      }
    }
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        headHolder.add(H.createHairLock([
          [s * 0.003, hd.mouthY + 0.011 - k * 0.002, hd.mouthZ + 0.009 + k * 0.003],
          [s * 0.020, hd.mouthY + 0.008 - k * 0.003, hd.mouthZ + 0.004],
          [s * 0.036, hd.mouthY - 0.012 - k * 0.004, hd.mouthZ - 0.012]
        ], 0.010, 0.0034, k === 0 ? hairSaltMat : hairPepMat, { tSegs: 8, rSegs: 6 }));
      }
    }

    idleParts.push({ mesh: headPivot, axis: "y", base: 0.02, freq: 0.52, amp: 0.046, phase: 0.6 });
    idleParts.push({ mesh: headPivot, axis: "x", base: 0, freq: 0.88, amp: 0.013, phase: 1.5 });

    // Iconic Prop: Tall hand-carved knotted ash-wood shepherd's crook with graceful spiral top hook
    const cx = -0.356, cz = 0.228;
    const crookPts = [
      [cx, 0.008, cz],
      [cx + 0.012, 0.36, cz - 0.008],
      [cx - 0.008, 0.72, cz + 0.006],
      [cx + 0.004, 1.07, cz - 0.002],
      [cx - 0.010, 1.42, cz + 0.004],
      [cx - 0.004, 1.69, cz + 0.002],
      // Graceful forward spiral hook curve (peak ~1.885 m)
      [cx - 0.006, 1.815, cz + 0.024],
      [cx - 0.008, 1.878, cz + 0.088],
      [cx - 0.008, 1.845, cz + 0.162],
      [cx - 0.006, 1.768, cz + 0.194],
      [cx - 0.005, 1.706, cz + 0.164],
      [cx - 0.005, 1.702, cz + 0.118],
      [cx - 0.005, 1.742, cz + 0.102]
    ];
    const { geo: crookGeo } = H.createTaperedLimb(crookPts, 0.0175, 0.0095, 52, 14, {
      capEnds: true,
      ridgeAmp: 0.026,
      ridgeFreq: 22,
      bulgeFn: (t) => 1.0
        + 0.14 * Math.exp(-Math.pow((t - 0.18) * 32, 2))
        + 0.13 * Math.exp(-Math.pow((t - 0.37) * 30, 2))
        + 0.12 * Math.exp(-Math.pow((t - 0.62) * 28, 2))
        + 0.09 * Math.exp(-Math.pow((t - 0.74) * 30, 2))
    });
    addMesh(root, crookGeo, crookMat);
    // Finial rounded curl tip & iron ground ferrule cap touching y = 0.000
    addMesh(root, makeSphere(0.0125, 14, 12), crookMat, { pos: [cx - 0.005, 1.746, cz + 0.101] });
    addMesh(root, makeCyl(0.018, 0.017, 0.024, 16), bronzeMat, { pos: [cx, 0.012, cz] });
    // Wrapped leather mid-shaft hand grip right inside his right hand
    for (let i = 0; i < 6; i++) {
      addMesh(root, makeTorus(0.0185, 0.0036, 8, 18), leatherDarkMat, {
        pos: [cx + 0.002, 0.995 + i * 0.017, cz],
        rot: [Math.PI * 0.5 + 0.18, 0, 0]
      });
    }

    return finishCharacter(root, idleParts);
  }

  // ============================================================================
  // 5. GARDENER — Freckles, Bucket Hat, Striped Shirt, Waxed Apron, Tools & Can
  // ============================================================================
  function buildGardener() {
    const root = new THREE.Group();
    const idleParts = [];

    const skinCfg = {
      gender: "female",
      resolution: 92,
      skinBase: [0.92, 0.76, 0.65],
      skinBlush: [0.92, 0.56, 0.49],
      skinShadow: [0.73, 0.54, 0.44],
      lipColor: [0.81, 0.46, 0.42],
      jawSquare: 0.78,
      browHeavy: 0.56,
      noseLen: 0.87,
      noseWidth: 0.83,
      smileLift: 0.0064,
      freckles: 0.95
    };

    const skinHeadMat = makeSkinMat(0xfae2d4);
    const skinArmMat = makeForearmSkinMat(makeSkinForearmTex("gardener", "#eac2a6", "rgba(202,142,110,0.10)", 501));
    const shirtMat = makeFabricMat({ map: makeStripedShirtTex(4, 3), roughness: 0.88, sheen: 0.22, nScale: 0.15 });
    const apronMat = makeFabricMat({
      map: makeLinenTex("wax_sage", "#567452", "rgba(210,224,200,0.10)", "rgba(32,48,30,0.15)", 502, 3, 3),
      roughness: 0.86, sheen: 0.18, nScale: 0.22
    });
    const apronTailMat = makeFabricMat({ color: 0x4f6c4b, roughness: 0.86, sheen: 0.18, doubleSide: true });
    const apronTrimMat = makeFabricMat({ color: 0xc8bfa6, roughness: 0.90 });
    const webStrapMat = makeFabricMat({
      map: makeLinenTex("cotton_web", "#b8aa8f", "rgba(255,250,238,0.16)", "rgba(92,80,62,0.16)", 503, 1, 5),
      roughness: 0.92, sheen: 0.20
    });
    const trouserMat = makeFabricMat({
      map: makeLinenTex("charcoal_work", "#35393e", "rgba(160,168,176,0.08)", "rgba(14,16,20,0.18)", 504, 3, 4),
      roughness: 0.91, sheen: 0.18, nScale: 0.22
    });
    const trouserCuffMat = makeFabricMat({ color: 0x43484e, roughness: 0.92 });
    const bucketMat = makeFabricMat({
      map: makeLinenTex("khaki_bucket", "#c1b08b", "rgba(248,240,222,0.16)", "rgba(104,90,64,0.16)", 505, 4, 3),
      roughness: 0.90, sheen: 0.20, nScale: 0.22
    });
    const bucketStitchMat = makeFabricMat({ color: 0x7e6e4f, roughness: 0.92 });
    const wellyMat = makeRubberMat(0x4b5f3a);
    const wellySoleMat = makeLeatherMat({ color: 0xdcd5c2, roughness: 0.82, clearcoat: 0.0 });
    const brassMat = makeMetalMat(0xc89e4b, { metalness: 0.84, roughness: 0.30 });
    const brassRoseFaceMat = makeMetalMat(0xffffff, { map: makeBrassRoseFaceTex(), metalness: 0.80, roughness: 0.36 });
    const galvMat = makeMetalMat(0xffffff, { map: makeGalvanizedTex(), metalness: 0.81, roughness: 0.36, nScale: 0.14 });
    const canDarkMat = makeMetalMat(0x2d3236, { metalness: 0.78, roughness: 0.42 });
    const steelMat = makeMetalMat(0xb0b7bc, { metalness: 0.86, roughness: 0.28 });
    const shearGripMat = makeRubberMat(0xc85532);
    const woodMat = makeOrganicMat("wood", { map: makeAshWoodTex("trowel_ash", "#b88e5b", "rgba(92,62,32,0.34)", 506, 2, 3), roughness: 0.70 });
    const seedMat = makeFabricMat({ map: makeSeedPacketTex(), roughness: 0.88, sheen: 0.08 });
    const hairMat = makeHairMat(makeHairTex("auburn_dark", "#5d2618", "#3a150c", "#8e3f27", 507));
    const hairBrightMat = makeHairMat(makeHairTex("auburn_hi", "#74311e", "#491b0f", "#a64c2f", 508));

    // Olive-green rubber Wellington rain boots with cream treaded lug soles & tiny top strap buckles
    for (const s of [-1, 1]) {
      const boot = buildBoot(s, "welly", {
        upper: wellyMat,
        shaft: wellyMat,
        sole: wellySoleMat,
        heel: wellySoleMat,
        welt: wellySoleMat,
        cuff: wellyMat,
        metal: steelMat
      });
      boot.position.set(s * 0.104, 0, s < 0 ? 0.014 : -0.008);
      boot.rotation.y = s * 0.13;
      root.add(boot);
    }

    // Rolled dark-charcoal work trousers sitting just above Welly collars
    const hipGeo = buildGarmentLoft([
      { y: 0.76, rx: 0.146, rz: 0.104, cz: -0.004 },
      { y: 0.85, rx: 0.168, rz: 0.116, cz: -0.005 },
      { y: 0.93, rx: 0.156, rz: 0.109, cz: -0.002 },
      { y: 1.01, rx: 0.130, rz: 0.094, cz: 0.001 }
    ], 42, { uvU: 2.4, uvV: 1.2 });
    addMesh(root, hipGeo, trouserMat);

    for (const s of [-1, 1]) {
      const legPts = [
        [s * 0.089, 0.84, -0.002],
        [s * 0.097, 0.55, 0.012],
        [s * 0.102, 0.34, -0.008]
      ];
      const { geo: legGeo } = H.createTaperedLimb(legPts, 0.092, 0.068, 24, 24, {
        uvU: 1.5, uvV: 2.2,
        bulgeFn: (t) => 1.0 + 0.036 * Math.sin(t * Math.PI * 4.5)
      });
      addMesh(root, legGeo, trouserMat);
      // Thick rolled charcoal cuff resting neatly above boot shaft (y ≈ 0.355)
      addMesh(root, makeCyl(0.074, 0.076, 0.044, 26), trouserCuffMat, {
        pos: [s * 0.103, 0.358, s < 0 ? -0.002 : -0.014]
      });
      addMesh(root, makeTorus(0.074, 0.006, 8, 24), trouserCuffMat, {
        pos: [s * 0.103, 0.379, s < 0 ? -0.002 : -0.014],
        rot: [Math.PI * 0.5, 0, 0],
        cast: false
      });
    }

    // Upper body pivot
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, 1.00, 0);
    root.add(upperPivot);
    idleParts.push({ mesh: upperPivot, axis: "x", base: 0, freq: 1.38, amp: 0.010, phase: 0.1 });

    // Soft blue-and-white fine-striped cotton shirt torso
    const shirtGeo = buildGarmentLoft([
      { y: -0.02, rx: 0.128, rz: 0.093, cz: 0.002 },
      { y: 0.09, rx: 0.138, rz: 0.099, cz: 0.004 },
      { y: 0.20, rx: 0.155, rz: 0.116, cz: 0.014, mod: (t, c, s) => 1 + 0.048 * Math.pow(Math.max(0, s), 1.4) },
      { y: 0.29, rx: 0.164, rz: 0.106, cz: 0.007 },
      { y: 0.365, rx: 0.160, rz: 0.087, cz: -0.003 },
      { y: 0.408, rx: 0.072, rz: 0.062, cz: -0.003 }
    ], 48, { uvU: 2.8, uvV: 2.2 });
    addMesh(upperPivot, shirtGeo, shirtMat);

    // Casual open striped shirt collar wings
    for (const s of [-1, 1]) {
      const colGeo = buildThickShell(12, 8, (u, v, out) => {
        const a = s * lerp(0.28, 2.65, u);
        const drop = (1 - v) * lerp(0.056, 0.032, u);
        const flare = (1 - v) * lerp(0.032, 0.022, u);
        out[0] = Math.sin(a) * (0.057 + flare);
        out[1] = 0.415 - drop;
        out[2] = Math.cos(a) * (0.055 + flare);
      }, 0.0065, { uvU: 1.0, uvV: 0.5 });
      addMesh(upperPivot, colGeo, shirtMat);
    }

    // Sage-green heavy waxed-canvas gardening apron (contoured skirt + upper bib + webbing neck/waist straps)
    const apronGeo = buildThickShell(40, 28, (u, v, out) => {
      const su = (u - 0.5) * 2;
      let y, halfAng, rx, rz;
      if (v <= 0.58) {
        const t = v / 0.58; // 0 = lower hem (-0.42), 1 = waist (0.01)
        const drop = 1 - t;
        y = lerp(-0.425, 0.012, t);
        halfAng = lerp(1.98, 1.82, t);
        const ripple = Math.sin(su * Math.PI * 5) * 0.009 * drop;
        rx = lerp(0.198, 0.138, Math.pow(t, 0.78)) + ripple;
        rz = lerp(0.150, 0.104, Math.pow(t, 0.78)) + ripple;
      } else {
        const t = (v - 0.58) / 0.42; // 0 = waist (0.012), 1 = bib top (0.312)
        y = lerp(0.012, 0.312, t);
        halfAng = lerp(1.08, 0.56, smoothstep(t));
        rx = lerp(0.141, 0.166, t) + 0.009;
        rz = lerp(0.107, 0.125, Math.sin(t * Math.PI * 0.65)) + 0.013;
      }
      const a = su * halfAng;
      out[0] = Math.sin(a) * rx;
      out[1] = y;
      out[2] = 0.005 + Math.cos(a) * rz;
    }, 0.0085, { uvU: 2.2, uvV: 2.6 });
    addMesh(upperPivot, apronGeo, apronMat);

    // Cotton webbing apron neck loop strap with brass grommets
    const neckStrapPts = [
      [-0.088, 0.308, 0.118],
      [-0.086, 0.395, 0.072],
      [-0.068, 0.426, -0.025],
      [0.0, 0.422, -0.068],
      [0.068, 0.426, -0.025],
      [0.086, 0.395, 0.072],
      [0.088, 0.308, 0.118]
    ];
    addMesh(upperPivot, makeTube(neckStrapPts, 36, 0.0095, 8), webStrapMat, { scale: [1, 1, 0.96] });
    for (const s of [-1, 1]) {
      addMesh(upperPivot, makeTorus(0.008, 0.0028, 8, 16), brassMat, {
        pos: [s * 0.086, 0.300, 0.119],
        rot: [-0.22, s * 0.45, 0]
      });
    }
    // Waist wrap webbing strap + rear apron tie bow
    const waistStrapGeo = buildThickShell(42, 4, (u, v, out) => {
      const a = u * Math.PI * 2;
      out[0] = Math.sin(a) * 0.144;
      out[1] = 0.012 + (v - 0.5) * 0.028;
      out[2] = Math.cos(a) * 0.109;
    }, 0.008, { wrapU: true, uvU: 4, uvV: 0.4 });
    addMesh(upperPivot, waistStrapGeo, webStrapMat);
    addRibbonBow(upperPivot, [0, 0.005, -0.114], [0.18, Math.PI, 0], apronMat, apronTailMat, 0.92);

    // Triple chest & waist utility pockets visibly holding trowel, mini pruning shears & folded seed packet!
    // (1) Chest bib utility pocket + folded botanical seed packet
    addCurvedPocket(upperPivot, {
      cy: 0.212, cz: 0.008, rx: 0.172, rz: 0.136,
      angCenter: 0, angHalf: 0.31, height: 0.090, thick: 0.008,
      mat: apronMat, stitchMat: apronTrimMat, bottomRound: 0.16
    });
    const packet = addMesh(upperPivot, makeBox(0.072, 0.095, 0.006), seedMat, {
      pos: [0.006, 0.272, 0.140],
      rot: [-0.14, 0.06, -0.15]
    });
    packet.castShadow = true;

    // (2) Left waist utility pocket (+X) + tucked wooden-handled metal hand trowel
    addCurvedPocket(upperPivot, {
      cy: -0.145, cz: 0.009, rx: 0.182, rz: 0.140,
      angCenter: 0.40, angHalf: 0.32, height: 0.132, thick: 0.009,
      mat: apronMat, stitchMat: apronTrimMat, bottomRound: 0.18
    });
    const trowelGrp = new THREE.Group();
    trowelGrp.position.set(0.068, -0.072, 0.139);
    trowelGrp.rotation.set(0.18, 0.38, -0.26);
    upperPivot.add(trowelGrp);
    const tHandleGeo = buildAscendingLathe([
      [0.011, 0.018],
      [0.014, 0.052],
      [0.011, 0.088],
      [0.0155, 0.125],
      [0.013, 0.145],
      [0.002, 0.152]
    ], 18);
    addMesh(trowelGrp, tHandleGeo, woodMat);
    addMesh(trowelGrp, makeCyl(0.012, 0.009, 0.026, 14), brassMat, { pos: [0, 0.010, 0] });
    addMesh(trowelGrp, makeCyl(0.0045, 0.0045, 0.044, 10), steelMat, { pos: [0, -0.018, 0] });
    addMesh(trowelGrp, makeCyl(0.026, 0.018, 0.046, 16, 1, false), steelMat, { pos: [0, -0.048, 0], scale: [1.1, 1, 0.34] });

    // (3) Right waist utility pocket (-X) + tucked mini pruning shears (secateurs)
    addCurvedPocket(upperPivot, {
      cy: -0.145, cz: 0.009, rx: 0.182, rz: 0.140,
      angCenter: -0.40, angHalf: 0.32, height: 0.132, thick: 0.009,
      mat: apronMat, stitchMat: apronTrimMat, bottomRound: 0.18
    });
    const shearsGrp = new THREE.Group();
    shearsGrp.position.set(-0.068, -0.078, 0.139);
    shearsGrp.rotation.set(0.16, -0.36, 0.24);
    upperPivot.add(shearsGrp);
    for (const hs of [-1, 1]) {
      const gPts = [
        [hs * 0.005, 0.0, 0],
        [hs * 0.024, 0.055, 0],
        [hs * 0.032, 0.112, 0]
      ];
      addMesh(shearsGrp, makeTube(gPts, 14, 0.0068, 8), shearGripMat);
      addMesh(shearsGrp, makeBox(0.009, 0.038, 0.003), steelMat, { pos: [hs * 0.005, -0.024, hs * 0.0015], rot: [0, 0, -hs * 0.16] });
    }
    addMesh(shearsGrp, makeCyl(0.0062, 0.0062, 0.009, 12), brassMat, { pos: [0, 0.0, 0], rot: [Math.PI * 0.5, 0, 0] });

    // Pushed-up striped shirt arms (right arm -X carries galvanized watering can hovering above the ground)
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.168, 0.350, -0.002);
    upperPivot.add(rightArmPivot);
    buildClothedArm(rightArmPivot, {
      side: -1,
      shoulder: [0, 0, 0],
      elbow: [-0.092, -0.245, -0.008],
      wrist: [-0.128, -0.468, 0.044],
      gripDirPt: [-0.142, -0.585, 0.058],
      rShoulder: 0.056,
      rElbow: 0.044,
      rCuff: 0.044,
      rWrist: 0.026,
      sleeveMat: shirtMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.34,
      handPose: "gripHoriz",
      handScale: 0.90,
      handRoll: 1.54
    });

    // Iconic Prop: Sculpted galvanized-steel watering can with arched bail handle, tapered long spout & warm brass spray rose
    const canPivot = new THREE.Group();
    canPivot.position.set(-0.156, -0.538, 0.048); // pivot right inside her curled palm gripping top bail!
    canPivot.rotation.set(0.08, 0.08, -0.10);
    rightArmPivot.add(canPivot);

    const canCenterY = -0.235;
    // Strictly ascending galvanized steel body with raised embossed stiffening ribs
    const canBodyGeo = buildAscendingLathe([
      [0.004, -0.118],
      [0.104, -0.118],
      [0.110, -0.106],
      [0.105, -0.050],
      [0.109, -0.042],
      [0.103, -0.034],
      [0.097, 0.038],
      [0.101, 0.046],
      [0.095, 0.054],
      [0.089, 0.112],
      [0.095, 0.118]
    ], 36);
    addMesh(canPivot, canBodyGeo, galvMat, { pos: [0, canCenterY, 0] });
    // Recessed shadowed dark interior mouth disc
    addMesh(canPivot, makeCyl(0.086, 0.084, 0.008, 28), canDarkMat, { pos: [0, canCenterY + 0.106, 0], cast: false });
    // Half-covered front splash guard cowl
    const shroudGeo = buildThickShell(20, 6, (u, v, out) => {
      const a = lerp(-Math.PI * 0.56, Math.PI * 0.56, u);
      const r = lerp(0.015, 0.092, v);
      out[0] = Math.sin(a) * r;
      out[1] = canCenterY + 0.117 + (1 - v) * 0.010;
      out[2] = Math.cos(a) * r * (0.42 + 0.58 * v);
    }, 0.005, { uvU: 1, uvV: 0.6 });
    addMesh(canPivot, shroudGeo, galvMat);
    // Rolled top metal lip bead
    addMesh(canPivot, makeTorus(0.092, 0.0048, 8, 32), galvMat, { pos: [0, canCenterY + 0.117, 0], rot: [Math.PI * 0.5, 0, 0] });

    // Sweeping arched top/rear tubular bail handle passing squarely through pivot (0, 0, 0) in hand
    const bailPts = [
      [0, canCenterY + 0.114, 0.068],
      [0, -0.024, 0.066],
      [0, 0.002, 0.0],
      [0, -0.024, -0.088],
      [0, canCenterY + 0.062, -0.158],
      [0, canCenterY - 0.045, -0.160],
      [0, canCenterY - 0.092, -0.102]
    ];
    addMesh(canPivot, makeTube(bailPts, 40, 0.0092, 10, false), galvMat);

    // Long tapered straight-angled front spout + cross-brace stabilizing strut
    const spoutPts = [
      [0, canCenterY - 0.072, 0.092],
      [0, canCenterY + 0.018, 0.188],
      [0, canCenterY + 0.112, 0.278]
    ];
    const { geo: spoutGeo } = H.createTaperedLimb(spoutPts, 0.025, 0.0115, 22, 18);
    addMesh(canPivot, spoutGeo, galvMat);
    addMesh(canPivot, makeCyl(0.0045, 0.0045, 0.145, 8), galvMat, {
      pos: [0, canCenterY + 0.088, 0.168],
      rot: [1.52, 0, 0]
    });

    // Flared warm antiqued brass watering spray rose with perforated hole face plate
    const roseGrp = new THREE.Group();
    roseGrp.position.set(0, canCenterY + 0.114, 0.280);
    roseGrp.rotation.x = 0.78;
    canPivot.add(roseGrp);
    const roseCone = buildAscendingLathe([
      [0.012, 0.0],
      [0.017, 0.012],
      [0.044, 0.046],
      [0.046, 0.052]
    ], 28);
    addMesh(roseGrp, roseCone, brassMat);
    addMesh(roseGrp, makeCyl(0.045, 0.045, 0.004, 28), brassRoseFaceMat, { pos: [0, 0.052, 0] });

    idleParts.push({ mesh: canPivot, axis: "x", base: 0.08, freq: 1.48, amp: 0.026, phase: 0.6 });
    idleParts.push({ mesh: rightArmPivot, axis: "x", base: 0, freq: 1.38, amp: 0.014, phase: 0.1 });

    // Relaxed left arm (+X)
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.168, 0.350, -0.002);
    upperPivot.add(leftArmPivot);
    buildClothedArm(leftArmPivot, {
      side: 1,
      shoulder: [0, 0, 0],
      elbow: [0.072, -0.242, -0.010],
      wrist: [0.068, -0.455, 0.068],
      gripDirPt: [0.055, -0.568, 0.095],
      rShoulder: 0.056,
      rElbow: 0.044,
      rCuff: 0.044,
      rWrist: 0.026,
      sleeveMat: shirtMat,
      skinForearmMat: skinArmMat,
      skinHandMat: skinHeadMat,
      skinCfg,
      rolled: true,
      rollFrac: 0.34,
      handPose: "relaxed",
      handScale: 0.90,
      handRoll: -1.45
    });
    idleParts.push({ mesh: leftArmPivot, axis: "x", base: 0, freq: 1.38, amp: 0.022, phase: 1.9 });

    // Sculpted Bright Friendly Freckled Female Head + Dark-Auburn Shoulder Curls + Khaki Bucket Hat
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.415, 0.002);
    upperPivot.add(headPivot);

    const hd = buildSculptedHead(skinCfg);
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 0.158, 0);
    headPivot.add(headHolder);
    addMesh(headHolder, hd.geo, skinHeadMat);

    addBrowsAndEyes(headHolder, hd, 0x4f3018, 0xdca98f, hairMat, { female: true, lashes: true });
    addHairCap(headHolder, hd, hairMat, { pad: 0.010, backDrop: 0.78, frontLine: 0.31, earNotch: 0.01 });

    // 28 soft wavy dark-auburn shoulder-length curls peeking warmly beneath the khaki bucket hat
    const gRng = H.mulberry32(509);
    for (let i = 0; i < 28; i++) {
      const f = i / 27;
      const az = lerp(Math.PI * 0.25, Math.PI * 1.75, f);
      const sx = Math.sin(az), cz = Math.cos(az);
      const isFront = cz > 0.25;
      const len = isFront ? (0.145 + gRng() * 0.028) : (0.178 + 0.032 * Math.max(0, -cz) + gRng() * 0.026);
      const ph = i * 1.45;
      const wAmp = 0.015 + gRng() * 0.007;
      const pts = [
        [sx * 0.075, 0.044, -0.010 + cz * 0.088],
        [sx * 0.092 + Math.cos(az) * Math.sin(ph) * wAmp, -0.018, -0.012 + cz * 0.102],
        [sx * 0.104 - Math.cos(az) * Math.sin(ph) * wAmp, -0.082, -0.015 + cz * 0.114],
        [sx * (0.098 + (isFront ? -0.014 : 0.008)), 0.044 - len, -0.014 + cz * (0.108 + (isFront ? 0.012 : 0.018))]
      ];
      headHolder.add(H.createHairLock(pts, 0.0165, 0.0052, i % 2 === 0 ? hairMat : hairBrightMat, {
        tSegs: 12, rSegs: 8, fluteCount: 4, fluteAmp: 0.22, twist: (i % 2 === 0 ? 1 : -1) * (2.6 + gRng() * 1.0)
      }));
    }

    // Stitched khaki-cotton wide-stitch bucket hat
    const hatGrp = new THREE.Group();
    hatGrp.position.set(0, 0.056, -0.012);
    hatGrp.rotation.x = -0.10;
    headHolder.add(hatGrp);

    const bucketGeo = buildThickShell(50, 26, (u, v, out) => {
      const a = u * Math.PI * 2;
      let r, y;
      if (v <= 0.44) {
        const t = v / 0.44;
        r = lerp(0.162, 0.094, t);
        const drop = -0.056 * Math.pow(1 - t, 1.15);
        const gentleWave = Math.sin(a * 4 + 0.5) * 0.0045 * (1 - t);
        y = drop + gentleWave;
      } else if (v <= 0.84) {
        const t = (v - 0.44) / 0.40;
        r = lerp(0.094, 0.081, Math.pow(t, 1.1));
        y = t * 0.088;
      } else {
        const t = (v - 0.84) / 0.16;
        r = lerp(0.081, 0.003, t);
        y = 0.088 + Math.sin(t * Math.PI * 0.5) * 0.008;
      }
      out[0] = Math.sin(a) * r * 0.96;
      out[1] = y;
      out[2] = Math.cos(a) * r * 1.04;
    }, 0.0064, { wrapU: true, uvU: 4, uvV: 2.2 });
    addMesh(hatGrp, bucketGeo, bucketMat);

    // Concentric quilted bucket-hat wide-stitch brim rings + stitched hatband seams + side brass vents
    for (let ring = 0; ring < 5; ring++) {
      const t = 0.10 + (ring / 4) * 0.82;
      const r = lerp(0.162, 0.094, t);
      const y = -0.056 * Math.pow(1 - t, 1.15) + 0.0036;
      addMesh(hatGrp, makeTorus(r, 0.0014, 6, 42), bucketStitchMat, {
        pos: [0, y, 0], rot: [Math.PI * 0.5, 0, 0], scale: [0.96, 1.04, 1.0], cast: false
      });
    }
    addMesh(hatGrp, makeTorus(0.095, 0.0022, 6, 38), bucketStitchMat, {
      pos: [0, 0.008, 0], rot: [Math.PI * 0.5, 0, 0], scale: [0.96, 1.04, 1.0], cast: false
    });
    for (const s of [-1, 1]) {
      for (const oz of [-0.018, 0.018]) {
        addMesh(hatGrp, makeTorus(0.0052, 0.0016, 6, 12), brassMat, {
          pos: [s * 0.087, 0.048, oz], rot: [0, Math.PI * 0.5, 0], cast: false
        });
      }
    }

    idleParts.push({ mesh: headPivot, axis: "y", base: 0.05, freq: 0.68, amp: 0.052, phase: 0.4 });
    idleParts.push({ mesh: headPivot, axis: "x", base: 0.02, freq: 1.12, amp: 0.016, phase: 1.3 });

    return finishCharacter(root, idleParts);
  }

  // ---------- Registry Export ----------
  window.CHARACTER_SPECIES = window.CHARACTER_SPECIES || {};
  Object.assign(window.CHARACTER_SPECIES, {
    farmer: {
      name: "Farmer",
      latin: "Head Homestead Grower",
      color: "#c23b2b",
      sub: "Farm Character · Plaid Flannel & Denim Overalls",
      camera: { theta: 0.36, phi: 1.37, radius: 3.55, target: [0, 1.08, 0] },
      build: buildFarmer
    },
    farmer_woman: {
      name: "Farm Woman",
      latin: "Orchard & Harvest Keeper",
      color: "#d65a31",
      sub: "Farm Character · Sun Hat & Apple Basket",
      camera: { theta: 0.36, phi: 1.37, radius: 3.35, target: [0, 1.03, 0] },
      build: buildFarmerWoman
    },
    rancher: {
      name: "Rancher",
      latin: "Cattle & Horse Herdsman",
      color: "#8c5228",
      sub: "Farm Character · Stetson, Chaps & Lasso",
      camera: { theta: 0.36, phi: 1.37, radius: 3.45, target: [0, 1.05, 0] },
      build: buildRancher
    },
    shepherd: {
      name: "Shepherd",
      latin: "Highland Flock Keeper",
      color: "#9c8f78",
      sub: "Farm Character · Wool Cloak & Wooden Crook",
      camera: { theta: 0.36, phi: 1.37, radius: 3.55, target: [0, 1.08, 0] },
      build: buildShepherd
    },
    gardener: {
      name: "Gardener",
      latin: "Greenhouse & Flower Botanist",
      color: "#4e8a4c",
      sub: "Farm Character · Apron & Watering Can",
      camera: { theta: 0.36, phi: 1.37, radius: 3.35, target: [0, 1.03, 0] },
      build: buildGardener
    }
  });
})();

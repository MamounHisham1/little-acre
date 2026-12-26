(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const GROUND_Y = (H && typeof H.GROUND_Y === "number") ? H.GROUND_Y : 0.155;
  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const clamp = HP.clamp;
  const lerp = HP.lerp;
  const smoothstep = HP.smoothstep;
  const smin = HP.smin;
  const smax = HP.smax;

  // ---------- Fast Exact Primitive Helpers for Inner SDF Loops ----------
  function fastSphere(px, py, pz, cx, cy, cz, r) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }

  function fastEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    const x0 = dx / rx, y0 = dy / ry, z0 = dz / rz;
    const k0 = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
    if (k0 < 1e-7) return -Math.min(rx, ry, rz);
    const x1 = x0 / rx, y1 = y0 / ry, z1 = z0 / rz;
    const k1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
    return k0 * (k0 - 1.0) / k1;
  }

  function fastEllipsoidRotX(px, py, pz, cx, cy, cz, rx, ry, rz, pitch) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    const c = Math.cos(pitch), s = Math.sin(pitch);
    return fastEllipsoid(dx, c * dy + s * dz, -s * dy + c * dz, 0, 0, 0, rx, ry, rz);
  }

  function fastCapsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const denom = bax * bax + bay * bay + baz * baz;
    const t = denom > 1e-10 ? clamp((pax * bax + pay * bay + paz * baz) / denom, 0, 1) : 0;
    const dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }

  function fastRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = bax * bax + bay * bay + baz * baz;
    if (l2 < 1e-10) return Math.sqrt(pax * pax + pay * pay + paz * paz) - Math.max(r1, r2);
    const t = clamp((pax * bax + pay * bay + paz * baz) / l2, 0, 1);
    const dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
    const r = r1 + (r2 - r1) * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }

  function srgbToLin(c) {
    const v = clamp(c, 0, 1);
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  // ---------- Raw Geometry Builders (Deterministic Density & Outward Winding) ----------
  function rawGeo(fn) {
    const g = HP.raw(fn);
    g.userData.hpUpgraded = true;
    return g;
  }

  function seg(n, minN = 6) {
    return Math.max(minN, Math.round(n * HP.preset().segScale));
  }

  function makeBox(w, h, d, radius, bevelSegs = 2) {
    return HP.createBeveledBox(w, h, d, radius, Math.max(1, bevelSegs), 1, 1, 1);
  }

  function makeSphere(r, ws = 24, hs = 18, ps, pl, ts, tl) {
    return rawGeo(() => new HP.Orig.SphereGeometry(r, seg(ws, 6), seg(hs, 4), ps, pl, ts, tl));
  }

  function makeCyl(rt, rb, h, rs = 24, hs = 2, open = false) {
    return rawGeo(() => new HP.Orig.CylinderGeometry(rt, rb, h, seg(rs, 8), Math.max(1, hs), open));
  }

  function makeTorus(r, tube, rs = 12, ts = 32, arc = TAU) {
    return rawGeo(() => new HP.Orig.TorusGeometry(r, tube, seg(rs, 8), seg(ts, 14), arc));
  }

  function makeTube(pts, ts = 28, r = 0.006, rs = 10, closed = false) {
    const v = pts.map((p) => (p && p.isVector3) ? p : new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(v, closed);
    return rawGeo(() => new HP.Orig.TubeGeometry(curve, seg(ts, 10), r, seg(rs, 6), closed));
  }

  // Strictly ascending LatheGeometry (enforces monotonic y bottom-to-top for outward front faces)
  function makeAscendingLathe(pairs, radialSegs = 44, phiStart = 0, phiLength = TAU) {
    const pts = [];
    let prevY = -Infinity;
    for (let i = 0; i < pairs.length; i++) {
      const r = Math.max(0.0005, pairs[i][0]);
      let y = pairs[i][1];
      if (y < prevY) y = prevY;
      prevY = y;
      pts.push(new THREE.Vector2(r, y));
    }
    const rSegs = seg(radialSegs, 14);
    const geo = rawGeo(() => new HP.Orig.LatheGeometry(pts, rSegs, phiStart, phiLength));
    geo.computeVertexNormals();
    if (Math.abs(phiLength - TAU) < 1e-3) {
      const nAttr = geo.attributes.normal;
      const pLen = pts.length;
      for (let j = 0; j < pLen; j++) {
        const a = j, c = rSegs * pLen + j;
        const nx = nAttr.getX(a) + nAttr.getX(c);
        const ny = nAttr.getY(a) + nAttr.getY(c);
        const nz = nAttr.getZ(a) + nAttr.getZ(c);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nAttr.setXYZ(a, nx / nl, ny / nl, nz / nl);
        nAttr.setXYZ(c, nx / nl, ny / nl, nz / nl);
      }
      nAttr.needsUpdate = true;
    }
    return geo;
  }

  // Build contoured open/closed garment shell via strictly ascending LatheGeometry deformed by radiusFn(t, theta)
  // Note: in Three.js LatheGeometry, x = r * sin(phi), z = r * cos(phi), so phi = 0 points straight along +Z!
  function makeDrapedGarment(yBot, yTop, vSteps, uSteps, radiusFn, opts = {}) {
    const phiStart = opts.phiStart ?? 0;
    const phiLength = opts.phiLength ?? TAU;
    const full = Math.abs(phiLength - TAU) < 1e-3;
    const vs = seg(vSteps, 12);
    const us = seg(uSteps, 16);
    const pairs = [];
    for (let j = 0; j <= vs; j++) {
      const t = j / vs;
      pairs.push([0.2, lerp(yBot, yTop, t)]);
    }
    const geo = rawGeo(() => new HP.Orig.LatheGeometry(
      pairs.map((p) => new THREE.Vector2(p[0], p[1])),
      us,
      phiStart,
      phiLength
    ));
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const pLen = vs + 1;
    const capBottom = opts.capBottom === true;
    const capTop = opts.capTop === true;
    const uvU = opts.uvU ?? 1;
    const uvV = opts.uvV ?? 1;
    const zShiftFn = opts.zShiftFn || null;
    const yDipFn = opts.yDipFn || null;

    for (let i = 0; i <= us; i++) {
      const uFrac = i / us;
      const phi = full && i === us ? phiStart : phiStart + uFrac * phiLength;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let j = 0; j <= vs; j++) {
        const t = j / vs;
        const idx = i * pLen + j;
        let rx, rz;
        const res = radiusFn(t, phi, uFrac);
        if (Array.isArray(res)) {
          rx = res[0];
          rz = res[1];
        } else {
          rx = res;
          rz = res;
        }
        if (capBottom && j === 0) { rx = 0.0005; rz = 0.0005; }
        if (capTop && j === vs) { rx = 0.0005; rz = 0.0005; }
        const zOff = zShiftFn ? zShiftFn(t, phi) : 0;
        const yOff = yDipFn ? yDipFn(t, phi) : 0;
        pos.setXYZ(idx, sp * Math.max(0.0005, rx), lerp(yBot, yTop, t) + yOff, cp * Math.max(0.0005, rz) + zOff);
        uv.setXY(idx, uFrac * uvU, t * uvV);
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    if (full) {
      const nAttr = geo.attributes.normal;
      for (let j = 0; j < pLen; j++) {
        const a = j, c = us * pLen + j;
        const nx = nAttr.getX(a) + nAttr.getX(c);
        const ny = nAttr.getY(a) + nAttr.getY(c);
        const nz = nAttr.getZ(a) + nAttr.getZ(c);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nAttr.setXYZ(a, nx / nl, ny / nl, nz / nl);
        nAttr.setXYZ(c, nx / nl, ny / nl, nz / nl);
      }
      nAttr.needsUpdate = true;
    }
    return geo;
  }

  function addMesh(parent, geo, mat, opts = {}) {
    const m = new THREE.Mesh(geo, mat);
    if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2], opts.order || "XYZ");
    if (opts.scale) {
      m.scale.set(Math.abs(opts.scale[0]), Math.abs(opts.scale[1]), Math.abs(opts.scale[2]));
    }
    m.castShadow = opts.castShadow !== false;
    m.receiveShadow = opts.receiveShadow !== false;
    if (opts.name) m.name = opts.name;
    parent.add(m);
    return m;
  }

  // Connect two 3D points with a slender outward-wound cylinder (great for laces, fishing line, pins, struts)
  const _upY = new THREE.Vector3(0, 1, 0);
  function addStrut(parent, a, b, rA, rB, mat, rSegs = 8) {
    const va = a.isVector3 ? a : new THREE.Vector3(a[0], a[1], a[2]);
    const vb = b.isVector3 ? b : new THREE.Vector3(b[0], b[1], b[2]);
    const diff = new THREE.Vector3().subVectors(vb, va);
    const len = diff.length();
    if (len < 1e-5) return null;
    const geo = makeCyl(rB, rA, len, rSegs, 1, false);
    const m = new THREE.Mesh(geo, mat);
    m.position.addVectors(va, vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(_upY, diff.divideScalar(len));
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // Exact grounding helper: puts the bottommost geometry vertex squarely on GROUND_Y = 0.155
  function groundCharacter(root) {
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, false);
    if (Number.isFinite(box.min.y)) {
      root.position.y = GROUND_Y - box.min.y;
    }
    root.updateMatrixWorld(true);
  }

  // ---------- Procedural 256×256 Painted PBR Texture Library (Zero roundRect) ----------
  const texCache = new Map();
  function cachedTex(key, w, h, repX, repY, drawFn) {
    if (texCache.has(key)) return texCache.get(key);
    const tex = H.makePaintedTexture(w, h, drawFn);
    tex.wrapS = repX > 0 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repY > 0 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.repeat.set(Math.abs(repX) || 1, Math.abs(repY) || 1);
    tex.needsUpdate = true;
    texCache.set(key, tex);
    return tex;
  }

  function addWeaveNoise(ctx, w, h, seed, alphaDark, alphaLight, step = 2) {
    const rnd = H.mulberry32(seed);
    for (let y = 0; y < h; y += step) {
      const horiz = (y / step) % 2 === 0;
      ctx.fillStyle = horiz ? `rgba(0,0,0,${alphaDark})` : `rgba(255,255,255,${alphaLight})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += step) {
      const vert = (x / step) % 2 === 1;
      ctx.fillStyle = vert ? `rgba(0,0,0,${alphaDark * 0.85})` : `rgba(255,255,255,${alphaLight * 0.85})`;
      ctx.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 650; i++) {
      const fx = rnd() * w, fy = rnd() * h;
      ctx.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${alphaDark * 0.9})` : `rgba(255,255,255,${alphaLight * 0.9})`;
      ctx.fillRect(fx, fy, 1 + rnd() * 3, 1);
    }
  }

  function getWhiteCottonTex(key = "white_cotton", base = "#f2efe8", repX = 3, repY = 3, flour = false) {
    return cachedTex(`${key}_${repX}_${repY}`, 256, 256, repX, repY, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      addWeaveNoise(ctx, w, h, 211, 0.028, 0.032, 3);
      if (flour) {
        const rnd = H.mulberry32(907);
        for (let i = 0; i < 22; i++) {
          const cx = rnd() * w, cy = rnd() * h, r = 10 + rnd() * 28;
          const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
          g.addColorStop(0, "rgba(255,253,248,0.42)");
          g.addColorStop(0.6, "rgba(250,247,239,0.16)");
          g.addColorStop(1, "rgba(250,247,239,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, TAU);
          ctx.fill();
        }
      }
    });
  }

  function getTickingStripeApronTex() {
    return cachedTex("baker_ticking_apron", 256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = "#ece9df";
      ctx.fillRect(0, 0, w, h);
      // Classic fine navy-and-white baker's ticking stripes
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = "#263650";
        ctx.fillRect(x, 0, 5, h);
        ctx.fillStyle = "#35496a";
        ctx.fillRect(x + 7, 0, 2, h);
        ctx.fillRect(x + 11, 0, 1.5, h);
      }
      addWeaveNoise(ctx, w, h, 313, 0.045, 0.03, 2);
      // Soft organic white flour hand-smudges & dappling
      const rnd = H.mulberry32(733);
      const puffs = [
        [68, 92, 42], [96, 114, 34], [182, 138, 46], [156, 168, 30],
        [62, 194, 36], [126, 78, 28], [204, 86, 26], [116, 198, 40]
      ];
      for (const [cx, cy, r] of puffs) {
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, "rgba(252,249,242,0.74)");
        g.addColorStop(0.45, "rgba(249,245,236,0.44)");
        g.addColorStop(1, "rgba(249,245,236,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 160; i++) {
        const fx = rnd() * w, fy = rnd() * h, fr = 0.8 + rnd() * 2.8;
        ctx.fillStyle = `rgba(255,252,246,${(0.18 + rnd() * 0.42).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, TAU);
        ctx.fill();
      }
    });
  }

  function getHoundstoothTex() {
    return cachedTex("baker_houndstooth", 256, 256, 5, 8, (ctx, w, h) => {
      ctx.fillStyle = "#e6e4de";
      ctx.fillRect(0, 0, w, h);
      const cell = 16;
      for (let gy = 0; gy < h; gy += cell) {
        for (let gx = 0; gx < w; gx += cell) {
          const odd = ((gx / cell) + (gy / cell)) % 2 === 1;
          if (odd) {
            ctx.fillStyle = "#2b2e34";
            ctx.fillRect(gx, gy, cell, cell);
          } else {
            // Diagonal houndstooth tooth ticks
            ctx.fillStyle = "#52565e";
            ctx.beginPath();
            ctx.moveTo(gx, gy + cell);
            ctx.lineTo(gx + cell * 0.5, gy + cell * 0.5);
            ctx.lineTo(gx + cell, gy + cell);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(gx, gy);
            ctx.lineTo(gx + cell * 0.5, gy);
            ctx.lineTo(gx, gy + cell * 0.5);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = odd ? "#1f2228" : "#d8d5cd";
          ctx.fillRect(gx + 2, gy + 2, cell * 0.45, cell * 0.45);
        }
      }
      addWeaveNoise(ctx, w, h, 409, 0.04, 0.03, 2);
    });
  }

  function getSourdoughTex() {
    return cachedTex("sourdough_crust", 256, 256, 1, 1, (ctx, w, h) => {
      // V goes 0 at bottom rim to 1 at crown center (canvas y=255 is bottom, y=0 is crown due to flipY=true)
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, "#9c561d");
      grad.addColorStop(0.32, "#bd7429");
      grad.addColorStop(0.68, "#cf8b3c");
      grad.addColorStop(0.90, "#b6732d");
      grad.addColorStop(1.0, "#8f5420");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      const rnd = H.mulberry32(557);
      // Warm caramelized oven-spring blisters
      for (let i = 0; i < 240; i++) {
        const bx = rnd() * w, by = rnd() * h;
        const br = 2 + rnd() * 9;
        ctx.fillStyle = rnd() < 0.48
          ? `rgba(116,56,14,${(0.14 + rnd() * 0.22).toFixed(2)})`
          : `rgba(226,170,96,${(0.14 + rnd() * 0.20).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(bx, by, br * 1.2, br * 0.8, rnd() * PI, 0, TAU);
        ctx.fill();
      }
      // Artisan dusted white rice-flour halo across upper crown (y = 0..145)
      const fg = ctx.createLinearGradient(0, 0, 0, 175);
      fg.addColorStop(0.0, "rgba(247,239,220,0.78)");
      fg.addColorStop(0.45, "rgba(244,234,212,0.52)");
      fg.addColorStop(0.82, "rgba(240,228,202,0.14)");
      fg.addColorStop(1.0, "rgba(240,228,202,0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, 175);
      for (let i = 0; i < 180; i++) {
        const fx = rnd() * w, fy = rnd() * 170;
        ctx.fillStyle = `rgba(252,247,234,${(0.16 + rnd() * 0.36).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 1 + rnd() * 4.5, 0, TAU);
        ctx.fill();
      }
    });
  }

  function getWoodTex(key, base, streak, dark, seed, repX = 1, repY = 3) {
    return cachedTex(key, 256, 256, repX, repY, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const rnd = H.mulberry32(seed);
      for (let x = 0; x < w; x += 2) {
        const wave = Math.sin(x * 0.14) * 0.5 + 0.5;
        ctx.fillStyle = wave > 0.5 ? streak : dark;
        ctx.globalAlpha = 0.14 + rnd() * 0.18;
        ctx.fillRect(x, 0, 1.8 + rnd() * 1.6, h);
      }
      ctx.globalAlpha = 1.0;
      for (let i = 0; i < 42; i++) {
        const x0 = rnd() * w;
        ctx.strokeStyle = rnd() < 0.5 ? dark : streak;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 0.8 + rnd() * 1.8;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.bezierCurveTo(x0 + (rnd() - 0.5) * 18, h * 0.33, x0 + (rnd() - 0.5) * 18, h * 0.66, x0, h);
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
    });
  }

  function getQuiltedBodiceTex() {
    return cachedTex("dairy_bodice_quilt", 256, 256, 3, 2, (ctx, w, h) => {
      ctx.fillStyle = "#6c242c";
      ctx.fillRect(0, 0, w, h);
      addWeaveNoise(ctx, w, h, 619, 0.055, 0.03, 2);
      const step = 32;
      // Soft padded diamond highlights
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const g = ctx.createRadialGradient(x + step * 0.5, y + step * 0.5, 2, x + step * 0.5, y + step * 0.5, step * 0.52);
          g.addColorStop(0, "rgba(156,64,72,0.28)");
          g.addColorStop(1, "rgba(58,16,22,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x + step * 0.5, y + step * 0.5, step * 0.52, 0, TAU);
          ctx.fill();
        }
      }
      // Diagonal quilted stitching grooves
      ctx.strokeStyle = "rgba(44,12,16,0.62)";
      ctx.lineWidth = 2;
      for (let d = -h; d < w + h; d += step) {
        ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(d, h); ctx.lineTo(d + h, 0); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(182,138,108,0.42)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      for (let d = -h; d < w + h; d += step) {
        ctx.beginPath(); ctx.moveTo(d + 1, 0); ctx.lineTo(d + h + 1, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(d + 1, h); ctx.lineTo(d + h + 1, 0); ctx.stroke();
      }
      ctx.setLineDash([]);
    });
  }

  function getDairySkirtTex() {
    return cachedTex("dairy_skirt_indigo", 256, 256, 4, 1, (ctx, w, h) => {
      ctx.fillStyle = "#3f5d84";
      ctx.fillRect(0, 0, w, h);
      // Subtle vertical woven stripes
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = "rgba(32,48,72,0.34)";
        ctx.fillRect(x, 0, 5, h);
        ctx.fillStyle = "rgba(128,158,196,0.22)";
        ctx.fillRect(x + 8, 0, 2, h);
      }
      // Soft top waist darkening & gentle woven border near bottom hem (canvas y near 256)
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, "rgba(24,36,56,0.30)");
      g.addColorStop(0.22, "rgba(24,36,56,0)");
      g.addColorStop(0.86, "rgba(24,36,56,0)");
      g.addColorStop(1.0, "rgba(20,30,48,0.28)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(222,226,232,0.46)";
      ctx.fillRect(0, h - 22, w, 3);
      ctx.fillRect(0, h - 14, w, 1.5);
      addWeaveNoise(ctx, w, h, 701, 0.04, 0.03, 2);
    });
  }

  function getDairyApronTex() {
    return cachedTex("dairy_apron_embroidered", 256, 256, 2, 1, (ctx, w, h) => {
      ctx.fillStyle = "#f4f0e6";
      ctx.fillRect(0, 0, w, h);
      addWeaveNoise(ctx, w, h, 719, 0.028, 0.03, 3);
      // Hem-embroidered floral & scallop border near bottom edge (y = 212..250)
      ctx.fillStyle = "#486b99";
      ctx.fillRect(0, h - 38, w, 2.5);
      ctx.fillRect(0, h - 10, w, 2.5);
      ctx.strokeStyle = "#5f85b8";
      ctx.lineWidth = 1.6;
      for (let x = 8; x < w; x += 16) {
        // Scallop arc
        ctx.beginPath();
        ctx.arc(x, h - 10, 8, 0, PI, true);
        ctx.stroke();
        // Tiny cross-stitch flower motif
        ctx.fillStyle = "#466894";
        ctx.fillRect(x - 2, h - 28, 4, 4);
        ctx.fillStyle = "#7ea3cf";
        ctx.fillRect(x - 5, h - 27, 2.5, 2.5);
        ctx.fillRect(x + 2.5, h - 27, 2.5, 2.5);
        ctx.fillRect(x - 1.2, h - 31.5, 2.5, 2.5);
        ctx.fillRect(x - 1.2, h - 23.5, 2.5, 2.5);
        ctx.fillStyle = "#cfa75e";
        ctx.fillRect(x - 1, h - 27, 2, 2);
      }
    });
  }

  function getWaffleKnitTex() {
    return cachedTex("smith_henley_waffle", 256, 256, 5, 5, (ctx, w, h) => {
      ctx.fillStyle = "#3f4348";
      ctx.fillRect(0, 0, w, h);
      const s = 8;
      for (let y = 0; y < h; y += s) {
        for (let x = 0; x < w; x += s) {
          ctx.fillStyle = "#2b2e33";
          ctx.fillRect(x + 2, y + 2, s - 4, s - 4);
          ctx.fillStyle = "#555a61";
          ctx.fillRect(x, y, s, 1.5);
          ctx.fillRect(x, y, 1.5, s);
        }
      }
      addWeaveNoise(ctx, w, h, 811, 0.05, 0.035, 2);
    });
  }

  function getLeatherTex(key, base, hi, dark, seed, repX = 2, repY = 2) {
    return cachedTex(key, 256, 256, repX, repY, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const rnd = H.mulberry32(seed);
      // Pull-up burnished warm mottling
      for (let i = 0; i < 48; i++) {
        const cx = rnd() * w, cy = rnd() * h, r = 16 + rnd() * 44;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, rnd() < 0.5 ? hi : dark);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1.0;
      // Subtle leather pebble grain & faint scuff scratches
      for (let i = 0; i < 900; i++) {
        const px = rnd() * w, py = rnd() * h;
        ctx.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.09)" : "rgba(255,236,214,0.06)";
        ctx.fillRect(px, py, 2, 2);
      }
      ctx.strokeStyle = hi;
      for (let i = 0; i < 24; i++) {
        const sx = rnd() * w, sy = rnd() * h;
        ctx.globalAlpha = 0.14;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rnd() - 0.5) * 42, sy + (rnd() - 0.5) * 24);
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
    });
  }

  function getTwillTex(key, base, stripeDark, stripeLight, seed, repX = 4, repY = 5) {
    return cachedTex(key, 256, 256, repX, repY, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      ctx.lineWidth = 2;
      for (let d = -h; d < w + h; d += 6) {
        ctx.strokeStyle = stripeDark;
        ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d + h, h); ctx.stroke();
        ctx.strokeStyle = stripeLight;
        ctx.beginPath(); ctx.moveTo(d + 3, 0); ctx.lineTo(d + h + 3, h); ctx.stroke();
      }
      addWeaveNoise(ctx, w, h, seed, 0.032, 0.026, 3);
    });
  }

  function getCrossBadgeTex(key, bgHex, borderHex, crossHex) {
    return cachedTex(key, 256, 256, 0, 0, (ctx, w, h) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.5;
      // Soft fabric shading disc
      ctx.fillStyle = bgHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 118, 0, TAU);
      ctx.fill();
      // Crisp outer border ring & dashed stitched rim
      ctx.strokeStyle = borderHex;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, 108, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, 94, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // Crisp centered medical cross (rectangles only, no roundRect)
      ctx.fillStyle = crossHex;
      ctx.fillRect(cx - 24, cy - 64, 48, 128);
      ctx.fillRect(cx - 64, cy - 24, 128, 48);
      // Subtle stitched outline accent inside cross
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx - 20, cy - 60, 40, 120);
      ctx.strokeRect(cx - 60, cy - 20, 120, 40);
    });
  }

  function getCableSweaterTex() {
    return cachedTex("fisher_cable_sweater", 256, 256, 3, 2, (ctx, w, h) => {
      ctx.fillStyle = "#ece4d1";
      ctx.fillRect(0, 0, w, h);
      // Classic horizontal dark-navy mariner stripes
      const stripes = [[44, 18], [92, 12], [156, 18], [204, 12]];
      for (const [sy, sh] of stripes) {
        ctx.fillStyle = "#22334b";
        ctx.fillRect(0, sy, w, sh);
      }
      // Vertical Aran braided cable-knit relief columns
      for (let cx = 16; cx < w; cx += 32) {
        // Recessed rib flank channels
        ctx.fillStyle = "rgba(38,32,24,0.18)";
        ctx.fillRect(cx - 14, 0, 4, h);
        ctx.fillRect(cx + 10, 0, 4, h);
        // Repeating braided diagonal figure-eight knots
        for (let y = 0; y < h; y += 24) {
          ctx.strokeStyle = "rgba(255,252,244,0.34)";
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(cx - 7, y);
          ctx.bezierCurveTo(cx + 9, y + 8, cx - 9, y + 16, cx + 7, y + 24);
          ctx.stroke();
          ctx.strokeStyle = "rgba(40,34,26,0.24)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + 7, y);
          ctx.bezierCurveTo(cx - 9, y + 8, cx + 9, y + 16, cx - 7, y + 24);
          ctx.stroke();
        }
      }
      addWeaveNoise(ctx, w, h, 929, 0.055, 0.04, 2);
    });
  }

  function getRibKnitTex(key, base, dark, hi, seed, repX = 4, repY = 2) {
    return cachedTex(key, 256, 256, repX, repY, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 12) {
        ctx.fillStyle = dark;
        ctx.fillRect(x, 0, 4, h);
        ctx.fillStyle = hi;
        ctx.fillRect(x + 5, 0, 4, h);
        // Tiny knit V-stitches vertically
        ctx.strokeStyle = dark;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.1;
        for (let y = 0; y < h; y += 8) {
          ctx.beginPath();
          ctx.moveTo(x + 4, y);
          ctx.lineTo(x + 7, y + 5);
          ctx.lineTo(x + 10, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
      }
      addWeaveNoise(ctx, w, h, seed, 0.05, 0.035, 2);
    });
  }

  function getSlickerOilskinTex() {
    return cachedTex("fisher_yellow_slicker", 256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = "#d99d1e";
      ctx.fillRect(0, 0, w, h);
      const rnd = H.mulberry32(977);
      // Subtle matte waxed-canvas warmth variation
      for (let i = 0; i < 36; i++) {
        const cx = rnd() * w, cy = rnd() * h, r = 20 + rnd() * 48;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, rnd() < 0.5 ? "rgba(232,179,54,0.22)" : "rgba(168,112,14,0.20)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.fill();
      }
      addWeaveNoise(ctx, w, h, 983, 0.028, 0.022, 3);
    });
  }

  function getCorkTex() {
    return cachedTex("fisher_cork_grip", 256, 256, 2, 3, (ctx, w, h) => {
      ctx.fillStyle = "#c49c6e";
      ctx.fillRect(0, 0, w, h);
      const rnd = H.mulberry32(1013);
      for (let i = 0; i < 420; i++) {
        const px = rnd() * w, py = rnd() * h;
        const rw = 2 + rnd() * 9, rh = 1 + rnd() * 3.5;
        ctx.fillStyle = rnd() < 0.55 ? "rgba(104,70,38,0.34)" : "rgba(218,186,142,0.30)";
        ctx.fillRect(px, py, rw, rh);
      }
      // Subtle glued cork ring seams
      ctx.fillStyle = "rgba(92,62,34,0.28)";
      for (let y = 32; y < h; y += 42) ctx.fillRect(0, y, w, 1.5);
    });
  }

  // ---------- Realistic Opaque PBR Material Factories (Zero Glass/Plastic Look) ----------
  function makeSkinMat(sheenHex = 0xf5d6c0) {
    const pbr = HP.getMicroPBR("default", 5, 5);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.16,
      sheenRoughness: 0.80,
      sheenColor: new THREE.Color(sheenHex),
      clearcoat: 0.0,
      envMapIntensity: 0.32,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.07, 0.07)
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeFabricMat(opts = {}) {
    const pbr = HP.getMicroPBR(opts.kind || "default", opts.nRepX ?? 8, opts.nRepY ?? 8);
    const ns = opts.normalScale ?? 0.14;
    const mat = new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: clamp(opts.roughness ?? 0.90, 0.85, 0.96),
      metalness: 0.0,
      envMapIntensity: opts.envMapIntensity ?? 0.28,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(ns, ns),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeHairMat(colorHex, sheenHex = 0x7a6554, roughness = 0.74) {
    const pbr = HP.getMicroPBR("fur", 4, 4);
    const mat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness,
      metalness: 0.0,
      sheen: 0.22,
      sheenRoughness: 0.64,
      sheenColor: new THREE.Color(sheenHex),
      clearcoat: 0.0,
      envMapIntensity: 0.30,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28)
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeLeatherMat(opts = {}) {
    const pbr = HP.getMicroPBR("leather", opts.nRepX ?? 5, opts.nRepY ?? 5);
    const ns = opts.normalScale ?? 0.18;
    const cc = clamp(opts.clearcoat ?? 0.0, 0.0, 0.10);
    const mat = new THREE.MeshPhysicalMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: clamp(opts.roughness ?? 0.68, 0.58, 0.86),
      metalness: 0.02,
      clearcoat: cc,
      clearcoatRoughness: 0.55,
      envMapIntensity: opts.envMapIntensity ?? 0.30,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(ns, ns),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeWoodMat(opts = {}) {
    const pbr = HP.getMicroPBR("wood", opts.nRepX ?? 3, opts.nRepY ?? 5);
    const mat = new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: clamp(opts.roughness ?? 0.78, 0.58, 0.88),
      metalness: 0.02,
      envMapIntensity: 0.26,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.22, opts.normalScale ?? 0.22)
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeOilskinMat(opts = {}) {
    const pbr = HP.getMicroPBR("default", opts.nRepX ?? 7, opts.nRepY ?? 7);
    const mat = new THREE.MeshPhysicalMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map || null,
      roughness: opts.roughness ?? 0.46,
      metalness: 0.02,
      clearcoat: opts.clearcoat ?? 0.14,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.46,
      envMapIntensity: 0.34,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.11, opts.normalScale ?? 0.11),
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeMetalMat(colorHex, roughness = 0.32, metalness = 0.84, doubleSide = false) {
    const pbr = HP.getMicroPBR("metal", 4, 4);
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: clamp(roughness, 0.24, 0.46),
      metalness: clamp(metalness, 0.76, 0.90),
      envMapIntensity: 0.85,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.10, 0.10),
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function paintSkinLimbVertexColors(geo, baseRGB, opts = {}) {
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const cols = new Float32Array(pos.count * 3);
    const flourAmt = opts.flour ?? 0;
    const sootAmt = opts.soot ?? 0;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const span = Math.max(0.01, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const t = (y - minY) / span; // 0 wrist -> 1 cuff
      const cuffAO = 1.0 - 0.16 * smoothstep(clamp((t - 0.78) / 0.22, 0, 1));
      const ny = nrm ? nrm.getY(i) : 0;
      const shade = cuffAO * (0.92 + 0.08 * (ny * 0.5 + 0.5));
      let r = baseRGB[0] * shade;
      let g = baseRGB[1] * shade;
      let b = baseRGB[2] * shade;
      if (flourAmt > 0) {
        const n = HP.fbm3(x * 24 + 3.1, y * 19 + 1.4, z * 24 - 2.2, 2) * 0.5 + 0.5;
        const m = flourAmt * (1 - t * 0.65) * smoothstep(clamp((n - 0.36) * 2.2, 0, 1));
        r = lerp(r, 0.95, m);
        g = lerp(g, 0.93, m);
        b = lerp(b, 0.89, m);
      }
      if (sootAmt > 0) {
        const n = HP.fbm3(x * 26 - 1.7, y * 21 + 4.2, z * 26 + 2.8, 2) * 0.5 + 0.5;
        const m = sootAmt * (1 - t * 0.45) * smoothstep(clamp((n - 0.44) * 2.1, 0, 1));
        r = lerp(r, 0.24, m);
        g = lerp(g, 0.21, m);
        b = lerp(b, 0.19, m);
      }
      cols[i * 3] = srgbToLin(r);
      cols[i * 3 + 1] = srgbToLin(g);
      cols[i * 3 + 2] = srgbToLin(b);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    return geo;
  }

  // ---------- High-Poly Sculpted Human Head + Neck + Ears (HP.buildSDFMesh, res 92–100) ----------
  function buildHumanHead(cfg) {
    const res = cfg.resolution ?? 96;
    const wS = cfg.headWidth ?? 1.0;
    const hS = cfg.headHeight ?? 1.0;
    const dS = cfg.headDepth ?? 1.0;
    const jawW = cfg.jawWidth ?? 0.96;
    const chinW = cfg.chinWidth ?? 0.95;
    const chinY = cfg.chinY ?? -0.092;
    const chinProj = cfg.chinProj ?? 0.0;
    const browR = cfg.browRadius ?? 0.0115;
    const cheekFull = cfg.cheekFull ?? 1.0;
    const jowlAmt = cfg.jowlAmt ?? 0.0;
    const noseW = cfg.noseWidth ?? 1.0;
    const noseLen = cfg.noseLen ?? 0.0;
    const noseTipLift = cfg.noseTipLift ?? 0.0;
    const mouthW = cfg.mouthWidth ?? 0.025;
    const lipFull = cfg.lipFull ?? 1.0;
    const smileLift = cfg.smileLift ?? 0.0055;
    const neckR = cfg.neckRadius ?? 0.052;
    const neckBotY = cfg.neckBotY ?? -0.155;
    const earScale = cfg.earScale ?? 1.0;
    const clavicle = cfg.clavicle ?? false;

    const base = cfg.skinRGB;          // sRGB [r,g,b]
    const blush = cfg.blushRGB || [0.89, 0.49, 0.44];
    const blushAmt = cfg.blushAmt ?? 0.26;
    const noseBlush = cfg.noseBlush ?? 0.14;
    const lipRGB = cfg.lipRGB || [0.76, 0.44, 0.42];
    const flourCheek = cfg.flourCheek ?? 0.0;
    const sootCheek = cfg.sootCheek ?? 0.0;
    const weathered = cfg.weathered ?? 0.0;

    const sdfFn = (px, py, pz) => {
      // Exact outer bounding sphere early-out (Lipschitz = 1) for fast high-res surface nets
      const bx = px, by = py + 0.025, bz = pz - 0.004;
      const bDist = Math.sqrt(bx * bx + by * by + bz * bz) - 0.165;
      if (bDist > 0.042) return bDist;

      const ax = px < 0 ? -px : px;

      // Cranium & facial vault
      let d = fastEllipsoid(px, py, pz, 0, 0.024, -0.012, 0.077 * wS, 0.093 * hS, 0.092 * dS);
      const face = fastEllipsoid(px, py, pz, 0, -0.014, 0.020, 0.066 * wS, 0.083 * hS, 0.075 * dS);
      d = smin(d, face, 0.024);

      // Gentle frontal eminence shaping (forehead)
      const forehead = fastEllipsoid(ax, py, pz, 0.026 * wS, 0.056, 0.054, 0.036, 0.030, 0.030);
      d = smin(d, forehead, 0.020);

      // Superciliary brow ridge arch
      const brow = fastCapsule(ax, py, pz, 0.007, 0.029, 0.073, 0.043 * wS, 0.026, 0.057, browR);
      d = smin(d, brow, 0.013);

      // Mandible jawline & sculpted chin eminence
      const jaw = fastRoundCone(ax, py, pz, 0.054 * jawW, -0.037, 0.004, 0.019 * chinW, chinY + 0.009, 0.066, 0.024 * jawW, 0.019);
      d = smin(d, jaw, 0.018);
      const chin = fastEllipsoid(px, py, pz, 0, chinY, 0.069 + chinProj, 0.023 * chinW, 0.019, 0.022);
      d = smin(d, chin, 0.014);

      // Soft jovial fuller cheeks/under-chin (baker)
      if (jowlAmt > 0) {
        const jowl = fastEllipsoid(ax, py, pz, 0.039, -0.052, 0.040, 0.031, 0.025, 0.030);
        d = smin(d, jowl, 0.019 * jowlAmt + 0.004);
        const subChin = fastEllipsoid(px, py, pz, 0, chinY - 0.015, 0.042, 0.044, 0.020, 0.033);
        d = smin(d, subChin, 0.016);
      }

      // Zygomatic cheekbone fullness & warm apple-cheek pads
      const cheek = fastEllipsoid(ax, py, pz, 0.042 * wS, -0.009, 0.054, 0.027 * cheekFull, 0.019 * cheekFull, 0.027 * cheekFull);
      d = smin(d, cheek, 0.016);
      const apple = fastEllipsoid(ax, py, pz, 0.033 * wS, -0.024, 0.062, 0.022 * cheekFull, 0.018 * cheekFull, 0.022 * cheekFull);
      d = smin(d, apple, 0.015);

      // Softly carved orbital eye sockets so anatomical makeEye sits cleanly recessed
      const socket = fastEllipsoid(ax, py, pz, 0.0295, 0.010, 0.079, 0.0205, 0.0138, 0.022);
      d = smax(d, -socket, 0.009);

      // Soft muzzle / dental arch barrel behind the lips
      const barrel = fastEllipsoid(px, py, pz, 0, -0.044, 0.066, 0.035, 0.025, 0.026);
      d = smin(d, barrel, 0.014);

      // Nasal bridge, rounded nasal tip bulb, alae wings & recessed nostrils
      if (pz > 0.045) {
        const bridge = fastRoundCone(px, py, pz, 0, 0.020, 0.074, 0, -0.015, 0.095 + noseLen, 0.0095 * noseW, 0.0080 * noseW);
        d = smin(d, bridge, 0.0085);
        const tip = fastEllipsoid(px, py, pz, 0, -0.018 + noseTipLift, 0.096 + noseLen, 0.0108 * noseW, 0.0090, 0.0112);
        d = smin(d, tip, 0.0075);
        const ala = fastEllipsoid(ax, py, pz, 0.0112 * noseW, -0.0225, 0.086 + noseLen * 0.65, 0.0082 * noseW, 0.0063, 0.0080);
        d = smin(d, ala, 0.0055);
        const nostril = fastEllipsoid(ax, py, pz, 0.0074 * noseW, -0.0282, 0.087 + noseLen * 0.65, 0.0042 * noseW, 0.0038, 0.0052);
        d = smax(d, -nostril, 0.0028);
        const philtrum = fastCapsule(px, py, pz, 0, -0.028, 0.091, 0, -0.039, 0.090, 0.0038);
        d = smax(d, -philtrum, 0.0035);

        // Sculpted upper cupid's bow lip & full lower lip with curved friendly smile line
        const uLip = fastRoundCone(ax, py, pz, 0.0055, -0.0422, 0.0845, mouthW, -0.0418 + smileLift, 0.0725, 0.0064 * lipFull, 0.0031);
        d = smin(d, uLip, 0.0045);
        const lLip = fastRoundCone(ax, py, pz, 0.0045, -0.0498, 0.0830, mouthW * 0.90, -0.0426 + smileLift, 0.0718, 0.0072 * lipFull, 0.0030);
        d = smin(d, lLip, 0.0048);
        const lipLine = fastRoundCone(ax, py, pz, 0, -0.0458, 0.0892, mouthW * 1.04, -0.0416 + smileLift * 1.08, 0.0755, 0.0029, 0.0026);
        d = smax(d, -lipLine, 0.0024);
        // Gentle mentolabial cleft between lower lip and chin
        const chinDip = fastCapsule(ax, py, pz, 0, -0.062, 0.089, 0.016, -0.061, 0.083, 0.0065);
        d = smax(d, -chinDip, 0.0065);
      }

      // Sculpted bilateral anatomical ears (pinna + helix rim + concha hollow + lobe)
      if (ax > 0.048 && py > -0.056 && py < 0.038 && pz > -0.046 && pz < 0.025) {
        const ex = 0.0755 * wS;
        const pinna = fastEllipsoidRotX(ax, py, pz, ex, -0.006, -0.008, 0.0105 * earScale, 0.0275 * earScale, 0.0165 * earScale, -0.22);
        const helixTop = fastCapsule(ax, py, pz, ex - 0.001, 0.015 * earScale, 0.001, ex + 0.005 * earScale, 0.011 * earScale, -0.018 * earScale, 0.0048 * earScale);
        const helixBack = fastCapsule(ax, py, pz, ex + 0.005 * earScale, 0.011 * earScale, -0.018 * earScale, ex + 0.002 * earScale, -0.024 * earScale, -0.014 * earScale, 0.0044 * earScale);
        const lobe = fastSphere(ax, py, pz, ex - 0.001, -0.029 * earScale, -0.005, 0.0080 * earScale);
        let ear = smin(pinna, smin(helixTop, helixBack, 0.004), 0.004);
        ear = smin(ear, lobe, 0.005);
        const concha = fastEllipsoid(ax, py, pz, ex + 0.0085 * earScale, -0.008 * earScale, -0.006, 0.0088 * earScale, 0.0155 * earScale, 0.0095 * earScale);
        ear = smax(ear, -concha, 0.0032);
        d = smin(d, ear, 0.006);
      }

      // Anatomical neck column with upper trapezius flare & sternocleidomastoid hint
      if (py < -0.030) {
        const neck = fastRoundCone(px, py, pz, 0, -0.048, -0.014, 0, neckBotY, -0.004, neckR, neckR * 1.15);
        d = smin(d, neck, 0.020);
        const scm = fastRoundCone(ax, py, pz, 0.040, -0.062, -0.014, 0.014, neckBotY + 0.006, 0.038, 0.011, 0.013);
        d = smin(d, scm, 0.014);
        const trap = fastEllipsoid(ax, py, pz, 0.056, neckBotY - 0.004, -0.010, 0.052, 0.034, 0.052);
        d = smin(d, trap, 0.026);
        if (clavicle) {
          const clav = fastCapsule(ax, py, pz, 0.018, neckBotY + 0.012, 0.043, 0.082, neckBotY + 0.018, 0.024, 0.0085);
          d = smin(d, clav, 0.011);
        }
      }

      return d;
    };

    const bounds = {
      min: [-0.098 * wS, neckBotY - 0.016, -0.112 * dS],
      max: [0.098 * wS, 0.122 * hS, 0.115 + noseLen]
    };

    const geo = HP.buildSDFMesh(sdfFn, bounds, {
      resolution: res,
      pad: 0.015,
      smoothPasses: 3,
      projectSteps: 2,
      lipschitz: 1.24,
      groundY: -1.6,
      uvScale: 6.5,
      colorFn: (px, py, pz, nx, ny, nz, ao, out) => {
        let r = base[0], g = base[1], b = base[2];
        const ax = Math.abs(px);

        // Subtle warm subsurface scattering bias in occluded skin crevices
        const sss = clamp((0.88 - ao) * 1.35, 0, 0.35);
        r = clamp(r + sss * 0.08, 0, 1);
        g = clamp(g - sss * 0.03, 0, 1);
        b = clamp(b - sss * 0.05, 0, 1);

        // Natural soft rosy cheek blush
        const dc = ((ax - 0.038 * wS) / 0.027) ** 2 + ((py + 0.020) / 0.021) ** 2 + ((pz - 0.068) / 0.032) ** 2;
        const cm = blushAmt * Math.exp(-dc);
        r = lerp(r, blush[0], cm);
        g = lerp(g, blush[1], cm);
        b = lerp(b, blush[2], cm);

        // Warm nose tip & bridge blush
        const dn = (px / 0.018) ** 2 + ((py + 0.018) / 0.017) ** 2 + ((pz - (0.095 + noseLen)) / 0.024) ** 2;
        const nm = noseBlush * Math.exp(-dn);
        r = lerp(r, blush[0], nm);
        g = lerp(g, blush[1], nm);
        b = lerp(b, blush[2], nm);

        // Gentle ear warmth
        if (ax > 0.068 * wS && py > -0.04 && py < 0.03) {
          r = lerp(r, blush[0], 0.14);
          g = lerp(g, blush[1], 0.14);
          b = lerp(b, blush[2], 0.14);
        }

        // Gentle forehead brightness & eyelid depth tint
        const df = (px / 0.055) ** 2 + ((py - 0.056) / 0.030) ** 2;
        if (pz > 0.045) {
          const fm = 0.045 * Math.exp(-df);
          r = clamp(r + fm, 0, 1);
          g = clamp(g + fm * 0.85, 0, 1);
          b = clamp(b + fm * 0.65, 0, 1);
        }
        const de = ((ax - 0.0295) / 0.018) ** 2 + ((py - 0.012) / 0.012) ** 2 + ((pz - 0.072) / 0.022) ** 2;
        const em = 0.11 * Math.exp(-de);
        r *= (1 - em * 0.55);
        g *= (1 - em * 0.90);
        b *= (1 - em * 0.92);

        // Natural sculpted lip color & warm smile crease
        const lipCenterY = -0.0458 + smoothstep(clamp(ax / mouthW, 0, 1)) * smileLift;
        const lipRx = mouthW * 1.02;
        const lipRy = 0.0080 * lipFull * (1 - 0.52 * clamp(ax / mouthW, 0, 1));
        if (pz > 0.066 && ax < lipRx * 1.18 && Math.abs(py - lipCenterY) < lipRy * 1.6) {
          const dl = (ax / lipRx) ** 2 + ((py - lipCenterY) / Math.max(0.0025, lipRy)) ** 2;
          const lm = smoothstep(clamp(1.25 - dl, 0, 1)) * 0.72;
          r = lerp(r, lipRGB[0], lm);
          g = lerp(g, lipRGB[1], lm);
          b = lerp(b, lipRGB[2], lm);
          const crease = Math.exp(-(((py - lipCenterY) / 0.0022) ** 2)) * smoothstep(clamp(1.05 - ax / lipRx, 0, 1));
          r *= (1 - crease * 0.28);
          g *= (1 - crease * 0.42);
          b *= (1 - crease * 0.44);
        }

        // Subtle wind-weathered skin grain & laugh crease warmth (fisher)
        if (weathered > 0) {
          const grain = HP.fbm3(px * 48, py * 48, pz * 48, 2);
          r = clamp(r + grain * 0.032 * weathered, 0, 1);
          g = clamp(g + grain * 0.024 * weathered, 0, 1);
          b = clamp(b + grain * 0.018 * weathered, 0, 1);
          const crow = Math.exp(-(((ax - 0.050) / 0.012) ** 2) - ((py - 0.007) / 0.009) ** 2) * (pz > 0.05 ? 1 : 0);
          r *= (1 - crow * 0.07 * weathered);
          g *= (1 - crow * 0.11 * weathered);
          b *= (1 - crow * 0.12 * weathered);
        }

        // Light flour dusting smudge (baker left cheek)
        if (flourCheek > 0 && px > 0.005 && pz > 0.035) {
          const dfl = ((px - 0.044) / 0.026) ** 2 + ((py + 0.024) / 0.019) ** 2;
          const fn = HP.fbm3(px * 44 + 2.1, py * 44, pz * 44, 2) * 0.5 + 0.5;
          const fm = flourCheek * Math.exp(-dfl) * (0.55 + 0.45 * fn);
          r = lerp(r, 0.96, fm);
          g = lerp(g, 0.94, fm);
          b = lerp(b, 0.90, fm);
        }

        // Subtle charcoal smudge (blacksmith right cheek & nose side)
        if (sootCheek > 0 && px < 0.01 && pz > 0.035) {
          const dso = ((px + 0.040) / 0.024) ** 2 + ((py + 0.014) / 0.016) ** 2;
          const sn = HP.fbm3(px * 42 - 1.3, py * 42 + 2.2, pz * 42, 2) * 0.5 + 0.5;
          const sm = sootCheek * Math.exp(-dso) * (0.52 + 0.48 * sn);
          r = lerp(r, 0.24, sm);
          g = lerp(g, 0.21, sm);
          b = lerp(b, 0.19, sm);
        }

        out[0] = clamp(r, 0, 1);
        out[1] = clamp(g, 0, 1);
        out[2] = clamp(b, 0, 1);
      }
    });

    const group = new THREE.Group();
    const skinMat = makeSkinMat(cfg.sheenHex ?? 0xf5d6c0);
    addMesh(group, geo, skinMat, { name: "head_sdf" });

    // Place crisp photoreal left/right eyes via window.ANIMAL_HELPERS.makeEye
    const eyeR = cfg.eyeRadius ?? 0.0144;
    const eyeX = cfg.eyeX ?? 0.0295;
    const eyeY = cfg.eyeY ?? 0.0102;
    const eyeZ = cfg.eyeZ ?? 0.0658;
    for (const side of [-1, 1]) {
      const eye = H.makeEye(eyeR, cfg.irisColor, {
        lidColor: cfg.lidColor,
        pupilType: "round",
        lashes: !!cfg.lashes,
        scleraColor: 0xf4eee4
      });
      eye.position.set(side * eyeX, eyeY, eyeZ);
      eye.rotation.y = side * 0.11;
      eye.rotation.x = 0.02;
      group.add(eye);
    }

    return { group, skinMat };
  }

  // ---------- High-Poly Sculpted SDF Hand (+ optional muscular forearm extension) ----------
  // side: +1 = left hand, -1 = right hand (mirrored inside SDF so mesh scale stays strictly +1!)
  function buildSculptedHand(side, pose, skinMat, baseRGB, opts = {}) {
    const s = opts.scale ?? 1.0;
    const res = opts.resolution ?? 46;
    const flourAmt = opts.flour ?? 0;
    const sootAmt = opts.soot ?? 0;
    const forearmLen = opts.forearmLen ?? 0.0; // >0 blends muscular bare forearm above wrist (blacksmith)
    const wristR = (opts.wristR ?? 0.025) * s;
    const forePeakR = (opts.forePeakR ?? 0.048) * s;

    const fingerSpecs = [
      { z:  0.0275, len1: 0.036, len2: 0.030, r: 0.0088, curlExtra: -0.06 }, // index
      { z:  0.0092, len1: 0.041, len2: 0.033, r: 0.0091, curlExtra:  0.00 }, // middle
      { z: -0.0094, len1: 0.037, len2: 0.030, r: 0.0086, curlExtra:  0.07 }, // ring
      { z: -0.0268, len1: 0.029, len2: 0.024, r: 0.0075, curlExtra:  0.14 }  // pinky
    ];

    let a1Base = 0.36, a2Base = 0.78;
    let thumbA = [-0.008, -0.032, 0.029], thumbB = [-0.026, -0.062, 0.045], thumbC = [-0.034, -0.088, 0.039];
    if (pose === "grip") {
      a1Base = 1.06; a2Base = 2.18;
      thumbA = [-0.010, -0.030, 0.028];
      thumbB = [-0.031, -0.056, 0.040];
      thumbC = [-0.042, -0.082, 0.016];
    } else if (pose === "carry") {
      a1Base = 0.86; a2Base = 2.02;
      thumbA = [-0.009, -0.032, 0.029];
      thumbB = [-0.024, -0.064, 0.041];
      thumbC = [-0.028, -0.092, 0.026];
    } else if (pose === "cradle") {
      a1Base = 0.88; a2Base = 1.88;
      thumbA = [-0.010, -0.030, 0.028];
      thumbB = [-0.030, -0.058, 0.041];
      thumbC = [-0.039, -0.084, 0.020];
    }

    // Precompute finger joints in canonical left-hand frame (palm inward faces -X, thumb faces +Z)
    const segs = fingerSpecs.map((f) => {
      const a1 = a1Base + f.curlExtra * (pose === "relaxed" ? 1.5 : 0.45);
      const a2 = a2Base + f.curlExtra * (pose === "relaxed" ? 1.9 : 0.45);
      const x0 = 0, y0 = -0.082 * s, z0 = f.z * s;
      const x1 = x0 - Math.sin(a1) * f.len1 * s;
      const y1 = y0 - Math.cos(a1) * f.len1 * s;
      const x2 = x1 - Math.sin(a2) * f.len2 * s;
      const y2 = y1 - Math.cos(a2) * f.len2 * s;
      return [x0, y0, z0, x1, y1, z0, x2, y2, z0, f.r * s];
    });

    const sdfFn = (px, py, pz) => {
      const lx = px * side;
      // Palm core + wrist junction
      let d = fastRoundCone(lx, py, pz, 0, 0.022 * s, 0, 0, -0.012 * s, 0, wristR, wristR * 0.96);
      const palm = fastEllipsoid(lx, py, pz, -0.002 * s, -0.049 * s, 0.001 * s, 0.0165 * s, 0.043 * s, 0.038 * s);
      d = smin(d, palm, 0.012 * s);
      // Thenar thumb cushion & hypothenar pad
      const thenar = fastEllipsoid(lx, py, pz, -0.011 * s, -0.046 * s, 0.021 * s, 0.014 * s, 0.024 * s, 0.016 * s);
      const hypo = fastEllipsoid(lx, py, pz, -0.009 * s, -0.052 * s, -0.023 * s, 0.012 * s, 0.026 * s, 0.013 * s);
      d = smin(d, thenar, 0.009 * s);
      d = smin(d, hypo, 0.008 * s);

      // 4 articulated tapered fingers
      if (py < -0.048 * s) {
        for (let i = 0; i < 4; i++) {
          const g = segs[i];
          const f1 = fastRoundCone(lx, py, pz, g[0], g[1], g[2], g[3], g[4], g[5], g[9], g[9] * 0.88);
          const f2 = fastRoundCone(lx, py, pz, g[3], g[4], g[5], g[6], g[7], g[8], g[9] * 0.86, g[9] * 0.68);
          const f = smin(f1, f2, 0.0032 * s);
          d = smin(d, f, 0.0046 * s);
        }
      }

      // Opposable thumb
      const t1 = fastRoundCone(lx, py, pz,
        thumbA[0] * s, thumbA[1] * s, thumbA[2] * s,
        thumbB[0] * s, thumbB[1] * s, thumbB[2] * s,
        0.0125 * s, 0.0102 * s);
      const t2 = fastRoundCone(lx, py, pz,
        thumbB[0] * s, thumbB[1] * s, thumbB[2] * s,
        thumbC[0] * s, thumbC[1] * s, thumbC[2] * s,
        0.0099 * s, 0.0079 * s);
      d = smin(d, smin(t1, t2, 0.0036 * s), 0.0058 * s);

      // Optional muscular bare forearm seamlessly sculpted above wrist
      if (forearmLen > 0 && py > -0.01) {
        const lower = fastRoundCone(lx, py, pz, 0, 0.0, 0, 0, forearmLen * 0.58, -0.002, wristR * 1.02, forePeakR);
        const upper = fastRoundCone(lx, py, pz, 0, forearmLen * 0.58, -0.002, 0, forearmLen, 0, forePeakR, forePeakR * 0.90);
        const brach = fastEllipsoid(lx, py, pz, 0.008 * s, forearmLen * 0.64, 0.012 * s, forePeakR * 0.72, forearmLen * 0.30, forePeakR * 0.76);
        const arm = smin(smin(lower, upper, 0.020), brach, 0.022);
        d = smin(d, arm, 0.012);
      }

      return d;
    };

    const maxLat = Math.max(0.056 * s, forearmLen > 0 ? forePeakR * 1.18 : 0.052 * s);
    const bounds = {
      min: [side > 0 ? -maxLat : -0.032 * s - (forearmLen > 0 ? forePeakR * 0.5 : 0), -0.156 * s, -0.048 * s - (forearmLen > 0 ? forePeakR * 0.2 : 0)],
      max: [side > 0 ? 0.032 * s + (forearmLen > 0 ? forePeakR * 0.5 : 0) : maxLat, forearmLen > 0 ? forearmLen + 0.02 : 0.032 * s, 0.056 * s + (forearmLen > 0 ? forePeakR * 0.2 : 0)]
    };

    const geo = HP.buildSDFMesh(sdfFn, bounds, {
      resolution: res,
      pad: 0.008,
      smoothPasses: 2,
      projectSteps: 1,
      lipschitz: 1.25,
      groundY: -1.6,
      uvScale: 9.0,
      colorFn: (px, py, pz, nx, ny, nz, ao, out) => {
        let r = baseRGB[0], g = baseRGB[1], b = baseRGB[2];
        // Slight warm rose tone on knuckles & fingertips
        const tip = smoothstep(clamp((-py - 0.08 * s) / (0.065 * s), 0, 1)) * 0.12;
        r = clamp(r + tip * 0.09, 0, 1);
        g = clamp(g - tip * 0.03, 0, 1);
        b = clamp(b - tip * 0.04, 0, 1);
        if (flourAmt > 0) {
          const n = HP.fbm3(px * 34 + 1.2, py * 30, pz * 34 - 1.5, 2) * 0.5 + 0.5;
          const m = flourAmt * smoothstep(clamp((n - 0.34) * 2.1, 0, 1));
          r = lerp(r, 0.96, m); g = lerp(g, 0.94, m); b = lerp(b, 0.90, m);
        }
        if (sootAmt > 0) {
          const n = HP.fbm3(px * 34 - 2.3, py * 30 + 1.1, pz * 34, 2) * 0.5 + 0.5;
          const m = sootAmt * smoothstep(clamp((n - 0.40) * 2.1, 0, 1));
          r = lerp(r, 0.22, m); g = lerp(g, 0.19, m); b = lerp(b, 0.17, m);
        }
        out[0] = clamp(r, 0, 1);
        out[1] = clamp(g, 0, 1);
        out[2] = clamp(b, 0, 1);
      }
    });

    const mesh = new THREE.Mesh(geo, skinMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const palmLocal = new THREE.Vector3(
      -side * (pose === "carry" ? 0.017 : 0.025) * s,
      (pose === "carry" ? -0.100 : -0.084) * s,
      (pose === "carry" ? 0.002 : 0.006) * s
    );
    return { mesh, palmLocal };
  }

  function placeHandAtWrist(parent, handObj, elbow, wrist, twistY = 0) {
    const dir = new THREE.Vector3().subVectors(wrist, elbow).normalize();
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    const qTwist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twistY);
    handObj.mesh.position.copy(wrist);
    handObj.mesh.quaternion.multiplyQuaternions(qAlign, qTwist);
    parent.add(handObj.mesh);
    return wrist.clone().add(handObj.palmLocal.clone().applyQuaternion(handObj.mesh.quaternion));
  }

  // ---------- Reusable Realistic Footwear Builders (Flat bottom seated cleanly at y = 0) ----------
  function buildShoeBase(opts) {
    const grp = new THREE.Group();
    const len = opts.len ?? 0.255;
    const wid = opts.wid ?? 0.098;
    const soleH = opts.soleH ?? 0.020;
    const heelH = opts.heelH ?? 0.012;
    const upperH = opts.upperH ?? 0.056;
    const shaftH = opts.shaftH ?? 0.0;
    const soleMat = opts.soleMat;
    const upperMat = opts.upperMat;
    const toeCapMat = opts.toeCapMat || null;
    const lugs = !!opts.lugs;
    const zCtr = len * 0.20;

    // Flat outsole + subtle toe spring profile (strictly flat at y = 0 for flush grounding)
    const soleGeo = makeAscendingLathe([
      [0.001, 0.0],
      [0.92, 0.0],
      [1.00, soleH * 0.22],
      [1.00, soleH * 0.86],
      [0.95, soleH],
      [0.001, soleH]
    ], 34);
    const sp = soleGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
      const waist = 1.0 - 0.14 * Math.exp(-(((z + 0.08) / 0.34) ** 2));
      const heelW = z < -0.25 ? 0.84 : 1.0;
      sp.setXYZ(i, x * wid * 0.52 * waist * heelW, y, z * len * 0.50 + zCtr);
    }
    soleGeo.computeVertexNormals();
    addMesh(grp, soleGeo, soleMat);

    // Optional raised heel arch cutout illusion / stacked heel rim
    if (heelH > 0.004) {
      const heelGeo = makeCyl(wid * 0.37, wid * 0.35, soleH + heelH * 0.25, 22, 1);
      addMesh(grp, heelGeo, soleMat, { pos: [0, (soleH + heelH * 0.25) * 0.5, zCtr - len * 0.33], scale: [1, 1, 1.12] });
    }

    // Optional chunky tread lugs wrapping sole perimeter (never dipping below y = 0)
    if (lugs) {
      const lugGeo = rawGeo(() => new HP.Orig.BoxGeometry(wid * 0.22, soleH * 0.58, 0.018));
      for (const s of [-1, 1]) {
        for (let k = 0; k < 7; k++) {
          const lz = zCtr - len * 0.40 + k * (len * 0.13);
          const wOff = wid * (k < 2 ? 0.36 : 0.42) * s;
          addMesh(grp, lugGeo, soleMat, { pos: [wOff, soleH * 0.30, lz] });
        }
      }
    }

    // Sculpted rounded shoe/boot vamp dome seated right onto outsole
    const vampGeo = makeDrapedGarment(soleH * 0.82, soleH + upperH, 12, 28, (t, phi) => {
      const profile = Math.pow(Math.max(0.001, 1 - Math.pow(t, 2.05)), 0.48);
      const cp = Math.cos(phi);
      const sp2 = Math.sin(phi);
      const rx = wid * 0.485 * profile * (cp < -0.2 ? 0.86 : 1.0);
      const rz = len * 0.475 * profile;
      const waist = 1.0 - 0.10 * Math.exp(-(((cp + 0.06) / 0.36) ** 2)) * (1 - t * 0.4);
      return [rx * waist + Math.abs(sp2) * 0.001, rz];
    }, {
      capTop: true,
      zShiftFn: (t) => zCtr - t * len * 0.13,
      yDipFn: (t, phi) => {
        const front = clamp(Math.cos(phi), 0, 1);
        return -front * front * Math.sin(t * PI) * upperH * 0.28;
      }
    });
    addMesh(grp, vampGeo, upperMat);

    // Optional reinforced steel-toe cap dome (blacksmith forge boots)
    if (toeCapMat) {
      const capGeo = makeSphere(wid * 0.46, 22, 16, 0, TAU, 0, PI * 0.52);
      addMesh(grp, capGeo, toeCapMat, {
        pos: [0, soleH * 0.86, zCtr + len * 0.265],
        scale: [0.99, (upperH * 0.78) / (wid * 0.46), 1.08]
      });
    }

    // Optional ankle / calf boot shaft (strictly ascending)
    if (shaftH > 0.01) {
      const rBot = opts.shaftRBot ?? wid * 0.45;
      const rTop = opts.shaftRTop ?? wid * 0.52;
      const shaftGeo = makeDrapedGarment(soleH + upperH * 0.48, shaftH, 14, 28, (t, phi) => {
        const r = lerp(rBot, rTop, smoothstep(t));
        const achilles = -0.004 * Math.sin(t * PI) * clamp(-Math.cos(phi), 0, 1);
        const crease = 0.0028 * Math.sin(t * PI * 4.0) * Math.sin(t * PI) * clamp(Math.cos(phi), 0, 1);
        return [r * 0.94, r * 1.12 + achilles + crease];
      }, { zShiftFn: (t) => lerp(zCtr - len * 0.25, -0.002, t) });
      addMesh(grp, shaftGeo, upperMat);
    }

    return grp;
  }

  // Reusable sculpted eyebrow pair
  function addEyebrows(parent, mat, cfg = {}) {
    const y = cfg.y ?? 0.0325;
    const z = cfg.z ?? 0.079;
    const xIn = cfg.xIn ?? 0.012;
    const xOut = cfg.xOut ?? 0.046;
    const arch = cfg.arch ?? 0.0055;
    const tilt = cfg.tilt ?? -0.0015;
    const r0 = cfg.r0 ?? 0.0046;
    const r1 = cfg.r1 ?? 0.0022;
    for (const side of [-1, 1]) {
      const pts = [
        [side * xIn, y, z + 0.003],
        [side * lerp(xIn, xOut, 0.42), y + arch, z + 0.001],
        [side * lerp(xIn, xOut, 0.78), y + arch * 0.62 + tilt, z - 0.009],
        [side * xOut, y + tilt * 2.0, z - 0.021]
      ];
      const { geo } = H.createTaperedLimb(pts, r0, r1, 14, 10, {
        flatX: 1.35, flatZ: 0.72, fluteCount: 3, fluteAmp: 0.14
      });
      addMesh(parent, geo, mat);
    }
  }

  // ============================================================================
  // 1. BAKER — "Artisan Hearth & Bread Maker"
  // ============================================================================
  function buildBaker() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const skinRGB = [0.91, 0.73, 0.60];
    const jacketMat = makeFabricMat({ map: getWhiteCottonTex("baker_jkt", "#f3f0e8", 3, 3, true), roughness: 0.89, normalScale: 0.14 });
    const jacketDoubleMat = makeFabricMat({ map: getWhiteCottonTex("baker_jkt_d", "#f1ede4", 3, 3, true), roughness: 0.90, normalScale: 0.14, doubleSide: true });
    const toqueMat = makeFabricMat({ map: getWhiteCottonTex("baker_toque", "#f6f4ee", 4, 2, false), roughness: 0.91, normalScale: 0.15 });
    const apronMat = makeFabricMat({ map: getTickingStripeApronTex(), roughness: 0.90, normalScale: 0.16, doubleSide: true });
    const sashMat = makeFabricMat({ map: getTickingStripeApronTex(), roughness: 0.91, normalScale: 0.16 });
    const pantsMat = makeFabricMat({ map: getHoundstoothTex(), roughness: 0.90, normalScale: 0.15 });
    const neckKerchiefMat = makeFabricMat({ color: 0x5c7fa3, roughness: 0.90, normalScale: 0.14 });
    const buttonMat = makeFabricMat({ color: 0x262426, roughness: 0.86, normalScale: 0.18 });
    const hairMat = makeHairMat(0x523522, 0x8b6446, 0.74);
    const clogMat = makeLeatherMat({ map: getLeatherTex("baker_clog", "#3c281c", "#5c3f2d", "#24160e", 41), roughness: 0.62, clearcoat: 0.08 });
    const soleMat = makeLeatherMat({ color: 0x221914, roughness: 0.82, clearcoat: 0.0 });
    const peelWoodMat = makeWoodMat({ map: getWoodTex("peel_wood", "#c69963", "#d7ae7b", "#996e3d", 53, 1, 4), roughness: 0.74 });
    const bouleMat = makeWoodMat({ map: getSourdoughTex(), roughness: 0.85, normalScale: 0.34 });
    const crumbSlashMat = makeFabricMat({ color: 0xe2bc78, roughness: 0.92, normalScale: 0.24 });
    const ropeLoopMat = makeFabricMat({ color: 0xb89b72, roughness: 0.93, normalScale: 0.22 });

    // Sturdy matte dark-brown leather kitchen clogs planted flat at y = 0
    for (const side of [-1, 1]) {
      const clog = buildShoeBase({
        len: 0.262, wid: 0.106, soleH: 0.028, heelH: 0.010, upperH: 0.056,
        soleMat, upperMat: clogMat
      });
      // Padded leather clog instep collar roll
      const rim = makeTorus(0.044, 0.0085, 10, 26);
      addMesh(clog, rim, clogMat, { pos: [0, 0.072, -0.008], rot: [PI * 0.44, 0, 0], scale: [1.02, 1.24, 1.0] });
      clog.position.set(side * 0.118, 0, -0.005);
      clog.rotation.y = side * 0.14;
      root.add(clog);
    }

    // Classic charcoal-and-white houndstooth chef trousers (relaxed roomy leg cut)
    for (const side of [-1, 1]) {
      const pts = [
        [side * 0.116, 0.055, -0.008],
        [side * 0.120, 0.26, 0.004],
        [side * 0.116, 0.48, 0.014],
        [side * 0.112, 0.70, 0.006],
        [side * 0.104, 0.90, -0.002]
      ];
      const { geo } = H.createTaperedLimb(pts, 0.074, 0.114, 28, 28, {
        flatX: 0.96, flatZ: 1.06, ridgeAmp: 0.018, ridgeFreq: 9, uvU: 1.4, uvV: 2.0,
        bulgeFn: (t) => 1.0 + 0.05 * Math.sin(t * PI)
      });
      addMesh(root, geo, pantsMat);
      // Stitched trouser ankle hem roll
      addMesh(root, makeTorus(0.073, 0.008, 10, 28), pantsMat, {
        pos: [side * 0.116, 0.070, -0.008], rot: [PI * 0.5, 0, 0], scale: [0.96, 1.06, 1.0]
      });
    }
    // Pelvis bridge closing trouser seat cleanly
    addMesh(root, makeSphere(0.185, 28, 20), pantsMat, { pos: [0, 0.87, -0.004], scale: [1.06, 0.72, 0.82] });

    // Lower torso back tail of baker's jacket (extending gracefully below apron waist band)
    const jktTailGeo = makeDrapedGarment(0.71, 0.97, 16, 48, (t, phi) => {
      const belly = 0.024 * Math.sin(t * PI) * clamp(Math.cos(phi), 0, 1);
      const flare = (1 - t) * 0.018;
      const fold = 0.0035 * Math.sin(phi * 10 + t * 2);
      return [0.205 + flare + fold, 0.156 + flare + belly + fold];
    }, { capBottom: false });
    addMesh(root, jktTailGeo, jacketDoubleMat, { pos: [0, 0, 0.002] });

    // Full-length navy-and-white ticking-stripe waist apron with flour smudge dappling
    const apronGeo = makeDrapedGarment(0.30, 0.965, 30, 56, (t, phi) => {
      const drop = 1 - t;
      const baseRx = lerp(0.214, 0.254, Math.pow(drop, 0.85));
      const baseRz = lerp(0.170, 0.206, Math.pow(drop, 0.85));
      const belly = 0.016 * Math.exp(-(((t - 0.82) / 0.24) ** 2)) * clamp(Math.cos(phi), 0, 1);
      const folds = (0.009 * Math.sin(phi * 11) + 0.0045 * Math.cos(phi * 17 + 0.8)) * (0.28 + 0.72 * drop);
      return [baseRx + folds, baseRz + belly + folds];
    }, {
      phiStart: -PI * 0.72,
      phiLength: PI * 1.44,
      uvU: 1.5,
      uvV: 1.35,
      yDipFn: (t, phi) => -0.014 * (1 - t) * Math.cos(phi)
    });
    addMesh(root, apronGeo, apronMat, { pos: [0, 0, 0.004] });

    // Thick folded apron waist sash wrapping full waist + side-front knotted bow & trailing ends
    const sashGeo = makeDrapedGarment(0.935, 0.988, 8, 48, (t, phi) => {
      const bulge = Math.sin(t * PI) * 0.008;
      const belly = 0.015 * clamp(Math.cos(phi), 0, 1);
      return [0.214 + bulge, 0.168 + belly + bulge];
    });
    addMesh(root, sashGeo, sashMat, { pos: [0, 0, 0.004] });

    // Knotted apron tie positioned at front-left waist (x = +0.11, clear of bread peel)
    const knotPos = [0.115, 0.955, 0.160];
    addMesh(root, makeSphere(0.022, 16, 12), sashMat, { pos: knotPos, scale: [1.2, 0.92, 0.88] });
    for (const s of [-1, 1]) {
      const loopPts = [
        knotPos,
        [knotPos[0] + s * 0.042, knotPos[1] + 0.018, knotPos[2] + 0.016],
        [knotPos[0] + s * 0.062, knotPos[1] - 0.010, knotPos[2] + 0.008],
        [knotPos[0] + s * 0.028, knotPos[1] - 0.020, knotPos[2] + 0.006],
        knotPos
      ];
      addMesh(root, makeTube(loopPts, 18, 0.0095, 8, false), sashMat);
      const tailPts = [
        knotPos,
        [knotPos[0] + s * 0.026, knotPos[1] - 0.09, knotPos[2] + 0.022],
        [knotPos[0] + s * 0.036, knotPos[1] - 0.21, knotPos[2] + 0.028]
      ];
      const { geo: tGeo } = H.createTaperedLimb(tailPts, 0.013, 0.016, 14, 10, { flatX: 1.5, flatZ: 0.34 });
      addMesh(root, tGeo, sashMat);
    }

    // Upper body breathing pivot (anchored at waist y = 0.96; includes torso, head, both arms & bread peel)
    const upper = new THREE.Group();
    upper.position.set(0, 0.96, 0);
    root.add(upper);
    idleParts.push({ mesh: upper, axis: "x", base: 0, freq: 1.35, amp: 0.011, phase: 0.2 });

    // Crisp double-breasted stocky white cotton baker's jacket torso
    const torsoGeo = makeDrapedGarment(-0.02, 0.455, 28, 52, (t, phi) => {
      const cp = Math.cos(phi);
      const shoulder = Math.sin(clamp(t * 1.12, 0, 1) * PI * 0.5);
      let rx = lerp(0.204, 0.238, Math.pow(t, 0.65));
      let rz = lerp(0.160, 0.162, shoulder);
      // Warm jovial stocky belly/chest fullness
      const belly = 0.022 * Math.sin(t * PI) * clamp(cp, 0, 1);
      const pec = 0.012 * Math.exp(-(((t - 0.68) / 0.20) ** 2)) * clamp(cp, 0, 1);
      const backCurve = 0.010 * Math.sin(t * PI) * clamp(-cp, 0, 1);
      // Smooth rounded shoulder slope into neck collar (t = 0.86..1.0)
      if (t > 0.84) {
        const st = smoothstep((t - 0.84) / 0.16);
        rx = lerp(rx, 0.088, st * st);
        rz = lerp(rz, 0.082, st * st);
      }
      const crease = 0.0028 * Math.sin(phi * 9 + t * 5) * Math.sin(t * PI);
      return [rx + crease, rz + belly + pec + backCurve + crease];
    }, { capTop: true });
    addMesh(upper, torsoGeo, jacketMat);

    // Overlapping double-breasted front panel bib with slight sculpted step seam
    const flapGeo = makeDrapedGarment(0.01, 0.425, 20, 22, (t, phi) => {
      let rx = lerp(0.208, 0.242, Math.pow(t, 0.65)) + 0.0065;
      let rz = lerp(0.164, 0.166, Math.sin(clamp(t * 1.12, 0, 1) * PI * 0.5)) + 0.0065;
      const belly = 0.022 * Math.sin(t * PI) * clamp(Math.cos(phi), 0, 1);
      const pec = 0.012 * Math.exp(-(((t - 0.68) / 0.20) ** 2)) * clamp(Math.cos(phi), 0, 1);
      if (t > 0.84) {
        const st = smoothstep((t - 0.84) / 0.16);
        rx = lerp(rx, 0.092, st * st);
        rz = lerp(rz, 0.086, st * st);
      }
      return [rx, rz + belly + pec];
    }, { phiStart: -0.34, phiLength: 0.68, capTop: false });
    addMesh(upper, flapGeo, jacketDoubleMat);

    // Raised seam piping down both double-breasted vertical edges + 2 rows of 5 dark cloth knot buttons
    const btnGeo = makeSphere(0.0088, 14, 10);
    for (const side of [-1, 1]) {
      const seamPts = [];
      for (let k = 0; k <= 5; k++) {
        const t = 0.07 + (k / 5) * 0.73;
        const bx = side * lerp(0.056, 0.072, t);
        const belly = 0.022 * Math.sin(t * PI);
        const pec = 0.012 * Math.exp(-(((t - 0.68) / 0.20) ** 2));
        const rx = lerp(0.208, 0.242, Math.pow(t, 0.65)) + 0.0065;
        const rz = lerp(0.164, 0.166, Math.sin(clamp(t * 1.12, 0, 1) * PI * 0.5)) + 0.0065 + belly + pec;
        const bz = rz * Math.sqrt(Math.max(0.2, 1 - (bx / rx) ** 2));
        seamPts.push([bx, t * 0.455 - 0.015, bz + 0.001]);
        if (k < 5) {
          addMesh(upper, btnGeo, buttonMat, {
            pos: [bx, t * 0.455 + 0.012, bz + 0.005],
            scale: [1.0, 1.0, 0.56]
          });
        }
      }
      addMesh(upper, makeTube(seamPts, 18, 0.0024, 6), jacketMat);
    }

    // Folded mandarin / stand baker collar (slightly open at front throat)
    const collarGeo = makeDrapedGarment(0.435, 0.495, 10, 42, (t, phi) => {
      const flare = t * 0.006;
      const roll = Math.sin(t * PI) * 0.005;
      return [0.086 + flare + roll, 0.082 + flare + roll];
    }, { phiStart: 0.22, phiLength: TAU - 0.44 });
    addMesh(upper, collarGeo, jacketDoubleMat);

    // Subtle soft slate-blue cotton neckerchief peeking snugly at the front throat
    const scarfRing = makeTorus(0.071, 0.015, 14, 34);
    addMesh(upper, scarfRing, neckKerchiefMat, { pos: [0, 0.472, 0.002], rot: [PI * 0.5 + 0.12, 0, 0], scale: [1.02, 1.08, 1.18] });
    addMesh(upper, makeSphere(0.019, 14, 12), neckKerchiefMat, { pos: [0.004, 0.454, 0.076], scale: [1.22, 0.9, 0.85] });
    for (const s of [-1, 1]) {
      const nPts = [
        [0.004, 0.448, 0.078],
        [0.004 + s * 0.022, 0.415, 0.104],
        [0.004 + s * 0.032, 0.376, 0.124]
      ];
      const { geo: ntGeo } = H.createTaperedLimb(nPts, 0.013, 0.006, 10, 8, { flatX: 1.35, flatZ: 0.42 });
      addMesh(upper, ntGeo, neckKerchiefMat);
    }

    // Sculpted jovial head + neck + ears + handlebar mustache + pleated chef toque blanche
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.595, 0.006);
    upper.add(headPivot);
    idleParts.push({ mesh: headPivot, axis: "y", base: 0, freq: 0.72, amp: 0.055, phase: 0.4 });
    idleParts.push({ mesh: headPivot, axis: "z", base: 0, freq: 0.95, amp: 0.018, phase: 1.1 });

    const { group: headGrp, skinMat } = buildHumanHead({
      resolution: 92,
      headWidth: 1.06,
      headHeight: 1.01,
      headDepth: 1.03,
      jawWidth: 1.08,
      chinWidth: 1.06,
      chinY: -0.090,
      browRadius: 0.0125,
      cheekFull: 1.18,
      jowlAmt: 0.85,
      noseWidth: 1.14,
      noseLen: 0.004,
      mouthWidth: 0.028,
      lipFull: 0.98,
      smileLift: 0.0078,
      neckRadius: 0.060,
      neckBotY: -0.155,
      skinRGB,
      blushRGB: [0.90, 0.45, 0.41],
      blushAmt: 0.36,
      noseBlush: 0.24,
      lipRGB: [0.76, 0.44, 0.41],
      flourCheek: 0.38,
      irisColor: 0x3f2a1d,
      lidColor: 0xdca482,
      eyeRadius: 0.0145,
      eyeX: 0.0305,
      eyeY: 0.0105,
      eyeZ: 0.0665
    });
    headPivot.add(headGrp);

    // Expressive cheerful arched walnut-brown eyebrows
    addEyebrows(headPivot, hairMat, { y: 0.0335, z: 0.0795, xIn: 0.011, xOut: 0.049, arch: 0.0075, tilt: 0.0005, r0: 0.0056, r1: 0.0026 });

    // Lush curled walnut-brown sculpted handlebar mustache
    for (const side of [-1, 1]) {
      const mMain = [
        [side * 0.002, -0.0335, 0.0925],
        [side * 0.018, -0.0325, 0.0955],
        [side * 0.036, -0.0385, 0.0880],
        [side * 0.053, -0.0400, 0.0765],
        [side * 0.065, -0.0305, 0.0695],
        [side * 0.064, -0.0185, 0.0685],
        [side * 0.054, -0.0155, 0.0705]
      ];
      const { geo: mg1 } = H.createTaperedLimb(mMain, 0.0115, 0.0022, 26, 14, {
        flatX: 1.05, flatZ: 0.85, fluteCount: 5, fluteAmp: 0.16, twist: side * 2.1,
        bulgeFn: (t) => 0.82 + 0.38 * Math.sin(Math.pow(t, 0.55) * PI)
      });
      addMesh(headPivot, mg1, hairMat);

      const mSub = [
        [side * 0.006, -0.0375, 0.0915],
        [side * 0.023, -0.0390, 0.0920],
        [side * 0.042, -0.0435, 0.0820],
        [side * 0.057, -0.0365, 0.0725]
      ];
      headPivot.add(H.createHairLock(mSub, 0.0085, 0.0024, hairMat, { tSegs: 16, rSegs: 10, fluteCount: 4 }));

      // Short neat walnut sideburns & nape hairline tucking beneath chef toque band
      const sbPts = [
        [side * 0.077, 0.052, 0.018],
        [side * 0.079, 0.022, 0.014],
        [side * 0.075, -0.012, 0.011]
      ];
      headPivot.add(H.createHairLock(sbPts, 0.012, 0.005, hairMat, { tSegs: 10, rSegs: 8, flatX: 0.62, flatZ: 1.35 }));
    }
    for (let k = -4; k <= 4; k++) {
      const ang = PI + k * 0.24;
      const sx = Math.sin(ang) * 0.081, sz = Math.cos(ang) * 0.094 - 0.008;
      const pts = [
        [sx, 0.058, sz],
        [sx * 1.02, 0.014, sz * 1.02],
        [sx * 0.86, -0.036, sz * 0.88]
      ];
      headPivot.add(H.createHairLock(pts, 0.016, 0.007, hairMat, { tSegs: 10, rSegs: 8 }));
    }

    // Crisp tall pleated puffed white cotton chef toque blanche hat
    const toque = new THREE.Group();
    toque.position.set(0, 0.058, -0.008);
    toque.rotation.x = -0.10;
    headPivot.add(toque);

    // Snug ribbed double-stitched headband
    const bandGeo = makeDrapedGarment(0.0, 0.086, 14, 52, (t, phi) => {
      const rib = 0.0018 * Math.sin(t * PI * 7);
      const flare = t * 0.007;
      return [0.089 + flare + rib, 0.101 + flare + rib];
    });
    addMesh(toque, bandGeo, toqueMat);
    addMesh(toque, makeTorus(0.092, 0.0055, 10, 44), toqueMat, { pos: [0, 0.006, 0], rot: [PI * 0.5, 0, 0], scale: [0.98, 1.11, 1.0] });
    addMesh(toque, makeTorus(0.097, 0.0055, 10, 44), toqueMat, { pos: [0, 0.084, 0], rot: [PI * 0.5, 0, 0], scale: [0.99, 1.11, 1.0] });

    // Tall flared accordion-pleated upper crown billowing to a bulbous puffed top
    const crownGeo = makeDrapedGarment(0.082, 0.295, 22, 56, (t, phi) => {
      const bell = Math.sin(Math.pow(t, 0.62) * PI * 0.86);
      const topClose = t > 0.72 ? Math.sqrt(Math.max(0.0001, 1 - ((t - 0.72) / 0.28) ** 2.1)) : 1.0;
      const baseR = lerp(0.095, 0.156, bell) * topClose;
      const pleats = (0.0115 * Math.cos(phi * 22) + 0.006 * Math.sin(phi * 9 + 0.5)) * Math.sin(t * PI) * (1 - 0.35 * t);
      const poof = 0.010 * Math.cos(phi * 8) * smoothstep(clamp((t - 0.38) / 0.38, 0, 1)) * topClose;
      return [baseR + pleats + poof, (baseR + pleats + poof) * 1.06];
    }, {
      capTop: true,
      zShiftFn: (t) => -0.014 * Math.sin(t * PI * 0.75),
      yDipFn: (t, phi) => 0.010 * Math.cos(phi * 7) * smoothstep(clamp((t - 0.62) / 0.30, 0, 1)) * (1 - t * 0.6)
    });
    addMesh(toque, crownGeo, toqueMat);

    // Rolled sleeves exposing flour-dusted forearms + sculpted SDF hands holding bread peel
    const rShoulder = new THREE.Vector3(-0.232, 0.385, 0.004);
    const rElbow = new THREE.Vector3(-0.308, 0.155, 0.132);
    const rWrist = new THREE.Vector3(-0.135, 0.072, 0.328);

    const lShoulder = new THREE.Vector3(0.232, 0.385, 0.004);
    const lElbow = new THREE.Vector3(0.302, 0.125, 0.118);
    const lWrist = new THREE.Vector3(0.182, -0.042, 0.312);

    // Right arm (cradling peel neck on his front-right side)
    const rMid = new THREE.Vector3().lerpVectors(rShoulder, rElbow, 0.96);
    addMesh(upper, H.createTaperedLimb([rShoulder, new THREE.Vector3(-0.286, 0.275, 0.068), rMid], 0.082, 0.065, 22, 24, { ridgeAmp: 0.024, ridgeFreq: 8 }).geo, jacketMat);
    const rForeDir = new THREE.Vector3().subVectors(rWrist, rElbow).normalize();
    const rCuff = new THREE.Mesh(makeTorus(0.056, 0.018, 12, 28), jacketMat);
    rCuff.position.copy(rElbow).addScaledVector(rForeDir, 0.02);
    rCuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), rForeDir);
    upper.add(rCuff);
    const rForeGeo = H.createTaperedLimb([rElbow, new THREE.Vector3().lerpVectors(rElbow, rWrist, 0.45), rWrist], 0.050, 0.033, 20, 22).geo;
    paintSkinLimbVertexColors(rForeGeo, skinRGB, { flour: 0.46 });
    addMesh(upper, rForeGeo, skinMat);
    const rHand = buildSculptedHand(-1, "cradle", skinMat, skinRGB, { scale: 1.06, flour: 0.52 });
    const rPalm = placeHandAtWrist(upper, rHand, rElbow, rWrist, 1.35);

    // Left arm (gripping lower slanted peel handle)
    const lMid = new THREE.Vector3().lerpVectors(lShoulder, lElbow, 0.96);
    addMesh(upper, H.createTaperedLimb([lShoulder, new THREE.Vector3(0.282, 0.262, 0.060), lMid], 0.082, 0.065, 22, 24, { ridgeAmp: 0.024, ridgeFreq: 8 }).geo, jacketMat);
    const lForeDir = new THREE.Vector3().subVectors(lWrist, lElbow).normalize();
    const lCuff = new THREE.Mesh(makeTorus(0.056, 0.018, 12, 28), jacketMat);
    lCuff.position.copy(lElbow).addScaledVector(lForeDir, 0.02);
    lCuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), lForeDir);
    upper.add(lCuff);
    const lForeGeo = H.createTaperedLimb([lElbow, new THREE.Vector3().lerpVectors(lElbow, lWrist, 0.45), lWrist], 0.050, 0.033, 20, 22).geo;
    paintSkinLimbVertexColors(lForeGeo, skinRGB, { flour: 0.42 });
    addMesh(upper, lForeGeo, skinMat);
    const lHand = buildSculptedHand(1, "grip", skinMat, skinRGB, { scale: 1.06, flour: 0.48 });
    const lPalm = placeHandAtWrist(upper, lHand, lElbow, lWrist, -1.25);

    // Iconic wooden long-handled bread peel aligned collinearly through BOTH palms
    const peelAxis = new THREE.Vector3().subVectors(rPalm, lPalm).normalize(); // points up toward baker's right side (-X, +Y)
    const worldUp = new THREE.Vector3(0, 1, 0.34).normalize(); // gently tilt blade top toward +Y/+Z to showcase crust slash!
    const peelSide = new THREE.Vector3().crossVectors(worldUp, peelAxis).normalize();
    const peelUp = new THREE.Vector3().crossVectors(peelAxis, peelSide).normalize();
    const peelBasis = new THREE.Matrix4().makeBasis(peelSide, peelUp, peelAxis);

    const peelGrp = new THREE.Group();
    peelGrp.position.copy(rPalm);
    peelGrp.quaternion.setFromRotationMatrix(peelBasis);
    upper.add(peelGrp);

    // Long tapered turned hardwood shaft running along local +Z (from butt -0.74 through lPalm & rPalm to blade +0.06)
    const handSpan = rPalm.distanceTo(lPalm);
    const buttZ = -(handSpan + 0.38);
    const shaftGeo = H.createTaperedLimb([
      [0, 0, buttZ],
      [0, 0, -handSpan],
      [0, 0, 0.0],
      [0, 0, 0.11]
    ], 0.0155, 0.0185, 28, 20, { flatX: 1.08, flatZ: 0.88 }).geo;
    addMesh(peelGrp, shaftGeo, peelWoodMat);
    // Rounded butt end knob & hemp hanging cord loop
    addMesh(peelGrp, makeSphere(0.0175, 14, 10), peelWoodMat, { pos: [0, 0, buttZ], scale: [1.08, 0.88, 1.1] });
    addMesh(peelGrp, makeTorus(0.022, 0.0032, 8, 20), ropeLoopMat, { pos: [0, 0, buttZ - 0.022], rot: [PI * 0.5, 0, 0] });

    // Broad beveled flat rounded-square wooden paddle shoulder & blade (z = +0.06 .. +0.43)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.024, 0.05);
    bladeShape.quadraticCurveTo(-0.155, 0.095, -0.162, 0.185);
    bladeShape.lineTo(-0.160, 0.335);
    bladeShape.quadraticCurveTo(-0.152, 0.425, 0.0, 0.432);
    bladeShape.quadraticCurveTo(0.152, 0.425, 0.160, 0.335);
    bladeShape.lineTo(0.162, 0.185);
    bladeShape.quadraticCurveTo(0.155, 0.095, 0.024, 0.05);
    bladeShape.closePath();
    const bladeGeo = rawGeo(() => new HP.Orig.ExtrudeGeometry(bladeShape, {
      depth: 0.010,
      bevelEnabled: true,
      bevelThickness: 0.0045,
      bevelSize: 0.006,
      bevelSegments: 3,
      curveSegments: 24
    }));
    bladeGeo.rotateX(PI * 0.5);
    // Extrude rotated so local Y is thickness (centered slightly above shaft centerline)
    addMesh(peelGrp, bladeGeo, peelWoodMat, { pos: [0, 0.005, 0] });

    // High-poly crusty golden-amber round sourdough boule with sculpted flour-dusted ear-scored cross slash
    const bouleGrp = new THREE.Group();
    bouleGrp.position.set(0, 0.0085, 0.258);
    peelGrp.add(bouleGrp);

    const bouleGeo = makeDrapedGarment(0.0, 0.096, 20, 48, (t, phi) => {
      const rBase = 0.126 * Math.sin(Math.pow(t, 0.54) * PI * 0.90 + 0.10);
      const topCap = t > 0.96 ? (1 - t) / 0.04 : 1.0;
      const organic = 1.0 + 0.032 * Math.sin(phi * 3 + 0.6) + 0.020 * Math.cos(phi * 5 - 0.4);
      const blister = 0.0022 * HP.fbm3(Math.sin(phi) * 4.2, t * 5.0, Math.cos(phi) * 4.2, 2);
      return Math.max(0.0005, (rBase * organic + blister) * topCap);
    }, {
      capBottom: true,
      capTop: true,
      yDipFn: (t, phi) => {
        if (t < 0.35) return 0;
        const rad = 0.126 * Math.sin(Math.pow(t, 0.54) * PI * 0.90 + 0.10);
        const bx = Math.sin(phi) * rad;
        const bz = Math.cos(phi) * rad;
        const wTop = smoothstep(clamp((t - 0.38) / 0.26, 0, 1));
        // Diagonal cross slash indentation + slightly curled puffed artisan crust ears beside each score
        const u = (bx + bz) * 0.7071;
        const v = (bx - bz) * 0.7071;
        const lenMaskU = smoothstep(clamp((0.094 - Math.abs(v)) / 0.025, 0, 1));
        const lenMaskV = smoothstep(clamp((0.094 - Math.abs(u)) / 0.025, 0, 1));
        const cutU = Math.exp(-(((u) / 0.011) ** 2)) * lenMaskU;
        const cutV = Math.exp(-(((v) / 0.011) ** 2)) * lenMaskV;
        const earU = Math.exp(-(((u - 0.018) / 0.011) ** 2)) * lenMaskU * 0.0095;
        const earV = Math.exp(-(((v - 0.018) / 0.011) ** 2)) * lenMaskV * 0.0095;
        const bump = HP.fbm3(bx * 32, t * 18, bz * 32, 2) * 0.0025;
        return wTop * (-(Math.max(cutU, cutV)) * 0.0155 + earU + earV + bump);
      }
    });
    addMesh(bouleGrp, bouleGeo, bouleMat);
    // Warm golden inner crumb ridges gleaming inside the scored cross-slash
    for (const rotY of [PI * 0.25, -PI * 0.25]) {
      const slashPts = [
        [-0.074, 0.068, 0],
        [-0.036, 0.083, 0],
        [0.0, 0.0875, 0],
        [0.036, 0.083, 0],
        [0.074, 0.068, 0]
      ];
      const sg = H.createTaperedLimb(slashPts, 0.003, 0.003, 18, 10, {
        flatX: 0.72, flatZ: 1.55,
        bulgeFn: (t) => 0.4 + 2.3 * Math.sin(t * PI)
      }).geo;
      addMesh(bouleGrp, sg, crumbSlashMat, { rot: [0, rotY, 0] });
    }

    root.scale.setScalar(0.992);
    groundCharacter(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // ============================================================================
  // 2. DAIRYMAID — "Milkmaid · Dairy & Creamery Tender"
  // ============================================================================
  function buildDairymaid() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const skinRGB = [0.94, 0.78, 0.67];
    const blouseMat = makeFabricMat({ map: getWhiteCottonTex("dairy_blouse", "#f7f1e3", 3, 3), roughness: 0.89, normalScale: 0.13 });
    const blouseDoubleMat = makeFabricMat({ map: getWhiteCottonTex("dairy_blouse_d", "#f5efe0", 3, 3), roughness: 0.90, normalScale: 0.13, doubleSide: true });
    const bodiceMat = makeFabricMat({ map: getQuiltedBodiceTex(), roughness: 0.88, normalScale: 0.20 });
    const walnutTrimMat = makeFabricMat({ color: 0x4b3123, roughness: 0.87, normalScale: 0.16 });
    const laceCordMat = makeFabricMat({ color: 0xf4ead4, roughness: 0.91, normalScale: 0.14 });
    const skirtMat = makeFabricMat({ map: getDairySkirtTex(), roughness: 0.90, normalScale: 0.16, doubleSide: true });
    const petticoatMat = makeFabricMat({ map: getWhiteCottonTex("dairy_petti", "#e7e1d3", 4, 2), roughness: 0.92, normalScale: 0.14, doubleSide: true });
    const apronMat = makeFabricMat({ map: getDairyApronTex(), roughness: 0.89, normalScale: 0.14, doubleSide: true });
    const kerchiefMat = makeFabricMat({ map: getWhiteCottonTex("dairy_kerchief", "#f7f5f0", 3, 3), roughness: 0.89, normalScale: 0.13, doubleSide: true });
    const stockingMat = makeFabricMat({ map: getRibKnitTex("dairy_stocking", "#e6dfd0", "#cfc6b4", "#f3ede0", 743, 3, 4), roughness: 0.92, normalScale: 0.14 });
    const shoeMat = makeLeatherMat({ map: getLeatherTex("dairy_shoe", "#422b1d", "#63432e", "#28180f", 751), roughness: 0.60, clearcoat: 0.09 });
    const soleMat = makeLeatherMat({ color: 0x241913, roughness: 0.82 });
    const brassMat = makeMetalMat(0xc9a04a, 0.30, 0.86);
    const tinMat = makeMetalMat(0xcfd4d9, 0.31, 0.85, true);
    const tinSolidMat = makeMetalMat(0xc5cbd1, 0.30, 0.86, false);
    const gripWoodMat = makeWoodMat({ map: getWoodTex("pail_grip_wood", "#b68550", "#ca9b66", "#875c32", 761, 1, 2), roughness: 0.76 });
    const milkMat = new THREE.MeshPhysicalMaterial({
      color: 0xfaf7ee, roughness: 0.34, metalness: 0.0, clearcoat: 0.12, clearcoatRoughness: 0.32, envMapIntensity: 0.34
    });
    milkMat.userData.hpMatDone = true;
    const hairMainMat = makeHairMat(0xcda054, 0xf2d799, 0.72);
    const hairWarmMat = makeHairMat(0xb98a3f, 0xe8c780, 0.74);
    const browMat = makeHairMat(0x8e6b3e, 0xb89666, 0.78);

    // Buckled dark-brown leather low-heel farm shoes flat on y = 0
    for (const side of [-1, 1]) {
      const shoe = buildShoeBase({
        len: 0.228, wid: 0.084, soleH: 0.017, heelH: 0.018, upperH: 0.044,
        soleMat, upperMat: shoeMat
      });
      // Mary-Jane instep strap with tiny brass buckle
      const strap = makeTorus(0.036, 0.0055, 8, 22, PI * 1.15);
      addMesh(shoe, strap, shoeMat, { pos: [0, 0.052, 0.034], rot: [0.18, 0, -PI * 0.075], scale: [1.04, 0.92, 1.0] });
      addMesh(shoe, makeBox(0.006, 0.014, 0.015, 0.0015, 1), brassMat, { pos: [side * 0.037, 0.058, 0.034] });
      shoe.position.set(side * 0.090, 0, -0.004);
      shoe.rotation.y = side * 0.11;
      root.add(shoe);

      // Lower calves & ankles in cream-oatmeal knit stockings extending high inside the skirt
      const legPts = [
        [side * 0.088, 0.045, -0.006],
        [side * 0.092, 0.18, -0.008],
        [side * 0.094, 0.34, -0.004],
        [side * 0.096, 0.56, 0.002],
        [side * 0.092, 0.86, -0.004]
      ];
      const { geo: lGeo } = H.createTaperedLimb(legPts, 0.037, 0.072, 24, 22, {
        bulgeFn: (t) => 1.0 + 0.16 * Math.exp(-(((t - 0.35) / 0.18) ** 2))
      });
      addMesh(root, lGeo, stockingMat);
    }
    // Inner shaded dark-linen upper core capping top inside skirt (zero see-through from low upward angle)
    addMesh(root, makeSphere(0.155, 22, 16), petticoatMat, { pos: [0, 0.86, 0], scale: [1.02, 0.65, 0.86] });

    // Shared parametric pleated drapery wave function so petticoat, skirt, and half-apron nest cleanly with zero clipping
    function skirtRadii(t, phi) {
      const drop = 1 - t;
      const bell = Math.pow(drop, 0.74);
      const baseRx = lerp(0.146, 0.295, bell);
      const baseRz = lerp(0.120, 0.276, bell);
      const folds = (0.0155 * Math.sin(phi * 16 + 0.3) + 0.0075 * Math.cos(phi * 9 - 0.7) + 0.004 * Math.sin(phi * 24))
        * (0.18 + 0.82 * drop);
      return [baseRx + folds, baseRz + folds];
    }

    // Inner shaded cream petticoat underside visible subtly at hem & from low camera angles (DoubleSide, open bottom rim)
    const pettiGeo = makeDrapedGarment(0.295, 0.945, 16, 42, (t, phi) => {
      const [rx, rz] = skirtRadii(t, phi);
      const ruffle = 0.007 * Math.sin(phi * 30) * Math.exp(-t * 9);
      return [rx - 0.022 + ruffle, rz - 0.022 + ruffle];
    }, {
      yDipFn: (t, phi) => 0.005 * Math.sin(phi * 28) * Math.exp(-t * 10)
    });
    addMesh(root, pettiGeo, petticoatMat);

    // Full softly pleated calf-length slate-indigo cotton skirt (ascending LatheGeometry, open bottom rim DoubleSide)
    const skirtGeo = makeDrapedGarment(0.285, 0.985, 36, 76, skirtRadii, {
      uvU: 1.0,
      uvV: 1.0,
      yDipFn: (t, phi) => -0.008 * Math.sin(phi * 16 + 0.3) * (1 - t)
    });
    addMesh(root, skirtGeo, skirtMat);

    // Gathered indigo waistband roll
    addMesh(root, makeTorus(0.146, 0.012, 10, 44), skirtMat, {
      pos: [0, 0.985, 0], rot: [PI * 0.5, 0, 0], scale: [1.02, 0.86, 1.0]
    });

    // Crisp white hem-embroidered linen half-apron hugging cleanly outside skirt pleats
    const halfApronGeo = makeDrapedGarment(0.365, 0.982, 30, 52, (t, phi) => {
      const st = lerp(0.114, 0.995, t);
      const [rx, rz] = skirtRadii(st, phi);
      const micro = 0.003 * Math.sin(phi * 26) * (1 - t * 0.5);
      return [rx + 0.012 + micro, rz + 0.012 + micro];
    }, {
      phiStart: -PI * 0.50,
      phiLength: PI * 1.00,
      uvU: 1.0,
      uvV: 1.0,
      yDipFn: (t, phi) => -0.016 * (1 - t) * Math.cos(phi)
    });
    addMesh(root, halfApronGeo, apronMat);

    // Crisp white apron waist sash & sculpted trailing bow at the lower back
    const waistBandGeo = makeDrapedGarment(0.958, 0.996, 6, 44, (t) => [0.154 + Math.sin(t * PI) * 0.004, 0.130 + Math.sin(t * PI) * 0.004]);
    addMesh(root, waistBandGeo, kerchiefMat);
    const bowCtr = [0, 0.972, -0.136];
    addMesh(root, makeSphere(0.020, 14, 12), kerchiefMat, { pos: bowCtr, scale: [1.2, 0.92, 0.85] });
    for (const s of [-1, 1]) {
      const bLoop = [
        bowCtr,
        [s * 0.056, 0.996, -0.168],
        [s * 0.088, 0.962, -0.184],
        [s * 0.044, 0.942, -0.162],
        bowCtr
      ];
      addMesh(root, makeTube(bLoop, 20, 0.011, 8), blouseMat);
      const bTail = [
        bowCtr,
        [s * 0.036, 0.86, -0.188],
        [s * 0.062, 0.71, -0.228],
        [s * 0.072, 0.60, -0.252]
      ];
      const { geo: btGeo } = H.createTaperedLimb(bTail, 0.014, 0.024, 16, 10, { flatX: 1.55, flatZ: 0.26 });
      addMesh(root, btGeo, blouseMat);
    }

    // Upper body pivot anchored at waist y = 0.98
    const upper = new THREE.Group();
    upper.position.set(0, 0.98, 0);
    root.add(upper);
    idleParts.push({ mesh: upper, axis: "x", base: 0, freq: 1.45, amp: 0.010, phase: 0.6 });

    // Cream peasant blouse inner upper torso (visible softly above scoop neckline & through bodice lacing gap)
    const blouseTorsoGeo = makeDrapedGarment(0.0, 0.40, 26, 48, (t, phi) => {
      const cp = Math.cos(phi);
      let rx = lerp(0.138, 0.172, Math.pow(t, 0.62));
      let rz = lerp(0.114, 0.124, Math.sin(t * PI * 0.72));
      const bust = 0.029 * Math.exp(-(((t - 0.62) / 0.21) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.4)
        * (0.84 + 0.16 * Math.cos(phi * 2));
      const gather = 0.0028 * Math.sin(phi * 20) * smoothstep(clamp((t - 0.66) / 0.26, 0, 1));
      if (t > 0.85) {
        const st = smoothstep((t - 0.85) / 0.15);
        rx = lerp(rx, 0.088, st);
        rz = lerp(rz, 0.078, st);
      }
      return [rx + gather, rz + bust + gather];
    }, { capTop: false });
    addMesh(upper, blouseTorsoGeo, blouseMat);

    // Warm smooth collarbone/chest skin plug meeting the low gathered peasant scoop neckline seamlessly
    const chestSkinMat = makeSkinMat(0xf8dcc8);
    const chestPlugGeo = makeDrapedGarment(0.30, 0.415, 12, 36, (t) => [lerp(0.140, 0.068, smoothstep(t)), lerp(0.112, 0.062, smoothstep(t))], { capTop: true });
    paintSkinLimbVertexColors(chestPlugGeo, skinRGB, {});
    addMesh(upper, chestPlugGeo, chestSkinMat);

    // Delicate ruffled gathered blouse neckline collar edge
    const neckRuffleGeo = makeDrapedGarment(0.352, 0.388, 8, 56, (t, phi) => {
      const fl = 0.006 * Math.sin(phi * 28) * t;
      return [lerp(0.106, 0.092, t) + fl, lerp(0.098, 0.082, t) + fl];
    }, { yDipFn: (t, phi) => -0.028 * Math.pow(clamp(Math.cos(phi), 0, 1), 1.8) });
    addMesh(upper, neckRuffleGeo, blouseDoubleMat);

    // Fitted laced burgundy-and-walnut quilted bodice vest wrapping snugly around front lacing panel
    const bodiceGeo = makeDrapedGarment(-0.025, 0.305, 22, 48, (t, phi) => {
      const cp = Math.cos(phi);
      const peplum = t < 0.14 ? (0.14 - t) * 0.095 : 0;
      const rx = lerp(0.144, 0.178, Math.pow(clamp(t, 0, 1), 0.65)) + peplum;
      const rz = lerp(0.120, 0.129, Math.sin(t * PI * 0.78)) + peplum;
      const bust = 0.030 * Math.exp(-(((t - 0.72) / 0.25) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.35)
        * (0.82 + 0.18 * Math.cos(phi * 2));
      return [rx, rz + bust];
    }, {
      phiStart: 0.24,
      phiLength: TAU - 0.48,
      yDipFn: (t, phi) => {
        // Gentle graceful princess V-dip at lower center-front waist & low curved bustline top
        if (t < 0.2) return -0.024 * (1 - t / 0.2) * Math.pow(clamp(Math.cos(phi), 0, 1), 2);
        return 0;
      }
    });
    addMesh(upper, bodiceGeo, bodiceMat);
    // Double-walled dark walnut bodice lining peek edge & curved wide quilted shoulder straps
    for (const side of [-1, 1]) {
      const strapPts = [
        [side * 0.106, 0.292, 0.108],
        [side * 0.122, 0.365, 0.056],
        [side * 0.124, 0.388, -0.008],
        [side * 0.108, 0.352, -0.078],
        [side * 0.098, 0.288, -0.108]
      ];
      const { geo: stGeo } = H.createTaperedLimb(strapPts, 0.017, 0.016, 18, 10, { flatX: 1.35, flatZ: 0.36 });
      addMesh(upper, stGeo, bodiceMat);

      // Contrast walnut piping borders along front opening edges
      const edgePts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const peplum = t < 0.14 ? (0.14 - t) * 0.095 : 0;
        const rx = lerp(0.144, 0.178, Math.pow(t, 0.65)) + peplum;
        const rz = lerp(0.120, 0.129, Math.sin(t * PI * 0.78)) + peplum;
        const bust = 0.030 * Math.exp(-(((t - 0.72) / 0.25) ** 2)) * Math.pow(Math.cos(0.24), 1.35);
        const yOff = t < 0.2 ? -0.024 * (1 - t / 0.2) : 0;
        edgePts.push(new THREE.Vector3(side * Math.sin(0.24) * rx, lerp(-0.022, 0.302, t) + yOff, Math.cos(0.24) * (rz + bust)));
      }
      addMesh(upper, makeTube(edgePts, 18, 0.0052, 8), walnutTrimMat);
    }
    // Walnut upper & bottom hem piping bands on bodice
    const bodTopPts = [], bodBotPts = [];
    for (let i = 0; i <= 28; i++) {
      const phi = 0.24 + (i / 28) * (TAU - 0.48);
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const bust = 0.030 * Math.exp(-(((1 - 0.72) / 0.25) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.35) * (0.82 + 0.18 * Math.cos(phi * 2));
      bodTopPts.push([sp * 0.179, 0.304, cp * (0.127 + bust)]);
      const yDip = -0.024 * Math.pow(clamp(cp, 0, 1), 2);
      bodBotPts.push([sp * 0.158, -0.022 + yDip, cp * 0.134]);
    }
    addMesh(upper, makeTube(bodTopPts, 32, 0.0052, 8), walnutTrimMat);
    addMesh(upper, makeTube(bodBotPts, 32, 0.0052, 8), walnutTrimMat);

    // Brass eyelets & crisscross cream cotton lacing cords down the center front bodice opening
    const eyeRows = 6;
    const leftEyes = [], rightEyes = [];
    const eyeletGeo = makeTorus(0.0046, 0.0017, 7, 14);
    for (let r = 0; r < eyeRows; r++) {
      const t = 0.10 + (r / (eyeRows - 1)) * 0.80;
      const rx = lerp(0.144, 0.178, Math.pow(t, 0.65));
      const rz = lerp(0.120, 0.129, Math.sin(t * PI * 0.78));
      const bust = 0.030 * Math.exp(-(((t - 0.72) / 0.25) ** 2)) * Math.pow(Math.cos(0.24), 1.35);
      const ey = lerp(-0.014, 0.290, t);
      const ex = Math.sin(0.24) * rx;
      const ez = Math.cos(0.24) * (rz + bust) + 0.004;
      const lp = new THREE.Vector3(-ex, ey, ez);
      const rp = new THREE.Vector3(ex, ey, ez);
      leftEyes.push(lp);
      rightEyes.push(rp);
      addMesh(upper, eyeletGeo, brassMat, { pos: [-ex, ey, ez], rot: [0, -0.22, 0] });
      addMesh(upper, eyeletGeo, brassMat, { pos: [ex, ey, ez], rot: [0, 0.22, 0] });
    }
    for (let r = 0; r < eyeRows - 1; r++) {
      const l0 = leftEyes[r].clone().setZ(leftEyes[r].z + 0.002);
      const r1 = rightEyes[r + 1].clone().setZ(rightEyes[r + 1].z + 0.002);
      const r0 = rightEyes[r].clone().setZ(rightEyes[r].z + 0.002);
      const l1 = leftEyes[r + 1].clone().setZ(leftEyes[r + 1].z + 0.002);
      addStrut(upper, l0, r1, 0.0024, 0.0024, laceCordMat, 6);
      addStrut(upper, r0, l1, 0.0024, 0.0024, laceCordMat, 6);
    }
    addStrut(upper, leftEyes[0], rightEyes[0], 0.0024, 0.0024, laceCordMat, 6);
    // Tiny front lacing bow at bottom center eyelet
    const fBow = [0, leftEyes[0].y - 0.004, leftEyes[0].z + 0.006];
    for (const s of [-1, 1]) {
      addMesh(upper, makeTorus(0.011, 0.0024, 6, 14), laceCordMat, { pos: [s * 0.012, fBow[1], fBow[2]], scale: [1.3, 0.75, 1] });
    }

    // Sculpted serene youthful female head + honey-blonde hair + tied white-linen milkmaid kerchief
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.545, 0.004);
    upper.add(headPivot);
    idleParts.push({ mesh: headPivot, axis: "y", base: 0, freq: 0.68, amp: 0.052, phase: 0.9 });

    const { group: headGrp, skinMat } = buildHumanHead({
      resolution: 92,
      headWidth: 0.93,
      headHeight: 0.97,
      headDepth: 0.96,
      jawWidth: 0.85,
      chinWidth: 0.78,
      chinY: -0.088,
      chinProj: -0.002,
      browRadius: 0.0085,
      cheekFull: 1.03,
      noseWidth: 0.84,
      noseLen: -0.002,
      noseTipLift: 0.0028,
      mouthWidth: 0.0225,
      lipFull: 1.06,
      smileLift: 0.0058,
      neckRadius: 0.044,
      neckBotY: -0.155,
      earScale: 0.88,
      clavicle: true,
      skinRGB,
      blushRGB: [0.94, 0.59, 0.53],
      blushAmt: 0.28,
      noseBlush: 0.10,
      lipRGB: [0.82, 0.47, 0.49],
      irisColor: 0x5c7f99,
      lidColor: 0xe6b89e,
      lashes: true,
      eyeRadius: 0.0146,
      eyeX: 0.0282,
      eyeY: 0.0105,
      eyeZ: 0.0648
    });
    headPivot.add(headGrp);

    addEyebrows(headPivot, browMat, { y: 0.0325, z: 0.0768, xIn: 0.012, xOut: 0.044, arch: 0.0062, tilt: 0.0008, r0: 0.0033, r1: 0.0014 });

    // Golden-honey blonde hair parted cleanly down the center at forehead, swept smoothly past ears under kerchief
    const hairCap = makeSphere(0.085, 28, 22, 0, TAU, 0, PI * 0.64);
    addMesh(headPivot, hairCap, hairMainMat, { pos: [0, 0.028, -0.012], scale: [0.97, 1.04, 1.06] });
    for (const side of [-1, 1]) {
      const strandDefs = [
        [[side * 0.004, 0.086, 0.063], [side * 0.034, 0.072, 0.064], [side * 0.064, 0.038, 0.042], [side * 0.076, -0.008, 0.004]],
        [[side * 0.006, 0.094, 0.052], [side * 0.042, 0.076, 0.052], [side * 0.072, 0.034, 0.026], [side * 0.076, -0.020, -0.018]],
        [[side * 0.010, 0.098, 0.038], [side * 0.050, 0.074, 0.036], [side * 0.076, 0.028, 0.008], [side * 0.070, -0.030, -0.040]],
        [[side * 0.014, 0.094, 0.020], [side * 0.056, 0.064, 0.018], [side * 0.077, 0.016, -0.016], [side * 0.058, -0.038, -0.064]],
        [[side * 0.058, 0.034, 0.042], [side * 0.068, 0.002, 0.030], [side * 0.066, -0.030, 0.014]],
        [[side * 0.022, 0.082, 0.058], [side * 0.048, 0.062, 0.055], [side * 0.072, 0.024, 0.026], [side * 0.070, -0.024, -0.028]]
      ];
      strandDefs.forEach((pts, idx) => {
        headPivot.add(H.createHairLock(pts, idx === 4 ? 0.008 : 0.0165, idx === 4 ? 0.0026 : 0.0085, idx % 2 === 0 ? hairMainMat : hairWarmMat, {
          tSegs: 16, rSegs: 10, flatX: 1.55, flatZ: 0.56, fluteCount: 5, fluteAmp: 0.16, twist: side * 0.65
        }));
      });
    }
    // Soft low tucked blonde roll nestled just beneath rear kerchief edge
    addMesh(headPivot, makeTorus(0.042, 0.020, 12, 26), hairWarmMat, { pos: [0, -0.044, -0.072], rot: [0.35, 0, 0], scale: [1.32, 0.85, 0.88] });

    // Crisp tied white-linen milkmaid kerchief / headscarf draping cleanly back behind the parted honey bangs
    const kerchiefGrp = new THREE.Group();
    kerchiefGrp.position.set(0, 0.018, -0.014);
    kerchiefGrp.rotation.x = -0.28;
    headPivot.add(kerchiefGrp);

    const kDome = makeDrapedGarment(-0.045, 0.114, 22, 54, (t, phi) => {
      const dome = Math.sin(clamp(t, 0, 1) * PI * 0.68 + 0.42);
      const topClose = t > 0.72 ? Math.sqrt(Math.max(0.0001, 1 - ((t - 0.72) / 0.28) ** 1.9)) : 1.0;
      const rearDrape = t < 0.45 ? (0.45 - t) * 0.055 * clamp(-Math.cos(phi), 0, 1) : 0;
      const fold = 0.0038 * Math.sin(phi * 11 + t * 5) * Math.sin(t * PI);
      return [0.090 * dome * topClose + fold, (0.099 * dome + rearDrape) * topClose + fold];
    }, {
      capTop: true,
      phiStart: 0.56,
      phiLength: TAU - 1.12,
      zShiftFn: (t) => -0.012 * (1 - t)
    });
    addMesh(kerchiefGrp, kDome, kerchiefMat);

    // Crisp folded white-linen front band arching smoothly from behind one ear over crown to the other
    const bandPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = lerp(-PI * 0.62, PI * 0.62, i / 24);
      const bx = Math.sin(a) * 0.088;
      const by = Math.cos(a) * 0.104 + 0.006;
      const bz = 0.048 * Math.cos(a * 0.78) - 0.012;
      bandPts.push([bx, by, bz]);
    }
    const { geo: kbGeo } = H.createTaperedLimb(bandPts, 0.009, 0.009, 28, 12, {
      flatX: 0.48, flatZ: 2.05, bulgeFn: (t) => 0.72 + 0.45 * Math.sin(t * PI)
    });
    addMesh(kerchiefGrp, kbGeo, blouseMat);

    // Soft tied nape knot & twin gracefully draped triangular kerchief tails trailing behind upper neck
    const napeKnot = [0, -0.068, -0.090];
    addMesh(headPivot, makeSphere(0.022, 16, 12), blouseMat, { pos: napeKnot, scale: [1.35, 0.90, 0.85] });
    for (const s of [-1, 1]) {
      const ktPts = [
        napeKnot,
        [s * 0.032, -0.118, -0.112],
        [s * 0.052, -0.184, -0.132],
        [s * 0.056, -0.238, -0.144]
      ];
      const { geo: ktGeo } = H.createTaperedLimb(ktPts, 0.018, 0.005, 16, 10, {
        flatX: 1.85, flatZ: 0.25, bulgeFn: (t) => 0.92 + 0.45 * Math.sin(t * PI * 0.85)
      });
      addMesh(headPivot, ktGeo, kerchiefMat);
    }

    // Helper for cream puffed peasant sleeve + ruffled elbow cuff
    function addPuffedSleeve(pivot, elbowLocal) {
      const dir = elbowLocal.clone().normalize();
      const len = elbowLocal.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      const puffGeo = makeDrapedGarment(-len, 0.025, 18, 36, (t, phi) => {
        const bell = Math.sin(clamp(t, 0, 1) * PI);
        const r = lerp(0.043, 0.090, Math.pow(bell, 0.72));
        const gathers = 0.0065 * Math.sin(phi * 14) * bell;
        return r + gathers;
      }, { capTop: true });
      const pm = new THREE.Mesh(puffGeo, blouseMat);
      pm.quaternion.copy(q);
      pm.castShadow = true;
      pm.receiveShadow = true;
      pivot.add(pm);

      // Pinched elastic elbow band + ruffled bell frill cuff (DoubleSide)
      const band = new THREE.Mesh(makeTorus(0.042, 0.0065, 8, 24), blouseMat);
      band.position.copy(elbowLocal);
      band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      pivot.add(band);

      const frillGeo = makeDrapedGarment(-0.040, 0.0, 8, 36, (t, phi) => {
        const drop = 1 - t;
        return lerp(0.041, 0.066, drop) + 0.008 * Math.sin(phi * 18) * drop;
      });
      const frill = new THREE.Mesh(frillGeo, blouseDoubleMat);
      frill.position.copy(elbowLocal);
      frill.quaternion.copy(q);
      frill.castShadow = true;
      pivot.add(frill);
    }

    // Right arm (-X) carrying tapered brushed-tin dairy milk pail well clear of the flared indigo skirt
    const rArm = new THREE.Group();
    rArm.position.set(-0.172, 0.34, 0.004);
    upper.add(rArm);
    idleParts.push({ mesh: rArm, axis: "x", base: 0, freq: 1.45, amp: 0.015, phase: 0.2 });

    const rElbow = new THREE.Vector3(-0.125, -0.255, 0.042);
    const rWrist = new THREE.Vector3(-0.228, -0.525, 0.128);
    addPuffedSleeve(rArm, rElbow);
    const rForeGeo = H.createTaperedLimb([rElbow, new THREE.Vector3().lerpVectors(rElbow, rWrist, 0.48), rWrist], 0.036, 0.024, 20, 20).geo;
    paintSkinLimbVertexColors(rForeGeo, skinRGB);
    addMesh(rArm, rForeGeo, skinMat);
    const rHand = buildSculptedHand(-1, "carry", skinMat, skinRGB, { scale: 0.88, wristR: 0.023 });
    const rPalm = placeHandAtWrist(rArm, rHand, rElbow, rWrist, 0.12);

    // Tapered brushed-tin / stainless dairy milk pail hanging vertically from right palm grip
    const pailPivot = new THREE.Group();
    pailPivot.position.copy(rPalm);
    rArm.add(pailPivot);
    idleParts.push({ mesh: pailPivot, axis: "z", base: 0, freq: 1.45, amp: 0.028, phase: 1.7 });

    // Turned beechwood barrel grip sleeve nestled straight inside her curled right fingers
    const woodGrip = makeAscendingLathe([
      [0.001, -0.048], [0.009, -0.046], [0.0135, -0.022], [0.0148, 0.0],
      [0.0135, 0.022], [0.009, 0.046], [0.001, 0.048]
    ], 22);
    woodGrip.rotateX(PI * 0.5);
    addMesh(pailPivot, woodGrip, gripWoodMat, { pos: [0, 0.0, 0] });

    // Arched steel wire bail handle spanning from twin pail lug ears (y = -0.195, z = ±0.114) up through wood grip
    const bailPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = lerp(-PI * 0.5, PI * 0.5, i / 24);
      bailPts.push([0, -0.195 + Math.cos(a) * 0.195, Math.sin(a) * 0.116]);
    }
    addMesh(pailPivot, makeTube(bailPts, 30, 0.0036, 10), tinSolidMat);

    // Tapered brushed-tin body (y = -0.475 bottom chime up to y = -0.188 top rim; strictly ascending, DoubleSide)
    const pailGeo = makeAscendingLathe([
      [0.086, -0.475],
      [0.088, -0.460],
      [0.087, -0.452],
      [0.095, -0.370],
      [0.098, -0.364],
      [0.095, -0.358],
      [0.104, -0.268],
      [0.107, -0.262],
      [0.104, -0.256],
      [0.112, -0.190],
      [0.116, -0.185]
    ], 48);
    addMesh(pailPivot, pailGeo, tinMat);
    // Solid flat recessed bottom cap
    addMesh(pailPivot, makeCyl(0.086, 0.086, 0.008, 36, 1), tinSolidMat, { pos: [0, -0.464, 0] });
    // Rolled top & bottom reinforcing bead rims
    addMesh(pailPivot, makeTorus(0.114, 0.0056, 10, 44), tinSolidMat, { pos: [0, -0.186, 0], rot: [PI * 0.5, 0, 0] });
    addMesh(pailPivot, makeTorus(0.087, 0.0046, 10, 40), tinSolidMat, { pos: [0, -0.472, 0], rot: [PI * 0.5, 0, 0] });
    // Riveted twin side bail lug ears
    const lugGeo = makeBox(0.020, 0.028, 0.008, 0.0025, 1);
    const rivetGeo = makeSphere(0.0028, 8, 6);
    for (const s of [-1, 1]) {
      addMesh(pailPivot, lugGeo, tinSolidMat, { pos: [0, -0.196, s * 0.115] });
      addMesh(pailPivot, rivetGeo, tinSolidMat, { pos: [-0.0055, -0.203, s * 0.119] });
      addMesh(pailPivot, rivetGeo, tinSolidMat, { pos: [0.0055, -0.203, s * 0.119] });
    }
    // Rich creamy-white fresh milk surface seated near top rim with gentle raised meniscus collar
    addMesh(pailPivot, makeCyl(0.107, 0.106, 0.010, 44, 1), milkMat, { pos: [0, -0.218, 0] });
    addMesh(pailPivot, makeTorus(0.105, 0.0032, 8, 40), milkMat, { pos: [0, -0.213, 0], rot: [PI * 0.5, 0, 0] });

    // Left arm (+X) poised gently near her apron waist edge
    const lArm = new THREE.Group();
    lArm.position.set(0.172, 0.34, 0.004);
    upper.add(lArm);
    idleParts.push({ mesh: lArm, axis: "z", base: 0, freq: 1.25, amp: 0.014, phase: 2.1 });

    const lElbow = new THREE.Vector3(0.092, -0.250, -0.006);
    const lWrist = new THREE.Vector3(0.036, -0.372, 0.168);
    addPuffedSleeve(lArm, lElbow);
    const lForeGeo = H.createTaperedLimb([lElbow, new THREE.Vector3(0.072, -0.318, 0.088), lWrist], 0.036, 0.024, 20, 20).geo;
    paintSkinLimbVertexColors(lForeGeo, skinRGB);
    addMesh(lArm, lForeGeo, skinMat);
    const lHand = buildSculptedHand(1, "relaxed", skinMat, skinRGB, { scale: 0.88, wristR: 0.023 });
    placeHandAtWrist(lArm, lHand, lElbow, lWrist, -0.65);

    root.scale.setScalar(1.028);
    groundCharacter(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // ============================================================================
  // 3. BLACKSMITH — "Farrier & Ironwork Artisan"
  // ============================================================================
  function buildBlacksmith() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const skinRGB = [0.83, 0.62, 0.47];
    const henleyMat = makeFabricMat({ map: getWaffleKnitTex(), roughness: 0.91, normalScale: 0.24 });
    const pantsMat = makeFabricMat({ map: getTwillTex("smith_olive_canvas", "#3f4434", "rgba(24,28,18,0.20)", "rgba(96,104,80,0.14)", 823, 4, 6), roughness: 0.91, normalScale: 0.18 });
    const apronMat = makeLeatherMat({ map: getLeatherTex("smith_apron_leather", "#4f2c1a", "#75442a", "#2b160c", 829, 2, 3), roughness: 0.68, clearcoat: 0.02, doubleSide: true });
    const apronSolidMat = makeLeatherMat({ map: getLeatherTex("smith_apron_solid", "#472717", "#6b3e26", "#26130a", 839, 2, 2), roughness: 0.66, clearcoat: 0.03 });
    const bracerMat = makeLeatherMat({ map: getLeatherTex("smith_bracer", "#5a341e", "#804e30", "#331b0e", 853, 2, 1), roughness: 0.65, clearcoat: 0.04 });
    const rawhideMat = makeLeatherMat({ color: 0xa98256, roughness: 0.80, clearcoat: 0.0 });
    const bootMat = makeLeatherMat({ map: getLeatherTex("smith_boot", "#2d2018", "#473326", "#1a120d", 857, 2, 2), roughness: 0.62, clearcoat: 0.08 });
    const soleMat = makeLeatherMat({ color: 0x1b1817, roughness: 0.85 });
    const steelToeMat = makeMetalMat(0x464a50, 0.36, 0.84);
    const ironMat = makeMetalMat(0x3a3d42, 0.40, 0.82);
    const brightSteelMat = makeMetalMat(0x9ca2aa, 0.28, 0.88);
    const brassMat = makeMetalMat(0xc3943e, 0.30, 0.86);
    const hickoryMat = makeWoodMat({ map: getWoodTex("smith_hickory", "#593e2a", "#74543a", "#2f1f14", 863, 1, 3), roughness: 0.78 });
    const goggleStrapMat = makeLeatherMat({ color: 0x2c2019, roughness: 0.74 });
    // Subtle tinted smoky-amber glass lenses (explicitly permitted transparent element)
    const goggleLensMat = new THREE.MeshPhysicalMaterial({
      color: 0xc27722, transparent: true, opacity: 0.50, roughness: 0.12, metalness: 0.06,
      clearcoat: 0.85, clearcoatRoughness: 0.08, envMapIntensity: 0.90
    });
    goggleLensMat.userData.hpMatDone = true;
    const hairDarkMat = makeHairMat(0x281c16, 0x574033, 0.76);
    const hairMidMat = makeHairMat(0x36261e, 0x674d3d, 0.75);
    const buttonMat = makeLeatherMat({ color: 0x26201c, roughness: 0.70 });

    // Reinforced steel-toe dark leather lace-up forge boots flat at y = 0
    const eyeletGeo = makeSphere(0.0032, 6, 4);
    for (const side of [-1, 1]) {
      const boot = buildShoeBase({
        len: 0.282, wid: 0.112, soleH: 0.028, heelH: 0.015, upperH: 0.060, shaftH: 0.20,
        shaftRBot: 0.054, shaftRTop: 0.060, soleMat, upperMat: bootMat, toeCapMat: steelToeMat, lugs: true
      });
      // Padded leather collar cushion
      addMesh(boot, makeTorus(0.058, 0.010, 10, 28), bootMat, { pos: [0, 0.20, -0.002], rot: [PI * 0.5, 0, 0], scale: [0.96, 1.12, 1.0] });
      // Brass lace hooks & crisscross rawhide laces down the boot front
      for (let r = 0; r < 5; r++) {
        const ly = 0.086 + r * 0.024;
        const lz = lerp(0.082, 0.060, r / 4);
        const lp = [-0.022, ly, lz], rp = [0.022, ly, lz];
        addMesh(boot, eyeletGeo, brassMat, { pos: lp });
        addMesh(boot, eyeletGeo, brassMat, { pos: rp });
        if (r < 4) {
          const ny = ly + 0.024, nz = lerp(0.082, 0.060, (r + 1) / 4);
          addStrut(boot, lp, [0.022, ny, nz], 0.0024, 0.0024, rawhideMat, 6);
          addStrut(boot, rp, [-0.022, ny, nz], 0.0024, 0.0024, rawhideMat, 6);
        }
      }
      boot.position.set(side * 0.128, 0, -0.004);
      boot.rotation.y = side * 0.16;
      root.add(boot);
    }

    // Sturdy dark-olive heavy canvas work trousers
    for (const side of [-1, 1]) {
      const legPts = [
        [side * 0.128, 0.175, -0.004],
        [side * 0.128, 0.36, 0.006],
        [side * 0.126, 0.52, 0.015],
        [side * 0.122, 0.72, 0.008],
        [side * 0.114, 0.93, -0.002]
      ];
      const { geo: lGeo } = H.createTaperedLimb(legPts, 0.072, 0.116, 28, 28, {
        flatX: 0.98, flatZ: 1.06, ridgeAmp: 0.022, ridgeFreq: 10,
        bulgeFn: (t) => 1.0 + 0.05 * Math.sin(t * PI)
      });
      addMesh(root, lGeo, pantsMat);
      addMesh(root, makeTorus(0.070, 0.0095, 10, 28), pantsMat, {
        pos: [side * 0.128, 0.188, -0.004], rot: [PI * 0.5, 0, 0], scale: [0.98, 1.06, 1.0]
      });
    }
    addMesh(root, makeSphere(0.195, 28, 20), pantsMat, { pos: [0, 0.91, -0.004], scale: [1.08, 0.74, 0.78] });

    // Lower heavy split leather blacksmith apron (two articulated curved thigh flaps split up the center front)
    for (const side of [-1, 1]) {
      const phiA = side > 0 ? 0.035 : -PI * 0.62;
      const phiLen = PI * 0.62 - 0.035;
      const flapGeo = makeDrapedGarment(0.35, 0.99, 18, 22, (t, phi) => {
        const drop = 1 - t;
        const flare = drop * 0.042;
        const swing = side * drop * 0.016 * Math.sin(phi);
        const fold = 0.0045 * Math.sin(phi * 9 + side * 0.5) * drop;
        return [0.214 + flare + swing + fold, 0.158 + flare + 0.012 * clamp(Math.cos(phi), 0, 1) + fold];
      }, {
        phiStart: phiA,
        phiLength: phiLen,
        yDipFn: (t) => 0
      });
      addMesh(root, flapGeo, apronMat, { pos: [0, 0, 0.004] });
    }
    // Seamless upper apron skirt apron-bridge above the split (y = 0.68..1.00) with brass rivet pinning split apex
    const apronUpperSkirt = makeDrapedGarment(0.68, 1.005, 14, 44, (t, phi) => {
      const drop = 1 - t;
      return [0.216 + drop * 0.020, 0.162 + drop * 0.020 + 0.010 * clamp(Math.cos(phi), 0, 1)];
    }, { phiStart: -PI * 0.60, phiLength: PI * 1.20 });
    addMesh(root, apronUpperSkirt, apronMat, { pos: [0, 0, 0.005] });
    addMesh(root, makeSphere(0.0075, 10, 8), brassMat, { pos: [0, 0.695, 0.188] });

    // Thick leather waist belt & forged brass roller buckle
    const beltGeo = makeDrapedGarment(0.968, 1.018, 8, 48, (t, phi) => [
      0.218 + Math.sin(t * PI) * 0.005,
      0.166 + 0.008 * clamp(Math.cos(phi), 0, 1) + Math.sin(t * PI) * 0.005
    ]);
    addMesh(root, beltGeo, apronSolidMat, { pos: [0, 0, 0.004] });
    const buckleGrp = new THREE.Group();
    buckleGrp.position.set(0, 0.993, 0.181);
    root.add(buckleGrp);
    addMesh(buckleGrp, makeBox(0.056, 0.010, 0.010, 0.0025, 1), brassMat, { pos: [0, 0.024, 0] });
    addMesh(buckleGrp, makeBox(0.056, 0.010, 0.010, 0.0025, 1), brassMat, { pos: [0, -0.024, 0] });
    addMesh(buckleGrp, makeBox(0.010, 0.056, 0.010, 0.0025, 1), brassMat, { pos: [-0.024, 0, 0] });
    addMesh(buckleGrp, makeBox(0.010, 0.056, 0.010, 0.0025, 1), brassMat, { pos: [0.024, 0, 0] });
    addStrut(buckleGrp, [-0.022, 0, 0.002], [0.014, 0, 0.004], 0.0028, 0.0026, brassMat, 6);

    // Upper body pivot anchored at waist y = 1.00
    const upper = new THREE.Group();
    upper.position.set(0, 1.00, 0);
    root.add(upper);
    idleParts.push({ mesh: upper, axis: "x", base: 0, freq: 1.22, amp: 0.010, phase: 0.1 });

    // Broad muscular heroic torso in charcoal-slate waffle-knit henley shirt
    const torsoGeo = makeDrapedGarment(-0.02, 0.50, 20, 40, (t, phi) => {
      const cp = Math.cos(phi);
      let rx = lerp(0.198, 0.264, Math.pow(t, 0.58));
      let rz = lerp(0.146, 0.168, Math.sin(clamp(t * 1.1, 0, 1) * PI * 0.55));
      const pec = 0.020 * Math.exp(-(((t - 0.68) / 0.19) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.2) * (0.88 + 0.12 * Math.cos(phi * 2));
      const lats = 0.016 * Math.exp(-(((t - 0.64) / 0.22) ** 2)) * (Math.abs(Math.sin(phi)));
      const backMusc = 0.014 * Math.exp(-(((t - 0.68) / 0.22) ** 2)) * clamp(-cp, 0, 1);
      if (t > 0.84) {
        const st = smoothstep((t - 0.84) / 0.16);
        rx = lerp(rx, 0.088, st * st);
        rz = lerp(rz, 0.082, st * st);
      }
      return [rx + lats, rz + pec + backMusc];
    }, { capTop: true });
    addMesh(upper, torsoGeo, henleyMat);

    // Ribbed henley crew neck collar & 3-button front placket showing top button above apron bib
    addMesh(upper, makeTorus(0.080, 0.014, 12, 34), henleyMat, { pos: [0, 0.490, 0.002], rot: [PI * 0.5 + 0.16, 0, 0], scale: [1.04, 1.06, 1.0] });
    addMesh(upper, makeBox(0.036, 0.145, 0.016, 0.003, 1), henleyMat, { pos: [0, 0.415, 0.145], rot: [-0.30, 0, 0] });
    for (let b = 0; b < 3; b++) {
      addMesh(upper, makeCyl(0.0068, 0.0068, 0.004, 12, 1), buttonMat, {
        pos: [0, 0.452 - b * 0.032, 0.142 + b * 0.011], rot: [PI * 0.5 - 0.30, 0, 0]
      });
    }

    // Thick dark-chestnut leather apron chest bib contouring seamlessly over broad pectorals
    const bibGeo = makeDrapedGarment(0.0, 0.39, 18, 28, (t, phi) => {
      const rx = lerp(0.220, 0.268, Math.pow(t * 0.82, 0.58)) + 0.009;
      const rz = lerp(0.154, 0.174, Math.sin(clamp(t * 0.90, 0, 1) * PI * 0.55)) + 0.010;
      const pec = 0.020 * Math.exp(-(((t * 0.78 - 0.68) / 0.19) ** 2)) * clamp(Math.cos(phi), 0, 1);
      return [rx, rz + pec];
    }, { phiStart: -0.58, phiLength: 1.16 });
    // Taper bib gracefully narrower near upper collarbone corners
    const bp = bibGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      const t = clamp(y / 0.39, 0, 1);
      const tap = lerp(1.06, 0.76, smoothstep(t));
      bp.setXYZ(i, x * tap, y, z);
    }
    bibGeo.computeVertexNormals();
    addMesh(upper, bibGeo, apronMat);

    // Brass corner rivets pinning top bib corners + wide crossed leather shoulder harness straps over upper back
    for (const side of [-1, 1]) {
      addMesh(upper, makeSphere(0.0075, 10, 8), brassMat, { pos: [side * 0.106, 0.372, 0.168] });
      addMesh(upper, makeSphere(0.0072, 10, 8), brassMat, { pos: [side * 0.188, 0.022, 0.118] });
      const harnessPts = [
        [side * 0.106, 0.372, 0.165],
        [side * 0.128, 0.456, 0.105],
        [side * 0.138, 0.486, 0.004],
        [side * 0.112, 0.432, -0.116],
        [0, 0.258, -0.172],
        [-side * 0.124, 0.118, -0.152],
        [-side * 0.196, 0.015, -0.072]
      ];
      const { geo: hGeo } = H.createTaperedLimb(harnessPts, 0.020, 0.020, 30, 12, { flatX: 1.25, flatZ: 0.28 });
      addMesh(upper, hGeo, apronSolidMat);
    }
    // Central forged brass ring/rivet joining X-harness cross on upper back
    addMesh(upper, makeCyl(0.020, 0.020, 0.009, 20, 1), brassMat, { pos: [0, 0.258, -0.178], rot: [PI * 0.5, 0, 0] });

    // Stitched center chest pocket holding miniature forged steel tongs & two steel drift punches
    const pktPos = [0, 0.228, 0.196];
    addMesh(upper, makeBox(0.138, 0.118, 0.022, 0.005, 2), apronSolidMat, { pos: pktPos, rot: [-0.07, 0, 0] });
    for (const s of [-1, 1]) {
      addMesh(upper, makeSphere(0.0052, 8, 6), brassMat, { pos: [s * 0.060, 0.278, 0.205] });
      addMesh(upper, makeSphere(0.0052, 8, 6), brassMat, { pos: [s * 0.060, 0.178, 0.210] });
    }
    // Forged steel blacksmith tongs tucked inside left side of chest pocket
    const tongsGrp = new THREE.Group();
    tongsGrp.position.set(-0.028, 0.298, 0.196);
    tongsGrp.rotation.set(-0.08, 0, 0.12);
    upper.add(tongsGrp);
    addMesh(tongsGrp, makeCyl(0.009, 0.009, 0.009, 12, 1), brassMat, { pos: [0, 0.012, 0], rot: [PI * 0.5, 0, 0] });
    for (const s of [-1, 1]) {
      addStrut(tongsGrp, [s * 0.009, -0.052, s * 0.002], [s * 0.002, 0.012, s * 0.002], 0.0038, 0.0046, ironMat, 8);
      const jawPts = [[s * 0.002, 0.012, s * 0.002], [-s * 0.015, 0.036, 0], [-s * 0.007, 0.062, 0]];
      addMesh(tongsGrp, makeTube(jawPts, 14, 0.0045, 8), ironMat);
    }
    // Two chamfered steel drift punches peeking cleanly beside the tongs
    addMesh(upper, makeCyl(0.0042, 0.0068, 0.115, 8, 1), brightSteelMat, { pos: [0.022, 0.310, 0.195], rot: [-0.08, 0, -0.09] });
    addMesh(upper, makeCyl(0.0058, 0.0058, 0.102, 8, 1), ironMat, { pos: [0.044, 0.304, 0.194], rot: [-0.08, 0, -0.17] });

    // Sculpted rugged bearded blacksmith head + wavy tousled dark-espresso hair + brass smithing goggles on forehead
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.652, 0.006);
    upper.add(headPivot);
    idleParts.push({ mesh: headPivot, axis: "y", base: 0, freq: 0.64, amp: 0.048, phase: 1.4 });

    const { group: headGrp, skinMat } = buildHumanHead({
      resolution: 92,
      headWidth: 1.04,
      headHeight: 1.03,
      headDepth: 1.02,
      jawWidth: 1.09,
      chinWidth: 1.08,
      chinY: -0.096,
      chinProj: 0.006,
      browRadius: 0.0142,
      cheekFull: 1.02,
      noseWidth: 1.12,
      noseLen: 0.005,
      mouthWidth: 0.026,
      lipFull: 0.90,
      smileLift: 0.0035,
      neckRadius: 0.063,
      neckBotY: -0.165,
      skinRGB,
      blushRGB: [0.84, 0.44, 0.35],
      blushAmt: 0.20,
      noseBlush: 0.14,
      lipRGB: [0.68, 0.40, 0.35],
      sootCheek: 0.34,
      weathered: 0.55,
      irisColor: 0x5d4c2c,
      lidColor: 0xc28a66,
      eyeRadius: 0.0144,
      eyeX: 0.030,
      eyeY: 0.0102,
      eyeZ: 0.0658
    });
    headPivot.add(headGrp);

    // Strong thick slightly intense dark-espresso brows
    addEyebrows(headPivot, hairDarkMat, { y: 0.0325, z: 0.080, xIn: 0.009, xOut: 0.048, arch: 0.0042, tilt: -0.0022, r0: 0.0062, r1: 0.0030 });

    // Full thick layered dark-espresso beard (solid contoured core + rich overlapping fluted HairLocks)
    const beardCore = makeDrapedGarment(-0.148, -0.018, 14, 34, (t, phi) => {
      const width = lerp(0.040, 0.082, Math.pow(t, 0.56));
      const front = lerp(0.052, 0.088, Math.pow(t, 0.50));
      const lump = 0.0045 * Math.sin(phi * 11 + t * 5) * Math.sin(t * PI);
      return [width + lump, front + lump];
    }, { phiStart: -PI * 0.52, phiLength: PI * 1.04, capBottom: true, zShiftFn: (t) => lerp(0.040, 0.004, t) });
    addMesh(headPivot, beardCore, hairDarkMat);

    // 26 cascading thick layered beard & jawline locks
    for (let i = -5; i <= 5; i++) {
      const f = i / 5;
      const ang = f * 1.38;
      const sx = Math.sin(ang) * 0.074, sz = Math.cos(ang) * 0.076 + 0.010;
      const lenDrop = 0.105 * (1 - 0.38 * f * f);
      const yTop = lerp(-0.046, 0.006, Math.abs(f));
      const wave = (i % 2 === 0 ? 1 : -1) * 0.008;
      const pts = [
        [sx, yTop, sz],
        [sx * 0.98 + wave * 0.5, yTop - lenDrop * 0.42, sz + 0.014 * (1 - f * f)],
        [sx * 0.80 - wave * 0.4, yTop - lenDrop * 0.82, sz + 0.006 * (1 - f * f)],
        [sx * 0.52, yTop - lenDrop * 1.08, sz - 0.012]
      ];
      headPivot.add(H.createHairLock(pts, 0.016, 0.0046, i % 2 === 0 ? hairDarkMat : hairMidMat, {
        tSegs: 8, rSegs: 6, flatX: 1.56, flatZ: 0.75, twist: f * 1.2
      }));
    }
    // Outer thicker chin-tier beard fullness locks
    for (let i = -3; i <= 3; i++) {
      const f = i / 3;
      const sx = f * 0.042;
      const sz = 0.088 - f * f * 0.018;
      const drop = 0.118 * (1 - 0.24 * f * f);
      const pts = [
        [sx, -0.056, sz],
        [sx * 1.06, -0.056 - drop * 0.45, sz + 0.014],
        [sx * 0.72, -0.056 - drop * 0.92, sz - 0.002],
        [sx * 0.38, -0.056 - drop * 1.15, sz - 0.018]
      ];
      headPivot.add(H.createHairLock(pts, 0.0155, 0.0046, i % 2 === 0 ? hairMidMat : hairDarkMat, {
        tSegs: 8, rSegs: 6, flatX: 1.45, flatZ: 0.76
      }));
    }
    // Full rugged mustache merging seamlessly into the beard sides
    for (const side of [-1, 1]) {
      const mPts = [
        [side * 0.003, -0.034, 0.095],
        [side * 0.022, -0.036, 0.096],
        [side * 0.041, -0.048, 0.086],
        [side * 0.052, -0.072, 0.068]
      ];
      headPivot.add(H.createHairLock(mPts, 0.012, 0.0052, hairMidMat, { tSegs: 14, rSegs: 10, fluteCount: 4 }));
    }

    // Wavy tousled dark-espresso hair cap + layered swept volume locks
    const hCap = makeSphere(0.089, 28, 22, 0, TAU, 0, PI * 0.68);
    addMesh(headPivot, hCap, hairDarkMat, { pos: [0, 0.032, -0.014], scale: [1.03, 1.07, 1.08] });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * TAU;
      const sa = Math.sin(ang), ca = Math.cos(ang);
      if (ca > 0.62) {
        // Tousled wavy upper crown tufts sweeping back over the goggle strap
        const f = sa / 0.78;
        const pts = [
          [sa * 0.056, 0.082, ca * 0.072 + 0.005],
          [sa * 0.072 + 0.010, 0.130, ca * 0.028],
          [sa * 0.068, 0.132, -0.048],
          [sa * 0.058, 0.092, -0.106 - (1 - f * f) * 0.010]
        ];
        headPivot.add(H.createHairLock(pts, 0.020, 0.0085, i % 2 === 0 ? hairMidMat : hairDarkMat, {
          tSegs: 8, rSegs: 6, flatX: 1.72, flatZ: 0.68, twist: 1.5
        }));
      } else {
        const yEnd = ca < -0.35 ? -0.068 : -0.018;
        const kick = ca < -0.35 ? 1.12 : 1.04;
        const pts = [
          [sa * 0.062, 0.108, ca * 0.072 - 0.012],
          [sa * 0.094, 0.052, ca * 0.106 - 0.012],
          [sa * 0.092, -0.004, ca * 0.108 - 0.012],
          [sa * 0.078 * kick, yEnd, ca * 0.096 * kick - 0.010]
        ];
        headPivot.add(H.createHairLock(pts, 0.0185, 0.0068, i % 2 === 0 ? hairDarkMat : hairMidMat, {
          tSegs: 8, rSegs: 6, flatX: 1.70, flatZ: 0.68, twist: (i % 2 === 0 ? 1 : -1) * 1.4
        }));
      }
    }

    // Vintage round brass-rimmed smithing goggles pushed cleanly up across his forehead
    const gogGrp = new THREE.Group();
    gogGrp.position.set(0, 0.070, 0.070);
    gogGrp.rotation.x = -0.34;
    headPivot.add(gogGrp);

    for (const side of [-1, 1]) {
      const cup = new THREE.Group();
      cup.position.set(side * 0.036, 0, -0.006);
      cup.rotation.y = side * 0.30;
      gogGrp.add(cup);
      // Dark leather padded gasket ring seating softly against brow
      addMesh(cup, makeTorus(0.0235, 0.0060, 10, 26), goggleStrapMat, { pos: [0, 0, -0.006] });
      // Cylindrical machined brushed-brass bezel housing (strictly ascending lathe, rotated so local Y -> +Z)
      const bezelGeo = makeAscendingLathe([
        [0.0225, -0.008],
        [0.0252, -0.005],
        [0.0252, 0.011],
        [0.0268, 0.013],
        [0.0268, 0.017],
        [0.0218, 0.017]
      ], 34);
      bezelGeo.rotateX(PI * 0.5);
      addMesh(cup, bezelGeo, brassMat);
      // Side louver ventilation brass rivets
      for (let k = 0; k < 4; k++) {
        const va = -0.6 + k * 0.4;
        addMesh(cup, makeSphere(0.0022, 6, 6), brassMat, { pos: [Math.cos(va) * 0.0255 * side, Math.sin(va) * 0.0255, 0.004] });
      }
      // Curved tinted smoky-amber glass lens (subtle transparent glass)
      const lensGeo = makeSphere(0.0228, 22, 14, 0, TAU, 0, PI * 0.42);
      lensGeo.rotateX(PI * 0.5);
      addMesh(cup, lensGeo, goggleLensMat, { pos: [0, 0, 0.005], scale: [1, 1, 0.35], castShadow: false });
      // Side strap brass buckle loop
      addMesh(cup, makeBox(0.006, 0.018, 0.012, 0.0015, 1), brassMat, { pos: [side * 0.027, 0, -0.001] });
    }
    // Stitched leather nose bridge linking the twin brass cups
    addStrut(gogGrp, [-0.014, 0.002, 0.005], [0.014, 0.002, 0.005], 0.0046, 0.0046, goggleStrapMat, 8);
    // Continuous dark leather headband wrapping snugly around the wavy hair crown
    const strapPts = [];
    for (let i = 0; i <= 26; i++) {
      const a = lerp(0.58, TAU - 0.58, i / 26);
      strapPts.push([Math.sin(a) * 0.095, 0.068 - (1 - Math.cos(a)) * 0.012, Math.cos(a) * 0.112 - 0.014]);
    }
    const { geo: gsGeo } = H.createTaperedLimb(strapPts, 0.010, 0.010, 32, 10, { flatX: 0.42, flatZ: 1.55 });
    addMesh(headPivot, gsGeo, goggleStrapMat);

    // Helper for rolled henley short sleeve + SDF muscular forearm/hand + laced rawhide leather wrist bracer
    function addSmithArm(pivot, side, pose, elbow, wrist, twistY) {
      const upperPts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(elbow.x * 0.45, elbow.y * 0.42, elbow.z * 0.45),
        new THREE.Vector3(elbow.x * 0.80, elbow.y * 0.78, elbow.z * 0.80)
      ];
      addMesh(pivot, H.createTaperedLimb(upperPts, 0.088, 0.068, 20, 24, { ridgeAmp: 0.025, ridgeFreq: 8 }).geo, henleyMat);
      const uEnd = upperPts[2];
      const uDir = new THREE.Vector3().subVectors(uEnd, upperPts[1]).normalize();
      const cuff = new THREE.Mesh(makeTorus(0.064, 0.016, 12, 26), henleyMat);
      cuff.position.copy(uEnd);
      cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), uDir);
      pivot.add(cuff);
      // Exposed rounded lower biceps/elbow meat cap transitioning seamlessly into SDF muscular forearm
      const biGeo = H.createTaperedLimb([uEnd, elbow], 0.056, 0.051, 10, 18).geo;
      paintSkinLimbVertexColors(biGeo, skinRGB, { soot: 0.16 });
      addMesh(pivot, biGeo, skinMat);

      const foreLen = elbow.distanceTo(wrist);
      const handObj = buildSculptedHand(side, pose, skinMat, skinRGB, {
        scale: 1.12,
        resolution: 54,
        forearmLen: foreLen * 1.03,
        wristR: 0.028,
        forePeakR: 0.050,
        soot: 0.28
      });
      const palm = placeHandAtWrist(pivot, handObj, elbow, wrist, twistY);

      // Laced rawhide leather wrist bracer cuff seated snugly around lower forearm
      const bracerDir = new THREE.Vector3().subVectors(elbow, wrist).normalize();
      const bracerGrp = new THREE.Group();
      bracerGrp.position.copy(wrist).addScaledVector(bracerDir, 0.015);
      bracerGrp.quaternion.setFromUnitVectors(_upY, bracerDir);
      pivot.add(bracerGrp);
      const bGeo = makeAscendingLathe([
        [0.036, 0.0],
        [0.039, 0.008],
        [0.043, 0.055],
        [0.049, 0.108],
        [0.046, 0.116]
      ], 30);
      addMesh(bracerGrp, bGeo, bracerMat);
      addMesh(bracerGrp, makeTorus(0.038, 0.0042, 8, 26), apronSolidMat, { pos: [0, 0.004, 0], rot: [PI * 0.5, 0, 0] });
      addMesh(bracerGrp, makeTorus(0.048, 0.0044, 8, 26), apronSolidMat, { pos: [0, 0.112, 0], rot: [PI * 0.5, 0, 0] });
      // Crisscross rawhide lacing along the outer/lateral seam of each bracer
      for (let k = 0; k < 4; k++) {
        const y0 = 0.018 + k * 0.026;
        const r0 = lerp(0.040, 0.048, k / 3);
        const a1 = [side * r0, y0, -0.012], a2 = [side * r0, y0, 0.012];
        addMesh(bracerGrp, eyeletGeo, brassMat, { pos: a1 });
        addMesh(bracerGrp, eyeletGeo, brassMat, { pos: a2 });
        if (k < 3) {
          const y1 = y0 + 0.026, r1 = lerp(0.040, 0.048, (k + 1) / 3);
          addStrut(bracerGrp, a1, [side * r1, y1, 0.012], 0.0022, 0.0022, rawhideMat, 6);
          addStrut(bracerGrp, a2, [side * r1, y1, -0.012], 0.0022, 0.0022, rawhideMat, 6);
        }
      }
      return palm;
    }

    // Right arm (-X) gripping forged dark-iron cross-peen blacksmith hammer
    const rArm = new THREE.Group();
    rArm.position.set(-0.264, 0.415, 0.002);
    upper.add(rArm);
    idleParts.push({ mesh: rArm, axis: "x", base: 0, freq: 1.22, amp: 0.018, phase: 0.4 });
    const rElbow = new THREE.Vector3(-0.072, -0.295, -0.018);
    const rWrist = new THREE.Vector3(-0.078, -0.575, 0.092);
    const rPalm = addSmithArm(rArm, -1, "grip", rElbow, rWrist, 0.05);

    // Forged dark-iron cross-peen blacksmith hammer angled comfortably forward-down at his side
    const hammerDir = new THREE.Vector3(-0.08, -0.44, 0.89).normalize();
    const hammerGrp = new THREE.Group();
    hammerGrp.position.copy(rPalm);
    hammerGrp.quaternion.setFromUnitVectors(_upY, hammerDir);
    rArm.add(hammerGrp);

    // Ergonomic oval-section charred-hickory handle
    const handleGeo = H.createTaperedLimb([
      [0, -0.105, 0],
      [0, -0.02, 0],
      [0, 0.14, 0],
      [0, 0.34, 0]
    ], 0.0185, 0.0165, 24, 18, {
      flatX: 0.78, flatZ: 1.18,
      bulgeFn: (t) => 1.0 + 0.14 * Math.exp(-(((t - 0.15) / 0.14) ** 2)) - 0.12 * Math.exp(-(((t - 0.62) / 0.18) ** 2))
    }).geo;
    addMesh(hammerGrp, handleGeo, hickoryMat);
    // Proud wedged eye tenon & bright steel wedge at top of head
    addMesh(hammerGrp, makeBox(0.018, 0.014, 0.032, 0.003, 1), hickoryMat, { pos: [0, 0.346, 0] });
    addMesh(hammerGrp, makeBox(0.016, 0.016, 0.005, 0.001, 1), brightSteelMat, { pos: [0, 0.349, 0] });

    // Forged dark-iron hammer head centered at y = 0.312 along local Z axis
    const headIron = new THREE.Group();
    headIron.position.set(0, 0.312, 0);
    hammerGrp.add(headIron);
    // Swollen forged cheek boss around the eye
    addMesh(headIron, makeBox(0.052, 0.050, 0.058, 0.009, 2), ironMat);
    // Tapered forward octagonal neck & beveled square bright-steel striking poll (+Z side facing down-forward)
    addMesh(headIron, makeBox(0.044, 0.044, 0.026, 0.006, 2), ironMat, { pos: [0, 0, 0.038] });
    addMesh(headIron, makeBox(0.050, 0.050, 0.028, 0.007, 2), ironMat, { pos: [0, 0, 0.060] });
    addMesh(headIron, makeBox(0.046, 0.046, 0.009, 0.003, 2), brightSteelMat, { pos: [0, 0, 0.075] });
    // Tapered beveled rear horizontal cross-peen wedge (-Z side)
    const peenShape = new THREE.Shape();
    peenShape.moveTo(0.0, -0.023);
    peenShape.lineTo(0.054, -0.0065);
    peenShape.quadraticCurveTo(0.062, 0.0, 0.054, 0.0065);
    peenShape.lineTo(0.0, 0.023);
    peenShape.closePath();
    const peenGeo = rawGeo(() => new HP.Orig.ExtrudeGeometry(peenShape, {
      depth: 0.046, bevelEnabled: true, bevelThickness: 0.0035, bevelSize: 0.003, bevelSegments: 2
    }));
    peenGeo.translate(0, 0, -0.023);
    peenGeo.rotateY(PI * 0.5);
    addMesh(headIron, peenGeo, ironMat, { pos: [0, 0, -0.022] });

    // Left arm (+X) in grounded sturdy resting stance
    const lArm = new THREE.Group();
    lArm.position.set(0.264, 0.415, 0.002);
    upper.add(lArm);
    idleParts.push({ mesh: lArm, axis: "x", base: 0, freq: 1.22, amp: 0.015, phase: 3.3 });
    const lElbow = new THREE.Vector3(0.078, -0.295, -0.012);
    const lWrist = new THREE.Vector3(0.048, -0.555, 0.095);
    addSmithArm(lArm, 1, "relaxed", lElbow, lWrist, -0.10);

    groundCharacter(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // ============================================================================
  // 4. VETERINARIAN — "Farm Veterinarian · Field Coat & Medical Kit"
  // ============================================================================
  function buildVeterinarian() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const skinRGB = [0.80, 0.62, 0.48];
    const coatMat = makeFabricMat({ map: getWhiteCottonTex("vet_coat", "#f0ede4", 3, 4), roughness: 0.89, normalScale: 0.14 });
    const coatDoubleMat = makeFabricMat({ map: getWhiteCottonTex("vet_coat_d", "#eeeae0", 3, 4), roughness: 0.90, normalScale: 0.14, doubleSide: true });
    const scrubMat = makeFabricMat({ map: getTwillTex("vet_scrub_teal", "#257f78", "rgba(12,56,52,0.16)", "rgba(86,184,175,0.12)", 911, 4, 4), roughness: 0.89, normalScale: 0.14 });
    const pantsMat = makeFabricMat({ map: getTwillTex("vet_khaki_twill", "#b69d79", "rgba(96,78,52,0.16)", "rgba(222,206,180,0.14)", 919, 4, 6), roughness: 0.90, normalScale: 0.16 });
    const bootMat = makeLeatherMat({ map: getLeatherTex("vet_boot", "#482e1f", "#684632", "#2b1a10", 937, 2, 2), roughness: 0.62, clearcoat: 0.08 });
    const goreMat = makeFabricMat({ map: getRibKnitTex("vet_chelsea_gore", "#2a1e18", "#1a120e", "#3c2b22", 941, 3, 3), roughness: 0.92, normalScale: 0.18 });
    const soleMat = makeLeatherMat({ color: 0x221914, roughness: 0.84 });
    const bagCanvasMat = makeLeatherMat({ map: getLeatherTex("vet_bag_body", "#8d5d36", "#b27d4e", "#5d3a1f", 947, 2, 2), roughness: 0.72, clearcoat: 0.02 });
    const bagTrimMat = makeLeatherMat({ map: getLeatherTex("vet_bag_trim", "#58341c", "#7b4c2c", "#351d0e", 953, 2, 2), roughness: 0.62, clearcoat: 0.05 });
    const stethTubeMat = makeLeatherMat({ color: 0x1e2125, roughness: 0.58, clearcoat: 0.04 });
    const steelMat = makeMetalMat(0xcbd1d7, 0.28, 0.88);
    const brassMat = makeMetalMat(0xc79d47, 0.30, 0.86);
    const penMat = makeLeatherMat({ color: 0x244675, roughness: 0.58, clearcoat: 0.06 });
    const buttonMat = makeLeatherMat({ color: 0xe6e1d5, roughness: 0.62, clearcoat: 0.06 });
    const bluePatchMat = makeFabricMat({ map: getCrossBadgeTex("vet_blue_patch", "#f4f2ec", "#2b6aa3", "#2567a6"), roughness: 0.88, normalScale: 0.12 });
    const emeraldBadgeMat = makeLeatherMat({ map: getCrossBadgeTex("vet_emerald_badge", "#f6f4ee", "#207b5c", "#1e825f"), roughness: 0.66, clearcoat: 0.04 });
    const membraneMat = makeFabricMat({ color: 0xebe6da, roughness: 0.86, normalScale: 0.06 });
    const hairMainMat = makeHairMat(0x261b15, 0x574135, 0.72);
    const hairSoftMat = makeHairMat(0x34251d, 0x674e40, 0.73);
    const tieMat = makeFabricMat({ color: 0x257f78, roughness: 0.89 });

    // Matte chocolate-brown waterproof pull-on ankle paddock/Chelsea mud boots flat at y = 0
    for (const side of [-1, 1]) {
      const boot = buildShoeBase({
        len: 0.238, wid: 0.088, soleH: 0.020, heelH: 0.015, upperH: 0.048, shaftH: 0.172,
        shaftRBot: 0.043, shaftRTop: 0.047, soleMat, upperMat: bootMat
      });
      // Signature dark-espresso elastic Chelsea side-gore inset panels
      for (const gs of [-1, 1]) {
        const gore = makeBox(0.010, 0.088, 0.046, 0.003, 1);
        addMesh(boot, gore, goreMat, { pos: [gs * 0.040, 0.118, -0.002] });
      }
      // Small woven pull-on heel tab loop
      addMesh(boot, makeTorus(0.010, 0.0028, 6, 14, PI), goreMat, { pos: [0, 0.175, -0.048], rot: [0, PI * 0.5, 0] });
      boot.position.set(side * 0.094, 0, -0.004);
      boot.rotation.y = side * 0.11;
      root.add(boot);

      // Fitted warm khaki-tan twill field trousers tucking cleanly into/meeting the paddock boots
      const legPts = [
        [side * 0.094, 0.145, -0.004],
        [side * 0.095, 0.34, 0.004],
        [side * 0.096, 0.51, 0.012],
        [side * 0.098, 0.72, 0.006],
        [side * 0.094, 0.94, -0.002]
      ];
      const { geo: lGeo } = H.createTaperedLimb(legPts, 0.052, 0.089, 28, 26, {
        flatX: 0.96, flatZ: 1.05, ridgeAmp: 0.014, ridgeFreq: 9,
        bulgeFn: (t) => 1.0 + 0.06 * Math.exp(-(((t - 0.30) / 0.18) ** 2))
      });
      addMesh(root, lGeo, pantsMat);
      addMesh(root, makeTorus(0.051, 0.006, 8, 24), pantsMat, {
        pos: [side * 0.094, 0.158, -0.004], rot: [PI * 0.5, 0, 0], scale: [0.96, 1.05, 1.0]
      });
    }
    addMesh(root, makeSphere(0.162, 26, 20), pantsMat, { pos: [0, 0.92, -0.004], scale: [1.05, 0.72, 0.80] });

    // Lower knee-length tail of tailored off-white veterinary field lab coat worn partially open
    const coatLowerGeo = makeDrapedGarment(0.515, 0.995, 24, 54, (t, phi) => {
      const drop = 1 - t;
      const rx = lerp(0.156, 0.204, Math.pow(drop, 0.78));
      const rz = lerp(0.128, 0.168, Math.pow(drop, 0.78));
      const fold = 0.005 * Math.sin(phi * 11 + 0.4) * drop;
      return [rx + fold, rz + fold];
    }, { phiStart: 0.36, phiLength: TAU - 0.72 });
    addMesh(root, coatLowerGeo, coatDoubleMat, { pos: [0, 0, 0.002] });

    // Upper body pivot anchored at waist y = 0.99
    const upper = new THREE.Group();
    upper.position.set(0, 0.99, 0);
    root.add(upper);
    idleParts.push({ mesh: upper, axis: "x", base: 0, freq: 1.38, amp: 0.010, phase: 0.3 });

    // Teal-jade cotton V-neck scrub shirt worn smoothly beneath the open lab coat
    const scrubGeo = makeDrapedGarment(-0.11, 0.405, 26, 48, (t, phi) => {
      const cp = Math.cos(phi);
      let rx = lerp(0.148, 0.178, Math.pow(t, 0.58));
      let rz = lerp(0.118, 0.124, Math.sin(t * PI * 0.75));
      const waistNip = -0.014 * Math.exp(-(((t - 0.25) / 0.18) ** 2));
      const bust = 0.025 * Math.exp(-(((t - 0.65) / 0.20) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.35) * (0.86 + 0.14 * Math.cos(phi * 2));
      if (t > 0.85) {
        const st = smoothstep((t - 0.85) / 0.15);
        rx = lerp(rx, 0.082, st * st);
        rz = lerp(rz, 0.076, st * st);
      }
      return [rx + waistNip, rz + waistNip * 0.7 + bust];
    }, { capTop: true });
    addMesh(upper, scrubGeo, scrubMat);

    // Warm medium-olive throat V-skin panel conforming closely to the upper scrub neckline slope + mitered V-band piping
    const vSkinMat = makeSkinMat(0xdfba9b);
    const scrubSurf = (y, phi) => {
      const ts = clamp((y + 0.11) / 0.515, 0, 1);
      const cp = Math.cos(phi);
      let rx = lerp(0.148, 0.178, Math.pow(ts, 0.58));
      let rz = lerp(0.118, 0.124, Math.sin(ts * PI * 0.75));
      const waistNip = -0.014 * Math.exp(-(((ts - 0.25) / 0.18) ** 2));
      const bust = 0.025 * Math.exp(-(((ts - 0.65) / 0.20) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.35) * (0.86 + 0.14 * Math.cos(phi * 2));
      if (ts > 0.85) {
        const st = smoothstep((ts - 0.85) / 0.15);
        rx = lerp(rx, 0.082, st * st);
        rz = lerp(rz, 0.076, st * st);
      }
      return [rx + waistNip + 0.0032, rz + waistNip * 0.7 + bust + 0.0032];
    };
    const vRows = 10, vCols = 14;
    const vPos = [], vUv = [], vIdx = [];
    for (let r = 0; r <= vRows; r++) {
      const vt = r / vRows;
      const y = lerp(0.308, 0.406, vt);
      const halfAng = lerp(0.03, 0.74, Math.pow(vt, 0.88));
      for (let c = 0; c <= vCols; c++) {
        const u = c / vCols;
        const phi = lerp(-halfAng, halfAng, u);
        const [rx, rz] = scrubSurf(y, phi);
        vPos.push(Math.sin(phi) * rx, y, Math.cos(phi) * rz);
        vUv.push(u, vt);
      }
    }
    const vStride = vCols + 1;
    for (let r = 0; r < vRows; r++) {
      for (let c = 0; c < vCols; c++) {
        const a = r * vStride + c, b = a + 1, d = a + vStride, e = d + 1;
        vIdx.push(a, b, e, a, e, d);
      }
    }
    const vTriGeo = new THREE.BufferGeometry();
    vTriGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vPos), 3));
    vTriGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(vUv), 2));
    vTriGeo.setIndex(new THREE.BufferAttribute(new Uint16Array(vIdx), 1));
    vTriGeo.computeVertexNormals();
    paintSkinLimbVertexColors(vTriGeo, skinRGB);
    addMesh(upper, vTriGeo, vSkinMat);
    for (const side of [-1, 1]) {
      const rimPts = [];
      for (let r = 0; r <= 6; r++) {
        const vt = r / 6;
        const y = lerp(0.306, 0.406, vt);
        const phi = side * lerp(0.03, 0.76, Math.pow(vt, 0.88));
        const [rx, rz] = scrubSurf(y, phi);
        rimPts.push([Math.sin(phi) * (rx + 0.002), y, Math.cos(phi) * (rz + 0.002)]);
      }
      addMesh(upper, makeTube(rimPts, 10, 0.0072, 8), scrubMat);
    }

    // Crisp tailored off-white cotton lab coat upper shell (partially open down the front)
    const coatUpperGeo = makeDrapedGarment(-0.01, 0.418, 24, 52, (t, phi) => {
      const cp = Math.cos(phi);
      let rx = lerp(0.156, 0.194, Math.pow(t, 0.58));
      let rz = lerp(0.128, 0.136, Math.sin(clamp(t * 1.05, 0, 1) * PI * 0.72));
      const bust = 0.026 * Math.exp(-(((t - 0.62) / 0.21) ** 2)) * Math.pow(clamp(cp, 0, 1), 1.35) * (0.86 + 0.14 * Math.cos(phi * 2));
      const backTailor = -0.008 * Math.exp(-(((t - 0.12) / 0.22) ** 2)) * clamp(-cp, 0, 1);
      if (t > 0.85) {
        const st = smoothstep((t - 0.85) / 0.15);
        rx = lerp(rx, 0.088, st * st);
        rz = lerp(rz, 0.082, st * st);
      }
      return [rx, rz + bust + backTailor];
    }, { phiStart: 0.36, phiLength: TAU - 0.72, capTop: false });
    addMesh(upper, coatUpperGeo, coatDoubleMat, { pos: [0, 0, 0.002] });

    // Vertical tailored front facing borders & 3 matte pearl-white buttons on right front edge
    for (const side of [-1, 1]) {
      const borderPts = [
        [side * 0.074, -0.470, 0.158],
        [side * 0.064, -0.220, 0.142],
        [side * 0.056, 0.005, 0.126],
        [side * 0.062, 0.165, 0.144],
        [side * 0.068, 0.295, 0.138]
      ];
      const { geo: fbGeo } = H.createTaperedLimb(borderPts, 0.008, 0.0075, 22, 10, { flatX: 1.5, flatZ: 0.42 });
      addMesh(upper, fbGeo, coatMat);

      // Tailored notched collar lapel folding sharply back along upper chest
      const lapShape = new THREE.Shape();
      lapShape.moveTo(0, 0);
      lapShape.lineTo(side * 0.044, 0.096);
      lapShape.lineTo(side * 0.022, 0.112);
      lapShape.lineTo(side * 0.046, 0.132);
      lapShape.lineTo(side * 0.012, 0.158);
      lapShape.lineTo(-side * 0.008, 0.132);
      lapShape.lineTo(0, 0);
      const lapGeo = rawGeo(() => new HP.Orig.ExtrudeGeometry(lapShape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }));
      addMesh(upper, lapGeo, coatMat, { pos: [side * 0.066, 0.270, 0.136], rot: [-0.36, side * 0.26, 0] });
    }
    for (let b = 0; b < 3; b++) {
      addMesh(upper, makeCyl(0.0072, 0.0072, 0.004, 14, 1), buttonMat, {
        pos: [-0.070, 0.15 - b * 0.115, 0.145 - b * 0.004], rot: [PI * 0.5, -0.30, 0]
      });
    }
    // Standing folded lab coat neck collar curving cleanly behind neck
    const rearCollar = makeDrapedGarment(0.402, 0.456, 8, 36, (t) => [lerp(0.076, 0.088, t), lerp(0.074, 0.086, t)], {
      phiStart: 0.58, phiLength: TAU - 1.16
    });
    addMesh(upper, rearCollar, coatDoubleMat);
    // Tailored rear half-belt tab with twin pearl buttons across small of back
    const hbPts = [[-0.105, 0.02, -0.120], [0, 0.02, -0.129], [0.105, 0.02, -0.120]];
    addMesh(upper, H.createTaperedLimb(hbPts, 0.015, 0.015, 14, 8, { flatX: 0.35, flatZ: 1.45 }).geo, coatMat);
    addMesh(upper, makeCyl(0.007, 0.007, 0.004, 12, 1), buttonMat, { pos: [-0.092, 0.02, -0.128], rot: [PI * 0.5, 0.28, 0] });
    addMesh(upper, makeCyl(0.007, 0.007, 0.004, 12, 1), buttonMat, { pos: [0.092, 0.02, -0.128], rot: [PI * 0.5, -0.28, 0] });

    // Two roomy hip patch pockets on the off-white coat (right pocket holds tucked navy pen & brass penlight!)
    for (const side of [-1, 1]) {
      const pGrp = new THREE.Group();
      pGrp.position.set(side * 0.126, -0.135, 0.108);
      pGrp.rotation.set(0.04, side * 0.72, 0);
      upper.add(pGrp);
      addMesh(pGrp, makeBox(0.112, 0.124, 0.018, 0.005, 2), coatMat);
      addMesh(pGrp, makeBox(0.116, 0.016, 0.021, 0.004, 1), coatMat, { pos: [0, 0.056, 0.001] });
      if (side > 0) {
        // Blue click pen + chrome clip + brushed-brass diagnostic penlight tucked neatly in visible left hip pocket
        addMesh(pGrp, makeCyl(0.0042, 0.0042, 0.088, 12, 1), penMat, { pos: [-0.026, 0.068, 0.002], rot: [0, 0, 0.09] });
        addMesh(pGrp, makeCyl(0.0032, 0.0038, 0.014, 10, 1), steelMat, { pos: [-0.030, 0.114, 0.002], rot: [0, 0, 0.09] });
        addMesh(pGrp, makeBox(0.0022, 0.028, 0.003, 0.0005, 1), steelMat, { pos: [-0.027, 0.090, 0.007], rot: [0, 0, 0.09] });
        addMesh(pGrp, makeCyl(0.0062, 0.0062, 0.094, 14, 1), brassMat, { pos: [0.004, 0.072, 0.002], rot: [0, 0, -0.05] });
        addMesh(pGrp, makeSphere(0.0058, 10, 8), membraneMat, { pos: [0.006, 0.119, 0.002] });
      }
    }
    // Small left chest pocket carrying crisp blue-cross stitched emblem patch (makePaintedTexture)
    const chestPkt = new THREE.Group();
    chestPkt.position.set(0.116, 0.242, 0.122);
    chestPkt.rotation.set(-0.10, 0.62, 0);
    upper.add(chestPkt);
    addMesh(chestPkt, makeBox(0.076, 0.082, 0.012, 0.003, 1), coatMat);
    const patchDisc = makeCyl(0.025, 0.025, 0.004, 24, 1);
    patchDisc.rotateX(PI * 0.5);
    addMesh(chestPkt, patchDisc, bluePatchMat, { pos: [0, -0.002, 0.0065] });

    // Classic matte-black tubing & brushed-steel acoustic stethoscope draped realistically around collar
    const stethMainPts = [
      [-0.088, 0.120, 0.156],
      [-0.096, 0.220, 0.158],
      [-0.098, 0.335, 0.126],
      [-0.084, 0.425, 0.068],
      [-0.072, 0.452, -0.022],
      [0.0, 0.448, -0.082],
      [0.072, 0.452, -0.022],
      [0.084, 0.425, 0.068],
      [0.092, 0.342, 0.132],
      [0.086, 0.258, 0.155]
    ];
    addMesh(upper, makeTube(stethMainPts, 52, 0.0062, 12), stethTubeMat);
    // Left chest side (+X): brushed-steel Y-bifurcation & twin curved binaural earpieces
    const yHub = new THREE.Vector3(0.086, 0.258, 0.155);
    addMesh(upper, makeSphere(0.0085, 12, 10), steelMat, { pos: [yHub.x, yHub.y, yHub.z] });
    for (const s of [-1, 1]) {
      const earTube = [
        yHub,
        [yHub.x + s * 0.022, yHub.y - 0.048, yHub.z + 0.006],
        [yHub.x + s * 0.028, yHub.y - 0.118, yHub.z + 0.002],
        [yHub.x + s * 0.014, yHub.y - 0.152, yHub.z + 0.004]
      ];
      addMesh(upper, makeTube(earTube, 18, 0.0032, 8), steelMat);
      addMesh(upper, makeSphere(0.0082, 12, 10), stethTubeMat, {
        pos: [yHub.x + s * 0.011, yHub.y - 0.156, yHub.z + 0.005], scale: [1.15, 0.85, 0.85]
      });
    }
    // Right chest side (-X): machined brushed-steel circular chestpiece diaphragm resting on lapel
    const bellGrp = new THREE.Group();
    bellGrp.position.set(-0.088, 0.110, 0.158);
    bellGrp.rotation.set(PI * 0.5 - 0.08, -0.34, 0);
    upper.add(bellGrp);
    const bellGeo = makeAscendingLathe([
      [0.006, -0.014],
      [0.014, -0.008],
      [0.024, -0.002],
      [0.025, 0.007],
      [0.022, 0.009],
      [0.001, 0.009]
    ], 32);
    addMesh(bellGrp, bellGeo, steelMat);
    addMesh(bellGrp, makeTorus(0.0245, 0.0026, 8, 28), stethTubeMat, { pos: [0, 0.007, 0], rot: [PI * 0.5, 0, 0] });
    addMesh(bellGrp, makeCyl(0.0215, 0.0215, 0.002, 26, 1), membraneMat, { pos: [0, 0.0088, 0] });

    // Sculpted poised caring female head + dark-espresso swept hair + temple framing strands + low braided nape bun
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.568, 0.005);
    upper.add(headPivot);
    idleParts.push({ mesh: headPivot, axis: "y", base: 0, freq: 0.70, amp: 0.050, phase: 1.8 });

    const { group: headGrp, skinMat } = buildHumanHead({
      resolution: 92,
      headWidth: 0.94,
      headHeight: 0.99,
      headDepth: 0.97,
      jawWidth: 0.86,
      chinWidth: 0.80,
      chinY: -0.090,
      browRadius: 0.0088,
      cheekFull: 0.98,
      noseWidth: 0.88,
      noseLen: 0.001,
      mouthWidth: 0.0235,
      lipFull: 1.04,
      smileLift: 0.0052,
      neckRadius: 0.045,
      neckBotY: -0.158,
      earScale: 0.88,
      clavicle: true,
      skinRGB,
      blushRGB: [0.85, 0.49, 0.41],
      blushAmt: 0.21,
      noseBlush: 0.09,
      lipRGB: [0.73, 0.42, 0.39],
      sheenHex: 0xe6c1a2,
      irisColor: 0x352216,
      lidColor: 0xbd9474,
      lashes: true,
      eyeRadius: 0.0145,
      eyeX: 0.0285,
      eyeY: 0.0105,
      eyeZ: 0.0650
    });
    headPivot.add(headGrp);

    addEyebrows(headPivot, hairMainMat, { y: 0.033, z: 0.0772, xIn: 0.011, xOut: 0.045, arch: 0.0060, tilt: 0.0005, r0: 0.0036, r1: 0.0015 });

    // Smooth dark-espresso hair swept neatly back with soft side part
    const hCap = makeSphere(0.086, 30, 22, 0, TAU, 0, PI * 0.70);
    addMesh(headPivot, hCap, hairMainMat, { pos: [0, 0.028, -0.013], scale: [0.97, 1.04, 1.06] });
    for (const side of [-1, 1]) {
      const partX = 0.022; // gentle sophisticated off-center part
      const sweeps = [
        [[partX, 0.092, 0.056], [side * 0.044, 0.074, 0.050], [side * 0.076, 0.032, 0.010], [side * 0.058, -0.032, -0.068], [side * 0.018, -0.056, -0.096]],
        [[partX, 0.104, 0.036], [side * 0.054, 0.082, 0.028], [side * 0.082, 0.028, -0.018], [side * 0.056, -0.038, -0.082], [side * 0.014, -0.060, -0.098]],
        [[partX * 0.5, 0.112, 0.010], [side * 0.058, 0.082, -0.010], [side * 0.080, 0.018, -0.052], [side * 0.042, -0.046, -0.096], [0, -0.060, -0.100]],
        [[side * 0.022, 0.110, -0.028], [side * 0.048, 0.064, -0.074], [side * 0.036, -0.008, -0.104], [side * 0.010, -0.058, -0.100]],
        [[side * 0.066, 0.018, 0.016], [side * 0.074, -0.022, -0.022], [side * 0.052, -0.052, -0.072], [side * 0.014, -0.064, -0.098]]
      ];
      sweeps.forEach((pts, idx) => {
        headPivot.add(H.createHairLock(pts, 0.0175, 0.009, idx % 2 === 0 ? hairMainMat : hairSoftMat, {
          tSegs: 16, rSegs: 10, flatX: 1.65, flatZ: 0.52, fluteCount: 5, fluteAmp: 0.14
        }));
      });
      // Delicate soft temple framing strands curving beside cheekbones
      const wispPts = [
        [side * 0.054, 0.056, 0.048],
        [side * 0.068, 0.018, 0.044],
        [side * 0.064, -0.024, 0.038],
        [side * 0.056, -0.058, 0.024]
      ];
      headPivot.add(H.createHairLock(wispPts, 0.0072, 0.0018, hairSoftMat, {
        tSegs: 14, rSegs: 8, flatX: 1.3, flatZ: 0.52, twist: side * 1.1
      }));
    }
    // Tidy layered low braided bun at the nape of the neck bound with subtle teal fabric hair tie
    const bunGrp = new THREE.Group();
    bunGrp.position.set(0, -0.060, -0.114);
    bunGrp.rotation.x = 0.25;
    headPivot.add(bunGrp);
    addMesh(bunGrp, makeTorus(0.030, 0.0075, 10, 24), tieMat, { pos: [0, 0, 0.018] });
    addMesh(bunGrp, makeSphere(0.038, 20, 16), hairMainMat, { pos: [0, 0, -0.008], scale: [1.14, 1.0, 0.82] });
    // Interlocking helical coiled braided rope loops framing the bun
    for (let strand = 0; strand < 3; strand++) {
      const phase = (strand / 3) * TAU;
      const braidPts = [];
      for (let i = 0; i <= 32; i++) {
        const u = (i / 32) * TAU;
        const rad = 0.036 + 0.007 * Math.cos(u * 6 + phase);
        const zOff = -0.008 + 0.009 * Math.sin(u * 6 + phase);
        braidPts.push([Math.cos(u) * rad * 1.08, Math.sin(u) * rad * 0.96, zOff]);
      }
      addMesh(bunGrp, makeTube(braidPts, 42, 0.0105, 8, true), strand % 2 === 0 ? hairSoftMat : hairMainMat);
    }

    // Helper for tailored lab coat sleeve pushed slightly back to mid-forearm + turned cuff fold
    function addVetSleeve(pivot, elbow, wrist, side, pose, twistY) {
      const cuffPt = new THREE.Vector3().lerpVectors(elbow, wrist, 0.36);
      const sleevePts = [new THREE.Vector3(0, 0, 0), elbow, cuffPt];
      addMesh(pivot, H.createTaperedLimb(sleevePts, 0.062, 0.044, 24, 22, { ridgeAmp: 0.018, ridgeFreq: 9 }).geo, coatMat);
      const fDir = new THREE.Vector3().subVectors(wrist, elbow).normalize();
      const cuffRoll = new THREE.Mesh(makeTorus(0.043, 0.0105, 10, 26), coatMat);
      cuffRoll.position.copy(cuffPt);
      cuffRoll.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fDir);
      pivot.add(cuffRoll);
      const fGeo = H.createTaperedLimb([cuffPt, new THREE.Vector3().lerpVectors(cuffPt, wrist, 0.5), wrist], 0.032, 0.024, 18, 20).geo;
      paintSkinLimbVertexColors(fGeo, skinRGB);
      addMesh(pivot, fGeo, skinMat);
      const hand = buildSculptedHand(side, pose, skinMat, skinRGB, { scale: 0.89, wristR: 0.023 });
      return placeHandAtWrist(pivot, hand, elbow, wrist, twistY);
    }

    // Right arm (-X) carrying structured vintage tan-brown leather-and-canvas veterinary field medical bag
    const rArm = new THREE.Group();
    rArm.position.set(-0.190, 0.352, 0.002);
    upper.add(rArm);
    idleParts.push({ mesh: rArm, axis: "x", base: 0, freq: 1.38, amp: 0.015, phase: 0.5 });
    const rElbow = new THREE.Vector3(-0.088, -0.270, 0.020);
    const rWrist = new THREE.Vector3(-0.158, -0.535, 0.088);
    // Align carry hand grip bar along bag handle axis rotated slightly toward camera (+0.22 rad)
    const bagYaw = 0.22;
    const rPalm = addVetSleeve(rArm, rElbow, rWrist, -1, "carry", PI * 0.5 + bagYaw);

    const bagPivot = new THREE.Group();
    bagPivot.position.copy(rPalm);
    bagPivot.rotation.y = bagYaw;
    rArm.add(bagPivot);
    idleParts.push({ mesh: bagPivot, axis: "z", base: 0, freq: 1.38, amp: 0.022, phase: 2.0 });

    // Top stitched arched leather grip handle passing directly inside her curled right palm
    const gripPts = [
      [-0.082, -0.072, 0],
      [-0.068, -0.014, 0],
      [0.0, 0.002, 0],
      [0.068, -0.014, 0],
      [0.082, -0.072, 0]
    ];
    addMesh(bagPivot, H.createTaperedLimb(gripPts, 0.0095, 0.0095, 24, 12, { flatX: 1.0, flatZ: 1.25 }).geo, bagTrimMat);
    for (const s of [-1, 1]) {
      addMesh(bagPivot, makeTorus(0.011, 0.0028, 8, 16), brassMat, { pos: [s * 0.082, -0.072, 0], rot: [0, PI * 0.5, 0] });
    }

    // Structured vintage Gladstone leather-and-canvas medical bag body (broad +Z face angled toward viewer)
    const bw = 0.278, bh = 0.218, bd = 0.136;
    const bCy = -0.186;
    addMesh(bagPivot, makeBox(bw, bh, bd, 0.022, 3), bagCanvasMat, { pos: [0, bCy, 0] });
    // Hinged top leather flap lid cap & recessed seam trim
    addMesh(bagPivot, makeBox(bw + 0.008, 0.056, bd + 0.008, 0.016, 2), bagTrimMat, { pos: [0, bCy + bh * 0.40, 0] });
    addMesh(bagPivot, makeBox(0.036, 0.030, 0.012, 0.003, 1), brassMat, { pos: [0, bCy + bh * 0.27, bd * 0.5 + 0.004] });
    addMesh(bagPivot, makeBox(0.036, 0.030, 0.012, 0.003, 1), brassMat, { pos: [0, bCy + bh * 0.27, -(bd * 0.5 + 0.004)] });
    // Twin vertical dark-leather reinforcement straps with brass roller buckles
    for (const s of [-1, 1]) {
      addMesh(bagPivot, makeBox(0.024, bh + 0.006, bd + 0.010, 0.004, 1), bagTrimMat, { pos: [s * 0.086, bCy, 0] });
      addMesh(bagPivot, makeBox(0.030, 0.022, 0.008, 0.002, 1), brassMat, { pos: [s * 0.086, bCy + 0.028, bd * 0.5 + 0.005] });
      addMesh(bagPivot, makeBox(0.030, 0.022, 0.008, 0.002, 1), brassMat, { pos: [s * 0.086, bCy + 0.028, -(bd * 0.5 + 0.005)] });
      // Brass protective corner clasps on all 4 bottom corners & upper lid corners
      for (const zs of [-1, 1]) {
        addMesh(bagPivot, makeBox(0.032, 0.032, 0.028, 0.006, 2), brassMat, { pos: [s * (bw * 0.5 - 0.008), bCy - bh * 0.5 + 0.009, zs * (bd * 0.5 - 0.006)] });
        addMesh(bagPivot, makeBox(0.028, 0.022, 0.024, 0.005, 1), brassMat, { pos: [s * (bw * 0.5 - 0.006), bCy + bh * 0.5 - 0.008, zs * (bd * 0.5 - 0.005)] });
        // Tiny bottom brass protective feet studs
        addMesh(bagPivot, makeCyl(0.007, 0.006, 0.008, 10, 1), brassMat, { pos: [s * 0.098, bCy - bh * 0.5 - 0.003, zs * 0.044] });
      }
    }
    // Crisp white-circle emerald cross badge centered on front (+Z) & matching rear (-Z) panel
    const bagBadgeGeo = makeCyl(0.042, 0.042, 0.005, 32, 1);
    bagBadgeGeo.rotateX(PI * 0.5);
    addMesh(bagPivot, bagBadgeGeo, emeraldBadgeMat, { pos: [0, bCy - 0.022, bd * 0.5 + 0.003] });
    addMesh(bagPivot, bagBadgeGeo, emeraldBadgeMat, { pos: [0, bCy - 0.022, -(bd * 0.5 + 0.003)] });

    // Left arm (+X) in calm poised natural stance beside hip pocket
    const lArm = new THREE.Group();
    lArm.position.set(0.190, 0.352, 0.002);
    upper.add(lArm);
    idleParts.push({ mesh: lArm, axis: "x", base: 0, freq: 1.38, amp: 0.015, phase: 3.6 });
    const lElbow = new THREE.Vector3(0.068, -0.270, 0.012);
    const lWrist = new THREE.Vector3(0.056, -0.525, 0.088);
    addVetSleeve(lArm, lElbow, lWrist, 1, "relaxed", -0.18);

    root.scale.setScalar(1.029);
    groundCharacter(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // ============================================================================
  // 5. FISHER — "Fisherman · Yellow Slicker & Fishing Rod"
  // ============================================================================
  function buildFisher() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const skinRGB = [0.87, 0.67, 0.54];
    // Iconic matte-satin mustard-yellow waxed oilskin (roughness: 0.46, clearcoat: 0.14 — NOT mirror glass!)
    const slickerMat = makeOilskinMat({ map: getSlickerOilskinTex(), roughness: 0.46, clearcoat: 0.14, doubleSide: false });
    const slickerDoubleMat = makeOilskinMat({ map: getSlickerOilskinTex(), roughness: 0.46, clearcoat: 0.14, doubleSide: true });
    const hoodLiningMat = makeFabricMat({ color: 0x8e6b22, roughness: 0.88, normalScale: 0.16, doubleSide: true });
    const sweaterMat = makeFabricMat({ map: getCableSweaterTex(), roughness: 0.93, normalScale: 0.28, kind: "wool", nRepX: 5, nRepY: 5 });
    const collarKnitMat = makeFabricMat({ map: getRibKnitTex("fisher_cream_rib", "#ebe3d0", "#cfc5ae", "#f7f2e5", 991, 4, 2), roughness: 0.94, normalScale: 0.26, kind: "wool" });
    const beanieMat = makeFabricMat({ map: getRibKnitTex("fisher_beanie", "#263242", "#17202b", "#39485d", 997, 5, 2), roughness: 0.94, normalScale: 0.28, kind: "wool" });
    const waderMat = makeOilskinMat({ map: getTwillTex("fisher_wader", "#3b424b", "rgba(22,26,32,0.22)", "rgba(86,96,108,0.14)", 1009, 3, 5), roughness: 0.56, clearcoat: 0.08 });
    const bootNavyMat = makeOilskinMat({ color: 0x1e304a, roughness: 0.46, clearcoat: 0.14, normalScale: 0.08 });
    const bootOchreMat = makeOilskinMat({ color: 0xd89b24, roughness: 0.48, clearcoat: 0.12, normalScale: 0.08 });
    const soleMat = makeLeatherMat({ color: 0x1a1d22, roughness: 0.84 });
    const stringMat = makeFabricMat({ color: 0xebe4d4, roughness: 0.92, normalScale: 0.14 });
    const brassMat = makeMetalMat(0xc5973f, 0.30, 0.86);
    const gunmetalMat = makeMetalMat(0x3b4048, 0.32, 0.84);
    const chromeMat = makeMetalMat(0xd6dce2, 0.26, 0.88);
    const rodMat = makeOilskinMat({ color: 0x262b31, roughness: 0.42, clearcoat: 0.14 });
    const corkMat = makeWoodMat({ map: getCorkTex(), roughness: 0.84, normalScale: 0.24 });
    const lineMat = makeLeatherMat({ color: 0x2a2f36, roughness: 0.72 });
    const bobberRedMat = makeOilskinMat({ color: 0xc92c25, roughness: 0.40, clearcoat: 0.14 });
    const bobberWhiteMat = makeOilskinMat({ color: 0xf4f1e8, roughness: 0.42, clearcoat: 0.14 });
    const monoMat = makeFabricMat({ color: 0xdbe0e4, roughness: 0.86, normalScale: 0.08 });
    // Salt-and-pepper layered beard tones
    const hairSaltMat = makeHairMat(0xbcc1c7, 0xe8ecf0, 0.78);
    const hairGrayMat = makeHairMat(0x6b7078, 0xa8aeb6, 0.76);
    const hairPepperMat = makeHairMat(0x363a40, 0x70757e, 0.76);

    // Thick-soled navy rubber deck boots with crisp ochre-yellow cuff trims & dark lugged treads at y = 0
    for (const side of [-1, 1]) {
      const boot = buildShoeBase({
        len: 0.278, wid: 0.110, soleH: 0.030, heelH: 0.012, upperH: 0.058, shaftH: 0.305,
        shaftRBot: 0.056, shaftRTop: 0.068, soleMat, upperMat: bootNavyMat, lugs: true
      });
      // Thin crisp ochre-yellow sole foxing trim line
      const foxGeo = makeAscendingLathe([[0.054, 0.026], [0.057, 0.032], [0.054, 0.037]], 34);
      addMesh(boot, foxGeo, bootOchreMat, { pos: [0, 0, 0.054], scale: [1.0, 1.0, 2.48] });
      // Bold crisp ochre-yellow top rubber cuff collar band
      const cuffBand = makeAscendingLathe([
        [0.065, 0.272], [0.069, 0.278], [0.070, 0.308], [0.068, 0.314]
      ], 38);
      addMesh(boot, cuffBand, bootOchreMat, { pos: [0, 0, -0.002], scale: [0.95, 1.0, 1.12] });
      addMesh(boot, makeTorus(0.068, 0.006, 10, 34), bootOchreMat, {
        pos: [0, 0.312, -0.002], rot: [PI * 0.5, 0, 0], scale: [0.95, 1.12, 1.0]
      });
      boot.position.set(side * 0.125, 0, -0.004);
      boot.rotation.y = side * 0.15;
      root.add(boot);

      // Waterproof slate-charcoal heavy bib wader trousers tucked neatly over the top of deck boots
      const legPts = [
        [side * 0.125, 0.292, -0.004],
        [side * 0.125, 0.44, 0.006],
        [side * 0.122, 0.54, 0.014],
        [side * 0.118, 0.74, 0.006],
        [side * 0.110, 0.94, -0.002]
      ];
      const { geo: lGeo } = H.createTaperedLimb(legPts, 0.076, 0.112, 26, 26, {
        flatX: 0.98, flatZ: 1.06, ridgeAmp: 0.022, ridgeFreq: 9,
        bulgeFn: (t) => 1.0 + 0.09 * Math.exp(-(((t - 0.08) / 0.10) ** 2))
      });
      addMesh(root, lGeo, waderMat);
      // Reinforced articulated knee guard pad stitched onto front of waders
      addMesh(root, makeBox(0.112, 0.132, 0.024, 0.012, 2), soleMat, {
        pos: [side * 0.123, 0.525, 0.088], rot: [-0.05, side * 0.08, 0]
      });
    }
    addMesh(root, makeSphere(0.192, 26, 20), waderMat, { pos: [0, 0.92, -0.004], scale: [1.06, 0.72, 0.80] });

    // Lower mid-thigh skirt of yellow hooded oilskin slicker worn slightly open at center front
    const slickerLowerGeo = makeDrapedGarment(0.585, 0.995, 22, 54, (t, phi) => {
      const drop = 1 - t;
      const rx = lerp(0.214, 0.256, Math.pow(drop, 0.86));
      const rz = lerp(0.166, 0.202, Math.pow(drop, 0.86));
      const fold = 0.007 * Math.sin(phi * 10 - 0.3) * drop;
      return [rx + fold, rz + fold];
    }, { phiStart: 0.34, phiLength: TAU - 0.68 });
    addMesh(root, slickerLowerGeo, slickerDoubleMat, { pos: [0, 0, 0.002] });

    // Upper body pivot anchored at waist y = 0.99
    const upper = new THREE.Group();
    upper.position.set(0, 0.99, 0);
    root.add(upper);
    idleParts.push({ mesh: upper, axis: "x", base: 0, freq: 1.28, amp: 0.010, phase: 0.5 });

    // Ribbed cream-and-navy heavy Aran cable-knit fisherman sweater clearly visible through open coat front
    const sweaterGeo = makeDrapedGarment(-0.08, 0.445, 26, 48, (t, phi) => {
      const cp = Math.cos(phi);
      let rx = lerp(0.194, 0.228, Math.pow(t, 0.62));
      let rz = lerp(0.150, 0.158, Math.sin(clamp(t * 1.1, 0, 1) * PI * 0.55));
      const chest = 0.015 * Math.sin(t * PI) * clamp(cp, 0, 1);
      if (t > 0.84) {
        const st = smoothstep((t - 0.84) / 0.16);
        rx = lerp(rx, 0.086, st * st);
        rz = lerp(rz, 0.080, st * st);
      }
      return [rx, rz + chest];
    }, { capTop: true });
    addMesh(upper, sweaterGeo, sweaterMat);
    // Chunky rolled cream ribbed mariner turtleneck sweater collar peeking snugly beneath beard
    addMesh(upper, makeTorus(0.077, 0.020, 12, 34), collarKnitMat, { pos: [0, 0.456, 0.002], rot: [PI * 0.5 + 0.08, 0, 0], scale: [1.04, 1.08, 1.22] });
    // Subtle dark bib-wader waist band edge peeking at bottom front opening
    const bibEdge = makeDrapedGarment(-0.10, -0.02, 6, 20, () => [0.200, 0.157], { phiStart: -0.45, phiLength: 0.90 });
    addMesh(upper, bibEdge, waderMat);

    // Matte-satin mustard-yellow oilskin slicker raincoat upper shell worn slightly open
    const slickerUpperGeo = makeDrapedGarment(-0.01, 0.458, 24, 52, (t, phi) => {
      const cp = Math.cos(phi);
      let rx = lerp(0.214, 0.246, Math.pow(t, 0.60));
      let rz = lerp(0.166, 0.174, Math.sin(clamp(t * 1.08, 0, 1) * PI * 0.56));
      const chest = 0.015 * Math.sin(t * PI) * clamp(cp, 0, 1);
      const backEase = 0.014 * Math.sin(t * PI) * clamp(-cp, 0, 1);
      if (t > 0.84) {
        const st = smoothstep((t - 0.84) / 0.16);
        rx = lerp(rx, 0.098, st * st);
        rz = lerp(rz, 0.092, st * st);
      }
      const wave = 0.004 * Math.sin(phi * 10 + t * 3) * Math.sin(t * PI);
      return [rx + wave, rz + chest + backEase + wave];
    }, { phiStart: 0.34, phiLength: TAU - 0.68, capTop: false });
    addMesh(upper, slickerUpperGeo, slickerDoubleMat, { pos: [0, 0, 0.002] });

    // Wide storm-flap front placket borders & 5 antique-brass toggle snap buttons
    for (const side of [-1, 1]) {
      const pPts = [
        [side * 0.086, -0.402, 0.188],
        [side * 0.076, -0.180, 0.172],
        [side * 0.072, 0.010, 0.162],
        [side * 0.078, 0.220, 0.174],
        [side * 0.074, 0.388, 0.148]
      ];
      addMesh(upper, H.createTaperedLimb(pPts, 0.014, 0.013, 24, 12, { flatX: 1.45, flatZ: 0.42 }).geo, slickerMat);
    }
    for (let b = 0; b < 5; b++) {
      const t = b / 4;
      const by = lerp(-0.29, 0.31, t);
      const bz = lerp(0.186, 0.170, t) + 0.008 * Math.sin(t * PI);
      const bx = -0.078 - 0.004 * Math.sin(t * PI);
      // Stitched horizontal toggle tab & matte antique-brass snap stud
      addMesh(upper, makeBox(0.028, 0.018, 0.009, 0.003, 1), slickerMat, { pos: [bx + 0.006, by, bz], rot: [0, -0.32, 0] });
      addMesh(upper, makeCyl(0.0088, 0.0088, 0.006, 16, 1), brassMat, { pos: [bx, by, bz + 0.004], rot: [PI * 0.5, -0.32, 0] });
      addMesh(upper, makeSphere(0.0032, 8, 6), brassMat, { pos: [bx - 0.001, by, bz + 0.0075] });
    }

    // Large slanted front storm-flap patch pockets with overhanging brass-snapped lids
    for (const side of [-1, 1]) {
      const pk = new THREE.Group();
      pk.position.set(side * 0.166, -0.152, 0.132);
      pk.rotation.set(0.04, side * 0.72, -side * 0.12);
      upper.add(pk);
      addMesh(pk, makeBox(0.126, 0.132, 0.024, 0.007, 2), slickerMat);
      addMesh(pk, makeBox(0.134, 0.042, 0.029, 0.006, 2), slickerMat, { pos: [0, 0.056, 0.004], rot: [0.16, 0, 0] });
      addMesh(pk, makeCyl(0.0072, 0.0072, 0.005, 14, 1), brassMat, { pos: [0, 0.044, 0.019], rot: [PI * 0.5 + 0.16, 0, 0] });
    }

    // Wide sculpted storm-flap collar & relaxed empty draped yellow rain hood folded behind shoulders
    const stormCollar = makeDrapedGarment(0.415, 0.488, 10, 42, (t) => [lerp(0.098, 0.122, t), lerp(0.094, 0.118, t)], {
      phiStart: 0.48, phiLength: TAU - 0.96
    });
    addMesh(upper, stormCollar, slickerDoubleMat);

    // Relaxed empty folded oilskin hood cascading softly behind his upper shoulders
    const hoodGrp = new THREE.Group();
    hoodGrp.position.set(0, 0.422, -0.118);
    upper.add(hoodGrp);
    const hoodOuter = makeDrapedGarment(-0.185, 0.045, 20, 44, (t, phi) => {
      const arch = Math.sin(clamp(t, 0, 1) * PI * 0.88 + 0.12);
      const rx = lerp(0.072, 0.162, Math.pow(arch, 0.72));
      const rz = lerp(0.044, 0.106, Math.pow(arch, 0.78));
      const drapeFold = 0.009 * Math.sin(phi * 9 + t * 5) * Math.sin(t * PI);
      return [rx + drapeFold, rz + drapeFold];
    }, {
      capBottom: true,
      phiStart: PI * 0.42,
      phiLength: PI * 1.16,
      zShiftFn: (t) => -0.048 * Math.sin(t * PI * 0.65)
    });
    addMesh(hoodGrp, hoodOuter, slickerDoubleMat);
    // Soft darker ochre-khaki inner hood recess lining fold
    const hoodInner = makeDrapedGarment(-0.145, 0.036, 12, 30, (t) => {
      const arch = Math.sin(clamp(t, 0, 1) * PI * 0.88 + 0.12);
      return [lerp(0.056, 0.136, arch), lerp(0.030, 0.078, arch)];
    }, { capBottom: true, phiStart: PI * 0.48, phiLength: PI * 1.04, zShiftFn: (t) => -0.034 * Math.sin(t * PI * 0.65) });
    addMesh(hoodGrp, hoodInner, hoodLiningMat);
    // Thick rolled hood opening brim cushion resting across upper nape
    const brimPts = [];
    for (let i = 0; i <= 20; i++) {
      const a = lerp(PI * 0.48, PI * 1.52, i / 20);
      brimPts.push([Math.sin(a) * 0.138, 0.032 - 0.042 * Math.pow(Math.max(0, -Math.cos(a)), 1.4), Math.cos(a) * 0.088 - 0.015]);
    }
    addMesh(hoodGrp, makeTube(brimPts, 24, 0.018, 12), slickerMat);
    // Twin cream cotton braided hood drawstrings tipped with tiny brass aglets down upper front chest
    for (const side of [-1, 1]) {
      const dsPts = [
        [side * 0.088, 0.432, 0.106],
        [side * 0.092, 0.365, 0.162],
        [side * 0.086 + side * 0.008, 0.285, 0.178]
      ];
      addMesh(upper, makeTube(dsPts, 16, 0.0034, 8), stringMat);
      addMesh(upper, makeCyl(0.0040, 0.0036, 0.014, 10, 1), brassMat, { pos: [side * 0.094, 0.278, 0.179] });
    }

    // Sculpted weathered friendly coastal angler head + salt-and-pepper beard + chunky knit watch-cap beanie
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.620, 0.005);
    upper.add(headPivot);
    idleParts.push({ mesh: headPivot, axis: "y", base: 0, freq: 0.62, amp: 0.056, phase: 0.7 });

    const { group: headGrp, skinMat } = buildHumanHead({
      resolution: 92,
      headWidth: 1.02,
      headHeight: 1.02,
      headDepth: 1.01,
      jawWidth: 1.04,
      chinWidth: 1.02,
      chinY: -0.094,
      browRadius: 0.0132,
      cheekFull: 1.08,
      noseWidth: 1.15,
      noseLen: 0.005,
      mouthWidth: 0.026,
      lipFull: 0.92,
      smileLift: 0.0062,
      neckRadius: 0.058,
      neckBotY: -0.158,
      skinRGB,
      blushRGB: [0.89, 0.43, 0.38],
      blushAmt: 0.38,
      noseBlush: 0.34,
      lipRGB: [0.74, 0.43, 0.40],
      weathered: 0.95,
      irisColor: 0x4d7ea1,
      lidColor: 0xd59d7d,
      eyeRadius: 0.0145,
      eyeX: 0.0298,
      eyeY: 0.0102,
      eyeZ: 0.0658
    });
    headPivot.add(headGrp);

    // Bushy weathered salt-and-pepper eyebrows
    addEyebrows(headPivot, hairGrayMat, { y: 0.0325, z: 0.0795, xIn: 0.009, xOut: 0.048, arch: 0.0056, tilt: -0.0005, r0: 0.0058, r1: 0.0028 });

    // Thick sculpted salt-and-pepper beard built from core + alternating pepper/gray/silver H.createHairLock strands
    const spMats = [hairPepperMat, hairGrayMat, hairSaltMat, hairGrayMat, hairSaltMat];
    const bCore = makeDrapedGarment(-0.140, -0.020, 14, 32, (t, phi) => {
      const w = lerp(0.042, 0.079, Math.pow(t, 0.56));
      const f = lerp(0.050, 0.086, Math.pow(t, 0.50));
      return [w + 0.004 * Math.sin(phi * 10), f + 0.004 * Math.cos(phi * 10)];
    }, { phiStart: -PI * 0.52, phiLength: PI * 1.04, capBottom: true, zShiftFn: (t) => lerp(0.038, 0.004, t) });
    addMesh(headPivot, bCore, hairGrayMat);

    for (let i = -5; i <= 5; i++) {
      const f = i / 5;
      const ang = f * 1.38;
      const sx = Math.sin(ang) * 0.072, sz = Math.cos(ang) * 0.076 + 0.009;
      const drop = 0.098 * (1 - 0.36 * f * f);
      const yTop = lerp(-0.044, 0.008, Math.abs(f));
      const pts = [
        [sx, yTop, sz],
        [sx * 0.99, yTop - drop * 0.44, sz + 0.013 * (1 - f * f)],
        [sx * 0.78, yTop - drop * 0.86, sz + 0.003 * (1 - f * f)],
        [sx * 0.50, yTop - drop * 1.08, sz - 0.013]
      ];
      headPivot.add(H.createHairLock(pts, 0.0155, 0.0048, spMats[Math.abs(i * 2 + 1) % spMats.length], {
        tSegs: 8, rSegs: 6, flatX: 1.58, flatZ: 0.76, twist: f * 1.0
      }));
    }
    for (let i = -3; i <= 3; i++) {
      const f = i / 3;
      const sx = f * 0.040, sz = 0.088 - f * f * 0.017;
      const drop = 0.106 * (1 - 0.22 * f * f);
      const pts = [
        [sx, -0.054, sz],
        [sx * 1.05, -0.054 - drop * 0.46, sz + 0.014],
        [sx * 0.72, -0.054 - drop * 0.90, sz - 0.002],
        [sx * 0.38, -0.054 - drop * 1.10, sz - 0.016]
      ];
      headPivot.add(H.createHairLock(pts, 0.015, 0.0048, i % 2 === 0 ? hairSaltMat : hairGrayMat, {
        tSegs: 8, rSegs: 6, flatX: 1.44, flatZ: 0.75
      }));
    }
    // Warm bushy salt-and-pepper mustache
    for (const side of [-1, 1]) {
      const m1 = [
        [side * 0.002, -0.033, 0.095],
        [side * 0.022, -0.035, 0.096],
        [side * 0.042, -0.047, 0.086],
        [side * 0.052, -0.068, 0.070]
      ];
      headPivot.add(H.createHairLock(m1, 0.0115, 0.0048, hairSaltMat, { tSegs: 14, rSegs: 10 }));
      const m2 = [
        [side * 0.008, -0.036, 0.093],
        [side * 0.028, -0.040, 0.092],
        [side * 0.046, -0.054, 0.081]
      ];
      headPivot.add(H.createHairLock(m2, 0.0095, 0.0040, hairPepperMat, { tSegs: 12, rSegs: 8 }));
    }
    // Short salt-and-pepper hair peeks beneath rear rim of watch cap
    for (let k = -4; k <= 4; k++) {
      const ang = PI + k * 0.24;
      const sx = Math.sin(ang) * 0.079, sz = Math.cos(ang) * 0.092 - 0.010;
      headPivot.add(H.createHairLock([[sx, 0.034, sz], [sx * 0.96, -0.016, sz * 0.98], [sx * 0.84, -0.050, sz * 0.88]], 0.015, 0.006, spMats[Math.abs(k) % spMats.length], { tSegs: 8, rSegs: 6 }));
    }

    // Snug cuffed chunky-ribbed charcoal-navy knit wool watch-cap beanie pulled over brow/upper ears
    const beanie = new THREE.Group();
    beanie.position.set(0, 0.026, -0.011);
    beanie.rotation.x = -0.22;
    headPivot.add(beanie);
    const bDomeGeo = makeDrapedGarment(0.018, 0.192, 22, 64, (t, phi) => {
      const arch = Math.pow(Math.max(0.0001, 1 - Math.pow(t, 2.05)), 0.50);
      const rib = 0.0038 * Math.cos(phi * 28) * Math.sin(t * PI);
      return [0.091 * arch + rib, 0.104 * arch + rib];
    }, { capTop: true, zShiftFn: (t) => -0.012 * t });
    addMesh(beanie, bDomeGeo, beanieMat);
    // Thick chunky fold-over ribbed knit cuff
    const bCuffGeo = makeDrapedGarment(-0.006, 0.064, 14, 64, (t, phi) => {
      const puff = Math.sin(t * PI) * 0.012;
      const rib = 0.0046 * Math.cos(phi * 28) * (0.45 + 0.55 * Math.sin(t * PI));
      return [0.092 + puff + rib, 0.105 + puff + rib];
    });
    addMesh(beanie, bCuffGeo, beanieMat);
    addMesh(beanie, makeSphere(0.014, 12, 8), beanieMat, { pos: [0, 0.188, -0.012], scale: [1.3, 0.62, 1.3] });

    // Helper for yellow oilskin slicker sleeve + inner dark-navy ribbed storm cuff + SDF weathered hand
    function addFisherArm(pivot, elbow, wrist, side, pose, twistY) {
      addMesh(pivot, H.createTaperedLimb([new THREE.Vector3(0, 0, 0), elbow, wrist], 0.084, 0.056, 26, 24, {
        ridgeAmp: 0.026, ridgeFreq: 9, bulgeFn: (t) => 1.0 + 0.06 * Math.sin(t * PI)
      }).geo, slickerMat);
      const fDir = new THREE.Vector3().subVectors(wrist, elbow).normalize();
      const sCuff = new THREE.Mesh(makeTorus(0.054, 0.009, 10, 24), slickerMat);
      sCuff.position.copy(wrist).addScaledVector(fDir, -0.006);
      sCuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fDir);
      pivot.add(sCuff);
      const stormRib = new THREE.Mesh(makeTorus(0.036, 0.012, 10, 22), beanieMat);
      stormRib.position.copy(wrist).addScaledVector(fDir, 0.005);
      stormRib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fDir);
      pivot.add(stormRib);
      const hand = buildSculptedHand(side, pose, skinMat, skinRGB, { scale: 1.04, wristR: 0.026 });
      return placeHandAtWrist(pivot, hand, elbow, wrist, twistY);
    }

    // Right arm (-X) holding tall sleek dark-graphite fishing rod angled slightly upward & outward
    const rArm = new THREE.Group();
    rArm.position.set(-0.242, 0.398, 0.004);
    upper.add(rArm);
    idleParts.push({ mesh: rArm, axis: "x", base: 0, freq: 1.18, amp: 0.014, phase: 0.3 });
    const rElbow = new THREE.Vector3(-0.072, -0.295, 0.048);
    const rWrist = new THREE.Vector3(-0.052, -0.468, 0.215);
    const rPalm = addFisherArm(rArm, rElbow, rWrist, -1, "grip", 0.08);

    // Tall sleek dark-graphite fishing rod curving smoothly from butt through right palm up to tip (height ~2.25 m)
    const rodPts = [
      rPalm.clone().add(new THREE.Vector3(0.048, -0.220, -0.072)),
      rPalm.clone(),
      rPalm.clone().add(new THREE.Vector3(-0.068, 0.320, 0.100)),
      rPalm.clone().add(new THREE.Vector3(-0.145, 0.720, 0.195)),
      rPalm.clone().add(new THREE.Vector3(-0.228, 1.100, 0.290)),
      rPalm.clone().add(new THREE.Vector3(-0.312, 1.385, 0.405))
    ];
    const rodCurve = new THREE.CatmullRomCurve3(rodPts);
    const { geo: blankGeo } = H.createTaperedLimb(rodPts, 0.0115, 0.0028, 42, 14);
    addMesh(rArm, blankGeo, rodMat);

    // Lower rubber butt cap & tapered tan speckled cork handle grip wrapping right through palm
    const buttPos = rodCurve.getPoint(0.0);
    addMesh(rArm, makeSphere(0.017, 14, 10), soleMat, { pos: [buttPos.x, buttPos.y, buttPos.z] });
    const corkPts = [0.005, 0.06, 0.11, 0.16, 0.20].map((t) => rodCurve.getPoint(t));
    addMesh(rArm, H.createTaperedLimb(corkPts, 0.0155, 0.0138, 18, 18, {
      bulgeFn: (t) => 1.0 + 0.12 * Math.sin(t * PI)
    }).geo, corkMat);
    // Machined brushed-gunmetal & brass locking reel seat rings
    for (const st of [0.115, 0.162, 0.205]) {
      const sp = rodCurve.getPoint(st);
      const sd = rodCurve.getTangent(st);
      const ring = new THREE.Mesh(makeCyl(0.0162, 0.0162, 0.016, 18, 1), st === 0.162 ? gunmetalMat : brassMat);
      ring.position.copy(sp);
      ring.quaternion.setFromUnitVectors(_upY, sd);
      rArm.add(ring);
    }

    // Brushed brass-and-gunmetal spinning reel mounted beneath the reel seat
    const seatPos = rodCurve.getPoint(0.162);
    const seatTan = rodCurve.getTangent(0.162).normalize();
    const underDir = new THREE.Vector3(0, -1, 0).addScaledVector(seatTan, seatTan.y).normalize();
    const sideDir = new THREE.Vector3().crossVectors(seatTan, underDir).normalize();
    const reelBasis = new THREE.Matrix4().makeBasis(sideDir, seatTan, underDir);
    const reelGrp = new THREE.Group();
    reelGrp.position.copy(seatPos);
    reelGrp.quaternion.setFromRotationMatrix(reelBasis);
    rArm.add(reelGrp);

    // Mounting foot stem -> teardrop gunmetal gear housing -> brushed-brass line spool + stainless bail & crank
    addStrut(reelGrp, [0, 0, 0.010], [0, -0.010, 0.068], 0.0055, 0.0048, gunmetalMat, 10);
    addMesh(reelGrp, makeSphere(0.028, 20, 16), gunmetalMat, { pos: [0, -0.018, 0.078], scale: [0.82, 1.24, 0.96] });
    const spoolGeo = makeAscendingLathe([
      [0.022, 0.0], [0.024, 0.004], [0.017, 0.006], [0.017, 0.030], [0.023, 0.032], [0.021, 0.038], [0.008, 0.044], [0.001, 0.044]
    ], 26);
    addMesh(reelGrp, spoolGeo, brassMat, { pos: [0, 0.010, 0.076] });
    addMesh(reelGrp, makeCyl(0.0195, 0.0195, 0.022, 24, 1), monoMat, { pos: [0, 0.028, 0.076] });
    // Spinning wire bail arm & side crank handle
    addMesh(reelGrp, makeTorus(0.028, 0.0022, 8, 22, PI * 1.15), chromeMat, { pos: [0, 0.018, 0.076], rot: [0.35, 0, -PI * 0.08] });
    addStrut(reelGrp, [0.020, -0.018, 0.078], [0.046, -0.018, 0.078], 0.0038, 0.0038, chromeMat, 8);
    addStrut(reelGrp, [0.046, -0.018, 0.078], [0.046, -0.054, 0.092], 0.0034, 0.0034, chromeMat, 8);
    addMesh(reelGrp, makeCyl(0.0065, 0.0055, 0.026, 12, 1), soleMat, { pos: [0.056, -0.054, 0.092], rot: [0, 0, PI * 0.5] });

    // 5 small progressively tapered chrome line-guide rings ascending the underside of the rod taper
    const guideTs = [0.34, 0.51, 0.67, 0.83, 0.992];
    const guidePts = [];
    const spoolExit = seatPos.clone().addScaledVector(underDir, 0.094).addScaledVector(seatTan, 0.044);
    guidePts.push(spoolExit);
    guideTs.forEach((gt, idx) => {
      const gp = rodCurve.getPoint(gt);
      const gtTan = rodCurve.getTangent(gt).normalize();
      const gUnder = new THREE.Vector3(0, -1, 0).addScaledVector(gtTan, gtTan.y).normalize();
      const ringR = lerp(0.0155, 0.0058, idx / 4);
      const stand = lerp(0.024, 0.0085, idx / 4);
      const ringCtr = gp.clone().addScaledVector(gUnder, stand);
      addStrut(rArm, gp.clone().addScaledVector(gtTan, -0.012), ringCtr, 0.0018, 0.0015, chromeMat, 6);
      const rMesh = new THREE.Mesh(makeTorus(ringR, 0.0016, 8, 18), chromeMat);
      rMesh.position.copy(ringCtr);
      rMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), gtTan);
      rArm.add(rMesh);
      guidePts.push(ringCtr);
    });
    // Taut visible slender dark cylinder fishing line threaded from spinning reel through all 5 guides to tip
    for (let i = 0; i < guidePts.length - 1; i++) {
      addStrut(rArm, guidePts[i], guidePts[i + 1], 0.0014, 0.0014, lineMat, 6);
    }

    // Gently swaying plumb suspended drop line & crisp two-tone red/white bobber near rod tip
    const tipAnchor = guidePts[guidePts.length - 1];
    const bobberPivot = new THREE.Group();
    bobberPivot.position.copy(tipAnchor);
    rArm.add(bobberPivot);
    idleParts.push({ mesh: bobberPivot, axis: "z", base: 0, freq: 1.72, amp: 0.048, phase: 0.8 });
    const dropLen = 0.36;
    addStrut(bobberPivot, [0, 0, 0], [0, -dropLen, 0], 0.0014, 0.0014, lineMat, 6);
    // Classic spherical red-top / ivory-bottom fishing bobber float + slender stems + tiny sinker bead
    const bobR = 0.022;
    const bobY = -dropLen;
    addMesh(bobberPivot, makeSphere(bobR, 22, 12, 0, TAU, 0, PI * 0.5), bobberRedMat, { pos: [0, bobY, 0] });
    addMesh(bobberPivot, makeSphere(bobR, 22, 12, 0, TAU, PI * 0.5, PI * 0.5), bobberWhiteMat, { pos: [0, bobY, 0] });
    addMesh(bobberPivot, makeCyl(0.0035, 0.0035, 0.016, 10, 1), bobberWhiteMat, { pos: [0, bobY + bobR + 0.006, 0] });
    addMesh(bobberPivot, makeCyl(0.0032, 0.0032, 0.015, 10, 1), bobberRedMat, { pos: [0, bobY - bobR - 0.005, 0] });
    addStrut(bobberPivot, [0, bobY - bobR - 0.012, 0], [0, bobY - 0.135, 0], 0.0012, 0.0012, lineMat, 6);
    addMesh(bobberPivot, makeSphere(0.0055, 10, 8), gunmetalMat, { pos: [0, bobY - 0.135, 0] });

    // Left arm (+X) in relaxed sturdy dockside stance
    const lArm = new THREE.Group();
    lArm.position.set(0.242, 0.398, 0.004);
    upper.add(lArm);
    idleParts.push({ mesh: lArm, axis: "x", base: 0, freq: 1.18, amp: 0.015, phase: 3.4 });
    const lElbow = new THREE.Vector3(0.068, -0.300, -0.010);
    const lWrist = new THREE.Vector3(0.048, -0.552, 0.095);
    addFisherArm(lArm, lElbow, lWrist, 1, "relaxed", -0.14);

    groundCharacter(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // ---------- Register 5 Specialist Farm/Village Characters ----------
  window.CHARACTER_SPECIES = window.CHARACTER_SPECIES || {};
  Object.assign(window.CHARACTER_SPECIES, {
    baker: {
      name: "Baker",
      latin: "Artisan Hearth & Bread Maker",
      color: "#e8c07d",
      sub: "Farm Character · Chef Toque & Bread Peel",
      camera: { theta: 0.36, phi: 1.37, radius: 3.52, target: [-0.04, 1.09, 0] },
      build: buildBaker
    },
    dairymaid: {
      name: "Milkmaid",
      latin: "Dairy & Creamery Tender",
      color: "#5278a4",
      sub: "Farm Character · Bodice Vest & Milk Pail",
      camera: { theta: 0.36, phi: 1.37, radius: 3.35, target: [-0.04, 1.02, 0] },
      build: buildDairymaid
    },
    blacksmith: {
      name: "Blacksmith",
      latin: "Farrier & Ironwork Artisan",
      color: "#4d4642",
      sub: "Farm Character · Leather Apron & Forged Hammer",
      camera: { theta: 0.36, phi: 1.37, radius: 3.45, target: [-0.02, 1.07, 0] },
      build: buildBlacksmith
    },
    veterinarian: {
      name: "Farm Veterinarian",
      latin: "Livestock Care Specialist",
      color: "#2c8c84",
      sub: "Farm Character · Field Coat & Medical Kit",
      camera: { theta: 0.36, phi: 1.37, radius: 3.35, target: [-0.03, 1.03, 0] },
      build: buildVeterinarian
    },
    fisher: {
      name: "Fisherman",
      latin: "Pond & Dock Angler",
      color: "#d99b1e",
      sub: "Farm Character · Yellow Slicker & Fishing Rod",
      camera: { theta: 0.36, phi: 1.37, radius: 4.35, target: [-0.08, 1.26, 0] },
      build: buildFisher
    }
  });
})();

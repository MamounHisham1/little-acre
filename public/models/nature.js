(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.NATURE_SPECIES = window.NATURE_SPECIES || {};

  // =========================================================================
  // SHARED GEOMETRY, TEXTURE & MATERIAL HELPERS
  // =========================================================================
  function raw(fn) {
    return HP && HP.raw ? HP.raw(fn) : fn();
  }

  function safeRoundRect(ctx, x, y, w, h, rad) {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, rad);
      return;
    }
    const rr = Math.min(typeof rad === "number" ? rad : 4, w * 0.5, h * 0.5);
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function setGeoIndices(geo, arr) {
    const typed = arr.length > 65535 ? new Uint32Array(arr) : new Uint16Array(arr);
    geo.setIndex(new THREE.BufferAttribute(typed, 1));
  }

  // Parallel-transport tapered organic trunk/branch geometry with optional buttress fluting
  function createTaperedBranchGeo(points, rStart, rEnd, tubularSegs, radialSegs, opts = {}) {
    tubularSegs = Math.max(4, Math.round(tubularSegs * 1.55));
    radialSegs = Math.max(6, Math.round(radialSegs * 1.55));
    const curve = new THREE.CatmullRomCurve3(points);
    const sampled = curve.getPoints(tubularSegs);
    const tangents = sampled.map((_, i) => {
      const p0 = sampled[Math.max(0, i - 1)];
      const p1 = sampled[Math.min(tubularSegs, i + 1)];
      const d = new THREE.Vector3().subVectors(p1, p0);
      return d.lengthSq() > 1e-10 ? d.normalize() : new THREE.Vector3(0, 1, 0);
    });
    const normals = [];
    const binormals = [];
    const upRef = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    let n = new THREE.Vector3().crossVectors(tangents[0], upRef).normalize();
    let b = new THREE.Vector3().crossVectors(tangents[0], n).normalize();
    normals.push(n.clone());
    binormals.push(b.clone());
    for (let i = 1; i <= tubularSegs; i++) {
      const q = new THREE.Quaternion().setFromUnitVectors(tangents[i - 1], tangents[i]);
      n = n.clone().applyQuaternion(q).normalize();
      b = new THREE.Vector3().crossVectors(tangents[i], n).normalize();
      normals.push(n);
      binormals.push(b);
    }

    const positions = [];
    const uvs = [];
    const indices = [];
    const flare = opts.flare || 0;
    const flutes = opts.flutes || 6;
    const fluteAmp = opts.fluteAmp ?? 0.22;
    const gnarl = opts.gnarl ?? 0.06;
    const twist = opts.twist ?? 0.0;
    const uvU = opts.uvU || 1.2;
    const uvV = opts.uvV || 2.8;

    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      let rad = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(Math.max(0, t), opts.taperPow ?? 0.9));
      if (flare > 0 && t < 0.28) {
        const ft = 1 - t / 0.28;
        rad *= 1 + flare * ft * ft;
      }
      const center = sampled[i];
      const nr = normals[i];
      const bn = binormals[i];
      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const theta = u * Math.PI * 2;
        const rootEnv = flare > 0 && t < 0.34 ? Math.pow(1 - t / 0.34, 1.5) : 0;
        const lobe = 1 + fluteAmp * rootEnv * Math.cos(theta * flutes + t * twist);
        const barkWave = 1 + gnarl * Math.sin(theta * 3 + t * 8.5 + twist) * Math.sin(t * Math.PI);
        const rr = Math.max(0.001, rad * lobe * barkWave);
        const ca = Math.cos(theta), sa = Math.sin(theta);
        positions.push(
          center.x + rr * (ca * nr.x + sa * bn.x),
          center.y + rr * (ca * nr.y + sa * bn.y),
          center.z + rr * (ca * nr.z + sa * bn.z)
        );
        uvs.push(u * uvU, t * uvV);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const bIdx = a + stride;
        const c = bIdx + 1;
        const d = a + 1;
        indices.push(a, d, bIdx, bIdx, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndices(geo, indices);
    geo.computeVertexNormals();
    return { geo, curve };
  }

  function createCurvedCardGeo(w = 1.0, h = 1.0, camber = 0.18, segs = 4) {
    const s = Math.max(4, segs + 1);
    const geo = raw(() => new THREE.PlaneGeometry(w, h, s, s));
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const nx = x / (w * 0.5), ny = y / (h * 0.5);
      const r2 = nx * nx + ny * ny;
      pos.setZ(i, camber * (1.0 - Math.min(r2, 1.45) * 0.65));
      const v = new THREE.Vector3(nx * 0.58, ny * 0.58 + 0.28, 1.0).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  // Curved tapered 3D grass / sedge blade geometry (anchored at y = 0)
  function createGrassBladeGeo(width, height, bend, twist = 0, segsY = 5) {
    const sy = Math.max(8, segsY + 2);
    const geo = raw(() => new THREE.PlaneGeometry(width, height, 2, sy));
    geo.translate(0, height * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp(y / Math.max(1e-4, height), 0, 1);
      const taper = Math.pow(1.0 - t, 0.72) * (t < 0.08 ? 0.85 + t * 1.8 : 1.0);
      const side = x * taper;
      const tw = twist * t;
      const bendZ = Math.pow(t, 1.92) * bend;
      const dropY = height * (t - Math.pow(t, 3.0) * Math.min(0.44, (bend * bend) / (height * height * 2.1)));
      pos.setXYZ(i, side * Math.cos(tw), dropY, bendZ + side * Math.sin(tw));
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Cupped pointed 3D shrub leaf blade geometry (anchored at petiole base y=0)
  function createCuppedLeafGeo(len = 0.085, wid = 0.056, cup = 0.015, arch = 0.022) {
    const geo = raw(() => new THREE.PlaneGeometry(wid, len, 3, 5));
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const v = THREE.MathUtils.clamp(y / Math.max(1e-4, len), 0, 1);
      const u = x / Math.max(1e-4, wid * 0.5);
      const env = Math.sin(Math.pow(v, 0.72) * Math.PI);
      const z = u * u * cup * Math.sin(v * Math.PI) - Math.pow(v, 1.7) * arch;
      pos.setXYZ(i, x * env, y * (1 - 0.1 * v * v), z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted curled 3D autumn leaf geometry for forest floor scatter
  function createCurledAutumnLeafGeo(len = 0.14, wid = 0.115, lobed = true) {
    const geo = raw(() => new THREE.PlaneGeometry(wid, len, 6, 6));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const u = x / Math.max(1e-4, wid * 0.5);
      const v = THREE.MathUtils.clamp((y + len * 0.5) / Math.max(1e-4, len), 0, 1);
      let env = Math.sin(Math.pow(v, 0.68) * Math.PI);
      if (lobed) env *= 0.80 + 0.34 * Math.abs(Math.sin(v * Math.PI * 3.0));
      const cup = (u * u * 0.022 + Math.pow(v - 0.48, 2) * 0.048);
      const curl = u * (v - 0.5) * 0.032;
      pos.setXYZ(i, x * env, y, cup + curl);
    }
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted circular notched floating aquatic lily pad geometry
  function createLilyPadGeo(radius, notchAngle = 0.42, nibbled = false, cupEdge = 0.016, seed = 200) {
    const rSegs = 72, rings = 12;
    const startA = notchAngle * 0.5;
    const sweep = Math.PI * 2 - notchAngle;
    const positions = [0, 0.002, 0];
    const uvs = [0.5, 0.5];
    const indices = [];
    for (let ri = 1; ri <= rings; ri++) {
      const rf = ri / rings;
      for (let ai = 0; ai <= rSegs; ai++) {
        const af = ai / rSegs;
        const ang = startA + af * sweep;
        let rr = radius * rf;
        // Subtle wavy organic leaf edge
        rr *= 1.0 + Math.sin(ang * 5 + seed) * 0.028 * rf + Math.cos(ang * 9 - seed) * 0.014 * rf;
        // Smooth rounded cleft shoulder near notch edges
        const endDist = Math.min(af, 1 - af);
        if (endDist < 0.06 && rf > 0.3) {
          rr *= 0.86 + 0.14 * (endDist / 0.06);
        }
        // Cute realistic tiny scalloped insect/frog nibbled wedge notch on outer edge
        if (nibbled && rf > 0.62) {
          const da = Math.abs(ang - 2.38);
          if (da < 0.19) {
            const bite = Math.cos((da / 0.19) * Math.PI * 0.5);
            rr *= 1.0 - 0.26 * bite * ((rf - 0.62) / 0.38);
          }
        }
        const y = Math.pow(rf, 2.4) * cupEdge + Math.sin(ang * 4 + seed) * 0.0045 * rf;
        positions.push(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
        uvs.push(0.5 + (Math.cos(ang) * rr) / (radius * 2.1), 0.5 + (Math.sin(ang) * rr) / (radius * 2.1));
      }
    }
    const stride = rSegs + 1;
    for (let ai = 0; ai < rSegs; ai++) {
      indices.push(0, 1 + ai + 1, 1 + ai);
    }
    for (let ri = 1; ri < rings; ri++) {
      const row0 = 1 + (ri - 1) * stride;
      const row1 = 1 + ri * stride;
      for (let ai = 0; ai < rSegs; ai++) {
        indices.push(row0 + ai, row0 + ai + 1, row1 + ai);
        indices.push(row0 + ai + 1, row1 + ai + 1, row1 + ai);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndices(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Procedural bark materials
  const barkCache = {};
  function getBarkMat(kind) {
    if (barkCache[kind]) return barkCache[kind];
    const r = H.mulberry32(kind.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 2029));
    const specs = {
      oak: { base: "#4d3a2a", dark: "#2b1f15", light: "#6f5842", rough: 0.92 },
      pine: { base: "#6e422b", dark: "#3d2215", light: "#9a6040", rough: 0.88, plated: true },
      birch: { base: "#ebe6dc", dark: "#272522", light: "#f7f4ee", rough: 0.72, birch: true },
      willow: { base: "#5e5749", dark: "#38342b", light: "#7f7965", rough: 0.91, mossy: true },
      maple: { base: "#665c52", dark: "#413a33", light: "#897f73", rough: 0.84 },
      cypress: { base: "#5f3d2b", dark: "#382217", light: "#825740", rough: 0.90 },
      driftwood: { base: "#a9a093", dark: "#726a5f", light: "#cfc7ba", rough: 0.92 },
      deadwood: { base: "#564435", dark: "#31251b", light: "#75604d", rough: 0.94 }
    };
    const s = specs[kind] || specs.oak;
    const map = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = s.base;
      ctx.fillRect(0, 0, w, h);
      if (s.birch) {
        // Soft creamy vertical papery tone bands
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(255,252,246,0.35)" : "rgba(196,184,166,0.22)";
          ctx.fillRect(r() * w, r() * h, 18 + r() * 44, 10 + r() * 26);
        }
        // Iconic crisp horizontal charcoal birch lenticel stripes
        for (let i = 0; i < 110; i++) {
          const lx = r() * w, ly = r() * h;
          const lw = 14 + r() * 46, lh = 1.6 + r() * 3.8;
          ctx.fillStyle = `rgba(34, 30, 27, ${0.58 + r() * 0.36})`;
          ctx.fillRect(lx, ly, lw, lh);
          if (lx + lw > w) ctx.fillRect(lx - w, ly, lw, lh);
        }
        // Dark furrowed diamond crotch knot scars
        for (let i = 0; i < 14; i++) {
          const kx = r() * w, ky = r() * h, kw = 14 + r() * 20, kh = 9 + r() * 14;
          ctx.fillStyle = "#2b2824";
          ctx.beginPath();
          ctx.moveTo(kx - kw, ky);
          ctx.quadraticCurveTo(kx, ky - kh, kx + kw, ky);
          ctx.quadraticCurveTo(kx, ky + kh * 0.55, kx - kw, ky);
          ctx.fill();
        }
      } else if (s.plated) {
        for (let i = 0; i < 85; i++) {
          const px = r() * w, py = r() * h, pw = 16 + r() * 34, ph = 24 + r() * 52;
          ctx.fillStyle = r() < 0.45 ? s.light : s.base;
          ctx.beginPath();
          safeRoundRect(ctx, px, py, pw, ph, 6);
          ctx.fill();
          ctx.strokeStyle = s.dark;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 240; i++) {
          const fx = r() * w, fy = r() * h, fw = 2 + r() * 7, fh = 26 + r() * 82;
          ctx.fillStyle = r() < 0.56 ? s.dark : s.light;
          ctx.globalAlpha = 0.42;
          ctx.fillRect(fx, fy, fw, fh);
          if (fy + fh > h) ctx.fillRect(fx, fy - h, fw, fh);
        }
        ctx.globalAlpha = 1;
        if (s.mossy) {
          for (let i = 0; i < 36; i++) {
            ctx.fillStyle = "rgba(92, 126, 56, 0.28)";
            ctx.beginPath();
            ctx.ellipse(r() * w, r() * h, 8 + r() * 18, 12 + r() * 24, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
        ctx.fillRect(r() * w, r() * h, 2, 2);
      }
    }, 1, 1);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ map, roughness: s.rough, metalness: 0.01 });
    barkCache[kind] = mat;
    return mat;
  }

  // Crisp 512x512 painted alpha-cutout botanical tree leaf card textures
  const foliageCache = {};
  function getFoliageCardMat(kind) {
    if (foliageCache[kind]) return foliageCache[kind];
    const r = H.mulberry32(kind.split("").reduce((a, c) => a * 37 + c.charCodeAt(0), 3301));
    const map = H.makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Subtle twig skeleton branching through card interior
      ctx.strokeStyle = kind === "willow" ? "#6c7a42" : "#4a3726";
      ctx.lineWidth = kind === "willow" ? 4 : 6;
      ctx.lineCap = "round";
      if (kind === "willow") {
        // Cascading vertical slender weeping curtains packed with drooping narrow lance leaves
        const strands = 7;
        for (let s = 0; s < strands; s++) {
          const sx = 58 + (s / (strands - 1)) * 396 + (r() - 0.5) * 18;
          const sway = (r() - 0.5) * 32;
          ctx.beginPath();
          ctx.moveTo(sx, 8);
          ctx.quadraticCurveTo(sx + sway, h * 0.5, sx + sway * 0.5, h - 18);
          ctx.stroke();
          const leaves = 26;
          for (let l = 0; l < leaves; l++) {
            const t = (l + 0.4) / leaves;
            const lx = sx + sway * (2 * t * (1 - t) + 0.5 * t * t);
            const ly = 14 + t * (h - 42);
            const side = l % 2 === 0 ? 1 : -1;
            const cols = ["#7ca048", "#95b856", "#64893a", "#aecb67"];
            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(side * (0.28 + r() * 0.34));
            ctx.fillStyle = cols[Math.floor(r() * cols.length)];
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(side * 12, 22, 0, 52 + r() * 14);
            ctx.quadraticCurveTo(-side * 8, 22, 0, 0);
            ctx.fill();
            ctx.restore();
          }
        }
        return;
      }

      ctx.beginPath();
      ctx.moveTo(256, 420); ctx.lineTo(256, 150);
      ctx.moveTo(256, 330); ctx.quadraticCurveTo(185, 270, 128, 196);
      ctx.moveTo(256, 308); ctx.quadraticCurveTo(328, 255, 384, 184);
      ctx.stroke();

      const drawOakLeaf = (len, wid, fill, vein) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const lobes = 4;
        for (let k = 0; k < lobes; k++) {
          const y0 = (k / lobes) * len * 0.88;
          const y1 = ((k + 0.55) / lobes) * len * 0.90;
          const y2 = ((k + 1.0) / lobes) * len * 0.92;
          const bw = wid * (0.48 + 0.54 * Math.sin(((k + 0.5) / lobes) * Math.PI));
          ctx.quadraticCurveTo(-bw * 1.05, y1, -bw * 0.54, y2);
        }
        ctx.quadraticCurveTo(0, len * 1.12, wid * 0.24, len * 0.90);
        for (let k = lobes - 1; k >= 0; k--) {
          const y0 = (k / lobes) * len * 0.88;
          const y1 = ((k + 0.55) / lobes) * len * 0.90;
          const bw = wid * (0.48 + 0.54 * Math.sin(((k + 0.5) / lobes) * Math.PI));
          ctx.quadraticCurveTo(bw * 1.05, y1, k === 0 ? 0 : bw * 0.52, y0);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = vein; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len * 0.92); ctx.stroke();
      };

      const drawMapleLeaf = (sz, fill, vein) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const pts = [
          [-0.22, 0.14], [-0.74, 0.08], [-0.56, 0.34], [-0.94, 0.58], [-0.46, 0.66],
          [-0.48, 0.92], [-0.22, 0.80], [0, 1.14], [0.22, 0.80], [0.48, 0.92],
          [0.46, 0.66], [0.94, 0.58], [0.56, 0.34], [0.74, 0.08], [0.22, 0.14]
        ];
        pts.forEach(([px, py]) => ctx.lineTo(px * sz, py * sz));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = vein; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(0, sz * 0.95);
        ctx.moveTo(0, sz * 0.24); ctx.lineTo(-sz * 0.70, sz * 0.52);
        ctx.moveTo(0, sz * 0.24); ctx.lineTo(sz * 0.70, sz * 0.52);
        ctx.stroke();
      };

      const drawBirchLeaf = (len, wid, fill, vein) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-wid, len * 0.24, -wid * 0.62, len * 0.58);
        ctx.lineTo(0, len);
        ctx.lineTo(wid * 0.62, len * 0.58);
        ctx.quadraticCurveTo(wid, len * 0.24, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = vein; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len * 0.88); ctx.stroke();
      };

      const palettes = {
        oak: { n: 56, cols: ["#285426", "#356d2c", "#478133", "#64983c", "#2d5f29"], vein: "rgba(182,216,118,0.42)" },
        birch: { n: 74, cols: ["#6fa638", "#8bc143", "#a8d44f", "#588f2f", "#bedf62"], vein: "rgba(232,248,164,0.42)" },
        maple_red: { n: 52, cols: ["#a81e1a", "#cc2d1f", "#df4d1c", "#ee7b1e", "#8c1717"], vein: "rgba(255,212,126,0.40)" },
        maple_gold: { n: 52, cols: ["#d6411b", "#ea731e", "#f4a124", "#f8c537", "#c42d1a"], vein: "rgba(255,238,162,0.44)" }
      };
      const cfg = palettes[kind] || palettes.oak;
      for (let i = 0; i < cfg.n; i++) {
        const ang = (i / cfg.n) * Math.PI * 2 + (r() - 0.5) * 0.45;
        const rad = 18 + Math.sqrt(r()) * 138;
        const lx = 256 + Math.cos(ang) * rad;
        const ly = 256 + Math.sin(ang) * rad;
        const col = cfg.cols[Math.floor(r() * cfg.cols.length)];
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang - Math.PI * 0.5 + (r() - 0.5) * 0.75);
        if (kind === "oak") drawOakLeaf(72 + r() * 44, 34 + r() * 22, col, cfg.vein);
        else if (kind === "birch") drawBirchLeaf(48 + r() * 32, 26 + r() * 16, col, cfg.vein);
        else drawMapleLeaf(54 + r() * 32, col, cfg.vein);
        ctx.restore();
      }
    });
    const mat = new THREE.MeshStandardMaterial({
      map,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.01
    });
    foliageCache[kind] = mat;
    return mat;
  }

  // High-res 512x512 concentric annual growth-ring & radial crack heartwood cross-section texture
  function makeWoodRingTex(seed = 2401) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(512, 512, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5, maxR = w * 0.49;
      // Outer dark bark cambium border
      ctx.fillStyle = "#3f2d1f";
      ctx.beginPath(); ctx.arc(cx, cy, maxR, 0, Math.PI * 2); ctx.fill();
      const grad = ctx.createRadialGradient(cx - 10, cy + 8, 8, cx, cy, maxR * 0.91);
      grad.addColorStop(0.0, "#7a4e2a");
      grad.addColorStop(0.42, "#9c693c");
      grad.addColorStop(0.76, "#c99b63");
      grad.addColorStop(0.92, "#dfc08e");
      grad.addColorStop(1.0, "#664327");
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, maxR * 0.91, 0, Math.PI * 2); ctx.fill();

      // Organic wavering annual growth rings
      for (let i = 1; i <= 28; i++) {
        const baseR = (i / 28) * maxR * 0.89;
        ctx.strokeStyle = i % 4 === 0 ? "rgba(66, 38, 17, 0.58)" : "rgba(88, 54, 26, 0.34)";
        ctx.lineWidth = i % 4 === 0 ? 3.2 : 1.7;
        ctx.beginPath();
        const steps = 64;
        for (let k = 0; k <= steps; k++) {
          const a = (k / steps) * Math.PI * 2;
          const wob = (Math.sin(a * 3 + 0.5) * 0.032 + Math.cos(a * 5 + i * 0.22) * 0.018) * baseR;
          const px = cx - 8 * (1 - i / 28) + Math.cos(a) * (baseR + wob);
          const py = cy + 6 * (1 - i / 28) + Math.sin(a) * (baseR + wob);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      // Fine radiating drying check cracks
      for (let c = 0; c < 11; c++) {
        const a = (c / 11) * Math.PI * 2 + (r() - 0.5) * 0.35;
        const len = maxR * (c < 4 ? 0.78 : 0.42 + r() * 0.30);
        ctx.strokeStyle = "rgba(38, 21, 10, 0.74)";
        ctx.lineWidth = c < 4 ? 3.6 : 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy + 6);
        ctx.quadraticCurveTo(
          cx + Math.cos(a + 0.08) * len * 0.5,
          cy + Math.sin(a + 0.08) * len * 0.5,
          cx + Math.cos(a) * len,
          cy + Math.sin(a) * len
        );
        ctx.stroke();
      }
    });
  }

  function makeMossMat(baseHex = "#3d6e29", hiHex = "#72a63d", seed = 2501) {
    const r = H.mulberry32(seed);
    const map = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = r() < 0.48 ? hiHex : "rgba(24,48,14,0.36)";
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, 1.2 + r() * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 2);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.96, metalness: 0.0 });
  }

  function makeLilyPadTex(baseHex = "#356d32", veinHex = "#6aa44c", rimHex = "#6c4832") {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const cx = 128, cy = 128, rad = 124;
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
      g.addColorStop(0, veinHex);
      g.addColorStop(0.28, baseHex);
      g.addColorStop(0.86, "#275325");
      g.addColorStop(1.0, rimHex);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        ctx.strokeStyle = "rgba(156, 206, 114, 0.42)";
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * rad * 0.92, cy + Math.sin(a) * rad * 0.92);
        ctx.stroke();
        // Forking outer veinlet
        const mx = cx + Math.cos(a) * rad * 0.62, my = cy + Math.sin(a) * rad * 0.62;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(cx + Math.cos(a + 0.14) * rad * 0.88, cy + Math.sin(a + 0.14) * rad * 0.88);
        ctx.moveTo(mx, my);
        ctx.lineTo(cx + Math.cos(a - 0.14) * rad * 0.88, cy + Math.sin(a - 0.14) * rad * 0.88);
        ctx.stroke();
      }
    });
  }

  function makeGraniteTex(baseHex = "#86847d", seed = 2601) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(225,220,206,0.14)" : "rgba(44,44,42,0.18)";
        ctx.fillRect(0, r() * h, w, 3 + r() * 9);
      }
      for (let i = 0; i < 1600; i++) {
        const v = r();
        ctx.fillStyle = v < 0.35 ? "rgba(32,32,30,0.34)" : (v < 0.72 ? "rgba(232,226,214,0.28)" : "rgba(138,148,96,0.22)");
        ctx.fillRect(r() * w, r() * h, 2 + r() * 2.5, 2 + r() * 2.5);
      }
    }, 2, 2);
  }

  function tintRockWithLichen(geo, baseCol, darkCol, lichenCol, seed = 10) {
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    geo.computeBoundingBox();
    const minY = geo.boundingBox.min.y;
    const spanY = Math.max(0.01, geo.boundingBox.max.y - minY);
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const ny = norm.getY(i);
      const hFrac = (py - minY) / spanY;
      const n1 = Math.sin(px * 6.5 + seed) * Math.cos(pz * 6.1 - seed * 0.7) * 0.5 + 0.5;
      tmp.copy(darkCol).lerp(baseCol, THREE.MathUtils.clamp(0.28 + hFrac * 0.65 + n1 * 0.2, 0, 1));
      if (ny > 0.52 && n1 > 0.44) {
        tmp.lerp(lichenCol, THREE.MathUtils.clamp((ny - 0.52) * 1.45 * n1, 0, 0.58));
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }

  function addMeadowPad(group, rx, rz, opts = {}) {
    const tex = opts.soil
      ? H.makeSoilTexture(opts.hex || "#543f29", { seed: opts.seed || 2001, repX: 2, repY: 2 })
      : H.makeGrassPadTexture(opts.hex || "#4e7532", { seed: opts.seed || 2001, repX: 2, repY: 2 });
    const pad = H.createTerrainPad(rx, rz, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: opts.bevel ?? 0.26,
      roundness: opts.roundness ?? 0.72,
      segsX: Math.round((opts.segs || 64) * 1.65),
      segsZ: Math.round((opts.segs || 64) * 1.65),
      bumpAmp: opts.bumpAmp || 0.010,
      seed: opts.seed || 2001,
      mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94, metalness: 0.0 })
    });
    group.add(pad);
    return pad;
  }

  function addWaterPondPad(group, rx, rz, waterHex = "#1e5b68", rimHex = "#4f6b32", seed = 2901) {
    // Sculpted rimmed pond-bank terrain bevel
    const pad = H.createTerrainPad(rx, rz, {
      topY: GROUND_Y + 0.042,
      skirtY: -0.08,
      bevel: 0.24,
      roundness: 0.85,
      segsX: 112,
      segsZ: 112,
      seed,
      mat: new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture(rimHex, { seed, repX: 2, repY: 2 }), roughness: 0.94 })
    });
    // Gently depress central basin to seat clearcoat pond water cleanly
    const pos = pad.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const rn = Math.hypot(x / (rx * 0.78), z / (rz * 0.78));
      if (rn < 1.0) {
        const bowl = Math.cos(rn * Math.PI * 0.5);
        pos.setY(i, pos.getY(i) - bowl * 0.095);
      }
    }
    pad.geometry.computeVertexNormals();
    group.add(pad);

    // Glossy rippled clearcoat pond surface seated smoothly at GROUND_Y + 0.012
    const wGeo = raw(() => new THREE.CircleGeometry(1, 56));
    wGeo.rotateX(-Math.PI * 0.5);
    const wMat = new THREE.MeshPhysicalMaterial({
      map: H.makeWaterTexture(waterHex, { seed: seed + 1, repX: 2, repY: 2 }),
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.90
    });
    const water = new THREE.Mesh(wGeo, wMat);
    water.scale.set(rx * 0.74, 1, rz * 0.74);
    water.position.y = GROUND_Y + 0.012;
    group.add(water);
    return { pad, water, waterY: GROUND_Y + 0.012 };
  }

  function addBracketFungus(parent, rad, x, y, z, ry) {
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    fg.rotation.y = ry;
    const capGeo = raw(() => new THREE.CylinderGeometry(rad, rad * 0.62, rad * 0.24, 18, 2, false, -Math.PI * 0.5, Math.PI));
    const cp = capGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const px = cp.getX(i), py = cp.getY(i), pz = cp.getZ(i);
      const a = Math.atan2(pz, px);
      const rr = Math.hypot(px, pz) / Math.max(0.01, rad);
      cp.setY(i, py + Math.sin(a * 5) * rad * 0.08 * rr);
    }
    capGeo.computeVertexNormals();
    const topMat = new THREE.MeshStandardMaterial({ color: 0xb97b38, roughness: 0.76 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xf1e2c2, roughness: 0.82 });
    const m = new THREE.Mesh(capGeo, [rimMat, topMat, rimMat]);
    m.scale.set(1.0, 0.9, 1.18);
    fg.add(m);
    parent.add(fg);
  }

  function addMiniFern(parent, x, y, z, scale = 1.0, fronds = 6, seed = 91) {
    const r = H.mulberry32(seed);
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    fg.scale.setScalar(scale);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3e7d2e, roughness: 0.72, side: THREE.DoubleSide });
    const pinGeo = raw(() => createCuppedLeafGeo(0.048, 0.016, 0.004, 0.006));
    const total = fronds * 14;
    const inst = new THREE.InstancedMesh(pinGeo, mat, total);
    const dm = new THREE.Object3D();
    let idx = 0;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * Math.PI * 2 + (r() - 0.5) * 0.3;
      const len = 0.22 + r() * 0.09;
      for (let p = 0; p < 7; p++) {
        const t = 0.18 + (p / 6) * 0.78;
        const dist = t * len;
        const py = Math.sin(t * Math.PI * 0.72) * len * 0.44;
        const env = Math.sin(t * Math.PI) * 1.15;
        for (const s of [-1, 1]) {
          dm.position.set(Math.cos(a) * dist, py, Math.sin(a) * dist);
          dm.rotation.order = "YXZ";
          dm.rotation.y = -a + s * 1.15;
          dm.rotation.x = 1.18;
          dm.scale.setScalar(Math.max(0.28, env));
          dm.updateMatrix();
          inst.setMatrixAt(idx++, dm.matrix);
        }
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    fg.add(inst);
    parent.add(fg);
  }

  function addGrassTufts(parent, centers, bladesPer, hRange, seed = 400, hex = 0x4b8230) {
    const r = H.mulberry32(seed);
    const bGeo = createGrassBladeGeo(0.022, 1.0, 0.22, 0.14, 4);
    const bMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: THREE.DoubleSide });
    const inst = new THREE.InstancedMesh(bGeo, bMat, centers.length * bladesPer);
    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    const base = new THREE.Color(hex);
    let idx = 0;
    centers.forEach(([cx, cy, cz]) => {
      for (let i = 0; i < bladesPer; i++) {
        const a = r() * Math.PI * 2;
        const d = r() * 0.08;
        const bh = hRange[0] + r() * (hRange[1] - hRange[0]);
        dm.position.set(cx + Math.cos(a) * d, cy - 0.01, cz + Math.sin(a) * d);
        dm.rotation.set(0.18 + r() * 0.36, a, (r() - 0.5) * 0.16);
        dm.scale.set(0.8 + r() * 0.5, bh, 0.8 + r() * 0.5);
        dm.updateMatrix();
        inst.setMatrixAt(idx, dm.matrix);
        col.copy(base).offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.08, (r() - 0.5) * 0.10);
        inst.setColorAt(idx, col);
        idx++;
      }
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }

  function addCrossedFoliageNodes(parent, nodes, centerY, cardGeo, mats, windClusters, r, ampBase = 0.028) {
    nodes.forEach((nd) => {
      const cluster = new THREE.Group();
      cluster.position.copy(nd.pos);
      cluster.scale.setScalar(nd.scale);
      const outDir = new THREE.Vector3(nd.pos.x, (nd.pos.y - centerY) * 0.7, nd.pos.z);
      if (outDir.lengthSq() < 1e-4) outDir.set(0, 1, 0);
      cluster.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), outDir.normalize());
      const mat = mats[Math.floor(r() * mats.length)];
      const rots = [
        [(r() - 0.5) * 0.5, (r() - 0.5) * 0.6, (r() - 0.5) * 0.8],
        [0.68 + r() * 0.38, (r() - 0.5) * 0.7, 0.4 + r() * 0.7],
        [-0.96 + r() * 0.38, 0.85 + r() * 0.55, -0.6 + r() * 1.1]
      ];
      rots.forEach(([rx, ry, rz]) => {
        const c = new THREE.Mesh(cardGeo, mat);
        c.rotation.set(rx, ry, rz);
        cluster.add(c);
      });
      parent.add(cluster);
      windClusters.push({ group: cluster, baseQuat: cluster.quaternion.clone(), amp: ampBase * (0.7 + r() * 0.6), phase: r() * Math.PI * 2 });
    });
  }

  // =========================================================================
  // 1. OAK TREE — Grand Venerable Spreading Gnarled English Oak (Quercus robur)
  // =========================================================================
  function buildOakTree() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2010);
    addMeadowPad(group, 1.76, 1.76, { hex: "#4a712f", seed: 2011 });

    const bark = getBarkMat("oak");
    const leafMat = getFoliageCardMat("oak");

    // Thick dramatically fluted buttressed gnarled main trunk
    const trunkPts = [
      new THREE.Vector3(0, GROUND_Y - 0.04, 0),
      new THREE.Vector3(0.06, GROUND_Y + 0.62, 0.04),
      new THREE.Vector3(-0.07, GROUND_Y + 1.32, -0.04),
      new THREE.Vector3(0.03, GROUND_Y + 1.98, 0.02)
    ];
    const trunk = createTaperedBranchGeo(trunkPts, 0.38, 0.24, 24, 24, { flare: 0.68, flutes: 7, fluteAmp: 0.28, gnarl: 0.08, twist: 2.2 });
    group.add(new THREE.Mesh(trunk.geo, bark));

    // 6 sweeping exposed muscular surface buttress roots diving smoothly into turf
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.32;
      const len = 0.82 + r() * 0.34;
      const rPts = [
        new THREE.Vector3(Math.cos(a) * 0.16, GROUND_Y + 0.56, Math.sin(a) * 0.16),
        new THREE.Vector3(Math.cos(a) * 0.42, GROUND_Y + 0.22, Math.sin(a) * 0.42),
        new THREE.Vector3(Math.cos(a + 0.12) * len * 0.76, GROUND_Y + 0.06, Math.sin(a + 0.12) * len * 0.76),
        new THREE.Vector3(Math.cos(a + 0.18) * len, GROUND_Y - 0.04, Math.sin(a + 0.18) * len)
      ];
      group.add(new THREE.Mesh(createTaperedBranchGeo(rPts, 0.15, 0.035, 14, 12, { gnarl: 0.08 }).geo, bark));
    }

    // 6 wide muscular spreading primary boughs & 18 secondary sub-boughs
    const canopyNodes = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.30;
      const startY = GROUND_Y + 1.68 + (i % 2) * 0.24;
      const reach = 1.65 + r() * 0.48;
      const topY = GROUND_Y + 2.85 + r() * 0.65;
      const p0 = new THREE.Vector3(Math.cos(a) * 0.10, startY, Math.sin(a) * 0.10);
      const p1 = new THREE.Vector3(Math.cos(a + 0.12) * reach * 0.46, startY + 0.52, Math.sin(a + 0.12) * reach * 0.46);
      const p2 = new THREE.Vector3(Math.cos(a - 0.08) * reach * 0.80, topY - 0.18, Math.sin(a - 0.08) * reach * 0.80);
      const p3 = new THREE.Vector3(Math.cos(a) * reach, topY, Math.sin(a) * reach);
      const bough = createTaperedBranchGeo([p0, p1, p2, p3], 0.16, 0.052, 16, 14, { gnarl: 0.09 });
      group.add(new THREE.Mesh(bough.geo, bark));
      canopyNodes.push({ pos: p3.clone(), scale: 1.18 + r() * 0.28 });

      for (let s = 0; s < 3; s++) {
        const origin = bough.curve.getPoint(0.42 + s * 0.22);
        const sa = a + (s - 1) * 0.72 + (r() - 0.5) * 0.25;
        const sl = 0.78 + r() * 0.36;
        const sEnd = origin.clone().add(new THREE.Vector3(Math.cos(sa) * sl, 0.36 + r() * 0.48, Math.sin(sa) * sl));
        const sMid = origin.clone().lerp(sEnd, 0.5).add(new THREE.Vector3(0, 0.18, 0));
        group.add(new THREE.Mesh(createTaperedBranchGeo([origin, sMid, sEnd], 0.068, 0.022, 10, 8, { gnarl: 0.07 }).geo, bark));
        canopyNodes.push({ pos: sEnd, scale: 1.0 + r() * 0.32 });
      }
    }
    // Central ascending leader bough
    const leadTop = new THREE.Vector3(0.05, GROUND_Y + 3.92, -0.04);
    group.add(new THREE.Mesh(createTaperedBranchGeo([trunkPts[3], new THREE.Vector3(-0.08, GROUND_Y + 2.95, 0.06), leadTop], 0.16, 0.042, 12, 12).geo, bark));
    canopyNodes.push({ pos: leadTop, scale: 1.25 });

    // Voluminous layered dome crown filler clusters
    for (let i = 0; i < 48; i++) {
      const th = r() * Math.PI * 2;
      const ph = 0.18 + r() * 1.18;
      const radX = 2.18 * (0.42 + r() * 0.58);
      const radY = 1.48 * (0.45 + r() * 0.55);
      const pos = new THREE.Vector3(
        Math.sin(ph) * Math.cos(th) * radX,
        GROUND_Y + 3.05 + Math.cos(ph) * radY,
        Math.sin(ph) * Math.sin(th) * radX
      );
      if (pos.y > GROUND_Y + 2.05) canopyNodes.push({ pos, scale: 1.02 + r() * 0.44 });
    }
    addCrossedFoliageNodes(group, canopyNodes, GROUND_Y + 2.95, createCurvedCardGeo(1.08, 1.04, 0.22, 4), [leafMat], windClusters, r, 0.022);

    // Subtle mossy stones & meadow grass tufts nestled between roots
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#7f7e77", 2012), roughness: 0.92 });
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.4;
      const st = new THREE.Mesh(HP.createDisplacedRock(0.14 + r() * 0.06, 3, 2015 + i, 0.07, 0.12), stoneMat);
      st.scale.set(1.2, 0.65, 1.0);
      st.position.set(Math.cos(a) * 0.72, GROUND_Y + 0.04, Math.sin(a) * 0.72);
      group.add(st);
    }
    const tufts = [];
    for (let i = 0; i < 16; i++) {
      const a = r() * Math.PI * 2, d = 0.58 + r() * 0.78;
      tufts.push([Math.cos(a) * d, GROUND_Y, Math.sin(a) * d]);
    }
    addGrassTufts(group, tufts, 16, [0.16, 0.30], 2019, 0x45792c);

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. PINE TREE — Towering Conical-Tiered Sculpted 3D Highland Conifer
  // =========================================================================
  function createPineBoughFrondGeo(length, width, droop = 0.18) {
    // Rich serrated layered V-folded sculpted 3D conifer needle fan bough (raw for poly balance)
    const segL = 10;
    const positions = [];
    const indices = [];
    for (let i = 0; i <= segL; i++) {
      const t = i / segL;
      const z = t * length;
      const ySpine = -Math.pow(t, 1.85) * droop + Math.sin(t * Math.PI) * droop * 0.32;
      const saw = i % 2 === 1 ? 1.18 : 0.76;
      const halfW = width * 0.5 * Math.sin(Math.pow(t, 0.62) * Math.PI) * saw * (1.0 - t * 0.15);
      const liftEdge = halfW * 0.24;
      const thickMid = (1 - t) * 0.036 + 0.008;
      // 5 verts across cross section: left tip, mid-left, raised center ridge, mid-right, right tip
      positions.push(
        -halfW, ySpine + liftEdge * 0.35 - 0.02, z - halfW * 0.28,
        -halfW * 0.45, ySpine + liftEdge * 0.85, z,
        0, ySpine + thickMid, z + 0.02,
        halfW * 0.45, ySpine + liftEdge * 0.85, z,
        halfW, ySpine + liftEdge * 0.35 - 0.02, z - halfW * 0.28
      );
    }
    for (let i = 0; i < segL; i++) {
      const r0 = i * 5, r1 = (i + 1) * 5;
      for (let j = 0; j < 4; j++) {
        indices.push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    setGeoIndices(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildPineTree() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2020);
    addMeadowPad(group, 1.54, 1.54, { hex: "#4a5f32", seed: 2021 });

    const bark = getBarkMat("pine");
    const treeH = 4.65;
    const trunkPts = [
      new THREE.Vector3(0, GROUND_Y - 0.04, 0),
      new THREE.Vector3(0.03, GROUND_Y + 1.5, -0.02),
      new THREE.Vector3(-0.02, GROUND_Y + 3.1, 0.02),
      new THREE.Vector3(0, GROUND_Y + treeH, 0)
    ];
    group.add(new THREE.Mesh(createTaperedBranchGeo(trunkPts, 0.21, 0.022, 26, 20, { flare: 0.44, flutes: 5, gnarl: 0.03, uvV: 6.0 }).geo, bark));

    // A couple authentic lower dry snapped twig stubs
    for (let s = 0; s < 4; s++) {
      const a = s * 1.65 + 0.4;
      const sy = GROUND_Y + 0.56 + s * 0.14;
      const stPts = [
        new THREE.Vector3(Math.cos(a) * 0.12, sy, Math.sin(a) * 0.12),
        new THREE.Vector3(Math.cos(a) * 0.42, sy - 0.06, Math.sin(a) * 0.42)
      ];
      group.add(new THREE.Mesh(createTaperedBranchGeo(stPts, 0.028, 0.008, 6, 8).geo, bark));
    }

    // 8 lush staggered radiating whorls of sculpted 3D needle bough frond fans (upper + lower fanlet layers per bough)
    const frondUnit = createPineBoughFrondGeo(1.0, 0.54, 0.19);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: THREE.DoubleSide });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x6f4729, roughness: 0.84 });
    const coneGeo = raw(() => new THREE.SphereGeometry(0.036, 9, 7));
    const whorls = 8;
    const coneMatrices = [];
    const dm = new THREE.Object3D();
    const col = new THREE.Color();

    for (let w = 0; w < whorls; w++) {
      const frac = w / (whorls - 1); // 0 bottom -> 1 top
      const wy = GROUND_Y + 1.05 + frac * 3.18;
      const boughs = Math.max(5, Math.round(THREE.MathUtils.lerp(11, 5, frac)));
      const bLen = THREE.MathUtils.lerp(1.52, 0.34, Math.pow(frac, 0.88));
      const bWid = THREE.MathUtils.lerp(1.22, 0.38, Math.pow(frac, 0.85));
      const whorlGrp = new THREE.Group();
      whorlGrp.position.set(0, wy, 0);
      group.add(whorlGrp);

      // Each bough has 1 central fan + 2 flanking angled fanning sub-sprays + 1 upper crown tuft = 4 sculpted fans
      const count = boughs * 4;
      const inst = new THREE.InstancedMesh(frondUnit, pineMat, count);
      let idx = 0;
      for (let b = 0; b < boughs; b++) {
        const a = (b / boughs) * Math.PI * 2 + w * 0.52 + (r() - 0.5) * 0.22;
        const lenJ = bLen * (0.88 + r() * 0.22);
        const pitchBase = THREE.MathUtils.lerp(0.28, -0.32, frac) + (r() - 0.5) * 0.12;
        const subSpecs = [
          { dyaw: 0, dpitch: 0, dr: 0.04, dy: 0, ls: 1.0, ws: 1.0, light: 0.0 },
          { dyaw: 0.34, dpitch: 0.06, dr: 0.16, dy: -0.04, ls: 0.78, ws: 0.78, light: -0.025 },
          { dyaw: -0.34, dpitch: 0.06, dr: 0.16, dy: -0.04, ls: 0.78, ws: 0.78, light: -0.025 },
          { dyaw: (r() - 0.5) * 0.2, dpitch: -0.18, dr: 0.10, dy: 0.07, ls: 0.68, ws: 0.82, light: 0.038 }
        ];
        subSpecs.forEach((sp) => {
          const ang = a + sp.dyaw;
          dm.position.set(Math.sin(ang) * sp.dr, sp.dy, Math.cos(ang) * sp.dr);
          dm.rotation.order = "YXZ";
          dm.rotation.y = ang;
          dm.rotation.x = pitchBase + sp.dpitch;
          dm.rotation.z = (r() - 0.5) * 0.16;
          dm.scale.set(bWid * sp.ws, 1.0 + (1 - frac) * 0.35, lenJ * sp.ls);
          dm.updateMatrix();
          inst.setMatrixAt(idx, dm.matrix);
          col.setHSL(0.39 + (r() - 0.5) * 0.035, 0.46 + frac * 0.06, 0.17 + frac * 0.09 + sp.light);
          inst.setColorAt(idx, col);
          idx++;
        });

        // Hang delicate woody pinecone accents near outer mid-boughs
        if (w >= 1 && w <= 5 && b % 2 === 0) {
          const cr = lenJ * 0.72;
          dm.position.set(Math.sin(a) * cr, wy - Math.sin(pitchBase) * cr - 0.14, Math.cos(a) * cr);
          dm.rotation.set(0.18, a, 0.08);
          dm.scale.set(0.85, 1.68, 0.85);
          dm.updateMatrix();
          coneMatrices.push(dm.matrix.clone());
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      whorlGrp.add(inst);
      windClusters.push({ group: whorlGrp, baseQuat: whorlGrp.quaternion.clone(), amp: 0.008 + frac * 0.022, phase: w * 0.65 });
    }

    // Crisp feathery upright conifer leader tip tuft
    const tipGrp = new THREE.Group();
    tipGrp.position.set(0, GROUND_Y + 4.30, 0);
    const tipInst = new THREE.InstancedMesh(frondUnit, pineMat, 10);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const tier = i < 5 ? 0 : 1;
      dm.position.set(0, tier * 0.16, 0);
      dm.rotation.order = "YXZ";
      dm.rotation.y = a + tier * 0.31;
      dm.rotation.x = tier === 0 ? -0.95 : -1.24;
      dm.scale.set(0.28 - tier * 0.08, 1.0, 0.42 - tier * 0.12);
      dm.updateMatrix();
      tipInst.setMatrixAt(i, dm.matrix);
      col.setHSL(0.38, 0.52, 0.27 + tier * 0.04);
      tipInst.setColorAt(i, col);
    }
    tipInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceColor.needsUpdate = true;
    tipGrp.add(tipInst);
    group.add(tipGrp);

    if (coneMatrices.length > 0) {
      const cInst = new THREE.InstancedMesh(coneGeo, coneMat, coneMatrices.length);
      coneMatrices.forEach((m, i) => cInst.setMatrixAt(i, m));
      cInst.instanceMatrix.needsUpdate = true;
      group.add(cInst);
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. BIRCH TREE — Twin-Stemmed Papery White Silver Birch (Betula pendula)
  // =========================================================================
  function buildBirchTree() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2030);
    addMeadowPad(group, 1.54, 1.54, { hex: "#5a8037", seed: 2031 });

    const bark = getBarkMat("birch");
    const baseBark = new THREE.MeshStandardMaterial({ color: 0x2c2824, roughness: 0.96 });
    const twigMat = new THREE.MeshStandardMaterial({ color: 0x4f3a2c, roughness: 0.82 });
    const leafMat = getFoliageCardMat("birch");
    const canopyNodes = [];

    const stems = [
      {
        pts: [
          new THREE.Vector3(-0.14, GROUND_Y - 0.04, 0.05),
          new THREE.Vector3(-0.28, GROUND_Y + 1.15, 0.10),
          new THREE.Vector3(-0.20, GROUND_Y + 2.45, 0.02),
          new THREE.Vector3(-0.34, GROUND_Y + 3.68, -0.08),
          new THREE.Vector3(-0.24, GROUND_Y + 4.48, -0.02)
        ],
        r0: 0.145, r1: 0.024
      },
      {
        pts: [
          new THREE.Vector3(0.16, GROUND_Y - 0.04, -0.06),
          new THREE.Vector3(0.32, GROUND_Y + 0.98, -0.10),
          new THREE.Vector3(0.42, GROUND_Y + 2.15, -0.04),
          new THREE.Vector3(0.34, GROUND_Y + 3.24, 0.08),
          new THREE.Vector3(0.44, GROUND_Y + 3.96, 0.12)
        ],
        r0: 0.122, r1: 0.020
      }
    ];

    stems.forEach((st, si) => {
      const built = createTaperedBranchGeo(st.pts, st.r0, st.r1, 26, 18, { flare: 0.42, flutes: 5, gnarl: 0.04, uvV: 5.5 });
      group.add(new THREE.Mesh(built.geo, bark));
      // Dark furrowed basal crotch collar sleeve
      const basePts = [st.pts[0], st.pts[0].clone().lerp(st.pts[1], 0.34)];
      group.add(new THREE.Mesh(createTaperedBranchGeo(basePts, st.r0 * 1.07, st.r0 * 0.90, 8, 14, { flare: 0.46, flutes: 6, fluteAmp: 0.25 }).geo, baseBark));

      const branchCount = si === 0 ? 11 : 9;
      for (let b = 0; b < branchCount; b++) {
        const t = 0.38 + (b / (branchCount - 1)) * 0.56;
        const origin = built.curve.getPoint(t);
        const sideBias = si === 0 ? Math.PI : 0;
        const a = sideBias + (b * 2.15) + (r() - 0.5) * 0.45;
        const reach = THREE.MathUtils.lerp(1.12, 0.42, (t - 0.38) / 0.56);
        const mid = origin.clone().add(new THREE.Vector3(Math.cos(a) * reach * 0.55, 0.42, Math.sin(a) * reach * 0.55));
        const tip = origin.clone().add(new THREE.Vector3(Math.cos(a) * reach, 0.18 - r() * 0.22, Math.sin(a) * reach));
        group.add(new THREE.Mesh(createTaperedBranchGeo([origin, mid, tip], st.r0 * (1 - t) * 0.52, 0.009, 10, 8).geo, twigMat));
        canopyNodes.push({ pos: mid.clone().lerp(tip, 0.45), scale: 0.85 + r() * 0.25 });
        canopyNodes.push({ pos: tip, scale: 0.78 + r() * 0.28 });
      }
      canopyNodes.push({ pos: st.pts[st.pts.length - 1].clone(), scale: 0.88 });
    });

    // Extra airy glowing sunlit birch foliage clusters
    for (let i = 0; i < 24; i++) {
      const th = r() * Math.PI * 2;
      const h = GROUND_Y + 2.25 + r() * 2.15;
      const maxR = THREE.MathUtils.lerp(1.42, 0.52, (h - GROUND_Y - 2.25) / 2.15);
      const rad = maxR * (0.3 + r() * 0.68);
      canopyNodes.push({ pos: new THREE.Vector3(Math.cos(th) * rad, h, Math.sin(th) * rad), scale: 0.78 + r() * 0.34 });
    }
    addCrossedFoliageNodes(group, canopyNodes, GROUND_Y + 3.1, createCurvedCardGeo(0.92, 0.96, 0.18, 3), [leafMat], windClusters, r, 0.036);

    addMiniFern(group, -0.52, GROUND_Y, 0.36, 0.92, 6, 2034);
    addMiniFern(group, 0.56, GROUND_Y, -0.28, 0.82, 5, 2035);

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. WILLOW TREE — Poetic Sweeping Weeping Willow (Salix babylonica)
  // =========================================================================
  function buildWillowTree() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2040);
    addMeadowPad(group, 1.85, 1.85, { hex: "#4d7835", seed: 2041 });

    // Subtle gleaming waterside pool rim tucked beside willow root edge
    const pool = new THREE.Mesh(
      raw(() => new THREE.CircleGeometry(0.92, 32)),
      new THREE.MeshPhysicalMaterial({ map: H.makeWaterTexture("#2b6f7b", { seed: 2042 }), roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.86 })
    );
    pool.rotation.x = -Math.PI * 0.5;
    pool.scale.set(1.18, 0.68, 1);
    pool.position.set(0.72, GROUND_Y + 0.015, 0.82);
    group.add(pool);

    const bark = getBarkMat("willow");
    const drapeMat = getFoliageCardMat("willow");
    const crownMat = getFoliageCardMat("birch");

    // Thick fissured gently leaning mossy trunk + wide root flare
    const trunkPts = [
      new THREE.Vector3(-0.18, GROUND_Y - 0.04, -0.10),
      new THREE.Vector3(-0.08, GROUND_Y + 0.72, -0.02),
      new THREE.Vector3(0.08, GROUND_Y + 1.48, 0.08),
      new THREE.Vector3(0.14, GROUND_Y + 2.15, 0.10)
    ];
    group.add(new THREE.Mesh(createTaperedBranchGeo(trunkPts, 0.40, 0.25, 22, 22, { flare: 0.62, flutes: 7, gnarl: 0.09, twist: 1.8 }).geo, bark));

    const crownNodes = [];
    const drapeAnchors = [];
    // 6 wide high arching umbrella primary boughs
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      const reach = 1.95 + r() * 0.36;
      const p0 = trunkPts[3].clone().add(new THREE.Vector3(0, -0.18, 0));
      const p1 = p0.clone().add(new THREE.Vector3(Math.cos(a) * reach * 0.36, 0.88, Math.sin(a) * reach * 0.36));
      const p2 = p0.clone().add(new THREE.Vector3(Math.cos(a) * reach * 0.76, 1.12, Math.sin(a) * reach * 0.76));
      const p3 = p0.clone().add(new THREE.Vector3(Math.cos(a) * reach, 0.64, Math.sin(a) * reach));
      const bough = createTaperedBranchGeo([p0, p1, p2, p3], 0.16, 0.046, 16, 12, { gnarl: 0.08 });
      group.add(new THREE.Mesh(bough.geo, bark));
      crownNodes.push({ pos: p2.clone().add(new THREE.Vector3(0, 0.24, 0)), scale: 1.25 });
      for (let k = 0; k < 5; k++) {
        const pt = bough.curve.getPoint(0.45 + (k / 4) * 0.54);
        drapeAnchors.push({ pos: pt, ang: a + (k - 2) * 0.26, len: Math.min(pt.y - GROUND_Y - 0.12, 2.05 + r() * 0.65) });
      }
    }

    // Umbrella inner crown canopy cap
    for (let i = 0; i < 26; i++) {
      const th = r() * Math.PI * 2;
      const ph = 0.15 + r() * 0.92;
      const radX = 1.92 * (0.35 + r() * 0.62);
      const radY = 0.98 * (0.45 + r() * 0.55);
      const p = new THREE.Vector3(0.1 + Math.sin(ph) * Math.cos(th) * radX, GROUND_Y + 3.25 + Math.cos(ph) * radY, 0.08 + Math.sin(ph) * Math.sin(th) * radX);
      crownNodes.push({ pos: p, scale: 1.05 + r() * 0.38 });
    }
    addCrossedFoliageNodes(group, crownNodes, GROUND_Y + 3.1, createCurvedCardGeo(1.12, 0.95, 0.24, 3), [crownMat], windClusters, r, 0.020);

    // Extra outer umbrella perimeter drape anchors (total ~48 weeping curtain frond ribbons!)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (r() - 0.5) * 0.14;
      const rad = 1.55 + r() * 0.62;
      const ay = GROUND_Y + 2.55 + r() * 0.85;
      drapeAnchors.push({
        pos: new THREE.Vector3(0.1 + Math.cos(a) * rad, ay, 0.08 + Math.sin(a) * rad),
        ang: a,
        len: Math.min(ay - GROUND_Y - 0.10, 2.25 + r() * 0.58)
      });
    }

    // Gently arcing hanging multi-segment curtain ribbon geometry (origin at top anchor y=0)
    const ribGeo = raw(() => new THREE.PlaneGeometry(0.68, 1.0, 3, 7));
    ribGeo.translate(0, -0.5, 0);
    const rp = ribGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), y = rp.getY(i);
      const t = -y; // 0 top -> 1 bottom tip
      const bow = Math.sin(t * Math.PI * 0.85) * 0.18;
      const cup = -Math.abs(x) * 0.22;
      rp.setZ(i, bow + cup);
    }
    ribGeo.computeVertexNormals();

    drapeAnchors.forEach((da) => {
      const piv = new THREE.Group();
      piv.position.copy(da.pos);
      piv.rotation.y = -da.ang + Math.PI * 0.5;
      for (const rotY of [-0.42, 0.42]) {
        const m = new THREE.Mesh(ribGeo, drapeMat);
        m.rotation.y = rotY;
        m.scale.set(0.85 + r() * 0.35, da.len, 1.0);
        piv.add(m);
      }
      group.add(piv);
      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.044 + r() * 0.025, phase: da.ang * 1.4 + r() * 0.8 });
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 5. MAPLE TREE — Radiant Autumn Sugar/Red Maple (Acer rubrum)
  // =========================================================================
  function buildMapleTree() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2050);
    addMeadowPad(group, 1.68, 1.68, { hex: "#5a6932", seed: 2051 });

    const bark = getBarkMat("maple");
    const matRed = getFoliageCardMat("maple_red");
    const matGold = getFoliageCardMat("maple_gold");

    const trunkPts = [
      new THREE.Vector3(0, GROUND_Y - 0.04, 0),
      new THREE.Vector3(-0.04, GROUND_Y + 0.82, 0.03),
      new THREE.Vector3(0.04, GROUND_Y + 1.56, -0.02),
      new THREE.Vector3(0, GROUND_Y + 2.15, 0)
    ];
    group.add(new THREE.Mesh(createTaperedBranchGeo(trunkPts, 0.29, 0.18, 22, 20, { flare: 0.50, flutes: 6, gnarl: 0.04 }).geo, bark));

    const canopyNodes = [];
    // Balanced ascending vase-like primary & secondary maple boughs
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.22;
      const reach = 1.42 + r() * 0.36;
      const topY = GROUND_Y + 3.42 + r() * 0.55;
      const p0 = new THREE.Vector3(Math.cos(a) * 0.08, GROUND_Y + 1.72 + (i % 2) * 0.22, Math.sin(a) * 0.08);
      const p1 = new THREE.Vector3(Math.cos(a) * reach * 0.44, GROUND_Y + 2.55, Math.sin(a) * reach * 0.44);
      const p2 = new THREE.Vector3(Math.cos(a) * reach, topY, Math.sin(a) * reach);
      const bough = createTaperedBranchGeo([p0, p1, p2], 0.125, 0.036, 14, 12);
      group.add(new THREE.Mesh(bough.geo, bark));
      canopyNodes.push({ pos: p2, scale: 1.12 + r() * 0.28 });

      for (let s = 0; s < 2; s++) {
        const org = bough.curve.getPoint(0.50 + s * 0.26);
        const sa = a + (s === 0 ? -0.62 : 0.62);
        const sEnd = org.clone().add(new THREE.Vector3(Math.cos(sa) * 0.68, 0.52 + r() * 0.32, Math.sin(sa) * 0.68));
        group.add(new THREE.Mesh(createTaperedBranchGeo([org, org.clone().lerp(sEnd, 0.5).add(new THREE.Vector3(0, 0.15, 0)), sEnd], 0.056, 0.018, 9, 8).geo, bark));
        canopyNodes.push({ pos: sEnd, scale: 0.98 + r() * 0.28 });
      }
    }

    for (let i = 0; i < 46; i++) {
      const th = r() * Math.PI * 2;
      const ph = 0.14 + r() * 1.16;
      const rx = 1.88 * (0.38 + r() * 0.60);
      const ry = 1.48 * (0.42 + r() * 0.56);
      const p = new THREE.Vector3(Math.sin(ph) * Math.cos(th) * rx, GROUND_Y + 3.24 + Math.cos(ph) * ry, Math.sin(ph) * Math.sin(th) * rx);
      if (p.y > GROUND_Y + 2.08) canopyNodes.push({ pos: p, scale: 0.96 + r() * 0.38 });
    }
    addCrossedFoliageNodes(group, canopyNodes, GROUND_Y + 3.15, createCurvedCardGeo(1.06, 1.04, 0.20, 4), [matRed, matGold], windClusters, r, 0.028);

    // Matching sprinkling of curved fallen fiery maple leaves around mossy root flare
    const fGeo = createCurledAutumnLeafGeo(0.14, 0.14, true);
    const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide });
    const fCols = [0xb9221a, 0xd83b1c, 0xeb701e, 0xf3a826, 0x9c1b16];
    const fInst = new THREE.InstancedMesh(fGeo, fMat, 82);
    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 82; i++) {
      const a = r() * Math.PI * 2;
      const rad = 0.28 + Math.sqrt(r()) * 1.12;
      dm.position.set(Math.cos(a) * rad, GROUND_Y + 0.014 + r() * 0.014, Math.sin(a) * rad);
      dm.rotation.set((r() - 0.5) * 0.32, r() * Math.PI * 2, (r() - 0.5) * 0.32);
      dm.scale.setScalar(0.68 + r() * 0.56);
      dm.updateMatrix();
      fInst.setMatrixAt(i, dm.matrix);
      col.setHex(fCols[Math.floor(r() * fCols.length)]);
      fInst.setColorAt(i, col);
    }
    fInst.instanceMatrix.needsUpdate = true;
    fInst.instanceColor.needsUpdate = true;
    group.add(fInst);

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. CYPRESS TREE — Sculptural Flamed-Columnar Tuscan Mediterranean Cypress
  // =========================================================================
  function createCypressPlumeGeo() {
    // Tapered fluted upturned sculpted scale-foliage tuft (raw)
    const geo = raw(() => new THREE.ConeGeometry(0.18, 0.62, 10, 6));
    geo.translate(0, 0.28, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const t = THREE.MathUtils.clamp((y + 0.03) / 0.62, 0, 1);
      const ang = Math.atan2(z, x);
      const swell = Math.sin(Math.pow(t, 0.62) * Math.PI);
      const flute = 1.0 + Math.cos(ang * 5) * 0.24;
      const curveIn = -Math.pow(t, 1.8) * 0.14;
      const rr = Math.hypot(x, z) * (0.45 + 0.92 * swell) * flute;
      pos.setXYZ(i, Math.cos(ang) * rr * 0.95, y, Math.sin(ang) * rr * 0.85 + curveIn);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildCypressTree() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2060);
    addMeadowPad(group, 1.15, 1.15, { hex: "#6b763d", seed: 2061 });

    const bark = getBarkMat("cypress");
    // Warm fibrous reddish-brown basal stub trunk
    group.add(new THREE.Mesh(
      createTaperedBranchGeo([new THREE.Vector3(0, GROUND_Y - 0.04, 0), new THREE.Vector3(0, GROUND_Y + 0.85, 0)], 0.155, 0.095, 10, 16, { flare: 0.36, flutes: 5 }).geo,
      bark
    ));

    // Inner deep shaded conifer flame core
    const corePts = [
      [0.08, 0.0], [0.34, 0.35], [0.40, 0.95], [0.36, 1.75],
      [0.27, 2.55], [0.16, 3.25], [0.06, 3.78], [0.002, 4.08]
    ].map(([pr, py]) => new THREE.Vector2(pr, py));
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x163223, roughness: 0.90 });
    const core = new THREE.Mesh(raw(() => new THREE.LatheGeometry(corePts, 24)), coreMat);
    core.position.y = GROUND_Y + 0.48;
    group.add(core);

    // Richly undulating layered ascending bouquet of ~118 overlapping sculpted upright plumes across 4 sway bands
    const plumeGeo = createCypressPlumeGeo();
    const pMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.80 });
    const bands = 4;
    const dm = new THREE.Object3D();
    const col = new THREE.Color();

    for (let b = 0; b < bands; b++) {
      const t0 = b / bands;
      const t1 = (b + 1) / bands;
      const baseY = GROUND_Y + 0.48 + t0 * 3.55;
      const bGrp = new THREE.Group();
      bGrp.position.set(0, baseY, 0);
      group.add(bGrp);

      const nPlumes = b === 0 ? 34 : (b === 1 ? 34 : (b === 2 ? 28 : 22));
      const inst = new THREE.InstancedMesh(plumeGeo, pMat, nPlumes);
      for (let i = 0; i < nPlumes; i++) {
        const f = i / nPlumes;
        const t = THREE.MathUtils.lerp(t0, t1, f);
        const a = (b * 37 + i) * 2.39996 + (r() - 0.5) * 0.22; // golden angle spiral packing
        const envelope = Math.sin(Math.pow(t, 0.64) * Math.PI) * (1.08 - t * 0.26);
        const rad = Math.max(0.015, envelope * 0.39 * (0.86 + r() * 0.24));
        const ly = (t - t0) * 3.55;
        dm.position.set(Math.sin(a) * rad, ly, Math.cos(a) * rad);
        dm.rotation.order = "YXZ";
        dm.rotation.y = a;
        dm.rotation.x = THREE.MathUtils.lerp(0.32, 0.08, t) + (r() - 0.5) * 0.12;
        dm.rotation.z = (r() - 0.5) * 0.14;
        const scW = THREE.MathUtils.lerp(1.12, 0.36, t) * (0.86 + r() * 0.26);
        const scH = THREE.MathUtils.lerp(1.22, 0.58, t) * (0.86 + r() * 0.26);
        dm.scale.set(scW, scH, scW);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
        col.setHSL(0.41 + (r() - 0.5) * 0.04, 0.40 + r() * 0.12, 0.15 + t * 0.08 + r() * 0.06);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      bGrp.add(inst);
      windClusters.push({ group: bGrp, baseQuat: bGrp.quaternion.clone(), amp: 0.006 + b * 0.008, phase: b * 0.55 });
    }

    // Crisp warm terracotta-limestone pebbles around base
    const pebMat = new THREE.MeshStandardMaterial({ color: 0xc8b594, roughness: 0.90 });
    for (let i = 0; i < 8; i++) {
      const a = i * 0.82 + 0.2, d = 0.42 + r() * 0.42;
      const p = new THREE.Mesh(HP.createDisplacedRock(0.06 + r() * 0.05, 2, 2065 + i, 0.06, 0.10), pebMat);
      p.scale.set(1.25, 0.58, 0.95);
      p.position.set(Math.cos(a) * d, GROUND_Y + 0.022, Math.sin(a) * d);
      group.add(p);
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 7. LARGE ROCK — Stratified Weathered Farm-Pasture Granite Monolith Boulder
  // =========================================================================
  function buildLargeRock() {
    const group = new THREE.Group();
    const r = H.mulberry32(2100);
    addMeadowPad(group, 1.54, 1.44, { hex: "#547735", seed: 2100, segs: 70 });

    const rockMat = new THREE.MeshStandardMaterial({
      map: makeGraniteTex("#9a9890", 2109),
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04
    });
    const baseC = new THREE.Color(0xb2aea4);
    const darkC = new THREE.Color(0x5b5b58);
    const lichenC = new THREE.Color(0x9ea86a);

    // Hero stratified monolith boulder (exact requested seed 2101 as 3rd arg!)
    const heroGeo = HP.createDisplacedRock(0.88, 4, 2101, 0.11, 0.17);
    tintRockWithLichen(heroGeo, baseC, darkC, lichenC, 11);
    const hero = new THREE.Mesh(heroGeo, rockMat);
    hero.scale.set(1.18, 0.96, 0.98);
    hero.position.set(-0.08, GROUND_Y + 0.74, -0.02);
    hero.rotation.set(0.08, 0.42, -0.10);
    group.add(hero);

    // 2 nestled wedged secondary shoulder outcrops + 2 low apron anchor wedges
    const companions = [
      { rad: 0.52, det: 4, seed: 2102, st: 0.10, rg: 0.16, sc: [1.15, 0.82, 0.96], p: [0.68, 0.32, 0.24], rot: [-0.12, 1.15, 0.14] },
      { rad: 0.44, det: 4, seed: 2103, st: 0.09, rg: 0.15, sc: [1.08, 0.78, 1.14], p: [-0.66, 0.26, 0.36], rot: [0.14, -0.78, 0.08] },
      { rad: 0.30, det: 3, seed: 2104, st: 0.08, rg: 0.14, sc: [1.30, 0.58, 0.92], p: [0.18, 0.15, 0.68], rot: [0.06, 0.52, -0.08] },
      { rad: 0.34, det: 3, seed: 2105, st: 0.09, rg: 0.15, sc: [1.22, 0.66, 0.96], p: [0.46, 0.18, -0.58], rot: [-0.08, 2.2, 0.10] }
    ];
    companions.forEach((c, idx) => {
      const g = HP.createDisplacedRock(c.rad, c.det, c.seed, c.st, c.rg);
      tintRockWithLichen(g, baseC, darkC, lichenC, 21 + idx * 7);
      const m = new THREE.Mesh(g, rockMat);
      m.scale.set(...c.sc);
      m.position.set(c.p[0], GROUND_Y + c.p[1], c.p[2]);
      m.rotation.set(...c.rot);
      group.add(m);
    });

    // Scattered loose angular talus chip pebbles around monolith base
    const chipGeo = HP.createDisplacedRock(0.085, 2, 2112, 0.07, 0.18);
    const chipMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#87857e", 2113), roughness: 0.90 });
    const chipInst = new THREE.InstancedMesh(chipGeo, chipMat, 26);
    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2;
      const dist = 0.78 + r() * 0.46;
      const sc = 0.42 + r() * 0.95;
      dm.position.set(Math.cos(a) * dist, GROUND_Y + 0.025 * sc, Math.sin(a) * dist);
      dm.rotation.set(r() * 3, r() * 3, r() * 3);
      dm.scale.set(sc * 1.25, sc * 0.52, sc * 0.92);
      dm.updateMatrix();
      chipInst.setMatrixAt(i, dm.matrix);
      const v = 0.78 + r() * 0.28;
      col.setRGB(v, v * 0.99, v * 0.95);
      chipInst.setColorAt(i, col);
    }
    chipInst.instanceMatrix.needsUpdate = true;
    chipInst.instanceColor.needsUpdate = true;
    group.add(chipInst);

    const tufts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.15;
      tufts.push([Math.cos(a) * (0.86 + r() * 0.24), GROUND_Y, Math.sin(a) * (0.76 + r() * 0.24)]);
    }
    addGrassTufts(group, tufts, 18, [0.16, 0.34], 2115, 0x4c7e31);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 8. SMALL ROCK — Scatter Cluster of 9 River Cobbles & Slate Fieldstones
  // =========================================================================
  function buildSmallRock() {
    const group = new THREE.Group();
    const r = H.mulberry32(2200);
    addMeadowPad(group, 1.25, 1.18, { soil: true, hex: "#5a4d3b", seed: 2200, segs: 70 });

    // Subtle mossy grass skirt patch tint on pad surface
    const mossDisc = new THREE.Mesh(
      raw(() => new THREE.CircleGeometry(0.92, 36)),
      makeMossMat("#4d6e35", "#6a8e43", 2219)
    );
    mossDisc.rotation.x = -Math.PI * 0.5;
    mossDisc.scale.set(1.06, 0.92, 1);
    mossDisc.position.set(0, GROUND_Y + 0.005, 0);
    group.add(mossDisc);

    // 9 varied rounded smooth river cobbles & angular chipped slate fieldstones (unique seeds 2201-2209)
    const specs = [
      { rad: 0.31, seed: 2201, st: 0.03, rg: 0.05, sc: [1.32, 0.62, 1.02], p: [-0.26, 0.12, -0.14], hex: "#8e8c86", det: 4 },
      { rad: 0.26, seed: 2202, st: 0.15, rg: 0.20, sc: [1.45, 0.42, 1.08], p: [0.32, 0.08, -0.06], hex: "#5e6873", det: 4 },
      { rad: 0.22, seed: 2203, st: 0.02, rg: 0.04, sc: [1.18, 0.74, 0.96], p: [0.06, 0.11, 0.34], hex: "#a99c87", det: 4 },
      { rad: 0.19, seed: 2204, st: 0.14, rg: 0.18, sc: [1.36, 0.38, 0.94], p: [-0.48, 0.05, 0.32], hex: "#6a6e72", det: 3 },
      { rad: 0.18, seed: 2205, st: 0.03, rg: 0.06, sc: [1.22, 0.68, 0.88], p: [0.12, 0.09, -0.52], hex: "#b4afa5", det: 3 },
      { rad: 0.16, seed: 2206, st: 0.12, rg: 0.17, sc: [1.28, 0.48, 1.12], p: [0.58, 0.06, 0.34], hex: "#767b7f", det: 3 },
      { rad: 0.14, seed: 2207, st: 0.02, rg: 0.05, sc: [1.14, 0.70, 0.95], p: [-0.66, 0.06, -0.18], hex: "#9b9384", det: 3 },
      { rad: 0.13, seed: 2208, st: 0.13, rg: 0.19, sc: [1.38, 0.44, 0.86], p: [-0.14, 0.04, 0.64], hex: "#5a626b", det: 3 },
      { rad: 0.12, seed: 2209, st: 0.02, rg: 0.04, sc: [1.15, 0.68, 1.05], p: [0.56, 0.06, -0.44], hex: "#aca496", det: 3 }
    ];
    specs.forEach((s) => {
      const geo = HP.createDisplacedRock(s.rad, s.det, s.seed, s.st, s.rg);
      const isSlate = s.st > 0.1;
      const mat = new THREE.MeshStandardMaterial({
        map: makeGraniteTex(s.hex, s.seed + 50),
        roughness: isSlate ? 0.78 : 0.66,
        metalness: isSlate ? 0.08 : 0.02
      });
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(...s.sc);
      m.position.set(s.p[0], GROUND_Y + s.p[1], s.p[2]);
      m.rotation.set((r() - 0.5) * 0.25, r() * Math.PI * 2, (r() - 0.5) * 0.22);
      group.add(m);
    });

    // Crisp scattered gravel grit chips
    const gritGeo = HP.createDisplacedRock(0.036, 2, 2225, 0.05, 0.14);
    const gritInst = new THREE.InstancedMesh(gritGeo, new THREE.MeshStandardMaterial({ color: 0x908c84, roughness: 0.86 }), 38);
    const dm = new THREE.Object3D();
    for (let i = 0; i < 38; i++) {
      const a = r() * Math.PI * 2, d = 0.15 + Math.sqrt(r()) * 0.82;
      const sc = 0.45 + r() * 0.95;
      dm.position.set(Math.cos(a) * d, GROUND_Y + 0.012 * sc, Math.sin(a) * d);
      dm.rotation.set(r() * 3, r() * 3, r() * 3);
      dm.scale.set(sc * 1.2, sc * 0.52, sc * 0.9);
      dm.updateMatrix();
      gritInst.setMatrixAt(i, dm.matrix);
    }
    gritInst.instanceMatrix.needsUpdate = true;
    group.add(gritInst);

    addGrassTufts(group, [[-0.02, GROUND_Y, 0.05], [-0.42, GROUND_Y, 0.12], [0.46, GROUND_Y, 0.14], [0.22, GROUND_Y, -0.32], [-0.28, GROUND_Y, -0.44]], 14, [0.10, 0.22], 2229, 0x528234);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 9. MOSSY ROCK — Damp Woodland Tiered Granite Cluster with Velvety Moss Caps
  // =========================================================================
  function createMossCapGeo(rx, ry, rz, seed = 2310) {
    const geo = HP.createDisplacedRock(1.0, 3, seed, 0.04, 0.09);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ny = y < 0 ? y * 0.22 : Math.pow(y, 0.78);
      pos.setXYZ(i, x * rx, ny * ry, z * rz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildMossyRock() {
    const group = new THREE.Group();
    const r = H.mulberry32(2300);
    addMeadowPad(group, 1.38, 1.32, { soil: true, hex: "#433626", seed: 2300, segs: 68 });

    const rockMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#6e706a", 2309), roughness: 0.86, metalness: 0.04 });
    const mossDeep = makeMossMat("#2d6122", "#4e8a31", 2310);
    const mossBright = makeMossMat("#4c8529", "#8ec242", 2311);

    const boulders = [
      { rad: 0.66, det: 4, seed: 2301, sc: [1.20, 0.86, 1.00], p: [-0.08, 0.42, -0.08], cap: [0.68, 0.26, 0.56, 0.44] },
      { rad: 0.44, det: 4, seed: 2302, sc: [1.18, 0.72, 0.96], p: [0.56, 0.24, 0.22], cap: [0.46, 0.18, 0.38, 0.26] },
      { rad: 0.38, det: 4, seed: 2303, sc: [1.12, 0.66, 1.10], p: [-0.54, 0.20, 0.34], cap: [0.38, 0.16, 0.36, 0.21] },
      { rad: 0.28, det: 3, seed: 2304, sc: [1.28, 0.52, 0.94], p: [0.06, 0.12, 0.56], cap: [0.30, 0.12, 0.24, 0.12] }
    ];
    boulders.forEach((b, i) => {
      const m = new THREE.Mesh(HP.createDisplacedRock(b.rad, b.det, b.seed, 0.10, 0.16), rockMat);
      m.scale.set(...b.sc);
      m.position.set(b.p[0], GROUND_Y + b.p[1], b.p[2]);
      group.add(m);
      // Draped velvety dual-tone cushion moss caps on upper north-facing ridges
      const capA = new THREE.Mesh(createMossCapGeo(b.cap[0], b.cap[1], b.cap[2], 2320 + i * 2), mossDeep);
      capA.position.set(b.p[0] - 0.04, GROUND_Y + b.p[1] + b.cap[3] * 0.88, b.p[2] - 0.06);
      capA.rotation.set(-0.14, i * 0.9, 0.08);
      group.add(capA);
      const capB = new THREE.Mesh(createMossCapGeo(b.cap[0] * 0.62, b.cap[1] * 0.78, b.cap[2] * 0.60, 2321 + i * 2), mossBright);
      capB.position.set(b.p[0] + 0.06, GROUND_Y + b.p[1] + b.cap[3] * 0.96, b.p[2] - 0.10);
      group.add(capB);
    });

    // Tiny curling mini-fern sprigs tucked in damp rock crevices
    addMiniFern(group, 0.28, GROUND_Y + 0.28, 0.36, 0.72, 5, 2331);
    addMiniFern(group, -0.38, GROUND_Y + 0.26, 0.28, 0.66, 5, 2332);
    addMiniFern(group, 0.12, GROUND_Y + 0.72, -0.22, 0.56, 5, 2333);
    addMiniFern(group, -0.68, GROUND_Y + 0.04, -0.18, 0.82, 6, 2334);
    addMiniFern(group, 0.68, GROUND_Y + 0.04, -0.28, 0.78, 6, 2335);

    // Dainty tiny cream woodland mushroom pins perched on mossy shelves
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xf4ecda, roughness: 0.78 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xe6d3ae, roughness: 0.62 });
    const pins = [
      [-0.22, 0.88, -0.16, 1.0], [-0.15, 0.90, -0.11, 0.75], [-0.27, 0.86, -0.09, 0.62],
      [0.52, 0.49, 0.16, 1.05], [0.60, 0.47, 0.20, 0.78], [0.56, 0.46, 0.28, 0.64],
      [-0.52, 0.41, 0.28, 0.95], [-0.46, 0.40, 0.36, 0.70],
      [0.08, 0.27, 0.56, 0.85], [0.14, 0.26, 0.60, 0.65], [0.02, 0.26, 0.61, 0.60]
    ];
    const pStem = raw(() => new THREE.CylinderGeometry(0.006, 0.009, 0.085, 8));
    const pCap = raw(() => new THREE.SphereGeometry(0.026, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
    pins.forEach(([px, py, pz, sc]) => {
      const tilt = (r() - 0.5) * 0.28;
      const sm = new THREE.Mesh(pStem, stemMat);
      sm.scale.setScalar(sc);
      sm.position.set(px, GROUND_Y + py + 0.038 * sc, pz);
      sm.rotation.z = tilt;
      group.add(sm);
      const cm = new THREE.Mesh(pCap, capMat);
      cm.scale.setScalar(sc);
      cm.position.set(px - Math.sin(tilt) * 0.04 * sc, GROUND_Y + py + 0.072 * sc, pz);
      cm.rotation.z = tilt;
      group.add(cm);
    });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. FALLEN LOG — Moss-Draped Hollow Gnarled Fallen Forest Oak Trunk
  // =========================================================================
  function buildFallenLog() {
    const group = new THREE.Group();
    const r = H.mulberry32(2400);
    addMeadowPad(group, 1.66, 1.12, { soil: true, hex: "#483725", seed: 2400, segs: 68 });

    const bark = getBarkMat("oak");
    const innerRot = new THREE.MeshStandardMaterial({ color: 0x261a10, roughness: 0.98, side: THREE.BackSide });
    const ringMat = new THREE.MeshStandardMaterial({ map: makeWoodRingTex(2401), roughness: 0.82 });
    const mossDeep = makeMossMat("#346624", "#5c9634", 2402);
    const mossLite = makeMossMat("#548a2c", "#90c144", 2403);

    const logPts = [
      new THREE.Vector3(-1.22, GROUND_Y + 0.28, 0.06),
      new THREE.Vector3(-0.42, GROUND_Y + 0.33, -0.08),
      new THREE.Vector3(0.45, GROUND_Y + 0.30, 0.08),
      new THREE.Vector3(1.18, GROUND_Y + 0.25, -0.03)
    ];
    // Thick-walled hollow log outer bark shell + dark rotted inner tunnel visible at left broken end
    const outer = createTaperedBranchGeo(logPts, 0.36, 0.27, 32, 26, { flare: 0.14, flutes: 6, gnarl: 0.09, twist: 1.5, uvV: 3.4 });
    outer.geo.attributes.position.needsUpdate = true;
    const outerMesh = new THREE.Mesh(outer.geo, bark);
    group.add(outerMesh);

    const inner = createTaperedBranchGeo(logPts, 0.24, 0.17, 20, 18, { gnarl: 0.06 });
    group.add(new THREE.Mesh(inner.geo, innerRot));

    // Thick wood wall rim collar framing the hollow left opening
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.064, 14, 28), ringMat);
    rim.position.copy(logPts[0]);
    rim.rotation.y = Math.PI * 0.5 - 0.18;
    group.add(rim);

    // Opposite cut end with crisp concentric annual growth-ring heartwood disc
    const endCap = new THREE.Mesh(new THREE.CircleGeometry(0.275, 30), ringMat);
    endCap.position.copy(logPts[3]).add(new THREE.Vector3(0.01, 0, 0));
    endCap.rotation.y = Math.PI * 0.5 + 0.12;
    group.add(endCap);

    // Broken jagged stub branch snags projecting organically
    const snag1 = createTaperedBranchGeo([
      new THREE.Vector3(-0.18, GROUND_Y + 0.44, -0.06),
      new THREE.Vector3(0.02, GROUND_Y + 0.74, -0.22),
      new THREE.Vector3(0.18, GROUND_Y + 0.92, -0.32)
    ], 0.115, 0.038, 12, 12, { gnarl: 0.12 });
    group.add(new THREE.Mesh(snag1.geo, bark));
    const snag2 = createTaperedBranchGeo([
      new THREE.Vector3(0.56, GROUND_Y + 0.38, 0.14),
      new THREE.Vector3(0.76, GROUND_Y + 0.56, 0.38)
    ], 0.082, 0.028, 10, 10, { gnarl: 0.11 });
    group.add(new THREE.Mesh(snag2.geo, bark));

    // Velvety draped olive moss patch domes across upper spine
    [
      { p: [-0.66, 0.58, -0.04], sc: [0.42, 0.11, 0.26], bright: false },
      { p: [-0.48, 0.62, -0.08], sc: [0.28, 0.09, 0.20], bright: true },
      { p: [0.18, 0.59, 0.04], sc: [0.38, 0.10, 0.24], bright: false },
      { p: [0.76, 0.51, 0.02], sc: [0.30, 0.09, 0.21], bright: true }
    ].forEach((mp, i) => {
      const m = new THREE.Mesh(createMossCapGeo(mp.sc[0], mp.sc[1], mp.sc[2], 2410 + i), mp.bright ? mossLite : mossDeep);
      m.position.set(mp.p[0], GROUND_Y + mp.p[1], mp.p[2]);
      group.add(m);
    });

    // 9 fanning layered warm ochre bracket shelf polypore fungi climbing sunlit front flank
    [
      [-0.44, 0.32, 0.25, 0.11], [-0.34, 0.39, 0.23, 0.095], [-0.24, 0.31, 0.27, 0.085],
      [0.26, 0.35, 0.32, 0.12], [0.38, 0.42, 0.29, 0.10], [0.46, 0.29, 0.33, 0.09],
      [0.64, 0.25, 0.28, 0.082], [-0.72, 0.26, 0.32, 0.092], [-0.62, 0.34, 0.30, 0.072]
    ].forEach(([fx, fy, fz, rad]) => {
      addBracketFungus(group, rad, fx, GROUND_Y + fy, fz, Math.PI * 0.5 + (r() - 0.5) * 0.35);
    });

    // Tiny fern tufts tucked neatly underneath curving belly + damp pebbles
    addMiniFern(group, -0.88, GROUND_Y, 0.44, 0.92, 6, 2420);
    addMiniFern(group, 0.02, GROUND_Y, 0.42, 0.85, 6, 2421);
    addMiniFern(group, 0.84, GROUND_Y, 0.40, 0.78, 5, 2422);
    addMiniFern(group, -0.24, GROUND_Y, -0.46, 0.96, 6, 2423);
    addMiniFern(group, 0.62, GROUND_Y, -0.44, 0.82, 5, 2424);

    const pMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#77756e", 2429), roughness: 0.90 });
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(HP.createDisplacedRock(0.08 + r() * 0.05, 2, 2430 + i, 0.07, 0.13), pMat);
      p.scale.set(1.3, 0.6, 0.95);
      p.position.set(-0.95 + i * 0.38, GROUND_Y + 0.03, (i % 2 === 0 ? 1 : -1) * (0.48 + r() * 0.16));
      group.add(p);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. TREE STUMP — Stout Felled Ancient Woodland Oak Stump with 512px Rings
  // =========================================================================
  function buildTreeStump() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2500);
    addMeadowPad(group, 1.42, 1.42, { hex: "#4b7230", seed: 2500, segs: 68 });

    const bark = getBarkMat("oak");
    const ringMat = new THREE.MeshStandardMaterial({ map: makeWoodRingTex(2501), roughness: 0.76 });
    const mossDeep = makeMossMat("#316522", "#5e9a34", 2502);

    const stumpH = 0.76;
    const sPts = [
      new THREE.Vector3(0, GROUND_Y - 0.04, 0),
      new THREE.Vector3(0.02, GROUND_Y + stumpH * 0.5, -0.01),
      new THREE.Vector3(0.04, GROUND_Y + stumpH, 0.01)
    ];
    const stump = createTaperedBranchGeo(sPts, 0.50, 0.44, 22, 34, { flare: 0.48, flutes: 7, fluteAmp: 0.24, gnarl: 0.06, uvV: 1.5 });
    // Slight realistic sloped lumberjack felling cut on top ring
    const sp = stump.geo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const py = sp.getY(i);
      const t = THREE.MathUtils.clamp((py - GROUND_Y) / stumpH, 0, 1);
      sp.setY(i, py + sp.getX(i) * 0.13 * t);
    }
    stump.geo.computeVertexNormals();
    group.add(new THREE.Mesh(stump.geo, bark));

    // Broad slightly tilted crisp 512x512 painted concentric annual-ring cross-section top
    const topDisc = new THREE.Mesh(new THREE.CircleGeometry(0.455, 44), ringMat);
    topDisc.rotation.x = -Math.PI * 0.5;
    topDisc.rotation.y = -Math.atan(0.13);
    topDisc.position.set(0.04, GROUND_Y + stumpH + 0.04 * 0.13 + 0.003, 0.01);
    group.add(topDisc);

    // 6 sweeping sinuous flaring buttress roots diving cleanly into mossy turf
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.28;
      const len = 0.88 + r() * 0.26;
      const rPts = [
        new THREE.Vector3(Math.cos(a) * 0.30, GROUND_Y + 0.46, Math.sin(a) * 0.30),
        new THREE.Vector3(Math.cos(a + 0.08) * 0.56, GROUND_Y + 0.22, Math.sin(a + 0.08) * 0.56),
        new THREE.Vector3(Math.cos(a - 0.08) * len * 0.82, GROUND_Y + 0.06, Math.sin(a - 0.08) * len * 0.82),
        new THREE.Vector3(Math.cos(a) * len, GROUND_Y - 0.05, Math.sin(a) * len)
      ];
      group.add(new THREE.Mesh(createTaperedBranchGeo(rPts, 0.175, 0.042, 16, 14, { gnarl: 0.08 }).geo, bark));
      // Velvety moss pillow tucked into alternating root troughs
      if (i % 2 === 0) {
        const ma = a + 0.52;
        const moss = new THREE.Mesh(createMossCapGeo(0.24, 0.11, 0.22, 2510 + i), mossDeep);
        moss.position.set(Math.cos(ma) * 0.56, GROUND_Y + 0.06, Math.sin(ma) * 0.56);
        group.add(moss);
      }
    }

    // Tiny sprouting fresh lime-green leafy sucker twig rising optimistically off right flank
    const twigPiv = new THREE.Group();
    twigPiv.position.set(0.42, GROUND_Y + 0.32, 0.16);
    const tCurvePts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.22, 0.26, 0.08),
      new THREE.Vector3(0.32, 0.58, 0.04),
      new THREE.Vector3(0.38, 0.84, 0.10)
    ];
    const tBuilt = createTaperedBranchGeo(tCurvePts, 0.022, 0.006, 12, 8);
    twigPiv.add(new THREE.Mesh(tBuilt.geo, new THREE.MeshStandardMaterial({ color: 0x5c6832, roughness: 0.80 })));
    const sLeafGeo = createCuppedLeafGeo(0.145, 0.092, 0.020, 0.032);
    const sLeafMat = new THREE.MeshStandardMaterial({ color: 0x76b83b, roughness: 0.58, side: THREE.DoubleSide });
    for (let l = 0; l < 9; l++) {
      const f = 0.28 + (l / 8) * 0.72;
      const p = tBuilt.curve.getPoint(f);
      const lm = new THREE.Mesh(sLeafGeo, sLeafMat);
      lm.position.copy(p);
      lm.rotation.order = "YXZ";
      lm.rotation.y = l * 2.15;
      lm.rotation.x = 0.65 + (r() - 0.5) * 0.35;
      lm.scale.setScalar(1.1 - f * 0.38);
      twigPiv.add(lm);
    }
    group.add(twigPiv);
    windClusters.push({ group: twigPiv, baseQuat: twigPiv.quaternion.clone(), amp: 0.055, phase: 0.4 });

    // Bracket polypore fungi along shaded flank
    for (let f = 0; f < 5; f++) {
      const a = 2.1 + f * 0.28;
      addBracketFungus(group, 0.078 + (f % 2) * 0.028, Math.cos(a) * 0.44, GROUND_Y + 0.24 + f * 0.075, Math.sin(a) * 0.44, -a);
    }

    const pebMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#7f7f78", 2520), roughness: 0.90 });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.08 + 0.5, d = 0.78 + r() * 0.26;
      const p = new THREE.Mesh(HP.createDisplacedRock(0.08 + r() * 0.04, 2, 2521 + i, 0.06, 0.12), pebMat);
      p.scale.set(1.25, 0.58, 0.92);
      p.position.set(Math.cos(a) * d, GROUND_Y + 0.025, Math.sin(a) * d);
      group.add(p);
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. MUSHROOM CLUSTER — Enchanting 13-Mushroom Fairy-Ring Amanita & Toadstools
  // =========================================================================
  function buildMushroomCluster() {
    const group = new THREE.Group();
    const r = H.mulberry32(2600);
    addMeadowPad(group, 1.18, 1.12, { soil: true, hex: "#3e2e1e", seed: 2600, segs: 64 });

    const mossDeep = makeMossMat("#2f6322", "#5e9935", 2601);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xf7f0e0, roughness: 0.68 });
    const gillMat = new THREE.MeshStandardMaterial({ color: 0xe6dac2, roughness: 0.82, side: THREE.DoubleSide });
    const amanitaMat = new THREE.MeshPhysicalMaterial({ color: 0xc8201e, roughness: 0.22, clearcoat: 0.82, clearcoatRoughness: 0.16 });
    const honeyMat = new THREE.MeshPhysicalMaterial({ color: 0xd6963e, roughness: 0.30, clearcoat: 0.52 });
    const creamCapMat = new THREE.MeshStandardMaterial({ color: 0xe9d7b4, roughness: 0.56 });
    const wartMat = new THREE.MeshStandardMaterial({ color: 0xfbf7ec, roughness: 0.74 });

    // Curved mossy half-buried weathered woodland log-rim chunk framing fairy ring
    const rimLog = createTaperedBranchGeo([
      new THREE.Vector3(-0.74, GROUND_Y + 0.08, -0.22),
      new THREE.Vector3(-0.22, GROUND_Y + 0.15, -0.46),
      new THREE.Vector3(0.42, GROUND_Y + 0.13, -0.36),
      new THREE.Vector3(0.76, GROUND_Y + 0.07, -0.06)
    ], 0.19, 0.14, 18, 16, { gnarl: 0.12 });
    group.add(new THREE.Mesh(rimLog.geo, getBarkMat("oak")));
    const mossBase = new THREE.Mesh(createMossCapGeo(0.76, 0.10, 0.64, 2602), mossDeep);
    mossBase.position.set(0, GROUND_Y + 0.01, 0.06);
    group.add(mossBase);

    // 13 varied-height graceful curving mushrooms: 5 hero ruby-scarlet Amanita + 8 cozy honey/cream toadstools
    const specs = [
      // 5 hero Amanita fly-agarics
      { x: 0.00, z: -0.02, h: 0.78, capR: 0.34, leanX: 0.06, leanZ: 0.08, type: "amanita" },
      { x: -0.34, z: 0.14, h: 0.58, capR: 0.25, leanX: -0.12, leanZ: 0.08, type: "amanita" },
      { x: 0.36, z: 0.10, h: 0.52, capR: 0.23, leanX: 0.14, leanZ: 0.05, type: "amanita" },
      { x: -0.14, z: 0.36, h: 0.38, capR: 0.17, leanX: -0.06, leanZ: 0.12, type: "amanita" },
      { x: 0.24, z: -0.22, h: 0.62, capR: 0.24, leanX: 0.08, leanZ: -0.08, type: "amanita" },
      // 8 smaller cozy honey-golden & cream toadstools
      { x: -0.54, z: -0.04, h: 0.32, capR: 0.12, leanX: -0.10, leanZ: 0.04, type: "honey" },
      { x: -0.46, z: 0.36, h: 0.26, capR: 0.10, leanX: -0.08, leanZ: 0.09, type: "cream" },
      { x: 0.14, z: 0.44, h: 0.29, capR: 0.115, leanX: 0.05, leanZ: 0.09, type: "honey" },
      { x: 0.52, z: 0.32, h: 0.30, capR: 0.11, leanX: 0.11, leanZ: 0.06, type: "cream" },
      { x: 0.62, z: 0.02, h: 0.24, capR: 0.095, leanX: 0.12, leanZ: -0.02, type: "honey" },
      { x: -0.24, z: -0.32, h: 0.42, capR: 0.14, leanX: -0.08, leanZ: -0.06, type: "honey" },
      { x: -0.02, z: 0.22, h: 0.22, capR: 0.088, leanX: 0.02, leanZ: 0.08, type: "cream" },
      { x: 0.38, z: -0.32, h: 0.28, capR: 0.105, leanX: 0.10, leanZ: -0.06, type: "cream" }
    ];

    const wartGeo = raw(() => new THREE.SphereGeometry(1, 8, 6));
    const wartMats = [];
    const dm = new THREE.Object3D();

    specs.forEach((m) => {
      const sRad = m.capR * 0.20;
      const pts = [
        new THREE.Vector3(m.x, GROUND_Y + 0.02, m.z),
        new THREE.Vector3(m.x + m.leanX * 0.25, GROUND_Y + m.h * 0.38, m.z + m.leanZ * 0.25),
        new THREE.Vector3(m.x + m.leanX * 0.78, GROUND_Y + m.h * 0.74, m.z + m.leanZ * 0.78),
        new THREE.Vector3(m.x + m.leanX, GROUND_Y + m.h, m.z + m.leanZ)
      ];
      group.add(new THREE.Mesh(createTaperedBranchGeo(pts, sRad * 1.48, sRad * 0.72, 12, 14, { flare: 0.36, gnarl: 0.03 }).geo, stemMat));

      const capGrp = new THREE.Group();
      capGrp.position.copy(pts[3]);
      capGrp.rotation.set(m.leanZ * 1.1, r() * Math.PI * 2, -m.leanX * 1.1);

      const isAm = m.type === "amanita";
      const capH = m.capR * (isAm ? 0.62 : 0.72);
      const cPts = [
        [sRad * 0.72, capH * 0.16], [m.capR * 0.88, -capH * 0.04], [m.capR * 1.0, 0.0],
        [m.capR * 0.98, capH * 0.24], [m.capR * 0.76, capH * 0.68],
        [m.capR * 0.38, capH * 0.94], [0.002, capH]
      ].map(([pr, py]) => new THREE.Vector2(pr, py));
      const cMesh = new THREE.Mesh(raw(() => new THREE.LatheGeometry(cPts, isAm ? 28 : 20)), isAm ? amanitaMat : (m.type === "honey" ? honeyMat : creamCapMat));
      capGrp.add(cMesh);

      // Flared underside radial gill flutes
      const gillCount = isAm ? 26 : 16;
      const gGeo = raw(() => new THREE.BoxGeometry(m.capR * 0.84, capH * 0.14, 0.0045));
      for (let g = 0; g < gillCount; g++) {
        const ga = (g / gillCount) * Math.PI * 2;
        const gm = new THREE.Mesh(gGeo, gillMat);
        gm.position.set(Math.cos(ga) * m.capR * 0.46, capH * 0.04, Math.sin(ga) * m.capR * 0.46);
        gm.rotation.y = -ga;
        capGrp.add(gm);
      }

      if (isAm) {
        // Pleated drooping lace stem collar annulus skirt
        const skPts = [[sRad * 0.84, 0.0], [sRad * 1.62, -0.055 * (m.capR / 0.34)], [sRad * 1.48, -0.092 * (m.capR / 0.34)]].map(([pr, py]) => new THREE.Vector2(pr, py));
        const skirt = new THREE.Mesh(raw(() => new THREE.LatheGeometry(skPts, 20)), gillMat);
        skirt.position.set(0, -m.h * 0.20, 0);
        capGrp.add(skirt);

        // Raised cream organic wart buttons clinging across the scarlet dome
        const warts = 22;
        capGrp.updateMatrixWorld(true);
        for (let w = 0; w < warts; w++) {
          const ph = 0.18 + Math.sqrt((w + 0.5) / warts) * 1.14;
          const th = w * 2.39996 + r() * 0.24;
          const wr = Math.sin(ph) * m.capR * 0.96;
          const wy = Math.cos(ph) * capH * 1.00;
          const localP = new THREE.Vector3(Math.cos(th) * wr, wy, Math.sin(th) * wr);
          localP.applyMatrix4(capGrp.matrixWorld);
          const ws = m.capR * (0.055 + (1 - ph / 1.4) * 0.045) * (0.8 + r() * 0.4);
          dm.position.copy(localP);
          dm.rotation.set(0, th, 0);
          dm.scale.set(ws * 1.2, ws * 0.62, ws);
          dm.updateMatrix();
          wartMats.push(dm.matrix.clone());
        }
      }
      group.add(capGrp);
    });

    if (wartMats.length > 0) {
      const wInst = new THREE.InstancedMesh(wartGeo, wartMat, wartMats.length);
      wartMats.forEach((m, i) => wInst.setMatrixAt(i, m));
      wInst.instanceMatrix.needsUpdate = true;
      group.add(wInst);
    }

    addGrassTufts(group, [[-0.68, GROUND_Y, 0.24], [0.68, GROUND_Y, 0.26], [0.02, GROUND_Y, 0.58], [-0.46, GROUND_Y, -0.44]], 12, [0.14, 0.28], 2612, 0x457c2d);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. WILD GRASS — Dense Arching Multi-Hue Instanced 3D Meadow Grass Tuft
  // =========================================================================
  function buildWildGrass() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2700);
    addMeadowPad(group, 1.18, 1.18, { hex: "#4a742e", seed: 2700, segs: 84 });

    const bladeGeo = createGrassBladeGeo(0.036, 1.0, 0.28, 0.22, 8);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide });
    const seedGeo = raw(() => new THREE.SphereGeometry(0.015, 7, 5));
    const seedMat = new THREE.MeshStandardMaterial({ color: 0xd9bf78, roughness: 0.84 });
    const hues = [0x2d6826, 0x3f842e, 0x5ca235, 0x7cbc40, 0x678f4b, 0xc4aa56];

    // 6 organic gently breathing clump groups (~540 curved 3D grass blades total)
    const centers = [[0, 0], [-0.42, 0.16], [0.42, 0.12], [-0.26, -0.38], [0.30, -0.36], [0.02, 0.44]];
    const dm = new THREE.Object3D();
    const col = new THREE.Color();

    centers.forEach(([cx, cz], ci) => {
      const grp = new THREE.Group();
      grp.position.set(cx, GROUND_Y - 0.01, cz);
      group.add(grp);
      const count = ci === 0 ? 140 : 80;
      const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, count);
      const sMats = [];
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2;
        const rad = Math.sqrt(r()) * (ci === 0 ? 0.56 : 0.44);
        const h = (ci === 0 ? 0.52 : 0.38) + r() * 0.46;
        const outward = Math.atan2(Math.sin(a), Math.cos(a));
        dm.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
        dm.rotation.order = "YXZ";
        dm.rotation.y = -outward + Math.PI * 0.5 + (r() - 0.5) * 0.85;
        dm.rotation.x = 0.08 + (rad / 0.56) * 0.30 + r() * 0.10;
        dm.rotation.z = (r() - 0.5) * 0.20;
        dm.scale.set(0.75 + r() * 0.65, h, 0.85 + r() * 0.55);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
        const hex = hues[r() < 0.09 ? 5 : Math.floor(r() * 5)];
        col.setHex(hex).offsetHSL((r() - 0.5) * 0.025, (r() - 0.5) * 0.06, (r() - 0.5) * 0.07);
        inst.setColorAt(i, col);

        if (i % 15 === 0) {
          dm.position.set(Math.cos(a) * rad * 0.8, h * 0.96, Math.sin(a) * rad * 0.8);
          dm.scale.set(0.85, 2.8, 0.85);
          dm.updateMatrix();
          sMats.push(dm.matrix.clone());
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      grp.add(inst);
      if (sMats.length) {
        const sInst = new THREE.InstancedMesh(seedGeo, seedMat, sMats.length);
        sMats.forEach((m, k) => sInst.setMatrixAt(k, m));
        sInst.instanceMatrix.needsUpdate = true;
        grp.add(sInst);
      }
      windClusters.push({ group: grp, baseQuat: grp.quaternion.clone(), amp: 0.048, phase: ci * 0.85 });
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. FERN — Crown Rosette of 14 Pinnate 3D Sword Fern Fronds (Dryopteris filix-mas)
  // =========================================================================
  function buildFern() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2800);
    addMeadowPad(group, 1.32, 1.32, { soil: true, hex: "#433422", seed: 2800, segs: 68 });

    const moss = new THREE.Mesh(createMossCapGeo(0.46, 0.14, 0.44, 2801), makeMossMat("#315f22", "#598e33", 2802));
    moss.position.y = GROUND_Y + 0.02;
    group.add(moss);

    const rachisMat = new THREE.MeshStandardMaterial({ color: 0x3a6d25, roughness: 0.72 });
    const fiddleMat = new THREE.MeshStandardMaterial({ color: 0x7cb03b, roughness: 0.78 });
    // Sculpted cupped V-tilted tapered lance pinnae leaflet (100% pure crisp 3D foliage via InstancedMesh!)
    const pinnaGeo = raw(() => {
      const g = new THREE.PlaneGeometry(0.056, 0.24, 2, 5);
      g.translate(0, 0.12, 0);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        const v = THREE.MathUtils.clamp(y / 0.24, 0, 1);
        const u = x / 0.028;
        const env = Math.pow(1 - v, 0.68) * (v < 0.14 ? 0.6 + (v / 0.14) * 0.48 : 1.0 + Math.sin(v * Math.PI * 6) * 0.08);
        const cup = u * u * 0.008;
        const arch = -Math.pow(v, 1.8) * 0.030;
        pos.setXYZ(i, x * env, y, cup + arch);
      }
      g.computeVertexNormals();
      return g;
    });
    const pinnaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, side: THREE.DoubleSide });

    // 4 central coiled fiddlehead crosier spiral shoots rising from mossy core
    for (let f = 0; f < 4; f++) {
      const a = (f / 4) * Math.PI * 2 + 0.4;
      const pts = [];
      const stemH = 0.26 + f * 0.04;
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        if (t < 0.48) {
          const st = t / 0.48;
          pts.push(new THREE.Vector3(0, st * stemH, st * 0.04));
        } else {
          const ct = (t - 0.48) / 0.52;
          const theta = ct * Math.PI * 2.55;
          const rad = 0.058 * (1.0 - ct * 0.80);
          pts.push(new THREE.Vector3(0, stemH + Math.sin(theta) * rad + 0.048, 0.04 + 0.058 - Math.cos(theta) * rad));
        }
      }
      const fg = new THREE.Group();
      fg.position.set(Math.cos(a) * 0.06, GROUND_Y + 0.08, Math.sin(a) * 0.06);
      fg.rotation.y = a;
      fg.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.011, 8, false)), fiddleMat));
      group.add(fg);
    }

    // 14 sweeping arched pinnate fronds (9 broad outer + 5 fresh ascending inner), each with 14 paired pinnae leaflets
    const totalFronds = 14;
    const pairsPerFrond = 14;
    const dm = new THREE.Object3D();
    const col = new THREE.Color();

    for (let fi = 0; fi < totalFronds; fi++) {
      const inner = fi >= 9;
      const ringIdx = inner ? fi - 9 : fi;
      const ringCnt = inner ? 5 : 9;
      const ang = (ringIdx / ringCnt) * Math.PI * 2 + (inner ? 0.35 : 0) + (r() - 0.5) * 0.16;
      const len = inner ? (0.76 + r() * 0.14) : (1.14 + r() * 0.18);
      const lift = inner ? 0.78 : 0.62;
      const drop = inner ? 0.22 : 0.48;

      const piv = new THREE.Group();
      piv.position.set(Math.sin(ang) * 0.06, GROUND_Y + 0.10, Math.cos(ang) * 0.06);
      piv.rotation.y = ang;
      group.add(piv);

      const rPts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const z = t * len;
        const y = Math.sin(t * Math.PI * 0.66) * lift - Math.pow(t, 2.35) * drop;
        rPts.push(new THREE.Vector3(0, y, z));
      }
      const rBuilt = createTaperedBranchGeo(rPts, 0.014, 0.003, 14, 8);
      piv.add(new THREE.Mesh(rBuilt.geo, rachisMat));

      const pInst = new THREE.InstancedMesh(pinnaGeo, pinnaMat, pairsPerFrond * 2);
      let idx = 0;
      for (let p = 0; p < pairsPerFrond; p++) {
        const t = 0.14 + (p / (pairsPerFrond - 1)) * 0.84;
        const pt = rBuilt.curve.getPoint(t);
        const tan = rBuilt.curve.getTangent(t);
        const pitch = Math.atan2(-tan.y, tan.z);
        const env = Math.sin(Math.pow(t, 0.72) * Math.PI) * (inner ? 0.80 : 1.06);
        for (const side of [-1, 1]) {
          dm.position.copy(pt);
          dm.rotation.order = "YXZ";
          dm.rotation.y = side * (1.24 - t * 0.22);
          dm.rotation.x = Math.PI * 0.5 - 0.28 + pitch * 0.55;
          dm.rotation.z = side * -0.18;
          dm.scale.set(0.88, Math.max(0.20, env), 1.0);
          dm.updateMatrix();
          pInst.setMatrixAt(idx, dm.matrix);
          col.setHSL(0.28 + (inner ? -0.025 : 0.015) + t * 0.02, 0.56, (inner ? 0.34 : 0.25) + t * 0.09);
          pInst.setColorAt(idx, col);
          idx++;
        }
      }
      pInst.instanceMatrix.needsUpdate = true;
      pInst.instanceColor.needsUpdate = true;
      piv.add(pInst);
      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.036, phase: ang * 1.2 });
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 15. BUSH — Full Lush Multi-Lobed Ornamental Woodland Hedgerow Shrub
  // =========================================================================
  function buildBush() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(2900);
    addMeadowPad(group, 1.32, 1.32, { hex: "#4b7430", seed: 2900, segs: 66 });

    const bark = getBarkMat("oak");
    // Peeking dark crooked woody basal twig forks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.3;
      const pts = [
        new THREE.Vector3(Math.cos(a) * 0.06, GROUND_Y - 0.02, Math.sin(a) * 0.06),
        new THREE.Vector3(Math.cos(a) * 0.24, GROUND_Y + 0.24, Math.sin(a) * 0.24),
        new THREE.Vector3(Math.cos(a + 0.2) * 0.42, GROUND_Y + 0.50, Math.sin(a + 0.2) * 0.42)
      ];
      group.add(new THREE.Mesh(createTaperedBranchGeo(pts, 0.048, 0.016, 8, 8).geo, bark));
    }

    const coreMat = makeMossMat("#1f471d", "#2f6127", 2901);
    const lobes = [
      { x: 0.0, y: 0.62, z: 0.0, rx: 0.62, ry: 0.52, rz: 0.58, n: 140 },
      { x: -0.46, y: 0.48, z: 0.18, rx: 0.46, ry: 0.38, rz: 0.44, n: 95 },
      { x: 0.48, y: 0.46, z: 0.14, rx: 0.45, ry: 0.37, rz: 0.42, n: 95 },
      { x: 0.06, y: 0.48, z: 0.46, rx: 0.44, ry: 0.36, rz: 0.40, n: 85 },
      { x: -0.18, y: 0.52, z: -0.42, rx: 0.46, ry: 0.39, rz: 0.42, n: 85 },
      { x: 0.36, y: 0.50, z: -0.34, rx: 0.40, ry: 0.34, rz: 0.38, n: 75 },
      { x: -0.22, y: 0.84, z: -0.02, rx: 0.38, ry: 0.31, rz: 0.36, n: 80 }
    ]; // total 655 instanced 3D cupped glossy leaves!

    const leafGeo = createCuppedLeafGeo(0.165, 0.118, 0.028, 0.036);
    const leafMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.44,
      clearcoat: 0.24,
      side: THREE.DoubleSide
    });
    const dm = new THREE.Object3D();
    const col = new THREE.Color();

    lobes.forEach((lb, li) => {
      const piv = new THREE.Group();
      piv.position.set(lb.x, GROUND_Y + lb.y, lb.z);
      group.add(piv);
      const core = new THREE.Mesh(HP.createDisplacedRock(1.0, 3, 2910 + li, 0.03, 0.07), coreMat);
      core.scale.set(lb.rx * 0.86, lb.ry * 0.86, lb.rz * 0.86);
      piv.add(core);

      const inst = new THREE.InstancedMesh(leafGeo, leafMat, lb.n);
      for (let i = 0; i < lb.n; i++) {
        const yU = -0.58 + ((i + 0.5) / lb.n) * 1.56;
        const rRing = Math.sqrt(Math.max(0.02, 1 - yU * yU));
        const th = i * 2.39996 + li * 1.7 + (r() - 0.5) * 0.35;
        const dx = Math.cos(th) * rRing;
        const dy = yU;
        const dz = Math.sin(th) * rRing;
        const radJ = 0.84 + r() * 0.24;
        dm.position.set(dx * lb.rx * radJ, dy * lb.ry * radJ, dz * lb.rz * radJ);
        const out = new THREE.Vector3(dx, dy + 0.25, dz).normalize();
        dm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
        dm.rotateX(0.45 + r() * 0.48);
        dm.rotateZ((r() - 0.5) * 0.7);
        const sc = 0.78 + r() * 0.52;
        dm.scale.setScalar(sc);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
        const sun = THREE.MathUtils.clamp((lb.y + dy * lb.ry) / 1.12, 0, 1);
        col.setHSL(0.32 - sun * 0.065 + (r() - 0.5) * 0.03, 0.52 + sun * 0.12, 0.17 + sun * 0.21 + (r() - 0.5) * 0.04);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      piv.add(inst);
      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.018, phase: li * 0.9 });
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 16. WILDFLOWERS — Joyful Bursting Alpine-Meadow Bouquet Clump
  // =========================================================================
  function buildWildflowers() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(3000);
    addMeadowPad(group, 1.28, 1.28, { hex: "#4d7a31", seed: 3000, segs: 66 });

    // Sweeping meadow grass base ribbons
    const grassCenters = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rad = i < 4 ? 0.18 : 0.46 + r() * 0.34;
      grassCenters.push([Math.cos(a) * rad, GROUND_Y, Math.sin(a) * rad]);
    }
    addGrassTufts(group, grassCenters, 14, [0.24, 0.52], 3001, 0x47822d);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3d7327, roughness: 0.82 });
    const leafGeo = createCuppedLeafGeo(0.11, 0.048, 0.014, 0.022);
    const petalLong = HP.createSculptedPetalGeo(0.105, 0.030, 0.006, 0.014, 5, 3);
    const petalWide = HP.createSculptedPetalGeo(0.088, 0.068, 0.018, 0.012, 5, 3);
    const petalPoppy = HP.createSculptedPetalGeo(0.115, 0.112, 0.032, 0.010, 6, 4);
    const petalTiny = HP.createSculptedPetalGeo(0.036, 0.024, 0.005, 0.006, 4, 2);
    const ctrGeo = raw(() => new THREE.SphereGeometry(1, 12, 8));

    const kinds = [
      { id: "daisy", n: 6, pGeo: petalLong, pCnt: 12, pCol: 0xfbfaf4, cCol: 0xf0b51f, cR: 0.034, h: [0.58, 0.84], tilt: 1.32 },
      { id: "buttercup", n: 7, pGeo: petalWide, pCnt: 5, pCol: 0xf8ca1e, cCol: 0xb87e0e, cR: 0.024, h: [0.40, 0.64], tilt: 0.92 },
      { id: "cosmos", n: 5, pGeo: petalWide, pCnt: 8, pCol: 0x9b79cf, cCol: 0xefb934, cR: 0.030, h: [0.68, 0.94], tilt: 1.24 },
      { id: "poppy", n: 5, pGeo: petalPoppy, pCnt: 4, pCol: 0xe64a32, cCol: 0x261d22, cR: 0.034, h: [0.56, 0.82], tilt: 0.78 },
      { id: "forget", n: 5, pGeo: petalTiny, pCnt: 5, pCol: 0x5eaee8, cCol: 0xf7d038, cR: 0.011, h: [0.38, 0.60], tilt: 1.28, spray: true }
    ];

    const addHead = (parent, k, matP, matC, pos, rotX, rotZ) => {
      const hg = new THREE.Group();
      hg.position.copy(pos);
      hg.rotation.set(rotX, r() * Math.PI * 2, rotZ);
      const ctr = new THREE.Mesh(ctrGeo, matC);
      ctr.scale.set(k.cR, k.cR * 0.58, k.cR);
      hg.add(ctr);
      for (let p = 0; p < k.pCnt; p++) {
        const a = (p / k.pCnt) * Math.PI * 2;
        const pm = new THREE.Mesh(k.pGeo, matP);
        pm.rotation.order = "YXZ";
        pm.rotation.y = a;
        pm.rotation.x = k.tilt;
        pm.position.set(Math.sin(a) * k.cR * 0.62, 0, Math.cos(a) * k.cR * 0.62);
        hg.add(pm);
      }
      parent.add(hg);
    };

    let fIdx = 0;
    kinds.forEach((k) => {
      const matP = new THREE.MeshStandardMaterial({ color: k.pCol, roughness: k.id === "buttercup" ? 0.34 : 0.68, side: THREE.DoubleSide });
      const matC = new THREE.MeshStandardMaterial({ color: k.cCol, roughness: 0.86 });
      for (let i = 0; i < k.n; i++) {
        const a = fIdx * 2.39996 + (r() - 0.5) * 0.25;
        const rad = 0.08 + Math.sqrt((fIdx + 0.5) / 28) * 0.68;
        const h = k.h[0] + r() * (k.h[1] - k.h[0]);
        const sway = new THREE.Group();
        sway.position.set(Math.cos(a) * rad, GROUND_Y, Math.sin(a) * rad);
        group.add(sway);
        const leanX = Math.cos(a) * rad * 0.32;
        const leanZ = Math.sin(a) * rad * 0.32;
        const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(leanX * 0.45, h * 0.52, leanZ * 0.45), new THREE.Vector3(leanX, h, leanZ)];
        sway.add(new THREE.Mesh(createTaperedBranchGeo(pts, 0.011, 0.006, 8, 6).geo, stemMat));
        // Pair of stem leaves
        for (const s of [-1, 1]) {
          const lf = new THREE.Mesh(leafGeo, stemMat);
          lf.position.copy(pts[1]).multiplyScalar(0.75);
          lf.rotation.set(0.85, a + s * 1.1, 0);
          sway.add(lf);
        }
        if (k.spray) {
          for (let b = 0; b < 5; b++) {
            const ba = (b / 5) * Math.PI * 2;
            const bp = pts[2].clone().add(new THREE.Vector3(Math.cos(ba) * 0.068, (r() - 0.3) * 0.075, Math.sin(ba) * 0.068));
            addHead(sway, k, matP, matC, bp, leanZ * 1.1, -leanX * 1.1);
          }
        } else {
          addHead(sway, k, matP, matC, pts[2], leanZ * 1.1, -leanX * 1.1);
        }
        windClusters.push({ group: sway, baseQuat: sway.quaternion.clone(), amp: 0.048, phase: fIdx * 0.52 });
        fIdx++;
      }
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 17. TALL GRASS — Sweeping Prairie Switchgrass & Plumed Pampas Fountain
  // =========================================================================
  function buildTallGrass() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(3100);
    addMeadowPad(group, 1.32, 1.32, { hex: "#67793a", seed: 3100, segs: 68 });

    const bladeGeo = createGrassBladeGeo(0.034, 1.0, 0.36, 0.25, 8);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, side: THREE.DoubleSide });
    const palette = [0x6f873f, 0x8a9c49, 0xa89f52, 0xbc9b52, 0x9b7242, 0x5b7638];

    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    const ringGroups = 4;
    for (let g = 0; g < ringGroups; g++) {
      const piv = new THREE.Group();
      piv.position.set(0, GROUND_Y - 0.01, 0);
      group.add(piv);
      const count = 90;
      const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, count);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + g * 0.39 + (r() - 0.5) * 0.18;
        const rad = Math.sqrt(r()) * 0.44;
        const innerF = 1.0 - rad / 0.44;
        const h = 1.15 + innerF * 0.68 + r() * 0.26; // arches gracefully over 1.7m
        dm.position.set(Math.sin(a) * rad, 0, Math.cos(a) * rad);
        dm.rotation.order = "YXZ";
        dm.rotation.y = a + (r() - 0.5) * 0.35;
        dm.rotation.x = 0.08 + (1 - innerF) * 0.30 + r() * 0.08;
        dm.scale.set(0.8 + r() * 0.5, h, 0.9 + r() * 0.4);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
        col.setHex(palette[Math.floor(r() * palette.length)]).offsetHSL(0, 0, (r() - 0.5) * 0.08);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      piv.add(inst);
      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.040, phase: g * 0.9 });
    }

    // 11 tall swaying slender culms crowned by airy feathery pale-champagne-ivory flower panicle plumes
    const culmMat = new THREE.MeshStandardMaterial({ color: 0xb49f64, roughness: 0.80 });
    const tuftGeo = raw(() => createCuppedLeafGeo(0.14, 0.036, 0.008, 0.038));
    const plumeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide });

    for (let p = 0; p < 11; p++) {
      const a = (p / 11) * Math.PI * 2 + (r() - 0.5) * 0.26;
      const rad = p < 3 ? 0.08 + r() * 0.08 : 0.20 + r() * 0.18;
      const h = (p < 3 ? 2.02 : 1.72) + r() * 0.28;
      const bend = 0.28 + rad * 0.72;
      const piv = new THREE.Group();
      piv.position.set(Math.sin(a) * rad, GROUND_Y, Math.cos(a) * rad);
      piv.rotation.y = a;
      group.add(piv);

      const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h * 0.56, bend * 0.34), new THREE.Vector3(0, h, bend)];
      const built = createTaperedBranchGeo(pts, 0.011, 0.003, 12, 6);
      piv.add(new THREE.Mesh(built.geo, culmMat));

      // Layered feathery fluff spikelet panicle
      const fluffN = 48;
      const fInst = new THREE.InstancedMesh(tuftGeo, plumeMat, fluffN);
      for (let k = 0; k < fluffN; k++) {
        const f = k / (fluffN - 1);
        const pt = built.curve.getPoint(0.68 + f * 0.32);
        const fa = k * 2.39996;
        const env = Math.sin(Math.pow(f, 0.65) * Math.PI);
        dm.position.copy(pt);
        dm.rotation.order = "YXZ";
        dm.rotation.y = fa;
        dm.rotation.x = 0.38 + (1 - f) * 0.32;
        dm.scale.set(0.8 + env * 0.9, 0.55 + env * 1.15, 0.9);
        dm.updateMatrix();
        fInst.setMatrixAt(k, dm.matrix);
        col.setHSL(0.10 + (r() - 0.5) * 0.02, 0.28 - f * 0.12, 0.80 + f * 0.13);
        fInst.setColorAt(k, col);
      }
      fInst.instanceMatrix.needsUpdate = true;
      fInst.instanceColor.needsUpdate = true;
      piv.add(fInst);
      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.056, phase: a * 1.3 });
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. CATTAILS — Marsh-Edge Blue-Green Sedge & 11 Velvety Cigar Cattails
  // =========================================================================
  function buildCattails() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(3200);
    const { waterY } = addWaterPondPad(group, 1.35, 1.28, "#255e6a", "#4e6a32", 3200);

    // Damp curved mossy mud bank occupying one side of the shallow marsh edge
    const mud = new THREE.Mesh(
      createMossCapGeo(0.76, 0.12, 0.56, 3201),
      new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#493b29", { seed: 3202 }), roughness: 0.88 })
    );
    mud.position.set(-0.24, GROUND_Y - 0.01, -0.22);
    group.add(mud);

    // Tall vertical gracefully twisting ribbon-like blue-green sword sedge blades
    const sedgeGeo = createGrassBladeGeo(0.044, 1.0, 0.28, 0.68, 6);
    const sedgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, side: THREE.DoubleSide });
    const sPiv = new THREE.Group();
    sPiv.position.set(0, waterY - 0.06, 0);
    group.add(sPiv);
    const sCount = 128;
    const sInst = new THREE.InstancedMesh(sedgeGeo, sedgeMat, sCount);
    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < sCount; i++) {
      const a = r() * Math.PI * 2;
      const rad = Math.sqrt(r()) * 0.56;
      const h = 1.05 + r() * 0.78;
      dm.position.set(-0.08 + Math.cos(a) * rad, 0, -0.06 + Math.sin(a) * rad);
      dm.rotation.order = "YXZ";
      dm.rotation.y = -a + Math.PI * 0.5 + (r() - 0.5) * 0.65;
      dm.rotation.x = 0.08 + rad * 0.44 + r() * 0.14;
      dm.scale.set(0.8 + r() * 0.48, h, 1.0);
      dm.updateMatrix();
      sInst.setMatrixAt(i, dm.matrix);
      col.setHSL(0.36 + (r() - 0.5) * 0.045, 0.36 + r() * 0.12, 0.25 + r() * 0.14);
      sInst.setColorAt(i, col);
    }
    sInst.instanceMatrix.needsUpdate = true;
    sInst.instanceColor.needsUpdate = true;
    sPiv.add(sInst);
    windClusters.push({ group: sPiv, baseQuat: sPiv.quaternion.clone(), amp: 0.030, phase: 0.3 });

    // 11 iconic slender straight marsh reeds bearing plump velvety dark-chocolate cigar seed heads
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x567838, roughness: 0.72 });
    const cigarMat = new THREE.MeshStandardMaterial({
      map: H.makeSoilTexture("#462717", { seed: 3205 }),
      color: 0x5e341e,
      roughness: 0.98
    });
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xc2ab76, roughness: 0.88 });

    for (let i = 0; i < 11; i++) {
      const a = i * 2.39996 + 0.3;
      const rad = i === 0 ? 0.04 : 0.16 + Math.sqrt(i / 11) * 0.34;
      const h = 1.32 + (i % 3) * 0.22 + r() * 0.18;
      const piv = new THREE.Group();
      piv.position.set(-0.08 + Math.cos(a) * rad, waterY - 0.06, -0.06 + Math.sin(a) * rad);
      piv.rotation.set(Math.sin(a) * 0.09, 0, -Math.cos(a) * 0.09);
      const stalk = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.011, 0.016, h, 10)), stalkMat);
      stalk.position.y = h * 0.5;
      piv.add(stalk);
      const headLen = 0.24 + r() * 0.08;
      const cigar = new THREE.Mesh(raw(() => new THREE.CapsuleGeometry(0.032, headLen, 10, 16)), cigarMat);
      cigar.position.y = h - 0.18;
      piv.add(cigar);
      // Distinctive thin pointed pale spike tip above cigar head
      const spike = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.0068, 0.22, 8)), spikeMat);
      spike.position.y = h - 0.18 + headLen * 0.5 + 0.13;
      piv.add(spike);
      group.add(piv);
      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.038, phase: i * 0.62 });
    }

    // Smooth wet marsh-edge river pebbles
    const pebMat = new THREE.MeshPhysicalMaterial({ color: 0x676b69, roughness: 0.30, clearcoat: 0.68 });
    for (let i = 0; i < 9; i++) {
      const a = 0.1 + i * 0.72, d = 0.44 + r() * 0.42;
      const p = new THREE.Mesh(HP.createDisplacedRock(0.075 + r() * 0.045, 2, 3210 + i, 0.04, 0.08), pebMat);
      p.scale.set(1.3, 0.52, 0.96);
      p.position.set(Math.cos(a) * d, waterY + 0.008, Math.sin(a) * d);
      group.add(p);
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. REED PLANTS — Tall Wetland Jointed Reed Thicket (Phragmites australis)
  // =========================================================================
  function buildReedPlants() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(3300);
    const { waterY } = addWaterPondPad(group, 1.35, 1.30, "#235f6c", "#506c35", 3300);

    // Glistening smooth wet marsh cobbles emerging along shoreline
    const pebMat = new THREE.MeshPhysicalMaterial({ map: makeGraniteTex("#6b706e", 3301), roughness: 0.28, clearcoat: 0.72 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + r() * 0.2;
      const d = 0.52 + r() * 0.36;
      const p = new THREE.Mesh(HP.createDisplacedRock(0.085 + r() * 0.055, 2, 3310 + i, 0.04, 0.08), pebMat);
      p.scale.set(1.32, 0.50, 0.98);
      p.position.set(Math.cos(a) * d, waterY + 0.006, Math.sin(a) * d);
      group.add(p);
    }

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x8e8d56, roughness: 0.72 });
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0x574c2c, roughness: 0.84 });
    const flagGeo = createGrassBladeGeo(0.028, 0.42, 0.22, 0.22, 4);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x688644, roughness: 0.72, side: THREE.DoubleSide });
    const plumeGeo = raw(() => createCuppedLeafGeo(0.115, 0.026, 0.006, 0.042));
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, side: THREE.DoubleSide });
    const nodeGeo = raw(() => new THREE.TorusGeometry(0.0125, 0.0038, 6, 10));
    nodeGeo.rotateX(Math.PI * 0.5);

    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    // 26 slender jointed hollow-node vertical reed stems across 3 breezy bundles
    const bundles = [[-0.22, -0.14], [0.24, -0.06], [0.02, 0.24]];
    const stemsPer = [9, 9, 8];

    bundles.forEach(([bx, bz], bi) => {
      const bPiv = new THREE.Group();
      bPiv.position.set(bx, waterY - 0.06, bz);
      group.add(bPiv);
      const cnt = stemsPer[bi];
      for (let s = 0; s < cnt; s++) {
        const a = (s / cnt) * Math.PI * 2 + r() * 0.35;
        const rad = 0.04 + r() * 0.26;
        const sx = Math.cos(a) * rad, sz = Math.sin(a) * rad;
        const h = 1.28 + r() * 0.78;
        const drift = 0.16 + r() * 0.18; // breezy lean gently downwind
        const pts = [new THREE.Vector3(sx, 0, sz), new THREE.Vector3(sx + drift * 0.35, h * 0.55, sz), new THREE.Vector3(sx + drift, h, sz)];
        const built = createTaperedBranchGeo(pts, 0.0125, 0.004, 12, 8);
        bPiv.add(new THREE.Mesh(built.geo, stemMat));

        // Jointed swollen dark-brown stem nodes & fluttering alternating narrow lateral flag leaves
        for (let n = 1; n <= 5; n++) {
          const t = n * 0.16;
          const np = built.curve.getPoint(t);
          const ring = new THREE.Mesh(nodeGeo, nodeMat);
          ring.position.copy(np);
          ring.scale.setScalar(1.05 - t * 0.48);
          bPiv.add(ring);
          const leaf = new THREE.Mesh(flagGeo, flagMat);
          leaf.position.copy(np);
          leaf.rotation.order = "YXZ";
          leaf.rotation.y = (n * 1.9 + s) * 0.65 + 0.8;
          leaf.rotation.x = 0.62 + r() * 0.32;
          leaf.scale.set(0.9, 0.72 + r() * 0.45, 0.9);
          bPiv.add(leaf);
        }

        // Nodding silky silvery-taupe plumed feathery seed tassels on taller stems
        if (s < 6) {
          const tN = 28;
          const tInst = new THREE.InstancedMesh(plumeGeo, tasselMat, tN);
          for (let k = 0; k < tN; k++) {
            const f = k / (tN - 1);
            const pt = built.curve.getPoint(0.78 + f * 0.22).add(new THREE.Vector3(f * 0.08, -f * f * 0.04, 0));
            const fa = k * 2.39996;
            const env = Math.sin(Math.pow(f, 0.6) * Math.PI);
            dm.position.copy(pt);
            dm.rotation.order = "YXZ";
            dm.rotation.y = fa * 0.5 + 1.1; // swept gently downwind
            dm.rotation.x = 0.48 + (1 - f) * 0.38;
            dm.scale.set(0.8 + env * 0.8, 0.55 + env * 1.15, 0.9);
            dm.updateMatrix();
            tInst.setMatrixAt(k, dm.matrix);
            col.setHSL(0.08 + (r() - 0.5) * 0.03, 0.14 + r() * 0.08, 0.66 + f * 0.18);
            tInst.setColorAt(k, col);
          }
          tInst.instanceMatrix.needsUpdate = true;
          tInst.instanceColor.needsUpdate = true;
          bPiv.add(tInst);
        }
      }
      windClusters.push({ group: bPiv, baseQuat: bPiv.quaternion.clone(), amp: 0.046, phase: bi * 1.05 });
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 20. NATURE WATER LILY — Pair of Blooming Ivory-Peach Star Lotus Lilies
  // =========================================================================
  function buildStarLotusBloom(scale = 1.0, openness = 1.0) {
    const grp = new THREE.Group();
    grp.scale.setScalar(scale);
    const rings = [
      { n: 8, len: 0.24, wid: 0.095, cup: 0.028, arch: 0.020, tilt: 1.30 * openness, col: 0xead1c6, y: 0.012 },
      { n: 9, len: 0.22, wid: 0.086, cup: 0.030, arch: 0.016, tilt: 1.04 * openness, col: 0xf7dfd0, y: 0.022 },
      { n: 9, len: 0.185, wid: 0.072, cup: 0.028, arch: 0.012, tilt: 0.76 * openness, col: 0xfcf0e4, y: 0.032 },
      { n: 7, len: 0.145, wid: 0.056, cup: 0.024, arch: 0.008, tilt: 0.48 * openness, col: 0xfffaf2, y: 0.042 }
    ];
    rings.forEach((rg, ri) => {
      const geo = HP.createSculptedPetalGeo(rg.len, rg.wid, rg.cup, rg.arch, 7, 4);
      const mat = new THREE.MeshPhysicalMaterial({
        color: rg.col,
        roughness: 0.34,
        clearcoat: 0.26,
        side: THREE.DoubleSide
      });
      for (let i = 0; i < rg.n; i++) {
        const a = (i / rg.n) * Math.PI * 2 + ri * 0.38;
        const pm = new THREE.Mesh(geo, mat);
        pm.rotation.order = "YXZ";
        pm.rotation.y = a;
        pm.rotation.x = rg.tilt;
        pm.position.set(Math.sin(a) * 0.032, rg.y, Math.cos(a) * 0.032);
        grp.add(pm);
      }
    });

    // Radiant sunny saffron-gold domed receptacle + bristling stamen filaments
    const ctr = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.056, 18, 12)),
      new THREE.MeshStandardMaterial({ color: 0xe9a319, roughness: 0.62 })
    );
    ctr.scale.y = 0.68;
    ctr.position.y = 0.048;
    grp.add(ctr);
    const filGeo = raw(() => new THREE.CylinderGeometry(0.0024, 0.0038, 0.088, 6));
    filGeo.translate(0, 0.044, 0);
    const filMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xd98a00, emissiveIntensity: 0.25, roughness: 0.45 });
    const fInst = new THREE.InstancedMesh(filGeo, filMat, 36);
    const dm = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const a = i * 2.39996;
      const rr = 0.014 + Math.sqrt(i / 36) * 0.044;
      dm.position.set(Math.cos(a) * rr, 0.046, Math.sin(a) * rr);
      dm.rotation.set(Math.sin(a) * (0.16 + rr * 7), 0, -Math.cos(a) * (0.16 + rr * 7));
      dm.scale.setScalar(0.8 + (1 - rr / 0.058) * 0.35);
      dm.updateMatrix();
      fInst.setMatrixAt(i, dm.matrix);
    }
    fInst.instanceMatrix.needsUpdate = true;
    grp.add(fInst);
    return grp;
  }

  function buildNatureWaterLily() {
    const group = new THREE.Group();
    const { waterY } = addWaterPondPad(group, 1.26, 1.26, "#184c56", "#446532", 3400);

    const padMatA = new THREE.MeshPhysicalMaterial({ map: makeLilyPadTex("#2f6a30", "#659f47", "#734634"), roughness: 0.30, clearcoat: 0.62, side: THREE.DoubleSide });
    const padMatB = new THREE.MeshPhysicalMaterial({ map: makeLilyPadTex("#3a7536", "#76af51", "#7c4c36"), roughness: 0.32, clearcoat: 0.58, side: THREE.DoubleSide });

    // 3 gently undulating bronze-tinged emerald notched floating lily pads
    const pads = [
      { r: 0.44, x: -0.26, z: 0.14, ry: 0.62, mat: padMatA, seed: 3401 },
      { r: 0.39, x: 0.34, z: 0.20, ry: -2.18, mat: padMatB, seed: 3402 },
      { r: 0.36, x: 0.08, z: -0.36, ry: 2.35, mat: padMatA, seed: 3403 }
    ];
    pads.forEach((p, idx) => {
      const m = new THREE.Mesh(createLilyPadGeo(p.r, 0.44, false, 0.022, p.seed), p.mat);
      m.position.set(p.x, waterY + 0.008 + idx * 0.003, p.z);
      m.rotation.y = p.ry;
      group.add(m);
    });

    // Two blooming ivory-and-soft-peach star lotus water lilies + 1 tight emerging blush bud
    const heroBloom = buildStarLotusBloom(1.18, 1.0);
    heroBloom.position.set(-0.08, waterY + 0.012, 0.06);
    group.add(heroBloom);

    const sideBloom = buildStarLotusBloom(0.86, 0.80);
    sideBloom.position.set(0.32, waterY + 0.012, -0.14);
    sideBloom.rotation.y = 1.2;
    group.add(sideBloom);

    const bud = buildStarLotusBloom(0.56, 0.34);
    bud.position.set(-0.34, waterY + 0.010, -0.26);
    group.add(bud);

    // Subtle concentric glassy water ripple rings radiating softly outward
    const ripMat = new THREE.MeshBasicMaterial({ color: 0xb4e4eb, transparent: true, opacity: 0.26 });
    for (const rr of [0.56, 0.72]) {
      const ring = new THREE.Mesh(raw(() => new THREE.RingGeometry(rr, rr + 0.010, 48)), ripMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(-0.02, waterY + 0.003, 0.02);
      group.add(ring);
    }

    // Smooth bank rim stones
    const stMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#727671", 3408), roughness: 0.82 });
    for (let i = 0; i < 8; i++) {
      const a = i * 0.80 + 0.25;
      const st = new THREE.Mesh(HP.createDisplacedRock(0.11 + (i % 3) * 0.03, 2, 3410 + i, 0.06, 0.11), stMat);
      st.scale.set(1.3, 0.58, 0.95);
      st.position.set(Math.cos(a) * 0.96, GROUND_Y + 0.045, Math.sin(a) * 0.96);
      group.add(st);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 21. NATURE LILY PAD — Floating Mosaic of 6 Sculpted Notched Aquatic Pads
  // =========================================================================
  function buildNatureLilyPad() {
    const group = new THREE.Group();
    const { waterY } = addWaterPondPad(group, 1.28, 1.22, "#1c5a67", "#486a34", 3500);

    const matureMat = new THREE.MeshPhysicalMaterial({ map: makeLilyPadTex("#2a5e2c", "#599242", "#674331"), roughness: 0.28, clearcoat: 0.68, side: THREE.DoubleSide });
    const midMat = new THREE.MeshPhysicalMaterial({ map: makeLilyPadTex("#3c7a36", "#7eb853", "#6a5534"), roughness: 0.30, clearcoat: 0.64, side: THREE.DoubleSide });
    const sproutMat = new THREE.MeshPhysicalMaterial({ map: makeLilyPadTex("#69a83c", "#a8dc5e", "#7ea140"), roughness: 0.34, clearcoat: 0.58, side: THREE.DoubleSide });
    const dropMat = new THREE.MeshPhysicalMaterial({ color: 0xe8fbff, roughness: 0.03, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.02, transparent: true, opacity: 0.78 });

    // 6 overlapping sculpted notched aquatic lily pads (one nibbled wedge notch + tiny curled fresh sprout!)
    const pads = [
      { r: 0.44, x: -0.14, z: 0.06, ry: 0.42, notch: 0.42, nibble: true, cup: 0.022, mat: matureMat },
      { r: 0.36, x: 0.36, z: -0.08, ry: -1.85, notch: 0.46, nibble: false, cup: 0.020, mat: midMat },
      { r: 0.31, x: -0.46, z: -0.30, ry: 2.12, notch: 0.44, nibble: false, cup: 0.020, mat: matureMat },
      { r: 0.27, x: 0.16, z: 0.44, ry: -0.78, notch: 0.48, nibble: false, cup: 0.018, mat: midMat },
      { r: 0.21, x: 0.04, z: -0.46, ry: 1.34, notch: 0.52, nibble: false, cup: 0.024, mat: midMat },
      { r: 0.14, x: -0.38, z: 0.42, ry: -2.65, notch: 0.62, nibble: false, cup: 0.046, mat: sproutMat }
    ];
    pads.forEach((p, idx) => {
      const m = new THREE.Mesh(createLilyPadGeo(p.r, p.notch, p.nibble, p.cup, 3510 + idx * 5), p.mat);
      m.position.set(p.x, waterY + 0.008 + idx * 0.004, p.z);
      m.rotation.y = p.ry;
      group.add(m);
    });

    // Shimmering rounded glossy clearcoat water droplets beaded across hero nibbled pad
    [
      [-0.26, 0.04, 0.028], [-0.08, 0.18, 0.022], [-0.22, 0.22, 0.017],
      [-0.02, -0.06, 0.024], [-0.32, -0.08, 0.016], [0.34, -0.02, 0.022], [0.42, -0.16, 0.016]
    ].forEach(([dx, dz, dr]) => {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(dr, 16, 12), dropMat);
      drop.scale.set(1.12, 0.52, 1.05);
      drop.position.set(dx, waterY + 0.020, dz);
      group.add(drop);
    });

    // Smooth bank rim pebbles + subtle tucked corner grass sprig
    const stMat = new THREE.MeshStandardMaterial({ map: makeGraniteTex("#727671", 3520), roughness: 0.80 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.18;
      const st = new THREE.Mesh(HP.createDisplacedRock(0.11 + (i % 3) * 0.028, 3, 3521 + i, 0.05, 0.09), stMat);
      st.scale.set(1.32, 0.54, 0.96);
      st.position.set(Math.cos(a) * 0.97, GROUND_Y + 0.042, Math.sin(a) * 0.91);
      group.add(st);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 22. FALLEN LEAVES — Evocative Warm Autumn Forest-Floor Drift (~190 Leaves)
  // =========================================================================
  function buildFallenLeaves() {
    const group = new THREE.Group();
    const r = H.mulberry32(3600);
    addMeadowPad(group, 1.32, 1.28, { soil: true, hex: "#473523", seed: 3600, segs: 84, bumpAmp: 0.018 });

    // Damp mossy woodland smears & scattered smooth pebble bed
    const moss = makeMossMat("#3c6426", "#648e37", 3601);
    for (const [mx, mz, rx, rz] of [[-0.44, -0.28, 0.42, 0.30], [0.46, 0.24, 0.36, 0.28]]) {
      const mp = new THREE.Mesh(createMossCapGeo(rx, 0.036, rz, 3602 + mx * 10), moss);
      mp.position.set(mx, GROUND_Y + 0.002, mz);
      group.add(mp);
    }
    const pebGeo = HP.createDisplacedRock(0.068, 2, 3605, 0.05, 0.12);
    const pebInst = new THREE.InstancedMesh(pebGeo, new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.86 }), 18);
    const dm = new THREE.Object3D();
    for (let i = 0; i < 18; i++) {
      const a = r() * Math.PI * 2, d = 0.2 + Math.sqrt(r()) * 0.85;
      const sc = 0.45 + r() * 0.85;
      dm.position.set(Math.cos(a) * d, GROUND_Y + 0.018 * sc, Math.sin(a) * d);
      dm.rotation.set(r() * 3, r() * 3, r() * 3);
      dm.scale.set(sc * 1.3, sc * 0.5, sc * 0.9);
      dm.updateMatrix();
      pebInst.setMatrixAt(i, dm.matrix);
    }
    pebInst.instanceMatrix.needsUpdate = true;
    group.add(pebInst);

    // 2 short half-buried weathered damp twigs + pair of glossy brown acorns
    group.add(new THREE.Mesh(createTaperedBranchGeo([
      new THREE.Vector3(-0.62, GROUND_Y + 0.028, 0.22),
      new THREE.Vector3(-0.18, GROUND_Y + 0.042, 0.10),
      new THREE.Vector3(0.18, GROUND_Y + 0.025, 0.16)
    ], 0.034, 0.016, 12, 10).geo, getBarkMat("deadwood")));
    const acornMat = new THREE.MeshPhysicalMaterial({ color: 0x6e3f1c, roughness: 0.28, clearcoat: 0.55 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x472d18, roughness: 0.94 });
    for (const [ax, az, ry] of [[0.18, 0.28, 0.5], [0.27, 0.22, -1.1]]) {
      const ag = new THREE.Group();
      ag.position.set(ax, GROUND_Y + 0.042, az);
      ag.rotation.set(0.18, ry, Math.PI * 0.42);
      const nut = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.032, 12, 10)), acornMat);
      nut.scale.set(0.86, 1.25, 0.86);
      ag.add(nut);
      const cap = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.033, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), capMat);
      cap.position.y = 0.012;
      ag.add(cap);
      group.add(ag);
    }

    // ~190 instanced gently curled, cupped & twisted 3D autumn leaves in 2 distinct botanical shapes
    const geoMaple = createCurledAutumnLeafGeo(0.20, 0.19, true);
    const geoOak = createCurledAutumnLeafGeo(0.22, 0.125, false);
    const lMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, side: THREE.DoubleSide });
    const colors = [0xb31f1a, 0xd4371c, 0xc05226, 0xe87b1e, 0xe8a828, 0x9c5624, 0x6e3d1e];
    const col = new THREE.Color();

    [geoMaple, geoOak].forEach((geo, gi) => {
      const cnt = 95;
      const inst = new THREE.InstancedMesh(geo, lMat, cnt);
      for (let i = 0; i < cnt; i++) {
        const a = r() * Math.PI * 2;
        const rad = Math.pow(r(), 0.62) * 0.98;
        const driftH = Math.max(0, 1.0 - rad / 0.85) * 0.042;
        dm.position.set(Math.cos(a) * rad, GROUND_Y + 0.012 + driftH * r() + (i / cnt) * 0.018, Math.sin(a) * rad);
        dm.rotation.set((r() - 0.5) * 0.55, r() * Math.PI * 2, (r() - 0.5) * 0.55);
        const sc = 0.65 + r() * 0.68;
        dm.scale.set(sc, sc * (0.85 + r() * 0.55), sc);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
        col.setHex(colors[(i + gi * 2 + Math.floor(r() * 3)) % colors.length]).offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.07);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      group.add(inst);
    });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 23. DRY BRANCHES — Gnarled Weathered Driftwood & Windfall Kindling Pile
  // =========================================================================
  function buildDryBranches() {
    const group = new THREE.Group();
    const r = H.mulberry32(3700);
    addMeadowPad(group, 1.38, 1.22, { soil: true, hex: "#62513c", seed: 3700, segs: 68, bumpAmp: 0.014 });

    const driftMat = getBarkMat("driftwood");
    const darkMat = getBarkMat("deadwood");

    // 14 organically crooked gnarled branching bleached driftwood & dark weathered twigs/boughs with Y-forks
    for (let i = 0; i < 14; i++) {
      const layer = Math.floor(i / 4);
      const baseYaw = (i * 0.92) + (r() - 0.5) * 0.45;
      const len = 1.05 + r() * 0.72 - layer * 0.08;
      const cx = (r() - 0.5) * 0.42;
      const cz = (r() - 0.5) * 0.36;
      const cy = GROUND_Y + 0.048 + layer * 0.078 + r() * 0.025;
      const tiltY = (r() - 0.5) * 0.16;
      const dx = Math.cos(baseYaw), dz = Math.sin(baseYaw);
      const px = -dz, pz = dx;
      const r0 = 0.044 + (1 - layer / 4) * 0.024 + r() * 0.012;
      const r1 = r0 * (0.24 + r() * 0.22);

      const pts = [];
      for (let k = 0; k <= 4; k++) {
        const f = k / 4 - 0.5;
        const crook = Math.sin(f * Math.PI * 2.2 + i) * 0.11;
        const lift = Math.max(GROUND_Y + r1, cy + f * len * tiltY + Math.cos(f * Math.PI) * 0.045 * layer);
        pts.push(new THREE.Vector3(cx + dx * f * len + px * crook, lift, cz + dz * f * len + pz * crook));
      }
      const mat = i % 2 === 0 ? driftMat : darkMat;
      const built = createTaperedBranchGeo(pts, r0, r1, 14, 12, { gnarl: 0.13, twist: 2.0 });
      group.add(new THREE.Mesh(built.geo, mat));

      // Realistic Y-fork secondary offshoot twig
      const fOrg = built.curve.getPoint(0.36 + r() * 0.34);
      const fDir = baseYaw + (i % 2 === 0 ? 0.58 : -0.58);
      const fLen = 0.34 + r() * 0.30;
      const fMid = fOrg.clone().add(new THREE.Vector3(Math.cos(fDir) * fLen * 0.5, 0.07 + r() * 0.09, Math.sin(fDir) * fLen * 0.5));
      const fEnd = fOrg.clone().add(new THREE.Vector3(Math.cos(fDir + 0.18) * fLen, 0.12 + r() * 0.16, Math.sin(fDir + 0.18) * fLen));
      group.add(new THREE.Mesh(createTaperedBranchGeo([fOrg, fMid, fEnd], r0 * 0.54, 0.008, 9, 8, { gnarl: 0.11 }).geo, mat));
    }

    // Scattered crisp snapped dry twigs & weathered brown leaf crisps
    const twigGeo = raw(() => new THREE.CylinderGeometry(0.006, 0.011, 0.32, 6));
    twigGeo.rotateZ(Math.PI * 0.5);
    const tInst = new THREE.InstancedMesh(twigGeo, darkMat, 22);
    const dm = new THREE.Object3D();
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2, d = 0.42 + r() * 0.62;
      dm.position.set(Math.cos(a) * d, GROUND_Y + 0.012, Math.sin(a) * d);
      dm.rotation.set(0.06, r() * Math.PI * 2, (r() - 0.5) * 0.14);
      dm.scale.set(0.65 + r() * 0.85, 1, 1);
      dm.updateMatrix();
      tInst.setMatrixAt(i, dm.matrix);
    }
    tInst.instanceMatrix.needsUpdate = true;
    group.add(tInst);

    const dryLeaf = createCurledAutumnLeafGeo(0.14, 0.095, false);
    const lInst = new THREE.InstancedMesh(dryLeaf, new THREE.MeshStandardMaterial({ color: 0x7c5835, roughness: 0.88, side: THREE.DoubleSide }), 24);
    for (let i = 0; i < 24; i++) {
      const a = r() * Math.PI * 2, d = 0.25 + r() * 0.78;
      dm.position.set(Math.cos(a) * d, GROUND_Y + 0.014, Math.sin(a) * d);
      dm.rotation.set((r() - 0.5) * 0.5, r() * Math.PI * 2, (r() - 0.5) * 0.5);
      dm.scale.setScalar(0.65 + r() * 0.5);
      dm.updateMatrix();
      lInst.setMatrixAt(i, dm.matrix);
    }
    lInst.instanceMatrix.needsUpdate = true;
    group.add(lInst);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 24. WILD BERRY BUSH — Untamed Woodland Thicket with Ruby & Indigo Berries
  // =========================================================================
  function buildWildBerryBush() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(3800);
    addMeadowPad(group, 1.36, 1.36, { hex: "#4a702e", seed: 3800, segs: 66 });

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.90 });
    const thornGeo = raw(() => new THREE.ConeGeometry(0.008, 0.032, 5));
    // Crooked woody forked dark bramble stems with subtle thorns
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + (r() - 0.5) * 0.25;
      const pts = [
        new THREE.Vector3(Math.cos(a) * 0.06, GROUND_Y - 0.02, Math.sin(a) * 0.06),
        new THREE.Vector3(Math.cos(a) * 0.30, GROUND_Y + 0.34, Math.sin(a) * 0.30),
        new THREE.Vector3(Math.cos(a + 0.22) * 0.56, GROUND_Y + 0.62, Math.sin(a + 0.22) * 0.56)
      ];
      const built = createTaperedBranchGeo(pts, 0.042, 0.012, 10, 8, { gnarl: 0.12 });
      group.add(new THREE.Mesh(built.geo, stemMat));
      for (let t = 0.25; t <= 0.75; t += 0.25) {
        const tp = built.curve.getPoint(t);
        const th = new THREE.Mesh(thornGeo, stemMat);
        th.position.copy(tp);
        th.rotation.set(0.8, a + t * 5, 0.4);
        group.add(th);
      }
    }

    const coreMat = makeMossMat("#1b3f1c", "#2d5726", 3801);
    const leafGeo = createCuppedLeafGeo(0.155, 0.112, 0.026, 0.034);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.54, side: THREE.DoubleSide });
    const rubyMat = new THREE.MeshPhysicalMaterial({ color: 0xc8162b, roughness: 0.14, clearcoat: 0.95, clearcoatRoughness: 0.08 });
    const indigoMat = new THREE.MeshPhysicalMaterial({ color: 0x2a3b7c, roughness: 0.26, clearcoat: 0.62, clearcoatRoughness: 0.18 });
    const berryGeo = raw(() => new THREE.SphereGeometry(0.031, 10, 8));
    const blosPetal = HP.createSculptedPetalGeo(0.044, 0.030, 0.008, 0.008, 4, 2);
    const blosMat = new THREE.MeshStandardMaterial({ color: 0xfdeef0, roughness: 0.64, side: THREE.DoubleSide });
    const blosCtr = new THREE.MeshStandardMaterial({ color: 0xf2c130, roughness: 0.80 });

    const lobes = [
      { x: 0.0, y: 0.66, z: 0.0, rx: 0.60, ry: 0.52, rz: 0.58, n: 120 },
      { x: -0.48, y: 0.48, z: 0.22, rx: 0.45, ry: 0.39, rz: 0.43, n: 80 },
      { x: 0.48, y: 0.49, z: 0.18, rx: 0.46, ry: 0.38, rz: 0.42, n: 80 },
      { x: 0.08, y: 0.50, z: 0.48, rx: 0.43, ry: 0.36, rz: 0.41, n: 75 },
      { x: -0.22, y: 0.54, z: -0.44, rx: 0.45, ry: 0.39, rz: 0.42, n: 75 },
      { x: 0.38, y: 0.52, z: -0.34, rx: 0.41, ry: 0.35, rz: 0.39, n: 65 },
      { x: 0.18, y: 0.88, z: -0.04, rx: 0.36, ry: 0.30, rz: 0.35, n: 65 }
    ]; // total 560 instanced 3D cupped deep-forest & autumn-tinted leaves

    const dm = new THREE.Object3D();
    const col = new THREE.Color();

    lobes.forEach((lb, li) => {
      const piv = new THREE.Group();
      piv.position.set(lb.x, GROUND_Y + lb.y, lb.z);
      group.add(piv);

      const core = new THREE.Mesh(HP.createDisplacedRock(1.0, 3, 3810 + li, 0.04, 0.08), coreMat);
      core.scale.set(lb.rx * 0.85, lb.ry * 0.85, lb.rz * 0.85);
      piv.add(core);

      const lInst = new THREE.InstancedMesh(leafGeo, leafMat, lb.n);
      for (let i = 0; i < lb.n; i++) {
        const yU = -0.56 + ((i + 0.5) / lb.n) * 1.54;
        const rRing = Math.sqrt(Math.max(0.02, 1 - yU * yU));
        const th = i * 2.39996 + li * 2.1 + (r() - 0.5) * 0.35;
        const dx = Math.cos(th) * rRing, dy = yU, dz = Math.sin(th) * rRing;
        const j = 0.86 + r() * 0.24;
        dm.position.set(dx * lb.rx * j, dy * lb.ry * j, dz * lb.rz * j);
        dm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy + 0.22, dz).normalize());
        dm.rotateX(0.45 + r() * 0.52);
        dm.rotateZ((r() - 0.5) * 0.7);
        dm.scale.setScalar(0.76 + r() * 0.54);
        dm.updateMatrix();
        lInst.setMatrixAt(i, dm.matrix);
        // Subtle warm russet-burgundy autumn-tinted leaves sprinkled across deep-forest crown
        if (r() < 0.14) {
          col.setHSL(0.03 + r() * 0.05, 0.52, 0.26 + r() * 0.12);
        } else {
          const sun = THREE.MathUtils.clamp((lb.y + dy * lb.ry) / 1.15, 0, 1);
          col.setHSL(0.35 - sun * 0.05 + (r() - 0.5) * 0.03, 0.46, 0.15 + sun * 0.17 + (r() - 0.5) * 0.04);
        }
        lInst.setColorAt(i, col);
      }
      lInst.instanceMatrix.needsUpdate = true;
      lInst.instanceColor.needsUpdate = true;
      piv.add(lInst);

      // Glistening plump ruby-red & indigo-blueberry wild fruit clusters studded around lobe exterior
      const clusters = li === 0 ? 4 : 3;
      const rubyMats = [];
      const indigoMats = [];
      for (let c = 0; c < clusters; c++) {
        const ca = (c / clusters) * Math.PI * 2 + li * 1.15;
        const cyU = 0.08 + r() * 0.62;
        const cr = Math.sqrt(1 - cyU * cyU);
        const cx = Math.cos(ca) * cr * lb.rx * 0.99;
        const cy = cyU * lb.ry * 0.99;
        const cz = Math.sin(ca) * cr * lb.rz * 0.99;
        const target = (li + c) % 2 === 0 ? rubyMats : indigoMats;
        for (let b = 0; b < 5; b++) {
          dm.position.set(cx + (r() - 0.5) * 0.082, cy + (r() - 0.5) * 0.072, cz + (r() - 0.5) * 0.082);
          dm.rotation.set(0, 0, 0);
          dm.scale.setScalar(0.82 + r() * 0.44);
          dm.updateMatrix();
          target.push(dm.matrix.clone());
        }
      }
      if (rubyMats.length) {
        const ri = new THREE.InstancedMesh(berryGeo, rubyMat, rubyMats.length);
        rubyMats.forEach((m, k) => ri.setMatrixAt(k, m));
        ri.instanceMatrix.needsUpdate = true;
        piv.add(ri);
      }
      if (indigoMats.length) {
        const ii = new THREE.InstancedMesh(berryGeo, indigoMat, indigoMats.length);
        indigoMats.forEach((m, k) => ii.setMatrixAt(k, m));
        ii.instanceMatrix.needsUpdate = true;
        piv.add(ii);
      }

      // Dainty tiny 5-petal pale blush blossom touch
      const ba = li * 1.45 + 0.5;
      const bg = new THREE.Group();
      const out = new THREE.Vector3(Math.cos(ba) * 0.72, 0.68, Math.sin(ba) * 0.72).normalize();
      bg.position.set(out.x * lb.rx * 1.04, out.y * lb.ry * 1.04, out.z * lb.rz * 1.04);
      bg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
      bg.add(new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.012, 8, 6)), blosCtr));
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const pm = new THREE.Mesh(blosPetal, blosMat);
        pm.rotation.order = "YXZ";
        pm.rotation.y = pa;
        pm.rotation.x = 1.25;
        bg.add(pm);
      }
      piv.add(bg);

      windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), amp: 0.020, phase: li * 0.85 });
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // REGISTER ALL 24 NATURE SPECIES
  // =========================================================================
  Object.assign(window.NATURE_SPECIES, {
    oak_tree: {
      name: "Oak Tree",
      latin: "Quercus robur",
      color: "#356d2c",
      sub: "Woodland Tree · Spreading Fluted English Oak",
      camera: { theta: 0.48, phi: 1.24, radius: 7.4, target: [0, 2.35, 0] },
      build: buildOakTree
    },
    pine_tree: {
      name: "Pine Tree",
      latin: "Pinus sylvestris",
      color: "#225338",
      sub: "Conifer · Towering Sculpted Tiered Pine",
      camera: { theta: 0.46, phi: 1.24, radius: 7.4, target: [0, 2.45, 0] },
      build: buildPineTree
    },
    birch_tree: {
      name: "Birch Tree",
      latin: "Betula pendula",
      color: "#ebe6dc",
      sub: "Woodland Tree · Twin-Stemmed Silver Birch",
      camera: { theta: 0.46, phi: 1.24, radius: 7.1, target: [0, 2.35, 0] },
      build: buildBirchTree
    },
    willow_tree: {
      name: "Willow Tree",
      latin: "Salix babylonica",
      color: "#8ab050",
      sub: "Waterside Tree · Sweeping Weeping Willow",
      camera: { theta: 0.50, phi: 1.24, radius: 7.6, target: [0, 2.25, 0] },
      build: buildWillowTree
    },
    maple_tree: {
      name: "Maple Tree",
      latin: "Acer rubrum",
      color: "#d83b1c",
      sub: "Autumn Tree · Fiery Crimson & Gold Maple",
      camera: { theta: 0.48, phi: 1.24, radius: 7.2, target: [0, 2.45, 0] },
      build: buildMapleTree
    },
    cypress_tree: {
      name: "Cypress Tree",
      latin: "Cupressus sempervirens",
      color: "#1f4d36",
      sub: "Conifer · Flamed-Columnar Tuscan Cypress",
      camera: { theta: 0.44, phi: 1.24, radius: 6.8, target: [0, 2.30, 0] },
      build: buildCypressTree
    },
    large_rock: {
      name: "Large Rock",
      latin: "Stratified Granite Monolith",
      color: "#9a9890",
      sub: "Geology · Lichen-Dappled Pasture Boulder",
      camera: { theta: 0.50, phi: 1.16, radius: 3.7, target: [0, 0.58, 0] },
      build: buildLargeRock
    },
    small_rock: {
      name: "Small Rock",
      latin: "River Cobbles & Slate Stones",
      color: "#767b7f",
      sub: "Geology · Cluster of 9 Varied Fieldstones",
      camera: { theta: 0.48, phi: 1.04, radius: 3.0, target: [0, 0.26, 0] },
      build: buildSmallRock
    },
    mossy_rock: {
      name: "Mossy Rock",
      latin: "Woodland Moss-Capped Granite",
      color: "#4c8529",
      sub: "Geology · Cushion Moss, Ferns & Pin Fungi",
      camera: { theta: 0.48, phi: 1.14, radius: 3.3, target: [0, 0.46, 0] },
      build: buildMossyRock
    },
    fallen_log: {
      name: "Fallen Log",
      latin: "Hollow Moss-Draped Oak Trunk",
      color: "#6b4f34",
      sub: "Forest Floor · Bracket Polypores & Ferns",
      camera: { theta: 0.46, phi: 1.14, radius: 3.7, target: [0, 0.44, 0] },
      build: buildFallenLog
    },
    tree_stump: {
      name: "Tree Stump",
      latin: "Felled Ancient Woodland Oak",
      color: "#b4824c",
      sub: "Forest Floor · Annual Rings & Fresh Sprout",
      camera: { theta: 0.50, phi: 1.12, radius: 3.4, target: [0, 0.52, 0] },
      build: buildTreeStump
    },
    mushroom_cluster: {
      name: "Mushroom Cluster",
      latin: "Amanita muscaria & Toadstools",
      color: "#c8201e",
      sub: "Fungi · 13-Cap Mossy Fairy-Ring Cluster",
      camera: { theta: 0.46, phi: 1.14, radius: 2.9, target: [0, 0.48, 0] },
      build: buildMushroomCluster
    },
    wild_grass: {
      name: "Wild Grass",
      latin: "Mixed Meadow Grass Tuft",
      color: "#5ca235",
      sub: "Flora · Dense Arching 3D Meadow Blades",
      camera: { theta: 0.46, phi: 1.16, radius: 2.9, target: [0, 0.46, 0] },
      build: buildWildGrass
    },
    fern: {
      name: "Fern",
      latin: "Dryopteris filix-mas",
      color: "#3f822b",
      sub: "Woodland Flora · 14 Pinnate Fronds & Fiddleheads",
      camera: { theta: 0.46, phi: 1.10, radius: 3.3, target: [0, 0.46, 0] },
      build: buildFern
    },
    bush: {
      name: "Bush",
      latin: "Ornamental Woodland Hedgerow",
      color: "#37722c",
      sub: "Shrub · Layered Cupped 3D Leaf Foliage",
      camera: { theta: 0.48, phi: 1.18, radius: 3.4, target: [0, 0.62, 0] },
      build: buildBush
    },
    wildflowers: {
      name: "Wildflowers",
      latin: "Alpine-Meadow Bouquet Clump",
      color: "#e64a32",
      sub: "Flora · Daisies, Poppies, Cosmos & Buttercups",
      camera: { theta: 0.48, phi: 1.14, radius: 3.1, target: [0, 0.54, 0] },
      build: buildWildflowers
    },
    tall_grass: {
      name: "Tall Grass",
      latin: "Plumed Switchgrass & Pampas",
      color: "#e4d8ba",
      sub: "Prairie Flora · Arching Stand & 11 Plumes",
      camera: { theta: 0.48, phi: 1.22, radius: 4.3, target: [0, 1.08, 0] },
      build: buildTallGrass
    },
    cattails: {
      name: "Cattails",
      latin: "Typha latifolia",
      color: "#5e341e",
      sub: "Wetland Flora · Sedge & 11 Velvety Cattails",
      camera: { theta: 0.48, phi: 1.22, radius: 4.1, target: [0, 0.96, 0] },
      build: buildCattails
    },
    reed_plants: {
      name: "Reed Plants",
      latin: "Phragmites australis",
      color: "#b8b0a2",
      sub: "Wetland Flora · Jointed Reeds & Silky Tassels",
      camera: { theta: 0.48, phi: 1.22, radius: 4.3, target: [0, 1.04, 0] },
      build: buildReedPlants
    },
    nature_water_lily: {
      name: "Water Lily",
      latin: "Blooming Star Lotus Pair",
      color: "#f7dfd0",
      sub: "Aquatic Flora · Two Blooms & Notched Pads",
      camera: { theta: 0.46, phi: 1.02, radius: 2.9, target: [0, 0.24, 0] },
      build: buildNatureWaterLily
    },
    nature_lily_pad: {
      name: "Lily Pad",
      latin: "Floating Aquatic Pad Mosaic",
      color: "#3c7a36",
      sub: "Aquatic Flora · 6 Notched Pads & Dewdrops",
      camera: { theta: 0.46, phi: 0.98, radius: 2.9, target: [0, 0.22, 0] },
      build: buildNatureLilyPad
    },
    fallen_leaves: {
      name: "Fallen Leaves",
      latin: "Autumn Forest-Floor Leaf Drift",
      color: "#d4371c",
      sub: "Ground Cover · Curled Crimson & Gold Leaves",
      camera: { theta: 0.48, phi: 0.96, radius: 3.1, target: [0, 0.20, 0] },
      build: buildFallenLeaves
    },
    dry_branches: {
      name: "Dry Branches",
      latin: "Driftwood & Windfall Kindling",
      color: "#a9a093",
      sub: "Forest Floor · 14 Forked Weathered Branches",
      camera: { theta: 0.48, phi: 1.06, radius: 3.3, target: [0, 0.30, 0] },
      build: buildDryBranches
    },
    wild_berry_bush: {
      name: "Wild Berry Bush",
      latin: "Woodland Bramble & Wild Berries",
      color: "#c8162b",
      sub: "Shrub · Thorny Stems, Ruby & Indigo Berries",
      camera: { theta: 0.48, phi: 1.18, radius: 3.4, target: [0, 0.62, 0] },
      build: buildWildBerryBush
    }
  });
})();

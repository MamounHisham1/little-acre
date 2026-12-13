(() => {
  "use strict";

  const raw = (fn) => (window.HP && window.HP.raw ? window.HP.raw(fn) : fn());

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function setGeoIndex(geo, indices) {
    const arr = indices.length > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    geo.setIndex(new THREE.BufferAttribute(arr, 1));
    return geo;
  }

  function safeQuatFromUnitVectors(from, to) {
    const q = new THREE.Quaternion();
    const d = from.dot(to);
    if (d < -0.9999) {
      const axis = Math.abs(from.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      axis.cross(from).normalize();
      q.setFromAxisAngle(axis, Math.PI);
    } else {
      q.setFromUnitVectors(from, to);
    }
    return q;
  }

  function makeCanvasTex(w, h, drawFn, repX = 1, repY = 1, isColor = true) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    if (repX !== 1 || repY !== 1) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX, repY);
    }
    return tex;
  }

  function createTaperedBranchGeometry(points, rStart, rEnd, tubularSegs, radialSegs, opts = {}) {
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
      const q = safeQuatFromUnitVectors(tangents[i - 1], tangents[i]);
      n = n.clone().applyQuaternion(q).normalize();
      b = new THREE.Vector3().crossVectors(tangents[i], n).normalize();
      normals.push(n);
      binormals.push(b);
    }

    const positions = [];
    const uvs = [];
    const indices = [];
    const flare = opts.flare || 0;
    const gnarl = opts.gnarl ?? 0.05;
    const twist = opts.twist || 0;
    const flute = opts.flute || 0;
    const uvU = opts.uvU || 1.0;
    const uvV = opts.uvV || 2.0;
    const ringAmp = opts.ringAmp || 0;
    const ringFreq = opts.ringFreq || 48;

    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      let radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(Math.max(0, t), 0.92));
      if (flare > 0 && t < 0.24) {
        const ft = 1 - t / 0.24;
        radius *= 1 + flare * ft * ft;
      }
      if (ringAmp > 0) {
        radius *= 1 + ringAmp * Math.sin(t * Math.PI * ringFreq);
      }
      const center = sampled[i];
      const nr = normals[i];
      const bn = binormals[i];

      for (let j = 0; j <= radialSegs; j++) {
        const uFrac = j / radialSegs;
        const theta = uFrac * Math.PI * 2;
        const rootLobe = flare > 0 && t < 0.24 ? 1 + 0.18 * (1 - t / 0.24) * Math.cos(theta * 5 + 0.35 + t * twist) : 1;
        const fluteMod = flute > 0 ? 1 + flute * Math.sin(theta * 4 + t * twist * 3.2) * (0.45 + 0.55 * Math.sin(t * Math.PI)) : 1;
        const gnarlMod = 1 + gnarl * Math.sin(theta * 3 + t * 9.5 + twist) * Math.sin(t * Math.PI);
        const rr = Math.max(0.001, radius * rootLobe * fluteMod * gnarlMod);
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        positions.push(
          center.x + rr * (cos * nr.x + sin * bn.x),
          center.y + rr * (cos * nr.y + sin * bn.y),
          center.z + rr * (cos * nr.z + sin * bn.z)
        );
        uvs.push(uFrac * uvU, t * uvV);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const bIdx = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, d, bIdx, bIdx, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return { geo, curve };
  }

  function createCurvedCardGeo(width = 1.0, height = 1.0, camber = 0.17, segs = 4) {
    const geo = raw(() => new THREE.PlaneGeometry(width, height, segs, segs));
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const nx = x / (width * 0.5);
      const ny = y / (height * 0.5);
      const r2 = nx * nx + ny * ny;
      pos.setZ(i, camber * (1.0 - Math.min(r2, 1.45) * 0.65));
      const v = new THREE.Vector3(nx * 0.58, ny * 0.58 + 0.25, 1.0).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  function makeRawLathe(profileFn, radialSegs = 20, steps = 16) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [r, y] = profileFn(t);
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return raw(() => new THREE.LatheGeometry(pts, radialSegs));
  }

  function makeSculptedLeafGeo(len, wid, arch = 0.08, droop = 0.12, cup = 0.16, rippleAmp = 0.008, segL = 10, segW = 4) {
    const geo = raw(() => new THREE.PlaneGeometry(len, wid, segL, segW));
    geo.translate(len * 0.5, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z0 = pos.getY(i);
      const t = THREE.MathUtils.clamp(x / Math.max(1e-4, len), 0, 1);
      const s = z0 / Math.max(1e-4, wid * 0.5);
      const sAbs = Math.abs(s);
      const env = Math.sin(Math.pow(t, 0.68) * Math.PI);
      const z = z0 * env;
      const archY = Math.sin(t * Math.PI * 0.85) * arch - Math.pow(t, 2.0) * droop;
      const cupY = Math.abs(z) * cup - sAbs * sAbs * wid * 0.04;
      const ripple = Math.sin(t * Math.PI * 7.0) * rippleAmp * sAbs * env;
      pos.setXYZ(i, x, archY + cupY + ripple, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // =========================================================================
  // PROCEDURAL BARK MATERIALS
  // =========================================================================
  const barkCache = {};
  function getBarkMaterial(style) {
    if (barkCache[style]) return barkCache[style];
    const size = 256;
    const r = mulberry32(style.split("").reduce((a, ch) => a * 33 + ch.charCodeAt(0), 193));

    const palettes = {
      avocado: { base: "#4b392c", dark: "#2d2119", light: "#6b5442", rough: 0.88, bump: 0.04 },
      olive: { base: "#8b8980", dark: "#5b5951", light: "#b6b3a8", rough: 0.90, bump: 0.052, twist: true },
      plum: { base: "#473731", dark: "#2b201c", light: "#685249", rough: 0.82, bump: 0.036, lenticel: true },
      apricot: { base: "#5e463a", dark: "#3b2a22", light: "#826454", rough: 0.85, bump: 0.038, lenticel: true },
      guava: { base: "#c29c76", dark: "#8e6243", light: "#dfd0b4", rough: 0.62, bump: 0.018, mottled: true },
      date_palm: { base: "#725b43", dark: "#433425", light: "#9a7e5e", rough: 0.93, bump: 0.06, diamond: true },
      citrus: { base: "#666255", dark: "#454238", light: "#868171", rough: 0.84, bump: 0.032 },
      blueberry: { base: "#6b513e", dark: "#463325", light: "#8d6d56", rough: 0.88, bump: 0.03 },
      raspberry: { base: "#7b4332", dark: "#542a1f", light: "#a1604a", rough: 0.78, bump: 0.024 },
      blackberry: { base: "#4f5534", dark: "#5c2b35", light: "#6e7348", rough: 0.74, bump: 0.022 },
      coffee: { base: "#7c7060", dark: "#584f42", light: "#9e907e", rough: 0.80, bump: 0.025 },
      cocoa: { base: "#694f3e", dark: "#453226", light: "#8d6f5b", rough: 0.84, bump: 0.036, dappled: true },
      almond: { base: "#4f4640", dark: "#2f2925", light: "#71665e", rough: 0.88, bump: 0.044 },
      walnut: { base: "#77746e", dark: "#46443f", light: "#a4a098", rough: 0.92, bump: 0.056, deepFurrow: true }
    };
    const p = palettes[style] || palettes.avocado;

    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const bc = document.createElement("canvas");
    bc.width = bc.height = size;
    const bctx = bc.getContext("2d");

    ctx.fillStyle = p.base;
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, size, size);

    if (p.mottled) {
      // Peeling smooth pale tan-copper guava patches
      const patchCols = ["#9b6746", "#d7c3a3", "#b88a63", "#a9a684", "#81553a", "#e1d4bc"];
      for (let i = 0; i < 64; i++) {
        const px = r() * size;
        const py = r() * size;
        const rx = 14 + r() * 34;
        const ry = 22 + r() * 52;
        const ang = (r() - 0.5) * 0.5;
        ctx.fillStyle = patchCols[Math.floor(r() * patchCols.length)];
        ctx.globalAlpha = 0.68;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, ang, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(86,52,32,0.45)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        bctx.fillStyle = r() < 0.5 ? "#9e9e9e" : "#666666";
        bctx.globalAlpha = 0.45;
        bctx.beginPath();
        bctx.ellipse(px, py, rx, ry, ang, 0, Math.PI * 2);
        bctx.fill();
      }
      ctx.globalAlpha = 1;
      bctx.globalAlpha = 1;
    } else if (p.diamond) {
      // Interlocking diamond leaf-scar armor for date palm
      const dw = 32, dh = 24;
      for (let row = -1; row <= size / dh + 1; row++) {
        const ox = (row % 2) * (dw * 0.5);
        for (let col = -1; col <= size / dw + 1; col++) {
          const cx = col * dw + ox;
          const cy = row * dh;
          ctx.fillStyle = (row + col) % 2 === 0 ? p.base : "#67513b";
          ctx.beginPath();
          ctx.moveTo(cx, cy - dh * 0.55);
          ctx.lineTo(cx + dw * 0.52, cy);
          ctx.lineTo(cx, cy + dh * 0.55);
          ctx.lineTo(cx - dw * 0.52, cy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = p.dark;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.strokeStyle = p.light;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx - dw * 0.36, cy - dh * 0.14);
          ctx.lineTo(cx, cy - dh * 0.4);
          ctx.lineTo(cx + dw * 0.36, cy - dh * 0.14);
          ctx.stroke();

          bctx.fillStyle = "#c8c8c8";
          bctx.beginPath();
          bctx.moveTo(cx, cy - dh * 0.45);
          bctx.lineTo(cx + dw * 0.42, cy);
          bctx.lineTo(cx, cy + dh * 0.45);
          bctx.lineTo(cx - dw * 0.42, cy);
          bctx.closePath();
          bctx.fill();
          bctx.strokeStyle = "#323232";
          bctx.lineWidth = 3.5;
          bctx.stroke();
        }
      }
    } else {
      const count = p.deepFurrow ? 260 : 210;
      for (let i = 0; i < count; i++) {
        const x = r() * size;
        const y = r() * size;
        const w = p.deepFurrow ? 3 + r() * 7 : 2 + r() * 6;
        const h = 28 + r() * 82;
        const isDark = r() < 0.54;
        ctx.save();
        bctx.save();
        if (p.twist) {
          ctx.translate(x, y);
          ctx.rotate(0.24 + (r() - 0.5) * 0.14);
          ctx.translate(-x, -y);
          bctx.translate(x, y);
          bctx.rotate(0.24 + (r() - 0.5) * 0.14);
          bctx.translate(-x, -y);
        }
        ctx.fillStyle = isDark ? p.dark : p.light;
        ctx.globalAlpha = p.deepFurrow ? 0.52 : 0.38;
        ctx.fillRect(x, y, w, h);
        if (y + h > size) ctx.fillRect(x, y - size, w, h);
        bctx.fillStyle = isDark ? "#383838" : "#c8c8c8";
        bctx.globalAlpha = p.deepFurrow ? 0.54 : 0.36;
        bctx.fillRect(x, y, w, h);
        if (y + h > size) bctx.fillRect(x, y - size, w, h);
        ctx.restore();
        bctx.restore();
      }
      if (p.dappled) {
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(155,148,118,0.22)" : "rgba(74,48,32,0.25)";
          ctx.beginPath();
          ctx.ellipse(r() * size, r() * size, 6 + r() * 14, 5 + r() * 11, r() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (p.lenticel) {
        for (let i = 0; i < 58; i++) {
          const lx = r() * size, ly = r() * size, lw = 12 + r() * 32;
          ctx.fillStyle = "rgba(196,158,132,0.42)";
          ctx.fillRect(lx, ly, lw, 2.2);
          bctx.fillStyle = "rgba(210,210,210,0.48)";
          bctx.fillRect(lx, ly, lw, 2.2);
        }
      }
    }

    for (let i = 0; i < 620; i++) {
      ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.06)";
      ctx.fillRect(r() * size, r() * size, 2, 2);
    }

    const albedo = new THREE.CanvasTexture(c);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
    const bump = new THREE.CanvasTexture(bc);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;

    const mat = new THREE.MeshStandardMaterial({
      map: albedo,
      bumpMap: bump,
      bumpScale: p.bump,
      roughness: p.rough,
      metalness: 0.02
    });
    barkCache[style] = mat;
    return mat;
  }

  // =========================================================================
  // PROCEDURAL FOLIAGE CARD MATERIALS
  // =========================================================================
  function drawBotanicalLeaf(ctx, len, wid, shape, c1, c2, veinCol, veinCount = 5) {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, c1);
    grad.addColorStop(0.65, c2);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;

    ctx.beginPath();
    if (shape === "heart") {
      ctx.moveTo(0, len * 0.08);
      ctx.bezierCurveTo(-wid * 0.58, -len * 0.14, -wid * 0.68, len * 0.44, 0, len);
      ctx.bezierCurveTo(wid * 0.68, len * 0.44, wid * 0.58, -len * 0.14, 0, len * 0.08);
    } else if (shape === "lance") {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid * 0.48, len * 0.28, -wid * 0.42, len * 0.72, 0, len);
      ctx.bezierCurveTo(wid * 0.42, len * 0.72, wid * 0.48, len * 0.28, 0, 0);
    } else if (shape === "serrated") {
      const teeth = 6;
      ctx.moveTo(0, 0);
      for (let i = 1; i <= teeth; i++) {
        const t0 = (i - 0.5) / (teeth + 0.6);
        const t1 = i / (teeth + 0.6);
        const w0 = Math.sin(t0 * Math.PI) * wid * 0.56;
        const w1 = Math.sin(t1 * Math.PI) * wid * 0.44;
        ctx.lineTo(-w0, len * t0);
        ctx.lineTo(-w1, len * t1);
      }
      ctx.lineTo(0, len);
      for (let i = teeth; i >= 1; i--) {
        const t0 = (i - 0.5) / (teeth + 0.6);
        const t1 = i / (teeth + 0.6);
        const w0 = Math.sin(t0 * Math.PI) * wid * 0.56;
        const w1 = Math.sin(t1 * Math.PI) * wid * 0.44;
        ctx.lineTo(w1, len * t1);
        ctx.lineTo(w0, len * t0);
      }
      ctx.closePath();
    } else {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid * 0.58, len * 0.24, -wid * 0.52, len * 0.76, 0, len);
      ctx.bezierCurveTo(wid * 0.52, len * 0.76, wid * 0.58, len * 0.24, 0, 0);
    }
    ctx.fill();

    ctx.strokeStyle = "rgba(18,38,14,0.34)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Central midrib & lateral veins
    ctx.strokeStyle = veinCol;
    ctx.lineWidth = shape === "deep_veined" ? 2.5 : 1.7;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, len * 0.92);
    for (let v = 1; v <= veinCount; v++) {
      const vt = v / (veinCount + 1);
      const vw = Math.sin(vt * Math.PI) * wid * 0.39;
      ctx.moveTo(0, len * vt);
      ctx.quadraticCurveTo(-vw * 0.55, len * (vt + 0.05), -vw, len * (vt + 0.11));
      ctx.moveTo(0, len * vt);
      ctx.quadraticCurveTo(vw * 0.55, len * (vt + 0.05), vw, len * (vt + 0.11));
    }
    ctx.stroke();
    ctx.restore();
  }

  const foliageCache = {};
  function getFoliageMaterial(style) {
    if (foliageCache[style]) return foliageCache[style];
    const r = mulberry32(style.split("").reduce((a, ch) => a * 41 + ch.charCodeAt(0), 509));

    const cfgMap = {
      avocado: { shape: "oval", count: 22, len: [108, 152], wid: [54, 76], c1: "#194518", c2: "#337126", vein: "#86b95b", rough: 0.42 },
      olive: { shape: "lance", count: 44, len: [72, 108], wid: [16, 24], c1: "#586d4c", c2: "#8fa284", silver: "#b9c5b0", vein: "#cfd8c6", rough: 0.68 },
      plum: { shape: "serrated", count: 26, len: [78, 114], wid: [44, 62], c1: "#285821", c2: "#4b8a36", vein: "#8bc067", rough: 0.64 },
      apricot: { shape: "heart", count: 24, len: [82, 118], wid: [62, 86], c1: "#336d24", c2: "#60a13a", vein: "#a5cf72", rough: 0.62, roseStem: true },
      guava: { shape: "deep_veined", count: 20, len: [106, 144], wid: [56, 78], c1: "#215a24", c2: "#418b37", vein: "#9fd07c", rough: 0.58, veins: 8 },
      grapefruit: { shape: "oval", count: 24, len: [96, 134], wid: [52, 74], c1: "#1c541a", c2: "#3a842b", vein: "#8cc460", rough: 0.42, blossoms: 3 },
      lime: { shape: "oval", count: 28, len: [74, 106], wid: [42, 60], c1: "#24661d", c2: "#4ca332", vein: "#a0d86c", rough: 0.44, blossoms: 4 },
      blueberry: { shape: "oval", count: 38, len: [48, 72], wid: [26, 38], c1: "#235426", c2: "#3f7d3a", flush: "#a6383a", vein: "#89bc74", rough: 0.56 },
      raspberry: { shape: "serrated", count: 26, len: [76, 110], wid: [48, 68], c1: "#347224", c2: "#5fa83a", vein: "#a7db76", rough: 0.66 },
      blackberry: { shape: "serrated", count: 26, len: [82, 118], wid: [52, 74], c1: "#1d521e", c2: "#387e30", vein: "#83bc64", rough: 0.56 },
      cocoa: { shape: "deep_veined", count: 16, len: [138, 184], wid: [60, 84], c1: "#1e511c", c2: "#3d7f2c", flush: "#9e5c34", vein: "#98c668", rough: 0.50, veins: 9 },
      almond: { shape: "lance", count: 34, len: [84, 122], wid: [22, 32], c1: "#376e28", c2: "#63a041", vein: "#a8d27a", rough: 0.64, blossoms: 6, pinkBlossom: true },
      walnut: { shape: "pinnate", count: 6, len: [95, 122], wid: [46, 58], c1: "#295b21", c2: "#4f8d36", vein: "#99c970", rough: 0.66 }
    };
    const cfg = cfgMap[style] || cfgMap.avocado;

    const tex = makeCanvasTex(512, 512, (ctx) => {
      ctx.strokeStyle = cfg.roseStem ? "#6e423b" : "#4d3c2b";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(256, 468);
      ctx.quadraticCurveTo(252, 336, 256, 200);
      ctx.moveTo(256, 360);
      ctx.quadraticCurveTo(194, 294, 134, 206);
      ctx.moveTo(256, 332);
      ctx.quadraticCurveTo(322, 276, 382, 194);
      ctx.stroke();

      if (cfg.shape === "pinnate") {
        // Compound 7-leaflet walnut sprays
        const rachisAngles = [-1.05, -0.52, -0.04, 0.48, 1.02, -1.48, 1.48];
        rachisAngles.forEach((ra, idx) => {
          const ox = 256 + Math.sin(ra) * (idx > 4 ? 38 : 22);
          const oy = 328 - (idx % 3) * 34;
          const rLen = 158 + r() * 42;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(ra + Math.PI);
          ctx.strokeStyle = "#5c6f32";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, rLen);
          ctx.stroke();
          for (let pair = 0; pair < 3; pair++) {
            const py = 36 + pair * (rLen * 0.27);
            const ll = 58 + pair * 12 + r() * 10;
            const lw = ll * 0.50;
            [-1, 1].forEach((sd) => {
              ctx.save();
              ctx.translate(0, py);
              ctx.rotate(sd * (1.08 + r() * 0.16));
              drawBotanicalLeaf(ctx, ll, lw, "oval", cfg.c1, cfg.c2, cfg.vein, 5);
              ctx.restore();
            });
          }
          ctx.save();
          ctx.translate(0, rLen - 6);
          drawBotanicalLeaf(ctx, 84, 42, "oval", cfg.c1, cfg.c2, cfg.vein, 6);
          ctx.restore();
          ctx.restore();
        });
      } else {
        for (let i = 0; i < cfg.count; i++) {
          const ang = (i / cfg.count) * Math.PI * 2 + (r() - 0.5) * 0.42;
          const rad = 22 + r() * 114;
          const x = 256 + Math.cos(ang) * rad * 0.9;
          const y = 258 + Math.sin(ang) * rad * 0.88;
          const len = cfg.len[0] + r() * (cfg.len[1] - cfg.len[0]);
          const wid = cfg.wid[0] + r() * (cfg.wid[1] - cfg.wid[0]);
          const rot = ang - Math.PI / 2 + (r() - 0.5) * 0.58;

          let c1 = cfg.c1;
          let c2 = cfg.c2;
          if (cfg.silver && r() < 0.42) {
            c1 = "#84987a";
            c2 = cfg.silver;
          } else if (cfg.flush && r() < 0.25) {
            c1 = style === "blueberry" ? "#6c2b2c" : "#784122";
            c2 = cfg.flush;
          }

          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(rot);
          drawBotanicalLeaf(ctx, len, wid, cfg.shape, c1, c2, cfg.vein, cfg.veins || 5);
          ctx.restore();
        }
      }

      if (cfg.blossoms > 0) {
        for (let b = 0; b < cfg.blossoms; b++) {
          const bx = 122 + r() * 268;
          const by = 104 + r() * 256;
          ctx.save();
          ctx.translate(bx, by);
          for (let p = 0; p < 5; p++) {
            ctx.save();
            ctx.rotate((p / 5) * Math.PI * 2);
            ctx.fillStyle = cfg.pinkBlossom ? (p % 2 === 0 ? "#fde7ee" : "#fff7fa") : "#fffdf5";
            ctx.beginPath();
            ctx.ellipse(0, 11, 6, 10.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = cfg.pinkBlossom ? "#d9758d" : "#f2cb4b";
          ctx.beginPath();
          ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    });

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      roughness: cfg.rough,
      metalness: 0.02
    });
    foliageCache[style] = mat;
    return mat;
  }

  // =========================================================================
  // FRUIT SKINS & GEOMETRIES
  // =========================================================================
  const greenPedicelMat = new THREE.MeshStandardMaterial({ color: 0x4c7c29, roughness: 0.68 });
  const darkStemMat = new THREE.MeshStandardMaterial({ color: 0x4c3a28, roughness: 0.88 });
  const calyxGreenMat = new THREE.MeshStandardMaterial({ color: 0x3b6720, roughness: 0.72 });

  const fruitMatCache = {};
  function getFruitMat(style) {
    if (fruitMatCache[style]) return fruitMatCache[style];
    const r = mulberry32(style.split("").reduce((a, ch) => a * 29 + ch.charCodeAt(0), 911));
    let mat;

    if (style === "avocado") {
      const albedo = makeCanvasTex(192, 192, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#243b18");
        g.addColorStop(0.55, "#1b2e13");
        g.addColorStop(1, "#14220f");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(62,96,36,0.34)" : "rgba(10,18,7,0.42)";
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 1.2 + r() * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      const bump = makeCanvasTex(192, 192, (ctx, w, h) => {
        ctx.fillStyle = "#7a7a7a";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1100; i++) {
          ctx.fillStyle = r() < 0.55 ? "#d8d8d8" : "#3a3a3a";
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 1.4 + r() * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 1, 1, false);
      mat = new THREE.MeshStandardMaterial({ map: albedo, bumpMap: bump, bumpScale: 0.045, roughness: 0.52, metalness: 0.03 });
    } else if (style === "olive_green" || style === "olive_purple") {
      const isPurp = style === "olive_purple";
      const albedo = makeCanvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, isPurp ? "#4e2847" : "#7e9a45");
        g.addColorStop(0.6, isPurp ? "#2c172b" : "#678234");
        g.addColorStop(1, isPurp ? "#1d0f1e" : "#536b28");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 120; i++) {
          ctx.fillStyle = "rgba(225,235,195,0.22)";
          ctx.fillRect(r() * w, r() * h, 1.5, 1.5);
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.34, metalness: 0.04 });
    } else if (style === "plum") {
      const albedo = makeCanvasTex(192, 192, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#472569");
        g.addColorStop(0.55, "#2f174c");
        g.addColorStop(1, "#200f36");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // Powdery indigo-lavender waxy bloom dusting
        for (let i = 0; i < 190; i++) {
          ctx.fillStyle = "rgba(176,166,224,0.12)";
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 6 + r() * 18, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      mat = new THREE.MeshPhysicalMaterial({ map: albedo, roughness: 0.36, clearcoat: 0.52, clearcoatRoughness: 0.38 });
    } else if (style === "apricot") {
      const albedo = makeCanvasTex(192, 192, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, "#f5aa38");
        g.addColorStop(0.58, "#f28e2b");
        g.addColorStop(1, "#e25d41");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        const rg = ctx.createRadialGradient(w * 0.68, h * 0.38, 6, w * 0.68, h * 0.38, 68);
        rg.addColorStop(0, "rgba(226, 72, 62, 0.72)");
        rg.addColorStop(1, "rgba(226, 72, 62, 0)");
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(255,235,190,0.14)" : "rgba(185,78,34,0.10)";
          ctx.fillRect(r() * w, r() * h, 2, 2);
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.64, metalness: 0.01 });
    } else if (style === "guava") {
      const albedo = makeCanvasTex(192, 192, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#8fb83d");
        g.addColorStop(0.55, "#c5cf48");
        g.addColorStop(1, "#d9cf59");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        const bg = ctx.createRadialGradient(w * 0.35, h * 0.52, 4, w * 0.35, h * 0.52, 54);
        bg.addColorStop(0, "rgba(232,148,128,0.36)");
        bg.addColorStop(1, "rgba(232,148,128,0)");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 240; i++) {
          ctx.fillStyle = "rgba(104,118,42,0.22)";
          ctx.fillRect(r() * w, r() * h, 2, 2);
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.48, metalness: 0.02 });
    } else if (style === "grapefruit") {
      const albedo = makeCanvasTex(192, 192, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#f5be3d");
        g.addColorStop(0.55, "#f7a24a");
        g.addColorStop(1, "#f2c54a");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        const bg = ctx.createRadialGradient(w * 0.58, h * 0.48, 8, w * 0.58, h * 0.48, 78);
        bg.addColorStop(0, "rgba(232, 92, 98, 0.72)");
        bg.addColorStop(1, "rgba(232, 92, 98, 0)");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 650; i++) {
          ctx.fillStyle = "rgba(195,92,42,0.16)";
          ctx.fillRect(r() * w, r() * h, 1.8, 1.8);
        }
      });
      mat = new THREE.MeshPhysicalMaterial({ map: albedo, roughness: 0.40, clearcoat: 0.42, clearcoatRoughness: 0.34 });
    } else if (style === "lime") {
      const albedo = makeCanvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#3b9621");
        g.addColorStop(0.6, "#57ba26");
        g.addColorStop(1, "#79cf2e");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = "rgba(28,82,14,0.18)";
          ctx.fillRect(r() * w, r() * h, 1.5, 1.5);
        }
      });
      mat = new THREE.MeshPhysicalMaterial({ map: albedo, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.28 });
    } else if (style === "almond_hull") {
      const albedo = makeCanvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#9ab082");
        g.addColorStop(0.6, "#a8be91");
        g.addColorStop(1, "#8ca374");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 450; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(224,234,210,0.22)" : "rgba(96,118,78,0.16)";
          ctx.fillRect(r() * w, r() * h, 2, 2);
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.88, metalness: 0.0 });
    } else if (style === "almond_shell") {
      const albedo = makeCanvasTex(128, 128, (ctx, w, h) => {
        ctx.fillStyle = "#c49a68";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 220; i++) {
          ctx.fillStyle = "rgba(104,68,34,0.58)";
          ctx.beginPath();
          ctx.ellipse(r() * w, r() * h, 1.5 + r() * 1.6, 2.2 + r() * 2.5, r() * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.82 });
    } else if (style === "walnut_hull") {
      const albedo = makeCanvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#698732");
        g.addColorStop(0.6, "#587628");
        g.addColorStop(1, "#486320");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 280; i++) {
          ctx.fillStyle = r() < 0.72 ? "rgba(202,220,144,0.44)" : "rgba(56,64,26,0.34)";
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 1.2 + r() * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.72 });
    } else if (style === "walnut_shell") {
      const albedo = makeCanvasTex(128, 128, (ctx, w, h) => {
        ctx.fillStyle = "#8f653c";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 160; i++) {
          ctx.strokeStyle = r() < 0.55 ? "rgba(72,44,20,0.58)" : "rgba(186,144,98,0.42)";
          ctx.lineWidth = 2;
          const x = r() * w, y = r() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + (r() - 0.5) * 18, y + (r() - 0.5) * 18, x + (r() - 0.5) * 26, y + (r() - 0.5) * 26);
          ctx.stroke();
        }
      });
      mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.80 });
    }
    fruitMatCache[style] = mat;
    return mat;
  }

  const fruitGeoCache = {};
  function getFruitGeo(style) {
    if (fruitGeoCache[style]) return fruitGeoCache[style];
    let geo;
    if (style === "avocado") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        const pear = t < 0.52 ? 1.05 * Math.sin(a) : (0.50 + 0.50 * (1 - (t - 0.52) / 0.48)) * Math.sin(a);
        return [pear * 0.88, -Math.cos(a) * 1.24];
      }, 20, 16);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const bump = 1 + 0.032 * Math.sin(x * 16 + y * 13) * Math.cos(z * 16 - y * 11);
        pos.setXYZ(i, x * bump, y, z * bump);
      }
      geo.computeVertexNormals();
    } else if (style === "olive") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        return [Math.sin(a) * 0.68, -Math.cos(a) * 1.05];
      }, 14, 12);
    } else if (style === "plum") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        let y = -Math.cos(a) * 1.08;
        if (t > 0.86) y -= 0.14 * Math.pow((t - 0.86) / 0.14, 2);
        return [Math.sin(a) * 0.86, y];
      }, 18, 14);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const ang = Math.atan2(z, x);
        const cleft = Math.exp(-Math.pow(ang * 2.8, 2)) * 0.08 * Math.max(0, 1 - y * y * 0.7);
        pos.setX(i, x * (1 - cleft));
      }
      geo.computeVertexNormals();
    } else if (style === "apricot") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        let y = -Math.cos(a) * 0.96;
        if (t > 0.84) y -= 0.16 * Math.pow((t - 0.84) / 0.16, 2);
        return [Math.sin(a) * 0.98, y];
      }, 18, 14);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const ang = Math.atan2(z, x);
        const cleft = Math.exp(-Math.pow(ang * 2.5, 2)) * 0.11 * Math.max(0, 1 - y * y * 0.68);
        pos.setX(i, x * (1 - cleft));
      }
      geo.computeVertexNormals();
    } else if (style === "guava") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        const env = 0.98 - 0.18 * Math.pow(t, 1.5);
        return [Math.sin(a) * env, -Math.cos(a) * 1.06];
      }, 18, 14);
    } else if (style === "grapefruit") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        return [Math.sin(a) * 1.08, -Math.cos(a) * 0.92];
      }, 18, 14);
    } else if (style === "lime") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        const base = Math.sin(a) * 0.76;
        const nipple = t < 0.17 ? 0.17 * Math.sin((t / 0.17) * Math.PI) : 0;
        return [base + nipple, -Math.cos(a) * 1.12];
      }, 16, 14);
    } else if (style === "almond") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        const tip = Math.pow(Math.max(0, t), 0.78);
        return [Math.sin(a) * (0.76 - 0.18 * (1 - tip)), -Math.cos(a) * 1.15];
      }, 16, 12);
      geo.scale(1.0, 1.0, 0.72);
    } else if (style === "walnut_hull") {
      geo = makeRawLathe((t) => {
        const a = t * Math.PI;
        return [Math.sin(a) * 0.96, -Math.cos(a) * 1.0];
      }, 16, 12);
    }
    fruitGeoCache[style] = geo;
    return geo;
  }

  const tinyPedicelGeo = raw(() => new THREE.CylinderGeometry(0.055, 0.085, 0.56, 6));
  const tinyCalyxBtnGeo = raw(() => new THREE.CylinderGeometry(0.18, 0.24, 0.14, 6));
  const guavaSepalGeo = raw(() => new THREE.ConeGeometry(0.11, 0.34, 5));

  function createFruitUnit(style, rng) {
    const g = new THREE.Group();
    if (style === "olive") {
      const geo = getFruitGeo("olive");
      const mG = getFruitMat("olive_green");
      const mP = getFruitMat("olive_purple");
      [-1, 1].forEach((side) => {
        const stalk = new THREE.Mesh(tinyPedicelGeo, greenPedicelMat);
        stalk.position.set(side * 0.36, 0.56, 0);
        stalk.rotation.z = side * 0.42;
        stalk.scale.set(0.7, 2.2, 0.7);
        g.add(stalk);
        const body = new THREE.Mesh(geo, rng() < 0.44 ? mP : mG);
        body.position.set(side * 0.68, -0.55 - (side > 0 ? 0.16 : 0), side * 0.12);
        body.rotation.z = side * -0.16;
        body.castShadow = body.receiveShadow = true;
        g.add(body);
      });
      return g;
    }
    if (style === "grapefruit") {
      const geo = getFruitGeo("grapefruit");
      const mat = getFruitMat("grapefruit");
      const count = rng() < 0.55 ? 2 : 3;
      const offs = count === 2
        ? [[-0.86, 0, 0.1], [0.86, -0.22, -0.12]]
        : [[-0.92, 0.04, 0.36], [0.92, -0.10, 0.28], [0.02, -0.34, -0.82]];
      offs.forEach(([ox, oy, oz]) => {
        const b = new THREE.Mesh(geo, mat);
        b.position.set(ox, oy, oz);
        b.scale.setScalar(0.86 + rng() * 0.16);
        b.castShadow = b.receiveShadow = true;
        g.add(b);
        const btn = new THREE.Mesh(tinyCalyxBtnGeo, calyxGreenMat);
        btn.position.set(ox, oy + 0.82, oz);
        g.add(btn);
      });
      return g;
    }
    if (style === "almond") {
      const geo = getFruitGeo("almond");
      const hull = new THREE.Mesh(geo, getFruitMat("almond_hull"));
      hull.castShadow = hull.receiveShadow = true;
      g.add(hull);
      if (rng() < 0.42) {
        // Split front seam showing warm tan pitted almond shell
        const seam = new THREE.Mesh(geo, getFruitMat("almond_shell"));
        seam.position.set(0.24, -0.02, 0);
        seam.scale.set(0.84, 0.86, 0.54);
        seam.castShadow = true;
        g.add(seam);
      }
      const st = new THREE.Mesh(tinyPedicelGeo, darkStemMat);
      st.position.y = 1.24;
      g.add(st);
      return g;
    }

    const body = new THREE.Mesh(getFruitGeo(style), getFruitMat(style === "walnut" ? "walnut_hull" : style));
    body.castShadow = body.receiveShadow = true;
    g.add(body);

    if (style === "avocado") {
      const cap = new THREE.Mesh(tinyCalyxBtnGeo, calyxGreenMat);
      cap.position.y = 1.22;
      g.add(cap);
      const ped = new THREE.Mesh(tinyPedicelGeo, greenPedicelMat);
      ped.position.y = 1.78;
      ped.scale.set(1.15, 2.1, 1.15);
      g.add(ped);
    } else if (style === "guava") {
      for (let s = 0; s < 5; s++) {
        const sa = (s / 5) * Math.PI * 2;
        const sep = new THREE.Mesh(guavaSepalGeo, calyxGreenMat);
        sep.position.set(Math.cos(sa) * 0.18, -1.14, Math.sin(sa) * 0.18);
        sep.rotation.set(Math.PI * 0.72, -sa, 0);
        g.add(sep);
      }
      const st = new THREE.Mesh(tinyPedicelGeo, greenPedicelMat);
      st.position.y = 1.22;
      g.add(st);
    } else if (style === "lime") {
      const btn = new THREE.Mesh(tinyCalyxBtnGeo, calyxGreenMat);
      btn.position.y = 1.10;
      g.add(btn);
    } else {
      const st = new THREE.Mesh(tinyPedicelGeo, darkStemMat);
      st.position.y = 1.15;
      g.add(st);
    }
    return g;
  }

  // =========================================================================
  // GENERIC WOODY ORCHARD TREE BUILDER (high-poly calibrated 55k–145k tris)
  // =========================================================================
  function buildWoodyFruitTree(cfg) {
    const r = mulberry32(cfg.seed);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const idleParts = [];

    const barkMat = getBarkMaterial(cfg.barkStyle);
    const leafMat = getFoliageMaterial(cfg.leafStyle);
    const cardGeo = createCurvedCardGeo(cfg.cardSize, cfg.cardSize, 0.18, 4);

    const canopyNodes = [];
    const fruitAnchors = [];
    const primaryCurves = [];
    let trunkCurve = null;

    // 1. Sculpted buttress roots seating down to y = -0.14
    const rootCount = cfg.rootCount || 6;
    for (let i = 0; i < rootCount; i++) {
      const ang = (i / rootCount) * Math.PI * 2 + rr(-0.22, 0.22);
      const rLen = rr(0.62, 1.05) * (cfg.trunkRadius / 0.28);
      const pts = [
        new THREE.Vector3(Math.cos(ang) * cfg.trunkRadius * 0.28, cfg.forkY * 0.34, Math.sin(ang) * cfg.trunkRadius * 0.28),
        new THREE.Vector3(Math.cos(ang) * rLen * 0.56, 0.20, Math.sin(ang) * rLen * 0.56),
        new THREE.Vector3(Math.cos(ang) * rLen, -0.14, Math.sin(ang) * rLen)
      ];
      const { geo } = createTaperedBranchGeometry(pts, cfg.trunkRadius * 0.50, 0.028, 12, 10, {
        gnarl: cfg.gnarl ?? 0.06,
        uvU: 1.1,
        uvV: 1.5
      });
      const m = new THREE.Mesh(geo, barkMat);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }

    // 2. Main trunk(s)
    const leanX = cfg.trunkLean ? cfg.trunkLean[0] : rr(-0.08, 0.08);
    const leanZ = cfg.trunkLean ? cfg.trunkLean[1] : rr(-0.08, 0.08);
    const trunkPts = [
      new THREE.Vector3(0, -0.14, 0),
      new THREE.Vector3(leanX * 0.65, cfg.forkY * 0.34, -leanZ * 0.45),
      new THREE.Vector3(-leanX * 0.32, cfg.forkY * 0.69, leanZ * 0.85),
      new THREE.Vector3(leanX * 0.4, cfg.forkY, leanZ * 0.3)
    ];
    const tBuilt = createTaperedBranchGeometry(trunkPts, cfg.trunkRadius, cfg.trunkRadius * 0.62, 24, 18, {
      flare: cfg.flare ?? 0.54,
      gnarl: cfg.gnarl ?? 0.06,
      twist: cfg.twist || 0,
      flute: cfg.flute || 0,
      uvU: 2.2,
      uvV: 2.6
    });
    trunkCurve = tBuilt.curve;
    const tMesh = new THREE.Mesh(tBuilt.geo, barkMat);
    tMesh.castShadow = tMesh.receiveShadow = true;
    group.add(tMesh);

    // Optional twisted secondary bark cords embracing gnarled trunk (Olive)
    if (cfg.trunkRibs) {
      for (let k = 0; k < cfg.trunkRibs; k++) {
        const baseA = (k / cfg.trunkRibs) * Math.PI * 2;
        const pts = [];
        for (let s = 0; s <= 7; s++) {
          const tt = s / 7;
          const cp = trunkCurve.getPoint(tt);
          const rad = THREE.MathUtils.lerp(cfg.trunkRadius * 0.92, cfg.trunkRadius * 0.48, tt);
          const a = baseA + tt * 2.4;
          pts.push(new THREE.Vector3(cp.x + Math.cos(a) * rad, cp.y, cp.z + Math.sin(a) * rad));
        }
        const { geo } = createTaperedBranchGeometry(pts, cfg.trunkRadius * 0.30, cfg.trunkRadius * 0.14, 16, 10, { gnarl: 0.14 });
        const rm = new THREE.Mesh(geo, barkMat);
        rm.castShadow = rm.receiveShadow = true;
        group.add(rm);
      }
    }

    const forkOrigin = trunkPts[3];
    const boughCount = cfg.boughCount || 6;
    for (let b = 0; b < boughCount; b++) {
      const isLeader = cfg.hasLeader && b === boughCount - 1;
      const az = (b / (cfg.hasLeader ? boughCount - 1 : boughCount)) * Math.PI * 2 + rr(-0.18, 0.18);
      const elev = isLeader ? rr(1.22, 1.38) : rr(cfg.boughElev[0], cfg.boughElev[1]);
      const len = isLeader ? cfg.boughLen[1] * 1.1 : rr(cfg.boughLen[0], cfg.boughLen[1]);
      const dx = Math.cos(az) * Math.cos(elev);
      const dy = Math.sin(elev);
      const dz = Math.sin(az) * Math.cos(elev);

      const p0 = forkOrigin.clone().add(new THREE.Vector3(0, rr(-0.14, 0.05), 0));
      const p1 = p0.clone().add(new THREE.Vector3(dx * len * 0.36 + rr(-0.12, 0.12), dy * len * 0.38, dz * len * 0.36 + rr(-0.12, 0.12)));
      const p2 = p0.clone().add(new THREE.Vector3(dx * len * 0.72 + rr(-0.14, 0.14), dy * len * 0.72, dz * len * 0.72 + rr(-0.14, 0.14)));
      const p3 = p0.clone().add(new THREE.Vector3(dx * len, dy * len, dz * len));

      const r0 = cfg.trunkRadius * (isLeader ? 0.52 : 0.46);
      const { geo: bGeo, curve: bCurve } = createTaperedBranchGeometry([p0, p1, p2, p3], r0, 0.04, 16, 11, {
        gnarl: cfg.gnarl ?? 0.06,
        twist: (cfg.twist || 0) * 0.6,
        uvU: 1.4,
        uvV: 2.2
      });
      primaryCurves.push({ curve: bCurve, r0 });
      const bMesh = new THREE.Mesh(bGeo, barkMat);
      bMesh.castShadow = bMesh.receiveShadow = true;
      group.add(bMesh);

      const secCount = cfg.secPerBough || 3;
      for (let s = 0; s < secCount; s++) {
        const tA = 0.36 + (s / Math.max(1, secCount - 1)) * 0.58;
        const sStart = bCurve.getPoint(tA);
        const sTan = bCurve.getTangent(tA);
        const sAz = az + (s % 2 === 0 ? 1 : -1) * rr(0.36, 0.78);
        const sElev = rr(cfg.secElev[0], cfg.secElev[1]);
        const sLen = rr(cfg.secLen[0], cfg.secLen[1]);
        const sDir = new THREE.Vector3(Math.cos(sAz) * Math.cos(sElev), Math.sin(sElev), Math.sin(sAz) * Math.cos(sElev)).lerp(sTan, 0.25).normalize();
        const sMid = sStart.clone().addScaledVector(sDir, sLen * 0.52);
        const sEnd = sStart.clone().addScaledVector(sDir, sLen);

        const { geo: sGeo, curve: sCurve } = createTaperedBranchGeometry([sStart, sMid, sEnd], 0.052, 0.016, 10, 8, { uvU: 1, uvV: 1.6 });
        const sMesh = new THREE.Mesh(sGeo, barkMat);
        sMesh.castShadow = sMesh.receiveShadow = true;
        group.add(sMesh);
        canopyNodes.push({ pos: sCurve.getPoint(0.76), scale: rr(0.92, 1.24) });

        const twCount = cfg.twigsPerSec || 3;
        for (let tw = 0; tw < twCount; tw++) {
          const tt = 0.34 + (tw / Math.max(1, twCount - 1)) * 0.62;
          const twStart = sCurve.getPoint(tt);
          const twAz = sAz + (tw - 1) * rr(0.45, 0.82);
          const twElev = rr(cfg.twigElev[0], cfg.twigElev[1]);
          const twLen = rr(0.48, 0.88);
          const twDir = new THREE.Vector3(Math.cos(twAz) * Math.cos(twElev), Math.sin(twElev), Math.sin(twAz) * Math.cos(twElev)).normalize();
          const twEnd = twStart.clone().addScaledVector(twDir, twLen);
          const { geo: twGeo, curve: twCurve } = createTaperedBranchGeometry([twStart, twEnd], 0.020, 0.006, 6, 6);
          const twM = new THREE.Mesh(twGeo, barkMat);
          twM.castShadow = twM.receiveShadow = true;
          group.add(twM);

          canopyNodes.push({ pos: twEnd.clone(), scale: rr(0.88, 1.24) });
          canopyNodes.push({ pos: twCurve.getPoint(0.54), scale: rr(0.82, 1.12) });
          if (!cfg.skipCanopyFruits && r() < 0.72) {
            fruitAnchors.push(twCurve.getPoint(rr(0.48, 0.94)));
          }
        }
      }
    }

    // 3. Crown filler foliage cards
    const fillers = cfg.crownFillers || 44;
    for (let i = 0; i < fillers; i++) {
      const th = r() * Math.PI * 2;
      const ph = rr(0.18, 1.28);
      const rx = cfg.crownRadii[0] * rr(0.36, 0.97);
      const ry = cfg.crownRadii[1] * rr(0.34, 0.96);
      const pos = new THREE.Vector3(
        rx * Math.sin(ph) * Math.cos(th),
        cfg.crownCenterY + ry * Math.cos(ph),
        rx * Math.sin(ph) * Math.sin(th)
      );
      if (pos.y > cfg.minLeafY) canopyNodes.push({ pos, scale: rr(0.92, 1.32) });
    }

    const canopyGrp = new THREE.Group();
    group.add(canopyGrp);
    const zAxis = new THREE.Vector3(0, 0, 1);
    canopyNodes.forEach((node) => {
      const cluster = new THREE.Group();
      cluster.position.copy(node.pos);
      cluster.scale.setScalar(node.scale);
      const outDir = new THREE.Vector3().subVectors(node.pos, new THREE.Vector3(0, cfg.crownCenterY - 0.5, 0));
      if (outDir.lengthSq() < 1e-6) outDir.set(0, 1, 0);
      else outDir.normalize();
      cluster.quaternion.copy(safeQuatFromUnitVectors(zAxis, outDir));
      [
        { rx: rr(-0.28, 0.28), ry: rr(-0.32, 0.32), rz: rr(-0.42, 0.42) },
        { rx: rr(0.65, 1.05), ry: rr(-0.4, 0.4), rz: rr(0.4, 1.1) },
        { rx: rr(-0.95, -0.55), ry: rr(0.85, 1.45), rz: rr(-0.7, 0.5) }
      ].forEach((cs) => {
        const card = new THREE.Mesh(cardGeo, leafMat);
        card.rotation.set(cs.rx, cs.ry, cs.rz);
        card.castShadow = card.receiveShadow = true;
        cluster.add(card);
      });
      canopyGrp.add(cluster);
      windClusters.push({ group: cluster, baseQuat: cluster.quaternion.clone(), phase: r() * Math.PI * 2, amp: rr(0.016, 0.036) });
    });

    // 4. Outer visible hanging canopy fruits
    if (!cfg.skipCanopyFruits) {
      const outerN = cfg.outerFruitCount || 36;
      for (let i = 0; i < outerN; i++) {
        const th = (i / outerN) * Math.PI * 2 + rr(-0.14, 0.14);
        const ph = rr(0.46, 1.32);
        const p = new THREE.Vector3(
          cfg.crownRadii[0] * 0.94 * Math.sin(ph) * Math.cos(th),
          cfg.crownCenterY + cfg.crownRadii[1] * 0.84 * Math.cos(ph),
          cfg.crownRadii[0] * 0.94 * Math.sin(ph) * Math.sin(th)
        );
        if (p.y > cfg.minLeafY + 0.12 && p.y < cfg.maxFruitY) fruitAnchors.push(p);
      }

      const maxF = cfg.maxTotalFruits || 82;
      for (let i = 0; i < Math.min(fruitAnchors.length, maxF); i++) {
        const anchor = fruitAnchors[i];
        if (anchor.y > cfg.maxFruitY || anchor.y < cfg.minLeafY) continue;
        const fruit = createFruitUnit(cfg.fruitStyle, r);
        const outV = new THREE.Vector3(anchor.x, 0, anchor.z);
        if (outV.lengthSq() > 1e-6) outV.normalize();
        const drop = rr(0.08, 0.16);
        fruit.position.set(
          anchor.x + outV.x * (cfg.fruitOutOffset ?? 0.14),
          anchor.y - drop,
          anchor.z + outV.z * (cfg.fruitOutOffset ?? 0.14)
        );
        fruit.scale.setScalar(rr(cfg.fruitScale[0], cfg.fruitScale[1]));
        fruit.rotation.set(rr(-0.16, 0.16), r() * Math.PI * 2, rr(-0.16, 0.16));
        group.add(fruit);
        windFruits.push({ group: fruit, baseRotX: fruit.rotation.x, baseRotZ: fruit.rotation.z, phase: r() * Math.PI * 2 });
      }
    }

    // 5. Subtle instanced 3D micro-leaf accents around outer perimeter for crisp botanical silhouette
    const accentGeo = makeSculptedLeafGeo(cfg.accentLen || 0.24, cfg.accentWid || 0.11, 0.025, 0.055, 0.22, 0.004, 6, 3);
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: cfg.accentRough ?? 0.46, side: THREE.DoubleSide });
    const accentCount = cfg.accentCount ?? 420;
    const accentInst = new THREE.InstancedMesh(accentGeo, accentMat, accentCount);
    accentInst.castShadow = accentInst.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    const accentHex = cfg.accentColors || [0x245a20, 0x36752a, 0x488c34];
    for (let i = 0; i < accentCount; i++) {
      const node = canopyNodes[i % canopyNodes.length];
      const ang = r() * Math.PI * 2;
      const rad = rr(0.18, cfg.cardSize * 0.56);
      dum.position.set(node.pos.x + Math.cos(ang) * rad, node.pos.y + rr(-0.34, 0.34), node.pos.z + Math.sin(ang) * rad);
      dum.rotation.set(rr(-0.55, 0.55), ang + rr(-0.5, 0.5), rr(-0.65, 0.45));
      dum.scale.setScalar(rr(0.75, 1.32));
      dum.updateMatrix();
      accentInst.setMatrixAt(i, dum.matrix);
      col.setHex(accentHex[i % accentHex.length]);
      col.offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.05);
      accentInst.setColorAt(i, col);
    }
    accentInst.instanceMatrix.needsUpdate = true;
    accentInst.instanceColor.needsUpdate = true;
    group.add(accentInst);

    if (cfg.afterBuild) {
      cfg.afterBuild({ group, r, rr, trunkCurve, primaryCurves, canopyNodes, windClusters, windFruits });
    }

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // SPECIALIST: MULCHED GARDEN BED FOR FRUIT SHRUBS & COFFEE
  // =========================================================================
  let shrubSoilMat = null;
  let shrubClodGeo = null;
  function addMulchGardenBed(group, radius = 1.48, moundHeight = 0.08, seed = 410, opts = {}) {
    if (!shrubSoilMat) {
      const sr = mulberry32(733);
      const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#3b291b";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2800; i++) {
          ctx.fillStyle = sr() < 0.52 ? "rgba(30,18,10,0.55)" : "rgba(92,66,44,0.44)";
          ctx.beginPath();
          ctx.arc(sr() * w, sr() * h, 1 + sr() * 3.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 4, 4);
      shrubSoilMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0 });
    }
    const geo = raw(() => new THREE.CylinderGeometry(radius * 0.92, radius, moundHeight, 52, 2));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0) {
        const x = pos.getX(i), z = pos.getZ(i);
        const rNorm = Math.min(1, Math.hypot(x, z) / radius);
        const furrow = Math.sin(x * 10.2) * 0.007 * (1 - rNorm * rNorm);
        const undul = Math.sin(x * 5.8 + z * 5.1) * 0.006 * (1 - rNorm);
        pos.setY(i, y + (1 - rNorm * rNorm) * moundHeight * 0.54 + furrow + undul);
      }
    }
    geo.computeVertexNormals();
    const bed = new THREE.Mesh(geo, shrubSoilMat);
    bed.position.y = 0.14;
    bed.receiveShadow = true;
    group.add(bed);

    if (!shrubClodGeo) {
      shrubClodGeo = window.HP
        ? window.HP.createDisplacedRock(0.024, 2, 523, 0.08, 0.14)
        : raw(() => new THREE.DodecahedronGeometry(0.024, 1));
    }
    const mr = mulberry32(seed);
    const clodCnt = opts.clodCount ?? 110;
    const clods = new THREE.InstancedMesh(shrubClodGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), clodCnt);
    clods.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < clodCnt; i++) {
      const a = mr() * Math.PI * 2;
      const rad = Math.sqrt(mr()) * radius * 0.89;
      const rNorm = rad / radius;
      const sy = 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
      dum.position.set(Math.cos(a) * rad, sy + 0.003, Math.sin(a) * rad);
      dum.rotation.set(mr() * 3.1, mr() * 6.28, mr() * 3.1);
      const sz = 0.6 + mr() * 1.1;
      dum.scale.set(sz, sz * (0.40 + mr() * 0.35), sz * (0.72 + mr() * 0.45));
      dum.updateMatrix();
      clods.setMatrixAt(i, dum.matrix);
      const peb = i % 8 === 0;
      col.setHex(peb ? 0x868178 : (i % 2 === 0 ? 0x45301f : 0x5c422c));
      clods.setColorAt(i, col);
    }
    clods.instanceMatrix.needsUpdate = true;
    clods.instanceColor.needsUpdate = true;
    group.add(clods);

    if (opts.mulchChips !== false) {
      const chipGeo = raw(() => new THREE.BoxGeometry(0.055, 0.010, 0.024));
      const chipCnt = 140;
      const chips = new THREE.InstancedMesh(chipGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), chipCnt);
      chips.receiveShadow = true;
      for (let i = 0; i < chipCnt; i++) {
        const a = mr() * Math.PI * 2;
        const rad = 0.08 + Math.sqrt(mr()) * radius * 0.82;
        const rNorm = rad / radius;
        const sy = 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
        dum.position.set(Math.cos(a) * rad, sy + 0.006, Math.sin(a) * rad);
        dum.rotation.set((mr() - 0.5) * 0.35, mr() * Math.PI, (mr() - 0.5) * 0.25);
        dum.scale.set(0.65 + mr() * 0.85, 0.7 + mr() * 0.6, 0.65 + mr() * 0.8);
        dum.updateMatrix();
        chips.setMatrixAt(i, dum.matrix);
        col.setHex(i % 3 === 0 ? 0x6b4528 : (i % 3 === 1 ? 0x54341e : 0x7d5536));
        chips.setColorAt(i, col);
      }
      chips.instanceMatrix.needsUpdate = true;
      chips.instanceColor.needsUpdate = true;
      group.add(chips);
    }
    return 0.14 + moundHeight * 0.8;
  }

  // =========================================================================
  // 6. DATE PALM (Phoenix dactylifera)
  // =========================================================================
  function buildDatePalm() {
    const r = mulberry32(6016);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const idleParts = [];

    const trunkMat = getBarkMaterial("date_palm");
    const trunkPts = [
      new THREE.Vector3(0, -0.15, 0),
      new THREE.Vector3(0.10, 1.85, -0.05),
      new THREE.Vector3(0.24, 3.85, -0.08),
      new THREE.Vector3(0.28, 5.75, -0.03),
      new THREE.Vector3(0.22, 7.15, 0.04)
    ];
    const { geo: tGeo, curve: trunkCurve } = createTaperedBranchGeometry(trunkPts, 0.42, 0.30, 52, 22, {
      flare: 0.42,
      gnarl: 0.014,
      ringAmp: 0.036,
      ringFreq: 54,
      uvU: 2.2,
      uvV: 11.0
    });
    const tMesh = new THREE.Mesh(tGeo, trunkMat);
    tMesh.castShadow = tMesh.receiveShadow = true;
    group.add(tMesh);

    // Armored sculpted diamond leaf-base scar boots spiraling up the stout trunk
    const bootGeo = raw(() => {
      const g = new THREE.CylinderGeometry(0.105, 0.068, 0.11, 4, 1);
      g.rotateY(Math.PI * 0.25);
      g.scale(1.45, 0.88, 0.72);
      return g;
    });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 });
    const rows = 28, cols = 9;
    const bootInst = new THREE.InstancedMesh(bootGeo, bootMat, rows * cols);
    bootInst.castShadow = bootInst.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    const upV = new THREE.Vector3(0, 1, 0);
    let bi = 0;
    for (let ry = 0; ry < rows; ry++) {
      const st = 0.05 + (ry / (rows - 1)) * 0.91;
      const pt = trunkCurve.getPoint(st);
      const rad = THREE.MathUtils.lerp(0.41, 0.305, st) * (1 + Math.pow(Math.max(0, 1 - st * 4.5), 2) * 0.24);
      for (let cx = 0; cx < cols; cx++) {
        const ang = ((cx + (ry % 2) * 0.5) / cols) * Math.PI * 2;
        dum.position.set(pt.x + Math.cos(ang) * rad * 0.92, pt.y, pt.z + Math.sin(ang) * rad * 0.92);
        dum.rotation.set(0.32, -ang + Math.PI * 0.5, 0);
        const sc = 0.86 + (1 - st) * 0.28 + (ry > rows - 4 ? 0.16 : 0);
        dum.scale.set(sc, sc * 1.08, sc);
        dum.updateMatrix();
        bootInst.setMatrixAt(bi, dum.matrix);
        col.setHex((ry + cx) % 3 === 0 ? 0x6f573f : ((ry + cx) % 3 === 1 ? 0x80664a : 0x5e4834));
        col.offsetHSL(0, 0, (r() - 0.5) * 0.04);
        bootInst.setColorAt(bi, col);
        bi++;
      }
    }
    bootInst.instanceMatrix.needsUpdate = true;
    bootInst.instanceColor.needsUpdate = true;
    group.add(bootInst);

    // Annular fibrous collar rings between diamond bands
    const ringGeo = raw(() => new THREE.TorusGeometry(1.0, 0.065, 7, 18));
    const ringCount = 26;
    const ringInst = new THREE.InstancedMesh(ringGeo, trunkMat, ringCount);
    ringInst.receiveShadow = true;
    for (let i = 0; i < ringCount; i++) {
      const st = 0.07 + (i / (ringCount - 1)) * 0.89;
      const pt = trunkCurve.getPoint(st);
      const tan = trunkCurve.getTangent(st).normalize();
      const rad = THREE.MathUtils.lerp(0.415, 0.305, st);
      dum.position.copy(pt);
      dum.quaternion.copy(safeQuatFromUnitVectors(upV, tan));
      dum.rotateX(Math.PI * 0.5);
      dum.scale.set(rad, rad, rad * 0.9);
      dum.updateMatrix();
      ringInst.setMatrixAt(i, dum.matrix);
    }
    ringInst.instanceMatrix.needsUpdate = true;
    group.add(ringInst);

    const crownPos = trunkPts[4];
    const crownHeart = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.42, 18, 14)),
      new THREE.MeshStandardMaterial({ color: 0x5c4429, roughness: 0.94 })
    );
    crownHeart.position.set(crownPos.x, crownPos.y - 0.04, crownPos.z);
    crownHeart.scale.set(1.0, 1.25, 1.0);
    crownHeart.castShadow = true;
    group.add(crownHeart);

    // 4 heavy cascading golden-amber fruit panicle clusters crowded with instanced oblong amber-brown dates
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0xd99b2a, roughness: 0.52 });
    const dateGeo = makeRawLathe((t) => {
      const a = t * Math.PI;
      return [Math.sin(a) * 0.026, -Math.cos(a) * 0.046];
    }, 10, 8);
    const dateMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.20
    });
    const datesPerCluster = 112;
    const totalDates = 4 * datesPerCluster;
    const dateInst = new THREE.InstancedMesh(dateGeo, dateMat, totalDates);
    dateInst.castShadow = true;
    let di = 0;

    for (let cIdx = 0; cIdx < 4; cIdx++) {
      const az = (cIdx / 4) * Math.PI * 2 + 0.48;
      const panPts = [
        new THREE.Vector3(crownPos.x + Math.cos(az) * 0.24, crownPos.y + 0.06, crownPos.z + Math.sin(az) * 0.24),
        new THREE.Vector3(crownPos.x + Math.cos(az) * 0.64, crownPos.y + 0.14, crownPos.z + Math.sin(az) * 0.64),
        new THREE.Vector3(crownPos.x + Math.cos(az) * 0.88, crownPos.y - 0.28, crownPos.z + Math.sin(az) * 0.88),
        new THREE.Vector3(crownPos.x + Math.cos(az) * 0.84, crownPos.y - 0.82, crownPos.z + Math.sin(az) * 0.84)
      ];
      const { geo: pGeo, curve: pCurve } = createTaperedBranchGeometry(panPts, 0.042, 0.016, 12, 7, { gnarl: 0 });
      const pm = new THREE.Mesh(pGeo, stalkMat);
      pm.castShadow = true;
      group.add(pm);

      const burstTop = pCurve.getPoint(0.62);
      const strands = 14;
      for (let s = 0; s < strands; s++) {
        const sa = (s / strands) * Math.PI * 2 + rr(-0.14, 0.14);
        const spread = rr(0.14, 0.34);
        const drop = rr(0.68, 1.08);
        const sPts = [
          burstTop.clone(),
          burstTop.clone().add(new THREE.Vector3(Math.cos(sa) * spread * 0.85, -drop * 0.24, Math.sin(sa) * spread * 0.85)),
          burstTop.clone().add(new THREE.Vector3(Math.cos(sa) * spread, -drop * 0.64, Math.sin(sa) * spread)),
          burstTop.clone().add(new THREE.Vector3(Math.cos(sa) * spread * 0.78, -drop, Math.sin(sa) * spread * 0.78))
        ];
        const sCurve = new THREE.CatmullRomCurve3(sPts);
        const sMesh = new THREE.Mesh(raw(() => new THREE.TubeGeometry(sCurve, 8, 0.006, 4, false)), stalkMat);
        group.add(sMesh);

        const perStrand = datesPerCluster / strands;
        for (let k = 0; k < perStrand; k++) {
          const dt = 0.20 + (k / (perStrand - 1)) * 0.78;
          const dp = sCurve.getPoint(dt);
          const offA = sa + k * 2.3;
          dum.position.set(dp.x + Math.cos(offA) * 0.024, dp.y, dp.z + Math.sin(offA) * 0.024);
          dum.rotation.set(rr(-0.45, 0.45), offA, rr(-0.45, 0.45));
          dum.scale.setScalar(rr(0.86, 1.22));
          dum.updateMatrix();
          dateInst.setMatrixAt(di, dum.matrix);
          const tone = r();
          col.setHex(tone < 0.35 ? 0x8f4318 : (tone < 0.72 ? 0xb55d1c : 0xd48422));
          col.offsetHSL(0, 0, (r() - 0.5) * 0.04);
          dateInst.setColorAt(di, col);
          di++;
        }
      }
    }
    dateInst.instanceMatrix.needsUpdate = true;
    dateInst.instanceColor.needsUpdate = true;
    group.add(dateInst);

    // 18 arched real 3D rachis fronds populated with instanced 3D V-folded stiff blue-green pinnate lance leaflets
    const fLen = 3.55;
    const rachisPts = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      rachisPts.push(new THREE.Vector3(t * fLen, Math.sin(t * Math.PI * 0.76) * 1.12 - Math.pow(t, 2.02) * 1.42, 0));
    }
    const { geo: rachisGeo, curve: rachisCurve } = createTaperedBranchGeometry(rachisPts, 0.048, 0.006, 20, 7, { gnarl: 0 });
    const rachisMat = new THREE.MeshStandardMaterial({ color: 0x798f5c, roughness: 0.66 });

    function makeDateLeafletGeo() {
      const segL = 5;
      const pos = [], uvs = [], indices = [];
      for (let i = 0; i <= segL; i++) {
        const t = i / segL;
        const w = Math.sin(Math.pow(t, 0.46) * Math.PI) * 0.029;
        // Stiffer slightly upward V-folded glaucous lance blade characteristic of Phoenix dactylifera
        const y = Math.sin(t * Math.PI * 0.74) * 0.14 - Math.pow(t, 2.2) * 0.17;
        const z = t;
        const fold = w * 0.54; // induplicate upward V-fold!
        pos.push(-w, y + fold, z, 0, y, z, w, y + fold, z);
        uvs.push(0, t, 0.5, t, 1, t);
        if (i < segL) {
          const a = i * 3, b = a + 3;
          indices.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setGeoIndex(g, indices);
      g.computeVertexNormals();
      return g;
    }

    const leafletGeo = makeDateLeafletGeo();
    const leafletMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.02, side: THREE.DoubleSide });
    const pairsPerFrond = 32;
    const frondCount = 18;

    for (let i = 0; i < frondCount; i++) {
      const tier = i < 6 ? 0 : (i < 13 ? 1 : 2);
      const az = (i / frondCount) * Math.PI * 2 + rr(-0.12, 0.12) + tier * 0.34;
      const pitch = tier === 0 ? rr(-0.08, 0.14) : (tier === 1 ? rr(0.28, 0.56) : rr(0.72, 1.06));
      const sc = tier === 2 ? 0.78 : (tier === 1 ? 0.96 : 1.06);

      const fPivot = new THREE.Group();
      fPivot.position.set(crownPos.x, crownPos.y + tier * 0.09, crownPos.z);
      fPivot.rotation.set(0, az, pitch);
      fPivot.scale.setScalar(sc);

      const rMesh = new THREE.Mesh(rachisGeo, rachisMat);
      rMesh.castShadow = true;
      fPivot.add(rMesh);

      const lInst = new THREE.InstancedMesh(leafletGeo, leafletMat, pairsPerFrond * 2);
      lInst.castShadow = lInst.receiveShadow = true;
      let li = 0;
      for (let p = 0; p < pairsPerFrond; p++) {
        const t = 0.11 + (p / (pairsPerFrond - 1)) * 0.88;
        const pt = rachisCurve.getPoint(t);
        const tan = rachisCurve.getTangent(t);
        const slopePitch = Math.atan2(tan.y, tan.x);
        const bladeLen = (Math.sin(Math.pow(t, 0.68) * Math.PI * 0.96) * 0.68 + 0.11) * (0.94 + r() * 0.12);
        for (const side of [-1, 1]) {
          dum.position.set(pt.x, pt.y, pt.z + side * 0.015);
          const sweepY = side === 1 ? (0.40 + (1 - t) * 0.50) : (Math.PI - (0.40 + (1 - t) * 0.50));
          const staggerTilt = (p % 2 === 0 ? 0.26 : -0.10) * side;
          dum.rotation.set(staggerTilt + rr(-0.06, 0.06), sweepY + rr(-0.05, 0.05), slopePitch * 0.45);
          dum.scale.set(0.9 + 0.25 * Math.sin(t * Math.PI), 0.9 + t * 0.2, bladeLen);
          dum.updateMatrix();
          lInst.setMatrixAt(li, dum.matrix);
          const v = r();
          if (tier === 2) col.setHex(v < 0.5 ? 0x5c8b68 : 0x6e9d78);
          else col.setHex(v < 0.35 ? 0x416e52 : (v < 0.72 ? 0x518061 : 0x679474));
          col.offsetHSL(0, 0, (t - 0.5) * 0.04);
          lInst.setColorAt(li, col);
          li++;
        }
      }
      lInst.instanceMatrix.needsUpdate = true;
      lInst.instanceColor.needsUpdate = true;
      fPivot.add(lInst);
      group.add(fPivot);
      windClusters.push({ group: fPivot, baseQuat: fPivot.quaternion.clone(), phase: r() * Math.PI * 2, amp: rr(0.015, 0.030) });
    }

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 9. BLUEBERRY BUSH (Vaccinium corymbosum)
  // =========================================================================
  function buildBlueberryBush() {
    const r = mulberry32(9009);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const idleParts = [];

    const soilY = addMulchGardenBed(group, 1.38, 0.08, 901, { clodCount: 110 });
    const barkMat = getBarkMaterial("blueberry");
    const leafMat = getFoliageMaterial("blueberry");
    const cardGeo = createCurvedCardGeo(0.56, 0.56, 0.11, 4);

    const tipNodes = [];
    const berryAnchors = [];
    const stemCount = 9;
    for (let i = 0; i < stemCount; i++) {
      const az = (i / stemCount) * Math.PI * 2 + rr(-0.22, 0.22);
      const spread = rr(0.46, 0.84);
      const h = rr(0.88, 1.28);
      const ox = Math.cos(az) * rr(0.06, 0.22);
      const oz = Math.sin(az) * rr(0.06, 0.22);
      const pts = [
        new THREE.Vector3(ox, soilY - 0.05, oz),
        new THREE.Vector3(ox + Math.cos(az) * spread * 0.36, soilY + h * 0.42, oz + Math.sin(az) * spread * 0.36),
        new THREE.Vector3(ox + Math.cos(az) * spread * 0.76, soilY + h * 0.80, oz + Math.sin(az) * spread * 0.76),
        new THREE.Vector3(ox + Math.cos(az) * spread, soilY + h * 0.94, oz + Math.sin(az) * spread)
      ];
      const { geo, curve } = createTaperedBranchGeometry(pts, 0.026, 0.008, 12, 7, { gnarl: 0.08 });
      const sm = new THREE.Mesh(geo, barkMat);
      sm.castShadow = sm.receiveShadow = true;
      group.add(sm);
      tipNodes.push(curve.getPoint(0.74), curve.getPoint(1.0));

      for (let b = 0; b < 3; b++) {
        const bt = 0.40 + b * 0.26;
        const bs = curve.getPoint(bt);
        const baz = az + (b - 1) * rr(0.55, 0.92);
        const blen = rr(0.28, 0.48);
        const be = bs.clone().add(new THREE.Vector3(Math.cos(baz) * blen, rr(0.10, 0.28), Math.sin(baz) * blen));
        const bm = bs.clone().lerp(be, 0.5).add(new THREE.Vector3(0, 0.06, 0));
        const sub = createTaperedBranchGeometry([bs, bm, be], 0.012, 0.004, 7, 5);
        group.add(new THREE.Mesh(sub.geo, barkMat));
        tipNodes.push(be.clone());
        berryAnchors.push(sub.curve.getPoint(rr(0.58, 0.96)));
      }
    }

    const zAxis = new THREE.Vector3(0, 0, 1);
    tipNodes.forEach((p) => {
      const cl = new THREE.Group();
      cl.position.copy(p);
      const out = p.clone().sub(new THREE.Vector3(0, soilY + 0.55, 0)).normalize();
      cl.quaternion.copy(safeQuatFromUnitVectors(zAxis, out));
      for (let k = 0; k < 3; k++) {
        const card = new THREE.Mesh(cardGeo, leafMat);
        card.rotation.set(rr(-0.9, 0.9), rr(-1.0, 1.0), rr(-0.8, 0.8));
        card.castShadow = card.receiveShadow = true;
        cl.add(card);
      }
      group.add(cl);
      windClusters.push({ group: cl, baseQuat: cl.quaternion.clone(), phase: r() * Math.PI * 2, amp: rr(0.018, 0.036) });
    });

    // Sculpted 3D crimson-blushed dark-green oval leaves
    const leafGeo = makeSculptedLeafGeo(0.115, 0.062, 0.014, 0.026, 0.26, 0.002, 6, 3);
    const leafInst = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, side: THREE.DoubleSide }), 360);
    leafInst.castShadow = leafInst.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 360; i++) {
      const n = tipNodes[i % tipNodes.length];
      const a = r() * Math.PI * 2, rad = rr(0.06, 0.30);
      dum.position.set(n.x + Math.cos(a) * rad, Math.max(soilY + 0.22, n.y + rr(-0.22, 0.20)), n.z + Math.sin(a) * rad);
      dum.rotation.set(rr(-0.6, 0.6), a, rr(-0.5, 0.5));
      dum.scale.setScalar(rr(0.75, 1.28));
      dum.updateMatrix();
      leafInst.setMatrixAt(i, dum.matrix);
      const t = r();
      col.setHex(t < 0.22 ? 0x9e3238 : (t < 0.58 ? 0x265929 : 0x3b7838));
      leafInst.setColorAt(i, col);
    }
    leafInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceColor.needsUpdate = true;
    group.add(leafInst);

    // Dense drooping clusters of dusty powdery indigo-blue blueberries with tiny 5-point crown rims
    const berryGeo = raw(() => {
      const g = new THREE.SphereGeometry(0.025, 11, 9);
      g.scale(1.06, 0.88, 1.06);
      return g;
    });
    const crownGeo = raw(() => new THREE.CylinderGeometry(0.011, 0.006, 0.008, 5, 1, true));
    const berryMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.44,
      clearcoat: 0.32,
      clearcoatRoughness: 0.48
    });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x252d52, roughness: 0.72, side: THREE.DoubleSide });

    const berries = [];
    for (let i = 0; i < berryAnchors.length; i++) {
      const base = berryAnchors[i];
      const out = new THREE.Vector3(base.x, 0, base.z);
      if (out.lengthSq() > 1e-6) out.normalize();
      const center = base.clone().addScaledVector(out, 0.14);
      const count = 6 + (i % 4);
      for (let k = 0; k < count; k++) {
        const ka = (k / count) * Math.PI * 2 + r() * 0.3;
        const kr = 0.024 + r() * 0.034;
        const ky = -0.025 - (k / count) * 0.075 + rr(-0.01, 0.01);
        berries.push({
          pos: new THREE.Vector3(center.x + Math.cos(ka) * kr, Math.max(soilY + 0.18, center.y + ky), center.z + Math.sin(ka) * kr),
          sc: rr(0.84, 1.24),
          rx: rr(-0.35, 0.35),
          rz: rr(-0.35, 0.35),
          tone: r()
        });
      }
    }
    const bInst = new THREE.InstancedMesh(berryGeo, berryMat, berries.length);
    const cInst = new THREE.InstancedMesh(crownGeo, crownMat, berries.length);
    bInst.castShadow = true;
    berries.forEach((b, idx) => {
      dum.position.copy(b.pos);
      dum.rotation.set(b.rx, idx * 0.7, b.rz);
      dum.scale.setScalar(b.sc);
      dum.updateMatrix();
      bInst.setMatrixAt(idx, dum.matrix);
      col.setHex(b.tone < 0.38 ? 0x4b5f9e : (b.tone < 0.76 ? 0x3b4d88 : 0x6277b5));
      bInst.setColorAt(idx, col);

      dum.position.set(b.pos.x, b.pos.y - 0.022 * b.sc, b.pos.z);
      dum.rotation.set(Math.PI + b.rx, idx * 0.7, b.rz);
      dum.scale.setScalar(b.sc);
      dum.updateMatrix();
      cInst.setMatrixAt(idx, dum.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    bInst.instanceColor.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = true;
    group.add(bInst, cInst);

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 10 & 11. BRAMBLE BERRIES (Raspberry & Blackberry — Aggregate Multi-Drupelet Berries!)
  // =========================================================================
  function buildBrambleBush(isBlackberry) {
    const r = mulberry32(isBlackberry ? 11011 : 10010);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const idleParts = [];

    const soilY = addMulchGardenBed(group, isBlackberry ? 1.56 : 1.44, 0.08, isBlackberry ? 112 : 102, { clodCount: 105 });
    const caneMat = getBarkMaterial(isBlackberry ? "blackberry" : "raspberry");
    const leafMat = getFoliageMaterial(isBlackberry ? "blackberry" : "raspberry");
    const cardGeo = createCurvedCardGeo(isBlackberry ? 0.68 : 0.62, isBlackberry ? 0.68 : 0.62, 0.13, 4);

    const thornList = [];
    const foliageNodes = [];
    const berrySpots = [];
    const blossomSpots = [];

    const caneCount = isBlackberry ? 9 : 8;
    for (let i = 0; i < caneCount; i++) {
      const az = (i / caneCount) * Math.PI * 2 + rr(-0.20, 0.20);
      const reach = isBlackberry ? rr(0.92, 1.32) : rr(0.68, 1.04);
      const peakH = isBlackberry ? rr(0.95, 1.32) : rr(1.08, 1.48);
      const tipH = isBlackberry ? rr(0.36, 0.62) : rr(0.58, 0.92);
      const ox = Math.cos(az) * rr(0.06, 0.24);
      const oz = Math.sin(az) * rr(0.06, 0.24);
      const pts = [
        new THREE.Vector3(ox, soilY - 0.05, oz),
        new THREE.Vector3(ox + Math.cos(az) * reach * 0.28, soilY + peakH * 0.72, oz + Math.sin(az) * reach * 0.28),
        new THREE.Vector3(ox + Math.cos(az) * reach * 0.65, soilY + peakH, oz + Math.sin(az) * reach * 0.65),
        new THREE.Vector3(ox + Math.cos(az) * reach, soilY + tipH, oz + Math.sin(az) * reach)
      ];
      const { geo, curve } = createTaperedBranchGeometry(pts, 0.024, 0.008, 16, 7, { gnarl: 0.05 });
      const cm = new THREE.Mesh(geo, caneMat);
      cm.castShadow = cm.receiveShadow = true;
      group.add(cm);

      // Record prickle thorns climbing each cane
      for (let th = 0; th < 14; th++) {
        const tt = 0.08 + (th / 13) * 0.86;
        const tp = curve.getPoint(tt);
        const ta = az + th * 2.15;
        thornList.push({ pos: tp, ang: ta, rad: THREE.MathUtils.lerp(0.022, 0.008, tt) });
      }

      for (let s = 0; s < 4; s++) {
        const st = 0.32 + s * 0.20;
        const sp = curve.getPoint(st);
        const saz = az + (s % 2 === 0 ? 1 : -1) * rr(0.52, 0.96);
        const slen = rr(0.24, 0.44);
        const se = sp.clone().add(new THREE.Vector3(Math.cos(saz) * slen, rr(-0.08, 0.20), Math.sin(saz) * slen));
        const sub = createTaperedBranchGeometry([sp, sp.clone().lerp(se, 0.5).add(new THREE.Vector3(0, 0.04, 0)), se], 0.010, 0.004, 6, 5);
        group.add(new THREE.Mesh(sub.geo, caneMat));
        foliageNodes.push(se.clone());
        berrySpots.push({ pos: se.clone().add(new THREE.Vector3(Math.cos(saz) * 0.08, -0.05, Math.sin(saz) * 0.08)), ripe: !isBlackberry || r() < 0.76 });
        if ((isBlackberry && r() < 0.55) || (!isBlackberry && r() < 0.28)) {
          blossomSpots.push(se.clone().add(new THREE.Vector3(Math.cos(saz + 0.5) * 0.11, 0.07, Math.sin(saz + 0.5) * 0.11)));
        }
      }
    }

    // Instanced conical cane thorns
    const thornGeo = raw(() => new THREE.ConeGeometry(0.0055, 0.024, 4));
    const thornMat = new THREE.MeshStandardMaterial({ color: isBlackberry ? 0x6c2d36 : 0x8f4830, roughness: 0.72 });
    const tInst = new THREE.InstancedMesh(thornGeo, thornMat, thornList.length);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    thornList.forEach((th, idx) => {
      dum.position.set(th.pos.x + Math.cos(th.ang) * th.rad, th.pos.y, th.pos.z + Math.sin(th.ang) * th.rad);
      dum.rotation.set(0, -th.ang, -Math.PI * 0.58);
      dum.scale.setScalar(1.0);
      dum.updateMatrix();
      tInst.setMatrixAt(idx, dum.matrix);
    });
    tInst.instanceMatrix.needsUpdate = true;
    group.add(tInst);

    // Foliage clusters
    const zAxis = new THREE.Vector3(0, 0, 1);
    foliageNodes.forEach((p) => {
      const cl = new THREE.Group();
      cl.position.copy(p);
      const out = p.clone().sub(new THREE.Vector3(0, soilY + 0.55, 0)).normalize();
      cl.quaternion.copy(safeQuatFromUnitVectors(zAxis, out));
      for (let k = 0; k < 2; k++) {
        const card = new THREE.Mesh(cardGeo, leafMat);
        card.rotation.set(rr(-0.7, 0.7), rr(-1.0, 1.0), rr(-0.6, 0.6));
        card.castShadow = card.receiveShadow = true;
        cl.add(card);
      }
      group.add(cl);
      windClusters.push({ group: cl, baseQuat: cl.quaternion.clone(), phase: r() * Math.PI * 2, amp: rr(0.018, 0.036) });
    });

    // Aggregate multi-drupelet instanced berries!
    const drupGeo = raw(() => new THREE.SphereGeometry(0.0125, 7, 6));
    const drupMat = isBlackberry
      ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.05, clearcoat: 0.94, clearcoatRoughness: 0.10 })
      : new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.02, clearcoat: 0.45, clearcoatRoughness: 0.32 });

    const ringSpec = isBlackberry
      ? [[0.017, 0.024, 6], [0.020, 0.008, 7], [0.018, -0.010, 6], [0.011, -0.026, 4], [0.0, -0.034, 1]]
      : [[0.018, 0.020, 6], [0.019, 0.004, 6], [0.015, -0.012, 5], [0.008, -0.024, 3], [0.0, -0.029, 1]];
    const drupsPerBerry = ringSpec.reduce((s, x) => s + x[2], 0);
    const dInst = new THREE.InstancedMesh(drupGeo, drupMat, berrySpots.length * drupsPerBerry);
    const calGeo = raw(() => new THREE.ConeGeometry(0.024, 0.014, 5));
    const calInst = new THREE.InstancedMesh(calGeo, calyxGreenMat, berrySpots.length);
    dInst.castShadow = true;

    let di = 0;
    berrySpots.forEach((bs, bi) => {
      const sc = rr(0.92, 1.32);
      const by = Math.max(soilY + 0.18, bs.pos.y);
      dum.position.set(bs.pos.x, by + 0.031 * sc, bs.pos.z);
      dum.rotation.set(0, bi * 0.8, 0);
      dum.scale.setScalar(sc);
      dum.updateMatrix();
      calInst.setMatrixAt(bi, dum.matrix);

      ringSpec.forEach(([rad, ry, cnt], rIdx) => {
        for (let k = 0; k < cnt; k++) {
          const a = ((k + (rIdx % 2) * 0.5) / Math.max(1, cnt)) * Math.PI * 2;
          dum.position.set(bs.pos.x + Math.cos(a) * rad * sc, by + ry * sc, bs.pos.z + Math.sin(a) * rad * sc);
          dum.rotation.set(0, a, 0);
          dum.scale.setScalar(sc * rr(0.90, 1.08));
          dum.updateMatrix();
          dInst.setMatrixAt(di, dum.matrix);
          if (isBlackberry) {
            col.setHex(bs.ripe ? (k % 2 === 0 ? 0x160d1f : 0x261433) : (k % 2 === 0 ? 0xa61d2f : 0xc72b3b));
          } else {
            col.setHex(k % 3 === 0 ? 0xc8193b : (k % 3 === 1 ? 0xde244a : 0xad1432));
          }
          dInst.setColorAt(di, col);
          di++;
        }
      });
    });
    dInst.instanceMatrix.needsUpdate = true;
    dInst.instanceColor.needsUpdate = true;
    calInst.instanceMatrix.needsUpdate = true;
    group.add(dInst, calInst);

    // Crisp white 5-petal bramble blossoms
    if (blossomSpots.length > 0) {
      const petGeo = window.HP && window.HP.createSculptedPetalGeo
        ? window.HP.createSculptedPetalGeo(0.038, 0.028, 0.005, 0.006, 6, 4)
        : raw(() => new THREE.CircleGeometry(0.02, 8));
      const petMat = new THREE.MeshStandardMaterial({ color: 0xfffafc, roughness: 0.52, side: THREE.DoubleSide });
      const ctrGeo = raw(() => new THREE.SphereGeometry(0.011, 8, 6));
      const ctrMat = new THREE.MeshStandardMaterial({ color: 0xebd158, roughness: 0.72 });
      blossomSpots.forEach((bp) => {
        const fg = new THREE.Group();
        fg.position.copy(bp);
        fg.rotation.set(rr(-0.5, 0.5), r() * Math.PI * 2, rr(-0.5, 0.5));
        for (let p = 0; p < 5; p++) {
          const pm = new THREE.Mesh(petGeo, petMat);
          pm.rotation.set(Math.PI * 0.42, (p / 5) * Math.PI * 2, 0);
          fg.add(pm);
        }
        fg.add(new THREE.Mesh(ctrGeo, ctrMat));
        group.add(fg);
      });
    }

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 12. COFFEE PLANT (Coffea arabica)
  // =========================================================================
  function buildCoffeePlant() {
    const r = mulberry32(12012);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const idleParts = [];

    const soilY = addMulchGardenBed(group, 1.36, 0.08, 122, { clodCount: 100, mulchChips: true });
    const barkMat = getBarkMaterial("coffee");

    // Upright graceful woody central trunk
    const trunkPts = [
      new THREE.Vector3(0, soilY - 0.06, 0),
      new THREE.Vector3(0.02, soilY + 0.55, -0.02),
      new THREE.Vector3(-0.02, soilY + 1.18, 0.02),
      new THREE.Vector3(0.0, soilY + 1.78, 0)
    ];
    const { geo: tGeo, curve: tCurve } = createTaperedBranchGeometry(trunkPts, 0.056, 0.014, 18, 10, { flare: 0.36, gnarl: 0.03 });
    const tm = new THREE.Mesh(tGeo, barkMat);
    tm.castShadow = tm.receiveShadow = true;
    group.add(tm);

    // Glossy dark-emerald rippled oval coffee leaf texture
    const leafTex = makeCanvasTex(192, 96, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, "#143d19");
      g.addColorStop(0.55, "#1f5a23");
      g.addColorStop(1, "#2f752d");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#6ca854";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w * 0.96, h * 0.5);
      ctx.lineWidth = 1.6;
      for (let i = 1; i <= 8; i++) {
        const vx = (i / 9) * w;
        ctx.moveTo(vx, h * 0.5);
        ctx.quadraticCurveTo(vx + 10, h * 0.24, vx + 22, h * 0.08);
        ctx.moveTo(vx, h * 0.5);
        ctx.quadraticCurveTo(vx + 10, h * 0.76, vx + 22, h * 0.92);
      }
      ctx.stroke();
    });
    const leafGeo = makeSculptedLeafGeo(0.24, 0.115, 0.028, 0.068, 0.18, 0.011, 10, 4);
    const leafMat = new THREE.MeshPhysicalMaterial({
      map: leafTex,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.62,
      clearcoatRoughness: 0.24,
      side: THREE.DoubleSide
    });

    const leafTransforms = [];
    const cherryTransforms = [];

    // 7 tiered decussate opposite lateral whorls
    const tiers = 7;
    for (let ti = 0; ti < tiers; ti++) {
      const tt = 0.22 + (ti / (tiers - 1)) * 0.72;
      const origin = tCurve.getPoint(tt);
      const pairCount = ti < 5 ? 4 : 2;
      const baseLen = THREE.MathUtils.lerp(0.86, 0.26, tt) * rr(0.92, 1.08);
      for (let p = 0; p < pairCount; p++) {
        const az = ti * 0.78 + (p / pairCount) * Math.PI * 2 + rr(-0.12, 0.12);
        const rise = THREE.MathUtils.lerp(0.08, 0.26, tt);
        const droop = THREE.MathUtils.lerp(0.18, 0.02, tt);
        const pts = [
          origin.clone(),
          origin.clone().add(new THREE.Vector3(Math.cos(az) * baseLen * 0.48, rise, Math.sin(az) * baseLen * 0.48)),
          origin.clone().add(new THREE.Vector3(Math.cos(az) * baseLen, rise - droop, Math.sin(az) * baseLen))
        ];
        const { geo: bGeo, curve: bCurve } = createTaperedBranchGeometry(pts, 0.014 * (1 - tt * 0.45), 0.004, 10, 6, { gnarl: 0.02 });
        const bm = new THREE.Mesh(bGeo, barkMat);
        bm.castShadow = true;
        group.add(bm);

        const nodes = Math.max(3, Math.round(baseLen * 7.2));
        for (let ni = 1; ni <= nodes; ni++) {
          const nt = ni / (nodes + 0.4);
          const np = bCurve.getPoint(nt);
          const lScale = THREE.MathUtils.lerp(1.08, 0.62, nt) * THREE.MathUtils.lerp(1.05, 0.76, tt);
          for (const side of [-1, 1]) {
            leafTransforms.push({
              pos: np.clone(),
              ry: -az + side * (1.06 + rr(-0.12, 0.12)),
              rx: side * rr(0.08, 0.22),
              rz: rr(-0.22, 0.08),
              sc: lScale
            });
          }
          // Tight gleaming node clusters of cherry-red coffee berries hugging the branches!
          if (nt < 0.84 && ti < 6) {
            const berriesAtNode = 6 + (ni % 3);
            for (let k = 0; k < berriesAtNode; k++) {
              const ka = (k / berriesAtNode) * Math.PI * 2 + ni * 0.7;
              cherryTransforms.push({
                pos: np.clone().add(new THREE.Vector3(
                  Math.cos(az + Math.PI * 0.5) * Math.cos(ka) * 0.026,
                  Math.sin(ka) * 0.024 - 0.006,
                  Math.sin(az + Math.PI * 0.5) * Math.cos(ka) * 0.026
                )),
                sc: rr(0.88, 1.18),
                rot: ka,
                tone: r()
              });
            }
          }
        }
      }
    }

    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafTransforms.length);
    leafInst.castShadow = leafInst.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    leafTransforms.forEach((lt, i) => {
      dum.position.copy(lt.pos);
      dum.rotation.set(lt.rx, lt.ry, lt.rz);
      dum.scale.setScalar(lt.sc);
      dum.updateMatrix();
      leafInst.setMatrixAt(i, dum.matrix);
    });
    leafInst.instanceMatrix.needsUpdate = true;
    group.add(leafInst);

    const cherryGeo = raw(() => {
      const g = new THREE.SphereGeometry(0.019, 9, 7);
      g.scale(1.16, 0.94, 0.96);
      return g;
    });
    const cherryMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.03,
      clearcoat: 0.96,
      clearcoatRoughness: 0.08
    });
    const cInst = new THREE.InstancedMesh(cherryGeo, cherryMat, cherryTransforms.length);
    cInst.castShadow = true;
    cherryTransforms.forEach((ct, i) => {
      dum.position.copy(ct.pos);
      dum.rotation.set(rr(-0.5, 0.5), ct.rot, rr(-0.5, 0.5));
      dum.scale.setScalar(ct.sc);
      dum.updateMatrix();
      cInst.setMatrixAt(i, dum.matrix);
      col.setHex(ct.tone < 0.14 ? 0xd94c1a : (ct.tone < 0.62 ? 0xd61a24 : 0xa8101c));
      cInst.setColorAt(i, col);
    });
    cInst.instanceMatrix.needsUpdate = true;
    cInst.instanceColor.needsUpdate = true;
    group.add(cInst);

    // Subtle top leader crown tuft swaying in wind
    const topPivot = new THREE.Group();
    topPivot.position.copy(trunkPts[3]);
    for (let k = 0; k < 6; k++) {
      const lm = new THREE.Mesh(leafGeo, leafMat);
      lm.rotation.set(0.15, (k / 6) * Math.PI * 2, 0.35);
      lm.scale.setScalar(0.66);
      topPivot.add(lm);
    }
    group.add(topPivot);
    windClusters.push({ group: topPivot, baseQuat: topPivot.quaternion.clone(), phase: 0.8, amp: 0.032 });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 13. COCOA POD BUILDER (Cauliflorous deeply 10-ribbed rugby-ball pods)
  // =========================================================================
  function makeCocoaPodGeo() {
    const segU = 30, segV = 18;
    const pos = [], uvs = [], indices = [];
    for (let iv = 0; iv <= segV; iv++) {
      const t = iv / segV;
      const a = t * Math.PI;
      const baseR = Math.sin(a) * (0.48 + 0.09 * Math.sin(t * Math.PI * 1.4));
      const y = -Math.cos(a) * 1.08;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = u * Math.PI * 2;
        const rib = 1.0 + 0.16 * Math.cos(th * 10);
        const wart = 1.0 + 0.035 * Math.sin(th * 10 + t * 24) * Math.sin(a);
        const rr = Math.max(0.002, baseR * rib * wart);
        pos.push(Math.cos(th) * rr, y, Math.sin(th) * rr);
        uvs.push(u, t);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = (iv + 1) * stride + iu;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeCocoaPodMat(variant) {
    const pal = {
      gold: ["#c99618", "#f0c22e", "#946610"],
      orange: ["#b84a16", "#e67b24", "#7c2d0d"],
      burgundy: ["#5e1622", "#942434", "#c96228"]
    }[variant];
    const tex = makeCanvasTex(192, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, pal[2]);
      g.addColorStop(0.5, pal[1]);
      g.addColorStop(1, pal[0]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = "rgba(42,18,8,0.34)";
        ctx.fillRect((i / 10) * w, 0, 4, h);
        ctx.fillStyle = "rgba(255,236,170,0.18)";
        ctx.fillRect((i / 10) * w + 7, 0, 3, h);
      }
    });
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.03 });
  }

  // =========================================================================
  // REGISTER 15 EXTRA FRUIT SPECIES
  // =========================================================================
  window.FRUIT_SPECIES = window.FRUIT_SPECIES || {};
  Object.assign(window.FRUIT_SPECIES, {
    avocado: {
      name: "Avocado Tree",
      latin: "Persea americana",
      color: "#2b4d1e",
      camera: { theta: 0.22, phi: 1.42, radius: 10.6, target: [0.3, 3.15, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2101,
        barkStyle: "avocado",
        leafStyle: "avocado",
        fruitStyle: "avocado",
        trunkRadius: 0.36,
        forkY: 1.72,
        boughCount: 6,
        hasLeader: true,
        boughElev: [0.54, 0.94],
        boughLen: [2.05, 2.55],
        secPerBough: 3,
        secElev: [0.22, 0.80],
        secLen: [0.95, 1.45],
        twigsPerSec: 3,
        twigElev: [-0.04, 0.64],
        cardSize: 1.18,
        crownCenterY: 3.92,
        crownRadii: [2.85, 1.98],
        crownFillers: 48,
        minLeafY: 2.0,
        maxFruitY: 5.35,
        outerFruitCount: 38,
        maxTotalFruits: 68,
        fruitScale: [0.115, 0.148],
        fruitOutOffset: 0.16,
        accentLen: 0.30,
        accentWid: 0.15,
        accentRough: 0.36,
        accentCount: 440,
        accentColors: [0x1c4b1a, 0x2a6623, 0x3a7d2b]
      })
    },
    olive: {
      name: "Olive Tree",
      latin: "Olea europaea",
      color: "#7f9273",
      camera: { theta: 0.28, phi: 1.41, radius: 9.6, target: [0.25, 2.65, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2102,
        barkStyle: "olive",
        leafStyle: "olive",
        fruitStyle: "olive",
        trunkRadius: 0.42,
        forkY: 1.42,
        gnarl: 0.14,
        twist: 2.2,
        flute: 0.18,
        trunkRibs: 4,
        trunkLean: [0.18, 0.12],
        boughCount: 5,
        boughElev: [0.42, 0.78],
        boughLen: [1.85, 2.35],
        secPerBough: 3,
        secElev: [0.18, 0.72],
        secLen: [0.92, 1.32],
        twigsPerSec: 3,
        twigElev: [0.05, 0.70],
        cardSize: 1.05,
        crownCenterY: 3.15,
        crownRadii: [2.75, 1.45],
        crownFillers: 42,
        minLeafY: 1.75,
        maxFruitY: 4.35,
        outerFruitCount: 40,
        maxTotalFruits: 64,
        fruitScale: [0.068, 0.088],
        fruitOutOffset: 0.14,
        accentLen: 0.22,
        accentWid: 0.062,
        accentRough: 0.66,
        accentCount: 520,
        accentColors: [0x617655, 0x889b7d, 0xb2bfa9]
      })
    },
    plum: {
      name: "Plum Tree",
      latin: "Prunus domestica",
      color: "#4a256b",
      camera: { theta: 0.24, phi: 1.42, radius: 9.0, target: [0.25, 2.68, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2103,
        barkStyle: "plum",
        leafStyle: "plum",
        fruitStyle: "plum",
        trunkRadius: 0.27,
        forkY: 1.42,
        boughCount: 5,
        hasLeader: true,
        boughElev: [0.62, 0.98],
        boughLen: [1.55, 1.98],
        secPerBough: 3,
        secElev: [0.28, 0.85],
        secLen: [0.80, 1.18],
        twigsPerSec: 3,
        twigElev: [0.12, 0.78],
        cardSize: 0.98,
        crownCenterY: 3.18,
        crownRadii: [2.25, 1.55],
        crownFillers: 42,
        minLeafY: 1.65,
        maxFruitY: 4.45,
        outerFruitCount: 42,
        maxTotalFruits: 72,
        fruitScale: [0.082, 0.106],
        fruitOutOffset: 0.14,
        accentLen: 0.22,
        accentWid: 0.115,
        accentCount: 420,
        accentColors: [0x2a5a22, 0x417c30, 0x52913b]
      })
    },
    apricot: {
      name: "Apricot Tree",
      latin: "Prunus armeniaca",
      color: "#f29332",
      camera: { theta: 0.22, phi: 1.42, radius: 9.4, target: [0.25, 2.75, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2104,
        barkStyle: "apricot",
        leafStyle: "apricot",
        fruitStyle: "apricot",
        trunkRadius: 0.30,
        forkY: 1.48,
        boughCount: 6,
        boughElev: [0.46, 0.82],
        boughLen: [1.80, 2.25],
        secPerBough: 3,
        secElev: [0.20, 0.76],
        secLen: [0.88, 1.28],
        twigsPerSec: 3,
        twigElev: [0.08, 0.72],
        cardSize: 1.04,
        crownCenterY: 3.22,
        crownRadii: [2.62, 1.52],
        crownFillers: 46,
        minLeafY: 1.72,
        maxFruitY: 4.48,
        outerFruitCount: 44,
        maxTotalFruits: 74,
        fruitScale: [0.088, 0.114],
        fruitOutOffset: 0.14,
        accentLen: 0.23,
        accentWid: 0.16,
        accentCount: 420,
        accentColors: [0x357025, 0x519135, 0x67a840]
      })
    },
    guava: {
      name: "Guava Tree",
      latin: "Psidium guajava",
      color: "#b7c942",
      camera: { theta: 0.26, phi: 1.42, radius: 8.6, target: [0.25, 2.48, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2105,
        barkStyle: "guava",
        leafStyle: "guava",
        fruitStyle: "guava",
        trunkRadius: 0.26,
        forkY: 1.24,
        gnarl: 0.10,
        trunkLean: [0.14, -0.09],
        boughCount: 5,
        boughElev: [0.42, 0.82],
        boughLen: [1.65, 2.12],
        secPerBough: 3,
        secElev: [0.18, 0.75],
        secLen: [0.82, 1.22],
        twigsPerSec: 3,
        twigElev: [0.06, 0.68],
        cardSize: 1.06,
        crownCenterY: 2.92,
        crownRadii: [2.42, 1.42],
        crownFillers: 40,
        minLeafY: 1.52,
        maxFruitY: 4.10,
        outerFruitCount: 40,
        maxTotalFruits: 68,
        fruitScale: [0.095, 0.122],
        fruitOutOffset: 0.15,
        accentLen: 0.26,
        accentWid: 0.135,
        accentCount: 420,
        accentColors: [0x245e27, 0x397f34, 0x4f9740]
      })
    },
    date_palm: {
      name: "Date Palm",
      latin: "Phoenix dactylifera",
      color: "#b86b24",
      camera: { theta: 0.34, phi: 1.37, radius: 18.35, target: [0.25, 4.9, 0] },
      build: buildDatePalm
    },
    grapefruit: {
      name: "Grapefruit Tree",
      latin: "Citrus × paradisi",
      color: "#ef8e52",
      camera: { theta: 0.22, phi: 1.42, radius: 9.4, target: [0.28, 2.72, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2107,
        barkStyle: "citrus",
        leafStyle: "grapefruit",
        fruitStyle: "grapefruit",
        trunkRadius: 0.29,
        forkY: 1.38,
        boughCount: 6,
        boughElev: [0.50, 0.88],
        boughLen: [1.68, 2.10],
        secPerBough: 3,
        secElev: [0.22, 0.78],
        secLen: [0.85, 1.22],
        twigsPerSec: 3,
        twigElev: [0.08, 0.72],
        cardSize: 1.06,
        crownCenterY: 3.16,
        crownRadii: [2.48, 1.66],
        crownFillers: 48,
        minLeafY: 1.65,
        maxFruitY: 4.45,
        outerFruitCount: 28,
        maxTotalFruits: 42,
        fruitScale: [0.105, 0.128],
        fruitOutOffset: 0.18,
        accentLen: 0.24,
        accentWid: 0.13,
        accentRough: 0.36,
        accentCount: 400,
        accentColors: [0x1e561c, 0x317626, 0x438e31]
      })
    },
    lime: {
      name: "Lime Tree",
      latin: "Citrus × aurantiifolia",
      color: "#5ec428",
      camera: { theta: 0.24, phi: 1.43, radius: 8.2, target: [0.24, 2.38, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2108,
        barkStyle: "citrus",
        leafStyle: "lime",
        fruitStyle: "lime",
        trunkRadius: 0.22,
        forkY: 1.18,
        boughCount: 5,
        boughElev: [0.52, 0.90],
        boughLen: [1.38, 1.78],
        secPerBough: 3,
        secElev: [0.22, 0.80],
        secLen: [0.72, 1.05],
        twigsPerSec: 3,
        twigElev: [0.10, 0.76],
        cardSize: 0.92,
        crownCenterY: 2.68,
        crownRadii: [2.05, 1.38],
        crownFillers: 40,
        minLeafY: 1.38,
        maxFruitY: 3.85,
        outerFruitCount: 44,
        maxTotalFruits: 76,
        fruitScale: [0.072, 0.094],
        fruitOutOffset: 0.12,
        accentLen: 0.20,
        accentWid: 0.11,
        accentRough: 0.38,
        accentCount: 420,
        accentColors: [0x26681e, 0x3f8f2b, 0x58ab38]
      })
    },
    blueberry: {
      name: "Blueberry Bush",
      latin: "Vaccinium corymbosum",
      color: "#445c9c",
      camera: { theta: 0.32, phi: 1.26, radius: 3.25, target: [0.06, 0.68, 0] },
      build: buildBlueberryBush
    },
    raspberry: {
      name: "Raspberry Bush",
      latin: "Rubus idaeus",
      color: "#d42045",
      camera: { theta: 0.34, phi: 1.25, radius: 3.55, target: [0.08, 0.74, 0] },
      build: () => buildBrambleBush(false)
    },
    blackberry: {
      name: "Blackberry Bush",
      latin: "Rubus fruticosus",
      color: "#291438",
      camera: { theta: 0.36, phi: 1.24, radius: 3.75, target: [0.08, 0.68, 0] },
      build: () => buildBrambleBush(true)
    },
    coffee: {
      name: "Coffee Plant",
      latin: "Coffea arabica",
      color: "#c91c24",
      camera: { theta: 0.30, phi: 1.32, radius: 3.85, target: [0.06, 0.96, 0] },
      build: buildCoffeePlant
    },
    cocoa: {
      name: "Cocoa Tree",
      latin: "Theobroma cacao",
      color: "#c46224",
      camera: { theta: 0.24, phi: 1.40, radius: 8.8, target: [0.22, 2.35, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2113,
        barkStyle: "cocoa",
        leafStyle: "cocoa",
        skipCanopyFruits: true,
        trunkRadius: 0.31,
        forkY: 1.56,
        gnarl: 0.08,
        boughCount: 5,
        boughElev: [0.36, 0.70],
        boughLen: [1.75, 2.20],
        secPerBough: 3,
        secElev: [0.16, 0.64],
        secLen: [0.85, 1.25],
        twigsPerSec: 3,
        twigElev: [-0.14, 0.48],
        cardSize: 1.22,
        crownCenterY: 3.12,
        crownRadii: [2.62, 1.38],
        crownFillers: 44,
        minLeafY: 1.98,
        maxFruitY: 4.0,
        accentLen: 0.42,
        accentWid: 0.18,
        accentRough: 0.44,
        accentCount: 480,
        accentColors: [0x1f541d, 0x37792b, 0x8f562e],
        afterBuild: ({ group, r, rr, trunkCurve, primaryCurves, windFruits }) => {
          const podGeo = makeCocoaPodGeo();
          const podMats = [makeCocoaPodMat("gold"), makeCocoaPodMat("orange"), makeCocoaPodMat("burgundy")];
          const cushionGeo = raw(() => new THREE.CylinderGeometry(0.022, 0.032, 0.065, 6));
          const attachPod = (pt, rad, ang, sc) => {
            const pGrp = new THREE.Group();
            pGrp.position.set(pt.x + Math.cos(ang) * rad, pt.y, pt.z + Math.sin(ang) * rad);
            const stub = new THREE.Mesh(cushionGeo, darkStemMat);
            stub.rotation.set(0, -ang, -1.25);
            stub.position.set(Math.cos(ang) * 0.025, 0.01, Math.sin(ang) * 0.025);
            pGrp.add(stub);
            const pod = new THREE.Mesh(podGeo, podMats[Math.floor(r() * podMats.length)]);
            pod.position.set(Math.cos(ang) * 0.075, -0.15 * sc, Math.sin(ang) * 0.075);
            pod.scale.setScalar(0.165 * sc);
            pod.rotation.set(rr(-0.22, 0.22), ang, rr(-0.28, 0.28));
            pod.castShadow = pod.receiveShadow = true;
            pGrp.add(pod);
            group.add(pGrp);
            windFruits.push({ group: pGrp, baseRotX: 0, baseRotZ: 0, phase: r() * Math.PI * 2 });
          };
          // Cauliflorous pods emerging DIRECTLY from the main trunk
          for (let i = 0; i < 16; i++) {
            const tt = 0.26 + (i / 15) * 0.68;
            const pt = trunkCurve.getPoint(tt);
            const rad = THREE.MathUtils.lerp(0.28, 0.19, tt);
            attachPod(pt, rad, i * 2.18 + rr(-0.22, 0.22), rr(0.92, 1.32));
          }
          // And directly underneath / along thick primary boughs
          primaryCurves.forEach(({ curve, r0 }) => {
            for (let k = 0; k < 5; k++) {
              const bt = 0.16 + k * 0.15;
              const bp = curve.getPoint(bt);
              const rad = THREE.MathUtils.lerp(r0, 0.06, bt);
              attachPod(bp.clone().add(new THREE.Vector3(0, -rad * 0.55, 0)), rad * 0.72, r() * Math.PI * 2, rr(0.84, 1.18));
            }
          });
        }
      })
    },
    almond: {
      name: "Almond Tree",
      latin: "Prunus dulcis",
      color: "#a4b88d",
      camera: { theta: 0.24, phi: 1.42, radius: 9.8, target: [0.28, 2.88, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2114,
        barkStyle: "almond",
        leafStyle: "almond",
        fruitStyle: "almond",
        trunkRadius: 0.31,
        forkY: 1.56,
        gnarl: 0.09,
        boughCount: 6,
        boughElev: [0.54, 0.92],
        boughLen: [1.85, 2.38],
        secPerBough: 3,
        secElev: [0.24, 0.80],
        secLen: [0.88, 1.32],
        twigsPerSec: 3,
        twigElev: [0.10, 0.78],
        cardSize: 1.02,
        crownCenterY: 3.42,
        crownRadii: [2.62, 1.64],
        crownFillers: 44,
        minLeafY: 1.82,
        maxFruitY: 4.82,
        outerFruitCount: 40,
        maxTotalFruits: 70,
        fruitScale: [0.072, 0.094],
        fruitOutOffset: 0.14,
        accentLen: 0.23,
        accentWid: 0.072,
        accentCount: 420,
        accentColors: [0x3d752c, 0x619e40, 0x82b85b],
        afterBuild: ({ group, r, rr, canopyNodes }) => {
          // Delicate scattered 3D blush-white almond blossom rosettes
          const petGeo = raw(() => {
            const g = new THREE.CircleGeometry(0.036, 7);
            g.scale(0.78, 1.25, 1);
            return g;
          });
          const petMat = new THREE.MeshStandardMaterial({ color: 0xfdebf1, roughness: 0.55, side: THREE.DoubleSide });
          const bCount = 260;
          const pInst = new THREE.InstancedMesh(petGeo, petMat, bCount);
          const dum = new THREE.Object3D();
          for (let i = 0; i < bCount; i++) {
            const n = canopyNodes[(i * 3) % canopyNodes.length];
            const a = (i % 5) * (Math.PI * 2 / 5);
            const grpSeed = Math.floor(i / 5);
            const ox = Math.sin(grpSeed * 12.7) * 0.42;
            const oy = Math.cos(grpSeed * 9.3) * 0.30;
            const oz = Math.cos(grpSeed * 15.1) * 0.42;
            dum.position.set(n.pos.x + ox + Math.cos(a) * 0.032, n.pos.y + oy, n.pos.z + oz + Math.sin(a) * 0.032);
            dum.rotation.set(rr(-0.6, 0.6), a, rr(-0.6, 0.6));
            dum.scale.setScalar(rr(0.85, 1.25));
            dum.updateMatrix();
            pInst.setMatrixAt(i, dum.matrix);
          }
          pInst.instanceMatrix.needsUpdate = true;
          group.add(pInst);
        }
      })
    },
    walnut: {
      name: "Walnut Tree",
      latin: "Juglans regia",
      color: "#6b8536",
      camera: { theta: 0.22, phi: 1.40, radius: 12.2, target: [0.32, 3.65, 0] },
      build: () => buildWoodyFruitTree({
        seed: 2115,
        barkStyle: "walnut",
        leafStyle: "walnut",
        fruitStyle: "walnut",
        trunkRadius: 0.46,
        forkY: 2.02,
        flare: 0.62,
        gnarl: 0.08,
        flute: 0.10,
        rootCount: 7,
        boughCount: 6,
        hasLeader: true,
        boughElev: [0.56, 0.94],
        boughLen: [2.35, 2.95],
        secPerBough: 3,
        secElev: [0.24, 0.82],
        secLen: [1.12, 1.62],
        twigsPerSec: 3,
        twigElev: [0.02, 0.68],
        cardSize: 1.34,
        crownCenterY: 4.55,
        crownRadii: [3.35, 2.22],
        crownFillers: 54,
        minLeafY: 2.28,
        maxFruitY: 6.25,
        outerFruitCount: 40,
        maxTotalFruits: 68,
        fruitScale: [0.095, 0.122],
        fruitOutOffset: 0.18,
        accentLen: 0.28,
        accentWid: 0.145,
        accentCount: 440,
        accentColors: [0x2c6023, 0x458030, 0x5c983f],
        afterBuild: ({ group, rr }) => {
          // Fallen ridged woody-brown walnuts nestled cleanly near the root flare
          const shellGeo = raw(() => new THREE.SphereGeometry(0.085, 16, 12));
          const sp = shellGeo.attributes.position;
          for (let i = 0; i < sp.count; i++) {
            const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
            const th = Math.atan2(z, x);
            const ridge = 1 + 0.085 * Math.sin(th * 9 + y * 28) + 0.05 * Math.exp(-Math.pow(z * 18, 2));
            sp.setXYZ(i, x * ridge * 1.12, y * ridge * 0.94, z * ridge * 0.96);
          }
          shellGeo.computeVertexNormals();
          const shellMat = getFruitMat("walnut_shell");
          const spots = [[0.82, 0.62], [-0.74, 0.78], [1.14, -0.26], [0.34, 1.18], [-0.98, -0.45]];
          spots.forEach(([fx, fz], idx) => {
            const wn = new THREE.Mesh(shellGeo, shellMat);
            wn.position.set(fx, 0.205, fz);
            wn.rotation.set(rr(-0.4, 0.4), idx * 1.3, rr(-0.4, 0.4));
            wn.scale.setScalar(rr(0.92, 1.24));
            wn.castShadow = wn.receiveShadow = true;
            group.add(wn);
          });
        }
      })
    }
  });
})();

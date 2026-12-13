(() => {
  "use strict";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Shared organic tapered wood geometry builder (parallel transport frame)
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
    const gnarl = opts.gnarl ?? 0.05;
    const uvU = opts.uvU || 1.0;
    const uvV = opts.uvV || 2.0;
    const ringAmp = opts.ringAmp || 0;

    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      let radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.92));
      if (flare > 0 && t < 0.22) {
        const ft = 1 - t / 0.22;
        radius *= 1 + flare * ft * ft;
      }
      if (ringAmp > 0) {
        radius *= 1 + ringAmp * Math.sin(t * Math.PI * 56);
      }
      const center = sampled[i];
      const nr = normals[i];
      const bn = binormals[i];

      for (let j = 0; j <= radialSegs; j++) {
        const uFrac = j / radialSegs;
        const theta = uFrac * Math.PI * 2;
        const rootLobe = flare > 0 && t < 0.22 ? 1 + 0.16 * (1 - t / 0.22) * Math.cos(theta * 5 + 0.4) : 1;
        const gnarlMod = 1 + gnarl * Math.sin(theta * 3 + t * 9.5) * Math.sin(t * Math.PI);
        const rr = radius * rootLobe * gnarlMod;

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
        indices.push(a, d, bIdx);
        indices.push(bIdx, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return { geo, curve };
  }

  function createCurvedCardGeo(width = 1.0, height = 1.0, camber = 0.17) {
    const geo = new THREE.PlaneGeometry(width, height, 3, 3);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const nx = x / (width * 0.5);
      const ny = y / (height * 0.5);
      const r2 = nx * nx + ny * ny;
      pos.setZ(i, camber * (1.0 - Math.min(r2, 1.4) * 0.65));
      const v = new THREE.Vector3(nx * 0.62, ny * 0.62 + 0.25, 1.0).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  // =========================================================================
  // PROCEDURAL BOTANICAL BARK TEXTURE GENERATOR
  // =========================================================================
  const barkCache = {};
  function getBarkMaterials(style) {
    if (barkCache[style]) return barkCache[style];

    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    const bc = document.createElement("canvas");
    bc.width = size;
    bc.height = size;
    const bctx = bc.getContext("2d");

    const r = mulberry32(style.split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 77));

    const palettes = {
      citrus: { base: "#666257", dark: "#47433b", light: "#868173", horiz: false, lenticel: false },
      cherry: { base: "#5e3024", dark: "#3b1c14", light: "#8a4c3a", horiz: true, lenticel: true },
      peach: { base: "#57483e", dark: "#362b25", light: "#7a6657", horiz: false, lenticel: true },
      mango: { base: "#47423c", dark: "#2a2622", light: "#645d54", horiz: false, lenticel: false },
      fig: { base: "#97948c", dark: "#726f67", light: "#bab6ac", horiz: true, lenticel: false },
      pear: { base: "#544c44", dark: "#322c27", light: "#756a5f", horiz: false, lenticel: false },
      pomegranate: { base: "#6e6151", dark: "#493e32", light: "#8f806d", horiz: false, lenticel: false },
      coconut: { base: "#7b7063", dark: "#4e453b", light: "#9d9080", horiz: true, lenticel: false },
      banana: { base: "#5d7e39", dark: "#405924", light: "#7da252", horiz: false, lenticel: false }
    };
    const p = palettes[style] || palettes.citrus;

    ctx.fillStyle = p.base;
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, size, size);

    if (style === "banana") {
      // Overlapping vertical fibrous pseudostem sheaths + dry papery brown edges
      for (let i = 0; i < 42; i++) {
        const x = r() * size;
        const w = 6 + r() * 14;
        ctx.fillStyle = r() < 0.18 ? "rgba(116, 94, 54, 0.45)" : (r() < 0.5 ? "rgba(62, 92, 34, 0.35)" : "rgba(138, 174, 86, 0.32)");
        ctx.fillRect(x, 0, w, size);
        bctx.fillStyle = r() < 0.5 ? "rgba(165,165,165,0.4)" : "rgba(95,95,95,0.4)";
        bctx.fillRect(x, 0, w * 0.5, size);
      }
    } else if (style === "coconut") {
      // Distinct horizontal leaf-scar rings
      for (let y = 0; y < size; y += 16) {
        ctx.fillStyle = "rgba(50, 42, 34, 0.52)";
        ctx.fillRect(0, y, size, 4);
        ctx.fillStyle = "rgba(175, 162, 145, 0.36)";
        ctx.fillRect(0, y + 4, size, 3);
        bctx.fillStyle = "#484848";
        bctx.fillRect(0, y, size, 4);
        bctx.fillStyle = "#c8c8c8";
        bctx.fillRect(0, y + 4, size, 3);
      }
    } else {
      // Vertical furrows / organic bark plates
      const count = style === "fig" ? 90 : 220;
      for (let i = 0; i < count; i++) {
        const x = r() * size;
        const y = r() * size;
        const w = style === "fig" ? 4 + r() * 10 : 2 + r() * 6;
        const h = style === "fig" ? 10 + r() * 24 : 24 + r() * 75;
        const isDark = r() < 0.55;
        ctx.fillStyle = isDark ? p.dark : p.light;
        ctx.globalAlpha = style === "fig" ? 0.22 : 0.38;
        ctx.fillRect(x, y, w, h);
        if (y + h > size) ctx.fillRect(x, y - size, w, h);

        bctx.fillStyle = isDark ? "#454545" : "#bababa";
        bctx.globalAlpha = style === "fig" ? 0.16 : 0.38;
        bctx.fillRect(x, y, w, h);
        if (y + h > size) bctx.fillRect(x, y - size, w, h);
      }
      ctx.globalAlpha = 1;
      bctx.globalAlpha = 1;
    }

    if (p.lenticel) {
      // Iconic horizontal lenticel stripes (Cherry / Peach)
      for (let i = 0; i < 65; i++) {
        const lx = r() * size;
        const ly = r() * size;
        const lw = 14 + r() * 38;
        const lh = 2 + r() * 2.5;
        ctx.fillStyle = style === "cherry" ? "rgba(218, 166, 128, 0.65)" : "rgba(165, 145, 125, 0.45)";
        ctx.fillRect(lx, ly, lw, lh);
        if (lx + lw > size) ctx.fillRect(lx - size, ly, lw, lh);
        bctx.fillStyle = "rgba(210, 210, 210, 0.5)";
        bctx.fillRect(lx, ly, lw, lh);
      }
    }

    // Subtle organic grain
    for (let i = 0; i < 700; i++) {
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
      bumpScale: style === "fig" ? 0.015 : (style === "coconut" ? 0.045 : 0.035),
      roughness: style === "cherry" ? 0.64 : (style === "fig" ? 0.78 : 0.88),
      metalness: 0.02
    });
    barkCache[style] = mat;
    return mat;
  }

  // =========================================================================
  // PROCEDURAL BOTANICAL FOLIAGE CLUSTER GENERATOR (CRISP ALPHA CUTOUTS)
  // =========================================================================
  function drawLeafShape(ctx, len, wid, shapeType, colorMain, colorMidrib, highlight) {
    ctx.save();
    ctx.beginPath();
    if (shapeType === "fig_lobed") {
      // Iconic 5-lobed fig leaf silhouette
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid * 0.55, -len * 0.12, -wid * 0.78, len * 0.22, -wid * 0.62, len * 0.34);
      ctx.quadraticCurveTo(-wid * 0.30, len * 0.36, -wid * 0.25, len * 0.44);
      ctx.bezierCurveTo(-wid * 0.68, len * 0.52, -wid * 0.62, len * 0.78, -wid * 0.38, len * 0.80);
      ctx.quadraticCurveTo(-wid * 0.18, len * 0.76, -wid * 0.14, len * 0.84);
      ctx.bezierCurveTo(-wid * 0.22, len * 0.98, -wid * 0.08, len * 1.08, 0, len * 1.12);
      ctx.bezierCurveTo(wid * 0.08, len * 1.08, wid * 0.22, len * 0.98, wid * 0.14, len * 0.84);
      ctx.quadraticCurveTo(wid * 0.18, len * 0.76, wid * 0.38, len * 0.80);
      ctx.bezierCurveTo(wid * 0.62, len * 0.78, wid * 0.68, len * 0.52, wid * 0.25, len * 0.44);
      ctx.quadraticCurveTo(wid * 0.30, len * 0.36, wid * 0.62, len * 0.34);
      ctx.bezierCurveTo(wid * 0.78, len * 0.22, wid * 0.55, -len * 0.12, 0, 0);
    } else if (shapeType === "lance") {
      // Narrow drooping peach / mango lance leaf
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid * 0.48, len * 0.24, -wid * 0.42, len * 0.68, 0, len);
      ctx.bezierCurveTo(wid * 0.42, len * 0.68, wid * 0.48, len * 0.24, 0, 0);
    } else {
      // Ovate / elliptical citrus, cherry, pear, pomegranate leaf
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid * 0.66, len * 0.24, -wid * 0.58, len * 0.74, 0, len);
      ctx.bezierCurveTo(wid * 0.58, len * 0.74, wid * 0.66, len * 0.24, 0, 0);
    }
    ctx.closePath();

    const grad = ctx.createLinearGradient(-wid * 0.4, 0, wid * 0.4, len);
    grad.addColorStop(0, colorMain);
    grad.addColorStop(0.55, highlight);
    grad.addColorStop(1, colorMain);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "rgba(22, 38, 16, 0.55)";
    ctx.stroke();

    // Central midrib + lateral veins
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, len * 0.92);
    ctx.strokeStyle = colorMidrib;
    ctx.lineWidth = shapeType === "fig_lobed" ? 2.4 : 1.5;
    ctx.stroke();

    if (shapeType === "fig_lobed") {
      [[-0.45, 0.28], [0.45, 0.28], [-0.36, 0.68], [0.36, 0.68]].forEach(([vx, vy]) => {
        ctx.beginPath();
        ctx.moveTo(0, len * 0.16);
        ctx.lineTo(wid * vx, len * vy);
        ctx.stroke();
      });
    } else {
      const veins = 5;
      ctx.lineWidth = 0.9;
      ctx.globalAlpha = 0.55;
      for (let i = 1; i <= veins; i++) {
        const y0 = (i / (veins + 1)) * len * 0.85;
        const w0 = Math.sin((i / (veins + 1)) * Math.PI) * wid * 0.34;
        ctx.beginPath();
        ctx.moveTo(0, y0);
        ctx.lineTo(-w0, y0 + len * 0.1);
        ctx.moveTo(0, y0);
        ctx.lineTo(w0, y0 + len * 0.1);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  const foliageCache = {};
  function getFoliageMaterial(style) {
    if (foliageCache[style]) return foliageCache[style];

    const size = 512;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, size, size);

    const r = mulberry32(style.split("").reduce((acc, ch) => acc * 37 + ch.charCodeAt(0), 19));

    const cfgMap = {
      orange: { shape: "ovate", count: 22, len: [90, 128], wid: [46, 66], c1: "#23531d", c2: "#3b7c2d", vein: "#7ab052", blossoms: 0 },
      lemon: { shape: "ovate", count: 20, len: [86, 122], wid: [44, 62], c1: "#356c22", c2: "#5ca038", vein: "#a0cb66", blossoms: 4 },
      cherry: { shape: "ovate", count: 24, len: [82, 118], wid: [40, 56], c1: "#295c20", c2: "#4b8934", vein: "#89bc61", blossoms: 0 },
      peach: { shape: "lance", count: 28, len: [105, 148], wid: [24, 34], c1: "#326b25", c2: "#58993b", vein: "#97c66c", blossoms: 0 },
      mango: { shape: "lance", count: 24, len: [125, 175], wid: [30, 42], c1: "#1d4b1b", c2: "#3c7b2c", vein: "#8ab85b", flush: "#9c562c" },
      fig: { shape: "fig_lobed", count: 10, len: [125, 165], wid: [115, 150], c1: "#2c5e21", c2: "#4e8e38", vein: "#9ec97a", blossoms: 0 },
      pear: { shape: "ovate", count: 22, len: [84, 118], wid: [48, 66], c1: "#285c22", c2: "#4d8e39", vein: "#8ec16a", blossoms: 0 },
      pomegranate: { shape: "lance", count: 36, len: [52, 76], wid: [18, 26], c1: "#3a6e24", c2: "#69a63c", vein: "#a9d06e", blossoms: 2 }
    };
    const cfg = cfgMap[style] || cfgMap.orange;

    // Draw delicate central woody twig forks
    ctx.strokeStyle = "#52402c";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(256, 465);
    ctx.quadraticCurveTo(252, 340, 256, 220);
    ctx.moveTo(256, 360);
    ctx.quadraticCurveTo(200, 300, 140, 210);
    ctx.moveTo(256, 330);
    ctx.quadraticCurveTo(320, 275, 375, 195);
    ctx.stroke();

    for (let i = 0; i < cfg.count; i++) {
      const ang = (i / cfg.count) * Math.PI * 2 + (r() - 0.5) * 0.45;
      const rad = 25 + r() * 115;
      const x = 256 + Math.cos(ang) * rad * 0.9;
      const y = 260 + Math.sin(ang) * rad * 0.88;
      const len = cfg.len[0] + r() * (cfg.len[1] - cfg.len[0]);
      const wid = cfg.wid[0] + r() * (cfg.wid[1] - cfg.wid[0]);
      const rot = ang - Math.PI / 2 + (r() - 0.5) * 0.55;

      const isFlush = cfg.flush && r() < 0.22;
      const c1 = isFlush ? "#7a4424" : cfg.c1;
      const c2 = isFlush ? cfg.flush : cfg.c2;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      drawLeafShape(ctx, len, wid, cfg.shape, c1, cfg.vein, c2);
      ctx.restore();
    }

    // Optional delicate citrus/pomegranate blossoms
    if (cfg.blossoms > 0) {
      for (let b = 0; b < cfg.blossoms; b++) {
        const bx = 130 + r() * 252;
        const by = 110 + r() * 240;
        ctx.save();
        ctx.translate(bx, by);
        const petals = 5;
        for (let p = 0; p < petals; p++) {
          ctx.save();
          ctx.rotate((p / petals) * Math.PI * 2);
          ctx.fillStyle = style === "pomegranate" ? "#e64a35" : "#fffcf2";
          ctx.beginPath();
          ctx.ellipse(0, 9, 4.5, 8.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = "#f2c94c";
        ctx.beginPath();
        ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: style === "orange" || style === "mango" || style === "lemon" ? 0.52 : 0.72,
      metalness: 0.02
    });
    foliageCache[style] = mat;
    return mat;
  }

  // =========================================================================
  // PROCEDURAL FRUIT SKIN TEXTURE GENERATOR
  // =========================================================================
  const fruitMatCache = {};
  function getFruitMaterial(style) {
    if (fruitMatCache[style]) return fruitMatCache[style];

    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    const bc = document.createElement("canvas");
    bc.width = size;
    bc.height = size;
    const bctx = bc.getContext("2d");
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, size, size);

    const r = mulberry32(style.length * 919 + style.charCodeAt(0) * 13);

    if (style === "orange" || style === "lemon") {
      ctx.fillStyle = style === "orange" ? "#ec7a16" : "#f4d12d";
      ctx.fillRect(0, 0, size, size);
      // Citrus oil-gland dimples
      for (let i = 0; i < 2600; i++) {
        const x = r() * size;
        const y = r() * size;
        const rad = 0.9 + r() * 1.4;
        ctx.fillStyle = style === "orange" ? "rgba(195, 86, 10, 0.25)" : "rgba(210, 172, 18, 0.24)";
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
        bctx.fillStyle = "rgba(45,45,45,0.45)";
        bctx.beginPath();
        bctx.arc(x, y, rad, 0, Math.PI * 2);
        bctx.fill();
      }
    } else if (style === "banana") {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, "#9ab842");
      grad.addColorStop(0.18, "#f2cf3d");
      grad.addColorStop(0.84, "#f4d84c");
      grad.addColorStop(1, "#7d642a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = "rgba(110, 78, 32, 0.16)";
        ctx.fillRect(r() * size, r() * size, 2 + r() * 4, 4 + r() * 12);
      }
    } else if (style === "cherry") {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, "#6d0814");
      grad.addColorStop(0.5, "#a61020");
      grad.addColorStop(1, "#5c050f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    } else if (style === "peach") {
      const grad = ctx.createLinearGradient(0, 0, size, 0);
      grad.addColorStop(0, "#f2a74b");
      grad.addColorStop(0.45, "#f7c46c");
      grad.addColorStop(0.78, "#d94638");
      grad.addColorStop(1, "#f2a74b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 800; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255, 240, 210, 0.14)" : "rgba(195, 55, 40, 0.12)";
        ctx.fillRect(r() * size, r() * size, 3, 2);
      }
    } else if (style === "mango") {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, "#d83e2c");
      grad.addColorStop(0.45, "#f29b30");
      grad.addColorStop(0.78, "#e6c440");
      grad.addColorStop(1, "#6b9f38");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 320; i++) {
        ctx.fillStyle = "rgba(255, 236, 180, 0.28)";
        ctx.fillRect(r() * size, r() * size, 1.5, 1.5);
      }
    } else if (style === "coconut") {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, "#5c7e31");
      grad.addColorStop(0.65, "#6e8e38");
      grad.addColorStop(1, "#8d7644");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = "rgba(65, 52, 28, 0.14)";
        ctx.fillRect(r() * size, r() * size, 2, 18);
      }
    } else if (style === "pomegranate") {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, "#b8252c");
      grad.addColorStop(0.5, "#df463b");
      grad.addColorStop(1, "#8c1922");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = "rgba(240, 175, 110, 0.18)";
        ctx.fillRect(r() * size, r() * size, 3, 3);
      }
    } else if (style === "fig") {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, "#75883e");
      grad.addColorStop(0.28, "#563259");
      grad.addColorStop(0.72, "#3a1b42");
      grad.addColorStop(1, "#4a244f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = "rgba(215, 195, 225, 0.22)";
        ctx.fillRect(r() * size, r() * size, 1.5, 1.5);
      }
    } else if (style === "pear") {
      const grad = ctx.createLinearGradient(0, 0, size, size * 0.5);
      grad.addColorStop(0, "#8eb239");
      grad.addColorStop(0.55, "#c4c94b");
      grad.addColorStop(1, "#d97b45");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 450; i++) {
        ctx.fillStyle = "rgba(130, 88, 42, 0.24)";
        ctx.fillRect(r() * size, r() * size, 2, 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const bump = new THREE.CanvasTexture(bc);
    const roughnessMap = {
      orange: 0.52,
      lemon: 0.48,
      banana: 0.58,
      cherry: 0.16,
      peach: 0.84,
      mango: 0.30,
      coconut: 0.68,
      pomegranate: 0.44,
      fig: 0.56,
      pear: 0.46
    };
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      bumpMap: style === "orange" || style === "lemon" ? bump : null,
      bumpScale: 0.015,
      roughness: roughnessMap[style] ?? 0.45,
      metalness: 0.02
    });
    fruitMatCache[style] = mat;
    return mat;
  }

  // =========================================================================
  // 3D FRUIT MESH FACTORIES (DISTINCT REAL BOTANICAL SILHOUETTES)
  // =========================================================================
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.9 });
  const greenStemMat = new THREE.MeshStandardMaterial({ color: 0x4f782b, roughness: 0.72 });
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x3b5820, roughness: 0.88 });
  const bananaFlowerMat = new THREE.MeshStandardMaterial({ color: 0x4f1629, roughness: 0.55 });

  function makeLatheFruit(profileFn, radialSegs = 18) {
    const pts = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [r, y] = profileFn(t);
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, radialSegs);
  }

  const fruitGeoCache = {};
  function getFruitGeo(style) {
    if (fruitGeoCache[style]) return fruitGeoCache[style];
    let geo;
    if (style === "orange") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        return [Math.sin(a) * 1.03, -Math.cos(a) * 0.94];
      });
    } else if (style === "lemon") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        // Prolate oval with blossom-end nipple at bottom (t near 0) and stem neck at top
        const base = Math.sin(a) * 0.76;
        const nipple = t < 0.16 ? 0.16 * Math.sin((t / 0.16) * Math.PI) : 0;
        const neck = t > 0.85 ? 0.08 * Math.sin(((t - 0.85) / 0.15) * Math.PI) : 0;
        return [base + nipple + neck, -Math.cos(a) * 1.15];
      });
    } else if (style === "cherry") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        let y = -Math.cos(a) * 0.92;
        if (t > 0.82) {
          const dt = (t - 0.82) / 0.18;
          y -= 0.25 * dt * dt;
        }
        return [Math.sin(a) * (0.98 + 0.08 * Math.sin(a)), y];
      }, 16);
    } else if (style === "peach") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        let y = -Math.cos(a) * 0.96;
        if (t > 0.85) y -= 0.18 * Math.pow((t - 0.85) / 0.15, 2);
        return [Math.sin(a) * (0.96 + 0.08 * Math.sin(a * 0.9)), y];
      });
    } else if (style === "mango") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        const r = Math.sin(a) * (0.74 + 0.14 * Math.sin(t * Math.PI * 1.2));
        return [r, -Math.cos(a) * 1.25];
      });
      geo.scale(1.0, 1.0, 0.76);
    } else if (style === "coconut") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        return [Math.sin(a) * (0.92 + 0.06 * Math.sin(a * 2)), -Math.cos(a) * 1.12];
      }, 16);
    } else if (style === "pomegranate") {
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        return [Math.sin(a) * 1.02, -Math.cos(a) * 0.96];
      }, 14);
    } else if (style === "fig") {
      // Narrow neck at top (t near 1), plump teardrop base at bottom (t near 0.3)
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        const bell = Math.sin(a) * (1.12 - 0.52 * t);
        return [Math.max(0.01, bell), -Math.cos(a) * 1.08];
      });
    } else if (style === "pear") {
      // Classic pyriform pear: plump bottom belly, narrower upper neck
      geo = makeLatheFruit((t) => {
        const a = t * Math.PI;
        const belly = t < 0.55 ? 1.06 * Math.sin(a) : (0.56 + 0.45 * (1 - (t - 0.55) / 0.45)) * Math.sin(a);
        return [belly, -Math.cos(a) * 1.18];
      });
    }
    fruitGeoCache[style] = geo;
    return geo;
  }

  function createSingleFruitUnit(style) {
    const g = new THREE.Group();
    const mat = getFruitMaterial(style);
    const geo = getFruitGeo(style);

    if (style === "cherry") {
      // Twin cherries hanging on long slender curved green stems!
      [-1, 1].forEach((side) => {
        const twigPts = [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(side * 0.25, -1.6, side * 0.1),
          new THREE.Vector3(side * 0.65, -3.1, side * 0.15)
        ];
        const stemGeo = window.HP ? window.HP.raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(twigPts), 10, 0.06, 8, false)) : new THREE.TubeGeometry(new THREE.CatmullRomCurve3(twigPts), 10, 0.06, 8, false);
        const sMesh = new THREE.Mesh(stemGeo, greenStemMat);
        g.add(sMesh);

        const cBody = new THREE.Mesh(geo, mat);
        cBody.position.set(side * 0.65, -3.65, side * 0.15);
        cBody.castShadow = true;
        g.add(cBody);
      });
      return g;
    }

    const body = new THREE.Mesh(geo, mat);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    if (style === "orange" || style === "lemon") {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.12, 6), calyxMat);
      btn.position.y = style === "orange" ? 0.92 : 1.12;
      g.add(btn);
    } else if (style === "pomegranate") {
      // Prominent flared crown calyx at bottom/top
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.14, 0.28, 6), mat);
      crown.position.y = -1.02;
      g.add(crown);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.35, 5), stemMat);
      stem.position.y = 1.05;
      g.add(stem);
    } else if (style === "mango") {
      // Long pendulous stalk
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.5, 5), greenStemMat);
      stalk.position.y = 1.85;
      g.add(stalk);
    } else if (style !== "coconut") {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.42, 5), stemMat);
      stem.position.y = style === "pear" ? 1.24 : 0.98;
      g.add(stem);
    }
    return g;
  }

  // =========================================================================
  // GENERIC WOODY ORCHARD TREE BUILDER (Orange, Lemon, Cherry, Peach, Mango, Pomegranate, Fig, Pear)
  // =========================================================================
  function buildWoodySpecies(cfg) {
    const r = mulberry32(cfg.seed);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];

    const barkMat = getBarkMaterials(cfg.barkStyle);
    const leafMat = getFoliageMaterial(cfg.leafStyle);
    const cardGeo = createCurvedCardGeo(cfg.cardSize, cfg.cardSize, 0.17);

    const canopyNodes = [];
    const fruitAnchors = [];

    // 1. Roots + Main Trunk(s)
    const rootCount = cfg.multiStem ? 4 : 6;
    for (let i = 0; i < rootCount; i++) {
      const ang = (i / rootCount) * Math.PI * 2 + rr(-0.22, 0.22);
      const rLen = rr(0.55, 0.95) * (cfg.trunkRadius / 0.28);
      const pts = [
        new THREE.Vector3(Math.cos(ang) * 0.1, cfg.forkY * 0.32, Math.sin(ang) * 0.1),
        new THREE.Vector3(Math.cos(ang) * rLen * 0.55, 0.18, Math.sin(ang) * rLen * 0.55),
        new THREE.Vector3(Math.cos(ang) * rLen, -0.14, Math.sin(ang) * rLen)
      ];
      const { geo } = createTaperedBranchGeometry(pts, cfg.trunkRadius * 0.48, 0.025, 8, 7, { uvU: 1, uvV: 1.4 });
      const m = new THREE.Mesh(geo, barkMat);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }

    const stems = cfg.multiStem || [
      { az: 0, lean: 0.04, r0: cfg.trunkRadius, r1: cfg.trunkRadius * 0.58, yTop: cfg.forkY }
    ];

    stems.forEach((st, stIdx) => {
      const stemPts = [
        new THREE.Vector3(0, -0.15, 0),
        new THREE.Vector3(Math.cos(st.az) * st.lean * 0.5, st.yTop * 0.38, Math.sin(st.az) * st.lean * 0.5),
        new THREE.Vector3(Math.cos(st.az) * st.lean * 1.1, st.yTop * 0.72, Math.sin(st.az) * st.lean * 1.1),
        new THREE.Vector3(Math.cos(st.az) * st.lean * 1.35, st.yTop, Math.sin(st.az) * st.lean * 1.35)
      ];
      const { geo: tGeo } = createTaperedBranchGeometry(stemPts, st.r0, st.r1, 14, 11, {
        flare: cfg.multiStem ? 0.25 : 0.52,
        gnarl: cfg.gnarl ?? 0.05,
        uvU: 2.0,
        uvV: 2.4
      });
      const tMesh = new THREE.Mesh(tGeo, barkMat);
      tMesh.castShadow = tMesh.receiveShadow = true;
      group.add(tMesh);

      const forkOrigin = stemPts[3];
      const boughCount = cfg.multiStem ? 2 : cfg.boughCount;

      for (let b = 0; b < boughCount; b++) {
        const isLeader = !cfg.multiStem && cfg.hasLeader && b === boughCount - 1;
        const az = cfg.multiStem
          ? st.az + (b === 0 ? -0.45 : 0.45) + rr(-0.2, 0.2)
          : (b / (cfg.hasLeader ? boughCount - 1 : boughCount)) * Math.PI * 2 + rr(-0.18, 0.18);
        const elev = isLeader ? rr(1.22, 1.38) : rr(cfg.boughElev[0], cfg.boughElev[1]);
        const len = isLeader ? cfg.boughLen[1] * 1.12 : rr(cfg.boughLen[0], cfg.boughLen[1]);

        const dx = Math.cos(az) * Math.cos(elev);
        const dy = Math.sin(elev);
        const dz = Math.sin(az) * Math.cos(elev);

        const p0 = forkOrigin.clone().add(new THREE.Vector3(0, rr(-0.14, 0.04), 0));
        const p1 = p0.clone().add(new THREE.Vector3(dx * len * 0.36 + rr(-0.08, 0.08), dy * len * 0.36, dz * len * 0.36 + rr(-0.08, 0.08)));
        const p2 = p0.clone().add(new THREE.Vector3(dx * len * 0.72 + rr(-0.1, 0.1), dy * len * 0.72, dz * len * 0.72 + rr(-0.1, 0.1)));
        const p3 = p0.clone().add(new THREE.Vector3(dx * len, dy * len, dz * len));

        const { geo: bGeo, curve: bCurve } = createTaperedBranchGeometry([p0, p1, p2, p3], st.r1 * 0.72, 0.036, 12, 8, {
          gnarl: cfg.gnarl ?? 0.05,
          uvU: 1.2,
          uvV: 2.2
        });
        const bMesh = new THREE.Mesh(bGeo, barkMat);
        bMesh.castShadow = bMesh.receiveShadow = true;
        group.add(bMesh);

        const secCount = cfg.secPerBough || 3;
        for (let s = 0; s < secCount; s++) {
          const tA = 0.38 + (s / Math.max(1, secCount - 1)) * 0.58;
          const sStart = bCurve.getPoint(tA);
          const sTan = bCurve.getTangent(tA);
          const sAz = az + (s % 2 === 0 ? 1 : -1) * rr(0.35, 0.78);
          const sElev = rr(cfg.secElev[0], cfg.secElev[1]);
          const sLen = rr(cfg.secLen[0], cfg.secLen[1]);
          const sDir = new THREE.Vector3(Math.cos(sAz) * Math.cos(sElev), Math.sin(sElev), Math.sin(sAz) * Math.cos(sElev)).lerp(sTan, 0.25).normalize();
          const sMid = sStart.clone().addScaledVector(sDir, sLen * 0.52);
          const sEnd = sStart.clone().addScaledVector(sDir, sLen);

          const { geo: sGeo, curve: sCurve } = createTaperedBranchGeometry([sStart, sMid, sEnd], 0.048, 0.016, 8, 6, { uvU: 1, uvV: 1.6 });
          const sMesh = new THREE.Mesh(sGeo, barkMat);
          sMesh.castShadow = sMesh.receiveShadow = true;
          group.add(sMesh);

          canopyNodes.push({ pos: sCurve.getPoint(0.75), scale: rr(0.92, 1.22) });

          const twCount = cfg.twigsPerSec || 3;
          for (let tw = 0; tw < twCount; tw++) {
            const tt = 0.35 + (tw / Math.max(1, twCount - 1)) * 0.62;
            const twStart = sCurve.getPoint(tt);
            const twAz = sAz + (tw - 1) * rr(0.45, 0.8);
            const twElev = rr(cfg.twigElev[0], cfg.twigElev[1]);
            const twLen = rr(0.45, 0.85);
            const twDir = new THREE.Vector3(Math.cos(twAz) * Math.cos(twElev), Math.sin(twElev), Math.sin(twAz) * Math.cos(twElev)).normalize();
            const twEnd = twStart.clone().addScaledVector(twDir, twLen);
            const { geo: twGeo, curve: twCurve } = createTaperedBranchGeometry([twStart, twEnd], 0.018, 0.006, 4, 5, { uvU: 1, uvV: 1 });
            group.add(new THREE.Mesh(twGeo, barkMat));

            canopyNodes.push({ pos: twEnd.clone(), scale: rr(0.88, 1.24) });
            canopyNodes.push({ pos: twCurve.getPoint(0.55), scale: rr(0.82, 1.12) });

            if (r() < 0.78) {
              fruitAnchors.push(twCurve.getPoint(rr(0.45, 0.92)));
            }
          }
        }
      }
    });

    // Optional crown-shape filler nodes (for dense citrus domes, tall pear cones, broad mango domes)
    for (let i = 0; i < (cfg.crownFillers || 36); i++) {
      const th = r() * Math.PI * 2;
      const ph = rr(0.18, 1.28);
      const rx = cfg.crownRadii[0] * rr(0.35, 0.96);
      const ry = cfg.crownRadii[1] * rr(0.35, 0.96);
      // Pyramidal taper for Pear
      const coneFactor = cfg.pyramidal ? THREE.MathUtils.lerp(0.36, 1.12, ph / 1.28) : 1.0;
      const pos = new THREE.Vector3(
        rx * coneFactor * Math.sin(ph) * Math.cos(th),
        cfg.crownCenterY + ry * Math.cos(ph),
        rx * coneFactor * Math.sin(ph) * Math.sin(th)
      );
      if (pos.y > cfg.minLeafY) {
        canopyNodes.push({ pos, scale: rr(0.95, 1.32) });
      }
    }

    // Place 3-card crossed volumetric foliage clusters
    const canopyGrp = new THREE.Group();
    group.add(canopyGrp);
    canopyNodes.forEach((node) => {
      const cluster = new THREE.Group();
      cluster.position.copy(node.pos);
      cluster.scale.setScalar(node.scale);
      const outDir = new THREE.Vector3().subVectors(node.pos, new THREE.Vector3(0, cfg.crownCenterY - 0.5, 0)).normalize();
      cluster.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), outDir);

      [
        { rx: rr(-0.25, 0.25), ry: rr(-0.3, 0.3), rz: rr(-0.4, 0.4) },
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

    // Place extra visible outer-crown fruits
    for (let i = 0; i < (cfg.outerFruitCount || 36); i++) {
      const th = (i / (cfg.outerFruitCount || 36)) * Math.PI * 2 + rr(-0.14, 0.14);
      const ph = rr(0.48, 1.34);
      const coneFactor = cfg.pyramidal ? THREE.MathUtils.lerp(0.45, 1.08, ph / 1.34) : 1.0;
      const p = new THREE.Vector3(
        cfg.crownRadii[0] * 0.94 * coneFactor * Math.sin(ph) * Math.cos(th),
        cfg.crownCenterY + cfg.crownRadii[1] * 0.85 * Math.cos(ph),
        cfg.crownRadii[0] * 0.94 * coneFactor * Math.sin(ph) * Math.sin(th)
      );
      if (p.y > cfg.minLeafY + 0.15 && p.y < cfg.maxFruitY) {
        fruitAnchors.push(p);
      }
    }

    fruitAnchors.forEach((anchor) => {
      if (anchor.y > cfg.maxFruitY || anchor.y < cfg.minLeafY) return;
      const fruit = createSingleFruitUnit(cfg.fruitStyle);
      const outV = new THREE.Vector3(anchor.x, 0, anchor.z).normalize();
      const drop = cfg.fruitStyle === "mango" ? rr(0.18, 0.28) : (cfg.fruitStyle === "cherry" ? 0.03 : rr(0.06, 0.14));
      fruit.position.set(
        anchor.x + outV.x * (cfg.fruitOutOffset ?? 0.12),
        anchor.y - drop,
        anchor.z + outV.z * (cfg.fruitOutOffset ?? 0.12)
      );
      fruit.scale.setScalar(rr(cfg.fruitScale[0], cfg.fruitScale[1]));
      fruit.rotation.set(rr(-0.15, 0.15), r() * Math.PI * 2, rr(-0.15, 0.15));
      group.add(fruit);
      windFruits.push({ group: fruit, baseRotX: fruit.rotation.x, baseRotZ: fruit.rotation.z, phase: r() * Math.PI * 2 });
    });

    return { group, windClusters, windFruits };
  }

  // =========================================================================
  // SPECIALIST 1: BANANA PLANT (Musa acuminata — Pseudostem + Giant Ribbed Blades + Hanging Bunch)
  // =========================================================================
  function buildBananaTree() {
    const r = mulberry32(4242);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];

    const stemMat = getBarkMaterials("banana");

    // Banana leaf RGBA texture (1024x512): thick central yellow-green midrib + parallel veins + natural wind slits
    const lc = document.createElement("canvas");
    lc.width = 512;
    lc.height = 256;
    const lctx = lc.getContext("2d");
    lctx.clearRect(0, 0, 512, 256);

    // Build broad paddle leaf blade extending from x=15 (petiole base) to x=505 (tip)
    lctx.beginPath();
    lctx.moveTo(15, 128);
    lctx.bezierCurveTo(65, 22, 240, 12, 415, 34);
    lctx.bezierCurveTo(475, 44, 502, 85, 505, 128);
    lctx.bezierCurveTo(502, 171, 475, 212, 415, 222);
    lctx.bezierCurveTo(240, 244, 65, 234, 15, 128);
    lctx.closePath();

    const lGrad = lctx.createLinearGradient(0, 20, 0, 236);
    lGrad.addColorStop(0, "#3f7a23");
    lGrad.addColorStop(0.5, "#6cb03a");
    lGrad.addColorStop(1, "#396e1f");
    lctx.fillStyle = lGrad;
    lctx.fill();

    // Parallel lateral striations
    lctx.strokeStyle = "rgba(180, 224, 115, 0.28)";
    lctx.lineWidth = 1.3;
    for (let x = 40; x < 485; x += 10) {
      lctx.beginPath();
      lctx.moveTo(x, 128);
      lctx.quadraticCurveTo(x + 12, 65, x + 28, 30);
      lctx.moveTo(x, 128);
      lctx.quadraticCurveTo(x + 12, 191, x + 28, 226);
      lctx.stroke();
    }

    // Thick yellow-green central midrib
    lctx.fillStyle = "#95c750";
    lctx.beginPath();
    lctx.moveTo(0, 120);
    lctx.lineTo(500, 126);
    lctx.lineTo(500, 130);
    lctx.lineTo(0, 136);
    lctx.closePath();
    lctx.fill();

    // Natural wind-split notches along blade edges (signature real banana leaf trait!)
    lctx.globalCompositeOperation = "destination-out";
    [135, 220, 310, 395].forEach((sx, idx) => {
      const topSide = idx % 2 === 0;
      lctx.beginPath();
      lctx.moveTo(sx, topSide ? 0 : 256);
      lctx.lineTo(sx + 6, topSide ? 98 : 158);
      lctx.lineTo(sx + 13, topSide ? 0 : 256);
      lctx.closePath();
      lctx.fill();
    });
    lctx.globalCompositeOperation = "source-over";

    const bladeTex = new THREE.CanvasTexture(lc);
    bladeTex.colorSpace = THREE.SRGBColorSpace;
    const bladeMat = new THREE.MeshStandardMaterial({
      map: bladeTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.50
    });

    // Main tall pseudostem + smaller pup shoot beside it
    const stemConfigs = [
      { x: 0, z: 0, h: 3.1, r0: 0.26, r1: 0.16, fronds: 11, scale: 1.0, hasBunch: true },
      { x: 0.58, z: -0.35, h: 1.85, r0: 0.16, r1: 0.10, fronds: 7, scale: 0.65, hasBunch: false }
    ];

    // Arching 3D Banana Leaf Geometry (curved downwards along X, shallow V trough along Z)
    function makeBananaBladeGeo(len, wid) {
      const geo = window.HP
        ? window.HP.raw(() => new THREE.PlaneGeometry(len, wid, 40, 12))
        : new THREE.PlaneGeometry(len, wid, 32, 10);
      geo.translate(len * 0.5, 0, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const t = Math.max(0, Math.min(1, x / len));
        const sAbs = Math.abs(y) / Math.max(0.01, wid * 0.5);
        const archY = Math.sin(t * Math.PI * 0.85) * 0.72 - Math.pow(t, 2.2) * 1.15;
        const foldY = Math.pow(sAbs, 0.85) * wid * 0.13 - Math.pow(sAbs, 2.2) * wid * 0.085;
        const marginWave = Math.sin(t * Math.PI * 9.0 + Math.sign(y) * 0.7) * 0.022 * sAbs * Math.sin(t * Math.PI);
        const veinCorrug = Math.sin(t * Math.PI * 26.0 - sAbs * 2.2) * 0.0055 * sAbs;
        pos.setZ(i, y);
        pos.setY(i, archY + foldY + marginWave + veinCorrug);
      }
      geo.computeVertexNormals();
      return geo;
    }

    function makeBananaMidribGeo(len, r0) {
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const x = t * len * 0.96;
        const y = Math.sin(t * Math.PI * 0.85) * 0.72 - Math.pow(t, 2.2) * 1.15 - r0 * (1 - t * 0.8) * 0.55;
        pts.push(new THREE.Vector3(x, y, 0));
      }
      return createTaperedBranchGeometry(pts, r0, r0 * 0.14, 22, 10, { gnarl: 0 }).geo;
    }
    const midribLarge = makeBananaMidribGeo(2.65, 0.032);
    const midribSmall = makeBananaMidribGeo(1.85, 0.022);

    const bladeGeoLarge = makeBananaBladeGeo(2.65, 0.92);
    const bladeGeoSmall = makeBananaBladeGeo(1.85, 0.66);

    stemConfigs.forEach((sc) => {
      const pts = [
        new THREE.Vector3(sc.x, -0.1, sc.z),
        new THREE.Vector3(sc.x + 0.04, sc.h * 0.45, sc.z - 0.03),
        new THREE.Vector3(sc.x, sc.h, sc.z)
      ];
      const { geo } = createTaperedBranchGeometry(pts, sc.r0, sc.r1, 14, 12, { flare: 0.3, gnarl: 0.015, uvU: 1.5, uvV: 2.5 });
      const { geo: hiStemGeo, curve: stemCurve } = createTaperedBranchGeometry(pts, sc.r0, sc.r1, 32, 22, { flare: 0.34, gnarl: 0.015, ringAmp: 0.024, uvU: 1.5, uvV: 3.0 });
      const m = new THREE.Mesh(hiStemGeo, stemMat);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      // Overlapping fibrous pseudostem leaf-sheath collar rings
      const sheathMat = new THREE.MeshStandardMaterial({ color: 0x5d7a36, roughness: 0.82 });
      const drySheathMat = new THREE.MeshStandardMaterial({ color: 0x765c36, roughness: 0.92 });
      for (let sh = 0; sh < 8; sh++) {
        const st = 0.18 + (sh / 7) * 0.76;
        const sp = stemCurve.getPoint(st);
        const sr = THREE.MathUtils.lerp(sc.r0, sc.r1, st) * 1.06;
        const collar = new THREE.Mesh(
          window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(sr * 1.09, sr * 0.96, sc.h * 0.11, 20, 2, false)) : new THREE.CylinderGeometry(sr * 1.09, sr * 0.96, sc.h * 0.11, 18),
          sh < 3 ? drySheathMat : sheathMat
        );
        collar.position.copy(sp);
        collar.rotation.set(rr(-0.08, 0.08), sh * 1.35, rr(-0.08, 0.08));
        collar.castShadow = true;
        group.add(collar);
      }

      // Crown of giant arching banana fronds
      for (let f = 0; f < sc.fronds; f++) {
        const tier = f < 4 ? 0 : (f < 8 ? 1 : 2);
        const az = (f / sc.fronds) * Math.PI * 2 + rr(-0.22, 0.22) + tier * 0.4;
        const pitch = tier === 0 ? rr(-0.18, 0.05) : (tier === 1 ? rr(0.18, 0.42) : rr(0.55, 0.85));

        const frondPivot = new THREE.Group();
        frondPivot.position.set(sc.x, sc.h - 0.12 + tier * 0.1, sc.z);
        frondPivot.rotation.set(0, az, pitch);

        // Thick green petiole stalk
        const petPts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.45 * sc.scale, 0.18 * sc.scale, 0)];
        const { geo: pGeo } = createTaperedBranchGeometry(petPts, 0.048 * sc.scale, 0.025 * sc.scale, 4, 6);
        frondPivot.add(new THREE.Mesh(pGeo, greenStemMat));

        const blade = new THREE.Mesh(sc.scale > 0.8 ? bladeGeoLarge : bladeGeoSmall, bladeMat);
        blade.position.set(0.32 * sc.scale, 0.14 * sc.scale, 0);
        blade.rotation.x = rr(-0.22, 0.22);
        blade.castShadow = blade.receiveShadow = true;
        frondPivot.add(blade);
        const rib = new THREE.Mesh(sc.scale > 0.8 ? midribLarge : midribSmall, greenStemMat);
        rib.position.copy(blade.position);
        rib.rotation.copy(blade.rotation);
        rib.castShadow = true;
        frondPivot.add(rib);

        group.add(frondPivot);
        windClusters.push({ group: frondPivot, baseQuat: frondPivot.quaternion.clone(), phase: r() * Math.PI * 2, amp: 0.028 });
      }

      // Hanging Banana Bunch (multiple hands of curved yellow bananas + maroon flower bud!)
      if (sc.hasBunch) {
        const bunchPivot = new THREE.Group();
        bunchPivot.position.set(sc.x + 0.18, sc.h - 0.08, sc.z + 0.12);

        const stalkCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.25, 0.06, 0.15),
          new THREE.Vector3(0.38, -0.35, 0.24),
          new THREE.Vector3(0.40, -1.25, 0.26)
        ]);
        const stalkMesh = new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 12, 0.036, 7, false), greenStemMat);
        stalkMesh.castShadow = true;
        bunchPivot.add(stalkMesh);

        // Curved banana finger geometry (5-sided slight pentagon curve)
        const banCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.08, -0.10, 0),
          new THREE.Vector3(0.11, -0.22, 0),
          new THREE.Vector3(0.04, -0.31, 0)
        ]);
        const fingerGeo = window.HP
          ? window.HP.raw(() => {
              const g = new THREE.TubeGeometry(banCurve, 18, 0.030, 12, false);
              const fp = g.attributes.position;
              const v = new THREE.Vector3();
              const ringStride = 13;
              for (let i = 0; i <= 18; i++) {
                const t = i / 18;
                const ctr = banCurve.getPoint(t);
                const taper = Math.pow(Math.sin(Math.max(0.015, Math.min(0.985, t)) * Math.PI), 0.42);
                for (let j = 0; j < ringStride; j++) {
                  const idx = i * ringStride + j;
                  const ang = (j / 12) * Math.PI * 2;
                  const penta = 1.0 + 0.075 * Math.cos(ang * 5);
                  v.fromBufferAttribute(fp, idx).sub(ctr).multiplyScalar(taper * penta).add(ctr);
                  fp.setXYZ(idx, v.x, v.y, v.z);
                }
              }
              g.computeVertexNormals();
              return g;
            })
          : new THREE.TubeGeometry(banCurve, 14, 0.028, 10, false);
        const banMat = getFruitMaterial("banana");

        // 5 tiered hands of bananas wrapping the stalk
        for (let tier = 0; tier < 5; tier++) {
          const ty = -0.38 - tier * 0.14;
          const handSize = 8 - Math.floor(tier / 2);
          for (let k = 0; k < handSize; k++) {
            const ang = (k / handSize) * Math.PI * 1.45 - 0.8 + tier * 0.55;
            const finger = new THREE.Mesh(fingerGeo, banMat);
            finger.position.set(0.38 + Math.cos(ang) * 0.04, ty, 0.24 + Math.sin(ang) * 0.04);
            finger.rotation.set(0, -ang, 0.18);
            finger.scale.setScalar(1.0 - tier * 0.06);
            finger.castShadow = true;
            bunchPivot.add(finger);
          }
        }

        // Iconic maroon teardrop banana blossom heart at bottom of stalk
        const budGeo = makeLatheFruit((t) => {
          const a = t * Math.PI;
          return [Math.sin(a) * (0.65 + 0.3 * t), -Math.cos(a) * 1.25];
        }, 14);
        const bud = new THREE.Mesh(budGeo, bananaFlowerMat);
        bud.position.set(0.40, -1.32, 0.26);
        bud.scale.setScalar(0.11);
        bud.castShadow = true;
        bunchPivot.add(bud);

        group.add(bunchPivot);
        windFruits.push({ group: bunchPivot, baseRotX: 0, baseRotZ: 0, phase: 0.7 });
      }
    });

    return { group, windClusters, windFruits };
  }

  // =========================================================================
  // SPECIALIST 2: COCONUT PALM (Cocos nucifera — Ringed Curved Trunk + 3D Pinnate Fronds + Coconuts)
  // =========================================================================
  function buildCoconutPalm() {
    const r = mulberry32(7777);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];

    const trunkMat = getBarkMaterials("coconut");

    // Tall gracefully curving ringed coastal palm trunk
    const trunkPts = [
      new THREE.Vector3(0, -0.15, 0),
      new THREE.Vector3(0.22, 1.8, -0.10),
      new THREE.Vector3(0.55, 4.0, -0.18),
      new THREE.Vector3(0.68, 6.2, -0.12),
      new THREE.Vector3(0.58, 7.6, 0.04)
    ];
    const { geo: tGeo, curve: trunkCurve } = createTaperedBranchGeometry(trunkPts, 0.29, 0.125, 68, 24, {
      flare: 0.48,
      gnarl: 0.012,
      ringAmp: 0.052,
      uvU: 1.5,
      uvV: 14.0
    });
    const tMesh = new THREE.Mesh(tGeo, trunkMat);
    tMesh.castShadow = tMesh.receiveShadow = true;
    group.add(tMesh);

    // Sculpted annular bark leaf-scar collar rings climbing the coastal palm trunk
    const ringMat = trunkMat;
    const scarCount = 34;
    const scarGeo = window.HP ? window.HP.raw(() => new THREE.TorusGeometry(1.0, 0.09, 8, 20)) : new THREE.TorusGeometry(1.0, 0.09, 6, 16);
    const scarInst = new THREE.InstancedMesh(scarGeo, ringMat, scarCount);
    const sDum = new THREE.Object3D();
    const upV = new THREE.Vector3(0, 1, 0);
    for (let si = 0; si < scarCount; si++) {
      const st = 0.06 + (si / (scarCount - 1)) * 0.90;
      const pt = trunkCurve.getPoint(st);
      const tan = trunkCurve.getTangent(st).normalize();
      const rad = THREE.MathUtils.lerp(0.275, 0.128, st) * (1 + Math.pow(Math.max(0, 1 - st * 5), 2) * 0.22);
      sDum.position.copy(pt);
      sDum.quaternion.setFromUnitVectors(upV, tan);
      sDum.rotateX(Math.PI * 0.5 + (si % 2 === 0 ? 0.08 : -0.06));
      sDum.scale.set(rad, rad, rad * 0.95);
      sDum.updateMatrix();
      scarInst.setMatrixAt(si, sDum.matrix);
    }
    scarInst.instanceMatrix.needsUpdate = true;
    scarInst.castShadow = scarInst.receiveShadow = true;
    group.add(scarInst);

    const crownPos = trunkPts[4];
    // Fibrous woven brown palm heart crown collar
    const crownHeart = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x5c4327, roughness: 0.94 })
    );
    crownHeart.position.set(crownPos.x, crownPos.y - 0.06, crownPos.z);
    crownHeart.scale.set(1.0, 1.35, 1.0);
    group.add(crownHeart);

    // Cluster of coconuts tucked right beneath the fronds
    const cocoGeo = getFruitGeo("coconut");
    const cocoMat = getFruitMaterial("coconut");
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2 + rr(-0.2, 0.2);
      const c = new THREE.Mesh(cocoGeo, cocoMat);
      c.position.set(
        crownPos.x + Math.cos(ang) * 0.22,
        crownPos.y - 0.18 - (i % 2) * 0.14,
        crownPos.z + Math.sin(ang) * 0.22
      );
      c.scale.setScalar(rr(0.13, 0.165));
      c.rotation.set(rr(-0.3, 0.3), ang, rr(-0.3, 0.3));
      c.castShadow = true;
      group.add(c);
    }

    // 3D Pinnate Palm Frond Texture (arching central rachis + drooping narrow pinnate leaflets)
    const fc = document.createElement("canvas");
    fc.width = 512;
    fc.height = 256;
    const fctx = fc.getContext("2d");
    fctx.clearRect(0, 0, 512, 256);

    // Central rachis spine
    fctx.strokeStyle = "#7a8d38";
    fctx.lineWidth = 7;
    fctx.beginPath();
    fctx.moveTo(0, 128);
    fctx.lineTo(500, 128);
    fctx.stroke();

    // Pairs of slender pointed palm leaflets
    for (let x = 28; x < 495; x += 11) {
      const frac = x / 500;
      const leafletLen = Math.sin(frac * Math.PI * 0.92) * 116 + 18;
      [-1, 1].forEach((side) => {
        fctx.save();
        fctx.translate(x, 128);
        fctx.rotate(side * (0.68 + frac * 0.42));
        fctx.fillStyle = (x % 22 === 6) ? "#3b7622" : "#51922e";
        fctx.beginPath();
        fctx.moveTo(0, 0);
        fctx.quadraticCurveTo(leafletLen * 0.45, side * 6, leafletLen, 0);
        fctx.quadraticCurveTo(leafletLen * 0.45, -side * 5, 0, 0);
        fctx.fill();
        fctx.restore();
      });
    }

    const frondTex = new THREE.CanvasTexture(fc);
    frondTex.colorSpace = THREE.SRGBColorSpace;
    const frondMat = new THREE.MeshStandardMaterial({
      map: frondTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.56
    });

    // Arching 3D frond mesh with V-shaped downward droop across the leaflet sides
    function makePalmFrondGeo(len, wid) {
      const geo = new THREE.PlaneGeometry(len, wid, 16, 4);
      geo.translate(len * 0.5, 0, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const t = Math.max(0, Math.min(1, x / len));
        const archY = Math.sin(t * Math.PI * 0.78) * 0.85 - Math.pow(t, 2.0) * 1.45;
        const leafletDroop = -Math.abs(y) * (0.28 + 0.25 * t);
        pos.setZ(i, y);
        pos.setY(i, archY + leafletDroop);
      }
      geo.computeVertexNormals();
      return geo;
    }

    // Sculpted 3D arching central rachis & individual V-folded drooping lance leaflets
    const fLen = 3.35;
    const rachisPts = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const rx = t * fLen;
      const ry = Math.sin(t * Math.PI * 0.78) * 0.88 - Math.pow(t, 2.05) * 1.48;
      rachisPts.push(new THREE.Vector3(rx, ry, 0));
    }
    const { geo: rachisGeo, curve: rachisCurve } = createTaperedBranchGeometry(rachisPts, 0.038, 0.005, 22, 8, { gnarl: 0 });
    const rachisMat = new THREE.MeshStandardMaterial({ color: 0x6f8732, roughness: 0.68 });

    function makePalmLeafletGeo() {
      const segL = 7;
      const pos = [];
      const uvs = [];
      const indices = [];
      for (let i = 0; i <= segL; i++) {
        const t = i / segL;
        const w = Math.sin(Math.pow(t, 0.52) * Math.PI) * 0.034;
        const y = Math.sin(t * Math.PI * 0.62) * 0.095 - Math.pow(t, 2.05) * 0.34;
        const z = t;
        const fold = -w * 0.42;
        pos.push(-w, y + fold, z, 0, y, z, w, y + fold, z);
        uvs.push(0, t, 0.5, t, 1, t);
        if (i < segL) {
          const a = i * 3;
          const b = a + 3;
          indices.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }
    const leafletGeo = makePalmLeafletGeo();
    const leafletMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46, metalness: 0.02, side: THREE.DoubleSide });
    const pairsPerFrond = window.HP ? Math.round(38 * Math.min(1.2, Math.max(0.7, window.HP.preset().instScale))) : 36;
    const fDum = new THREE.Object3D();
    const fCol = new THREE.Color();
    const frondCount = 17;

    for (let i = 0; i < frondCount; i++) {
      const tier = i < 6 ? 0 : (i < 12 ? 1 : 2);
      const az = (i / frondCount) * Math.PI * 2 + rr(-0.18, 0.18) + tier * 0.36;
      const pitch = tier === 0 ? rr(-0.20, 0.02) : (tier === 1 ? rr(0.20, 0.44) : rr(0.60, 0.94));
      const sc = tier === 2 ? 0.80 : (tier === 1 ? 0.96 : 1.06);

      const fPivot = new THREE.Group();
      fPivot.position.set(crownPos.x, crownPos.y + tier * 0.08, crownPos.z);
      fPivot.rotation.set(0, az, pitch);
      fPivot.scale.setScalar(sc);

      const rMesh = new THREE.Mesh(rachisGeo, rachisMat);
      rMesh.castShadow = true;
      fPivot.add(rMesh);

      const lInst = new THREE.InstancedMesh(leafletGeo, leafletMat, pairsPerFrond * 2);
      lInst.castShadow = true;
      lInst.receiveShadow = true;
      let li = 0;
      for (let p = 0; p < pairsPerFrond; p++) {
        const t = 0.12 + (p / (pairsPerFrond - 1)) * 0.87;
        const pt = rachisCurve.getPoint(t);
        const tan = rachisCurve.getTangent(t);
        const slopePitch = Math.atan2(tan.y, tan.x);
        const bladeLen = (Math.sin(Math.pow(t, 0.72) * Math.PI * 0.96) * 0.74 + 0.12) * (0.93 + r() * 0.14);
        const bladeW = 0.85 + 0.30 * Math.sin(t * Math.PI);
        for (const side of [-1, 1]) {
          fDum.position.set(pt.x, pt.y, pt.z + side * 0.012);
          const sweepY = side === 1 ? (0.42 + (1 - t) * 0.56) : (Math.PI - (0.42 + (1 - t) * 0.56));
          fDum.rotation.set(rr(-0.09, 0.09) + side * 0.05, sweepY + rr(-0.06, 0.06), slopePitch * 0.45 + rr(-0.08, 0.08));
          fDum.scale.set(bladeW, 0.85 + t * 0.35, bladeLen);
          fDum.updateMatrix();
          lInst.setMatrixAt(li, fDum.matrix);
          const v = r();
          if (tier === 2) fCol.setHex(v < 0.5 ? 0x5ca632 : 0x6cb83a);
          else fCol.setHex(v < 0.35 ? 0x3b7821 : (v < 0.75 ? 0x4c912b : 0x5da134));
          fCol.offsetHSL(0, 0, (t - 0.5) * 0.05);
          lInst.setColorAt(li, fCol);
          li++;
        }
      }
      lInst.instanceMatrix.needsUpdate = true;
      if (lInst.instanceColor) lInst.instanceColor.needsUpdate = true;
      fPivot.add(lInst);
      group.add(fPivot);

      windClusters.push({ group: fPivot, baseQuat: fPivot.quaternion.clone(), phase: r() * Math.PI * 2, amp: 0.032 });
    }

    return { group, windClusters, windFruits };
  }

  // Shared helpers for low-growing plants & vegetables
  function makePaintedTexture(w, h, drawFn) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeCurvedRibbonLeafGeo(len, wid, arch = 0.25, droop = 0.45, cup = 0.14) {
    const geo = new THREE.PlaneGeometry(len, wid, 12, 4);
    geo.translate(len * 0.5, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, x / len));
      const archY = Math.sin(t * Math.PI * 0.82) * arch - Math.pow(t, 2.0) * droop;
      const cupY = Math.abs(y) * cup;
      pos.setZ(i, y);
      pos.setY(i, archY + cupY);
    }
    geo.computeVertexNormals();
    return geo;
  }

  let soilMatCache = null;
  function getSoilMaterial() {
    if (soilMatCache) return soilMatCache;
    const tex = makePaintedTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#3a291c";
      ctx.fillRect(0, 0, 256, 256);
      const r = mulberry32(991);
      for (let i = 0; i < 3200; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(32, 20, 12, 0.55)" : "rgba(86, 64, 45, 0.45)";
        ctx.beginPath();
        ctx.arc(r() * 256, r() * 256, 1 + r() * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    soilMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0 });
    return soilMatCache;
  }

  function addGardenBed(group, radius = 1.45, moundHeight = 0.08) {
    const geo = window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(radius * 0.92, radius, moundHeight, 52, 2)) : new THREE.CylinderGeometry(radius * 0.92, radius, moundHeight, 48, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const rNorm = Math.min(1, Math.hypot(x, z) / radius);
        const undul = (Math.sin(x * 7.2) * Math.cos(z * 6.8)) * 0.009 * (1 - rNorm);
        pos.setY(i, y + (1 - rNorm * rNorm) * moundHeight * 0.54 + undul);
      }
    }
    geo.computeVertexNormals();
    const bed = new THREE.Mesh(geo, getSoilMaterial());
    bed.position.y = 0.14;
    bed.receiveShadow = true;
    group.add(bed);
    // Scattered organic loam clods & golden strawberry mulch straw wisps
    const mr = mulberry32(8123);
    const clodGeo = window.HP ? window.HP.createDisplacedRock(0.022, 2, 812, 0.08, 0.14) : new THREE.DodecahedronGeometry(0.022, 1);
    const clodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const clods = new THREE.InstancedMesh(clodGeo, clodMat, 95);
    const dum = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < 95; i++) {
      const a = mr() * Math.PI * 2;
      const rad = Math.sqrt(mr()) * radius * 0.88;
      const rNorm = rad / radius;
      const sy = 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
      dum.position.set(Math.cos(a) * rad, sy + 0.004, Math.sin(a) * rad);
      dum.rotation.set(mr() * 3, mr() * 6, mr() * 3);
      dum.scale.set(0.6 + mr() * 1.1, 0.38 + mr() * 0.45, 0.6 + mr() * 1.0);
      dum.updateMatrix();
      clods.setMatrixAt(i, dum.matrix);
      const isPebble = i % 7 === 0;
      c.setHex(isPebble ? 0x8b867d : (i % 2 === 0 ? 0x4b3624 : 0x5c432d));
      clods.setColorAt(i, c);
    }
    clods.instanceMatrix.needsUpdate = true;
    clods.instanceColor.needsUpdate = true;
    group.add(clods);

    const strawGeo = window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(0.0028, 0.0022, 0.16, 5)) : new THREE.CylinderGeometry(0.0028, 0.0022, 0.16, 5);
    const strawMat = new THREE.MeshStandardMaterial({ color: 0xd9b968, roughness: 0.88 });
    const straws = new THREE.InstancedMesh(strawGeo, strawMat, 110);
    for (let i = 0; i < 110; i++) {
      const a = mr() * Math.PI * 2;
      const rad = 0.10 + Math.sqrt(mr()) * radius * 0.78;
      const rNorm = rad / radius;
      const sy = 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
      dum.position.set(Math.cos(a) * rad, sy + 0.008, Math.sin(a) * rad);
      dum.rotation.set(Math.PI * 0.5 + (mr() - 0.5) * 0.18, mr() * Math.PI, (mr() - 0.5) * 0.12);
      dum.scale.set(1, 0.65 + mr() * 0.75, 1);
      dum.updateMatrix();
      straws.setMatrixAt(i, dum.matrix);
    }
    straws.instanceMatrix.needsUpdate = true;
    group.add(straws);
    return 0.14 + moundHeight * 0.8;
  }

  // =========================================================================
  // SPECIALIST 3: STRAWBERRY (Fragaria × ananassa — Low Trifoliate Plant + Conical Berries)
  // =========================================================================
  function buildStrawberry() {
    const r = mulberry32(8008);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const soilY = addGardenBed(group, 1.45, 0.08);

    const triTex = makePaintedTexture(256, 256, (ctx) => {
      [[-0.75, 0.65], [0, 1.0], [0.75, 0.65]].forEach(([rot, sc]) => {
        ctx.save();
        ctx.translate(128, 190);
        ctx.rotate(rot);
        ctx.scale(sc, sc);
        ctx.fillStyle = rot === 0 ? "#448628" : "#3a7522";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-48, -32, -46, -108, 0, -135);
        ctx.bezierCurveTo(46, -108, 48, -32, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#8bc25b";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(0, -120);
        ctx.stroke();
        ctx.restore();
      });
    });
    const triMat = new THREE.MeshStandardMaterial({ map: triTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.42, 0.42, 0.08, 0.06, 0.04);

    // Rich crimson strawberry skin with larger, darker/blacker recessed achene dots for crisp recognition
    const berryTex = makePaintedTexture(256, 256, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, "#ea735f");
      grad.addColorStop(0.14, "#df201e");
      grad.addColorStop(0.55, "#cc1418");
      grad.addColorStop(1.0, "#9d0a10");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      const cols = 15;
      const rows = 11;
      for (let row = 1; row < rows; row++) {
        const y = (row / rows) * 238 + 10;
        const offset = (row % 2) * (256 / cols) * 0.5;
        for (let col = 0; col < cols; col++) {
          const x = ((col / cols) * 256 + offset) % 256;
          // Soft dark crimson recessed pit rim
          ctx.fillStyle = "rgba(45, 2, 5, 0.65)";
          ctx.beginPath();
          ctx.ellipse(x, y, 3.6, 4.8, 0, 0, Math.PI * 2);
          ctx.fill();
          // Crisp dark-blackish seed dot (clearly readable at any distance!)
          ctx.fillStyle = "#160305";
          ctx.beginPath();
          ctx.ellipse(x, y + 0.4, 2.3, 3.3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    const berryMat = THREE.MeshPhysicalMaterial ? new THREE.MeshPhysicalMaterial({ map: berryTex, roughness: 0.22, metalness: 0.0, clearcoat: 0.65, clearcoatRoughness: 0.18 }) : new THREE.MeshStandardMaterial({ map: berryTex, roughness: 0.24, metalness: 0.02 });
    const seedGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.042, 6, 5)) : new THREE.SphereGeometry(0.042, 6, 5);
    const seedMat = new THREE.MeshStandardMaterial({ color: 0xe6be4e, roughness: 0.42, metalness: 0.05 });
    const sDum = new THREE.Object3D();
    const berryGeo = makeLatheFruit((t) => {
      let rad, y;
      if (t < 0.72) {
        const u = t / 0.72;
        rad = 1.04 * Math.pow(u, 0.74);
        y = -1.16 + u * 1.66;
      } else {
        const u = (t - 0.72) / 0.28;
        rad = 1.04 * Math.cos(u * Math.PI * 0.5);
        y = 0.50 + Math.sin(u * Math.PI * 0.65) * 0.34;
      }
      return [Math.max(0.004, rad), y];
    }, 20);
    const bPos = berryGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const y = bPos.getY(i);
      const z = bPos.getZ(i);
      const ang = Math.atan2(z, x);
      const rib = 1 + 0.032 * Math.cos(ang * 5);
      bPos.setXYZ(i, x * rib, y, z * rib);
    }
    berryGeo.computeVertexNormals();

    const sepalGeo = new THREE.ConeGeometry(0.012, 0.042, 4);
    sepalGeo.rotateX(Math.PI * 0.45);
    sepalGeo.translate(0, 0, 0.02);

    const plants = [
      [0, 0], [-0.42, 0.24], [0.40, -0.16], [-0.14, -0.42]
    ];
    plants.forEach(([px, pz]) => {
      for (let i = 0; i < 7; i++) {
        const az = (i / 7) * Math.PI * 2 + rr(-0.2, 0.2);
        const piv = new THREE.Group();
        piv.position.set(px, soilY + 0.015, pz);
        piv.rotation.set(0, az, rr(0.32, 0.62));
        const lm = new THREE.Mesh(leafGeo, triMat);
        lm.castShadow = lm.receiveShadow = true;
        piv.add(lm);
        group.add(piv);
        windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), phase: r() * 6, amp: 0.018 });
      }

      for (let b = 0; b < 4; b++) {
        const baz = (b / 4) * Math.PI * 2 + rr(-0.28, 0.28);
        const bx = px + Math.cos(baz) * 0.24;
        const bz = pz + Math.sin(baz) * 0.24;
        const pedPts = [
          new THREE.Vector3(px, soilY + 0.05, pz),
          new THREE.Vector3(px + Math.cos(baz) * 0.14, soilY + 0.19, pz + Math.sin(baz) * 0.14),
          new THREE.Vector3(bx, soilY + 0.135, bz)
        ];
        group.add(new THREE.Mesh(createTaperedBranchGeometry(pedPts, 0.0055, 0.0038, 6, 5, { gnarl: 0 }).geo, greenStemMat));

        const bg = new THREE.Group();
        bg.position.set(bx, soilY + 0.088, bz);
        bg.rotation.set(rr(-0.18, 0.18), baz, rr(-0.22, 0.22));
        const sc = rr(0.046, 0.058);
        const bm = new THREE.Mesh(berryGeo, berryMat);
        bm.scale.setScalar(sc);
        bm.castShadow = true;
        bg.add(bm);
        // Real 3D golden achene seeds spiraling around each strawberry surface
        const seedCnt = 54;
        const seeds = new THREE.InstancedMesh(seedGeo, seedMat, seedCnt);
        for (let si = 0; si < seedCnt; si++) {
          const t = 0.09 + (si + 0.5) / seedCnt * 0.78;
          let rad, yy;
          if (t < 0.72) {
            const u = t / 0.72;
            rad = 1.04 * Math.pow(u, 0.74);
            yy = -1.16 + u * 1.66;
          } else {
            const u = (t - 0.72) / 0.28;
            rad = 1.04 * Math.cos(u * Math.PI * 0.5);
            yy = 0.50 + Math.sin(u * Math.PI * 0.65) * 0.34;
          }
          const ang = si * 2.39996;
          const rib = 1.0 + 0.032 * Math.cos(ang * 5);
          sDum.position.set(Math.cos(ang) * rad * rib * sc * 0.985, yy * sc, Math.sin(ang) * rad * rib * sc * 0.985);
          sDum.rotation.set(0, -ang, 0.25);
          sDum.scale.set(sc * 0.65, sc * 1.35, sc * 0.85);
          sDum.updateMatrix();
          seeds.setMatrixAt(si, sDum.matrix);
        }
        seeds.instanceMatrix.needsUpdate = true;
        bg.add(seeds);

        const calyxGrp = new THREE.Group();
        calyxGrp.position.y = sc * 0.80;
        for (let s = 0; s < 7; s++) {
          const sp = new THREE.Mesh(sepalGeo, calyxMat);
          sp.rotation.y = (s / 7) * Math.PI * 2;
          sp.rotation.x = -0.18;
          sp.scale.setScalar(sc / 0.05);
          calyxGrp.add(sp);
        }
        bg.add(calyxGrp);
        group.add(bg);
      }

      const fl = new THREE.Group();
      fl.position.set(px + rr(-0.18, 0.18), soilY + 0.24, pz + rr(-0.18, 0.18));
      const petalMat = new THREE.MeshStandardMaterial({ color: 0xfffcf5, roughness: 0.6, side: THREE.DoubleSide });
      const sPetGeo = window.HP ? window.HP.createSculptedPetalGeo(0.036, 0.028, 0.005, 0.004, 8, 5) : new THREE.CircleGeometry(0.022, 10);
      for (let p = 0; p < 5; p++) {
        const pet = new THREE.Mesh(sPetGeo, petalMat);
        const a = (p / 5) * Math.PI * 2;
        pet.rotation.order = "YXZ";
        pet.rotation.y = a;
        pet.rotation.x = Math.PI * 0.44;
        fl.add(pet);
      }
      fl.add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf4c52c })));
      group.add(fl);
    });

    return { group, windClusters, windFruits: [] };
  }

  // =========================================================================
  // SPECIES CATALOG (11 PROCEDURAL FRUITS; + NANO BANANA APPLE = 12 FRUITS)
  // =========================================================================
  const SPECIES_CONFIGS = {
    orange: {
      name: "Orange",
      latin: "Citrus × sinensis",
      camera: { theta: 0.16, phi: 1.44, radius: 7.8, target: [0.3, 2.25, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 101,
          barkStyle: "citrus",
          leafStyle: "orange",
          fruitStyle: "orange",
          trunkRadius: 0.24,
          forkY: 1.05,
          boughCount: 5,
          boughElev: [0.55, 0.88],
          boughLen: [1.35, 1.75],
          secPerBough: 3,
          secElev: [0.22, 0.82],
          secLen: [0.75, 1.12],
          twigsPerSec: 3,
          twigElev: [0.15, 0.85],
          cardSize: 0.96,
          crownCenterY: 2.55,
          crownRadii: [1.95, 1.55],
          crownFillers: 48,
          minLeafY: 1.35,
          maxFruitY: 3.9,
          outerFruitCount: 46,
          fruitScale: [0.105, 0.132],
          fruitOutOffset: 0.14
        })
    },
    banana: {
      name: "Banana",
      latin: "Musa acuminata",
      camera: { theta: 0.35, phi: 1.42, radius: 9.8, target: [0.3, 2.45, 0] },
      build: buildBananaTree
    },
    lemon: {
      name: "Lemon",
      latin: "Citrus limon",
      camera: { theta: 0.18, phi: 1.44, radius: 8.2, target: [0.3, 2.35, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 202,
          barkStyle: "citrus",
          leafStyle: "lemon",
          fruitStyle: "lemon",
          trunkRadius: 0.22,
          forkY: 1.12,
          boughCount: 5,
          boughElev: [0.48, 0.96],
          boughLen: [1.45, 1.95],
          secPerBough: 3,
          secElev: [0.18, 0.88],
          secLen: [0.78, 1.18],
          twigsPerSec: 3,
          twigElev: [0.10, 0.85],
          cardSize: 0.92,
          crownCenterY: 2.65,
          crownRadii: [2.15, 1.45],
          crownFillers: 32,
          minLeafY: 1.45,
          maxFruitY: 3.95,
          outerFruitCount: 44,
          fruitScale: [0.095, 0.12],
          fruitOutOffset: 0.14
        })
    },
    cherry: {
      name: "Cherry",
      latin: "Prunus avium",
      camera: { theta: 0.18, phi: 1.42, radius: 10.6, target: [0.35, 3.3, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 303,
          barkStyle: "cherry",
          leafStyle: "cherry",
          fruitStyle: "cherry",
          trunkRadius: 0.32,
          forkY: 2.05,
          boughCount: 6,
          hasLeader: true,
          boughElev: [0.76, 1.08],
          boughLen: [2.05, 2.55],
          secPerBough: 3,
          secElev: [0.35, 0.95],
          secLen: [1.05, 1.45],
          twigsPerSec: 3,
          twigElev: [0.22, 0.92],
          cardSize: 1.06,
          crownCenterY: 4.35,
          crownRadii: [2.65, 1.95],
          crownFillers: 44,
          minLeafY: 2.45,
          maxFruitY: 5.8,
          outerFruitCount: 38,
          fruitScale: [0.055, 0.068],
          fruitOutOffset: 0.12
        })
    },
    peach: {
      name: "Peach",
      latin: "Prunus persica",
      camera: { theta: 0.22, phi: 1.42, radius: 8.2, target: [0.3, 2.15, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 404,
          barkStyle: "peach",
          leafStyle: "peach",
          fruitStyle: "peach",
          trunkRadius: 0.26,
          forkY: 0.95,
          boughCount: 5,
          boughElev: [0.42, 0.72],
          boughLen: [1.65, 2.05],
          secPerBough: 3,
          secElev: [0.18, 0.72],
          secLen: [0.85, 1.25],
          twigsPerSec: 3,
          twigElev: [0.05, 0.72],
          cardSize: 0.98,
          crownCenterY: 2.45,
          crownRadii: [2.35, 1.15],
          crownFillers: 26,
          minLeafY: 1.35,
          maxFruitY: 3.45,
          outerFruitCount: 44,
          fruitScale: [0.10, 0.128],
          fruitOutOffset: 0.08
        })
    },
    mango: {
      name: "Mango",
      latin: "Mangifera indica",
      camera: { theta: 0.18, phi: 1.43, radius: 10.8, target: [0.35, 3.25, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 505,
          barkStyle: "mango",
          leafStyle: "mango",
          fruitStyle: "mango",
          trunkRadius: 0.40,
          forkY: 1.85,
          boughCount: 6,
          hasLeader: true,
          boughElev: [0.58, 0.95],
          boughLen: [2.15, 2.65],
          secPerBough: 3,
          secElev: [0.22, 0.85],
          secLen: [1.05, 1.55],
          twigsPerSec: 3,
          twigElev: [-0.08, 0.65],
          cardSize: 1.22,
          crownCenterY: 4.15,
          crownRadii: [2.95, 2.15],
          crownFillers: 60,
          minLeafY: 2.15,
          maxFruitY: 5.55,
          outerFruitCount: 42,
          fruitScale: [0.125, 0.155],
          fruitOutOffset: 0.18
        })
    },
    coconut: {
      name: "Coconut Palm",
      latin: "Cocos nucifera",
      camera: { theta: 0.35, phi: 1.38, radius: 15.2, target: [0.5, 4.45, 0] },
      build: buildCoconutPalm
    },
    pomegranate: {
      name: "Pomegranate",
      latin: "Punica granatum",
      camera: { theta: 0.25, phi: 1.44, radius: 7.8, target: [0.28, 2.05, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 606,
          barkStyle: "pomegranate",
          leafStyle: "pomegranate",
          fruitStyle: "pomegranate",
          trunkRadius: 0.16,
          forkY: 1.25,
          gnarl: 0.09,
          boughElev: [0.52, 0.92],
          boughLen: [1.05, 1.38],
          multiStem: [
            { az: 0.2, lean: 0.32, r0: 0.12, r1: 0.068, yTop: 1.35 },
            { az: 2.1, lean: 0.35, r0: 0.11, r1: 0.062, yTop: 1.28 },
            { az: 4.2, lean: 0.30, r0: 0.115, r1: 0.065, yTop: 1.38 }
          ],
          secPerBough: 3,
          secElev: [0.25, 0.88],
          secLen: [0.75, 1.15],
          twigsPerSec: 3,
          twigElev: [0.15, 0.85],
          cardSize: 0.86,
          crownCenterY: 2.45,
          crownRadii: [1.85, 1.25],
          crownFillers: 26,
          minLeafY: 1.35,
          maxFruitY: 3.55,
          outerFruitCount: 38,
          fruitScale: [0.105, 0.132],
          fruitOutOffset: 0.12
        })
    },
    fig: {
      name: "Fig",
      latin: "Ficus carica",
      camera: { theta: 0.22, phi: 1.42, radius: 9.2, target: [0.3, 2.45, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 707,
          barkStyle: "fig",
          leafStyle: "fig",
          fruitStyle: "fig",
          trunkRadius: 0.34,
          forkY: 1.15,
          gnarl: 0.08,
          boughCount: 5,
          boughElev: [0.35, 0.68],
          boughLen: [1.85, 2.35],
          secPerBough: 3,
          secElev: [0.18, 0.72],
          secLen: [0.95, 1.35],
          twigsPerSec: 3,
          twigElev: [0.12, 0.78],
          cardSize: 1.18,
          crownCenterY: 2.75,
          crownRadii: [2.65, 1.35],
          crownFillers: 32,
          minLeafY: 1.55,
          maxFruitY: 3.95,
          outerFruitCount: 40,
          fruitScale: [0.088, 0.112],
          fruitOutOffset: 0.10
        })
    },
    pear: {
      name: "Pear",
      latin: "Pyrus communis",
      camera: { theta: 0.18, phi: 1.42, radius: 10.2, target: [0.35, 3.25, 0] },
      build: () =>
        buildWoodySpecies({
          seed: 808,
          barkStyle: "pear",
          leafStyle: "pear",
          fruitStyle: "pear",
          trunkRadius: 0.30,
          forkY: 1.55,
          boughCount: 6,
          hasLeader: true,
          boughElev: [0.92, 1.24],
          boughLen: [1.55, 2.15],
          secPerBough: 3,
          secElev: [0.55, 1.08],
          secLen: [0.85, 1.25],
          twigsPerSec: 3,
          twigElev: [0.35, 0.98],
          cardSize: 0.98,
          crownCenterY: 3.85,
          crownRadii: [1.85, 2.35],
          pyramidal: true,
          crownFillers: 42,
          minLeafY: 1.95,
          maxFruitY: 5.55,
          outerFruitCount: 44,
          fruitScale: [0.105, 0.132],
          fruitOutOffset: 0.12
        })
    },
    strawberry: {
      name: "Strawberry",
      latin: "Fragaria × ananassa",
      camera: { theta: 0.35, phi: 1.18, radius: 2.15, target: [0.06, 0.24, 0] },
      build: buildStrawberry
    }
  };

  window.FRUIT_SPECIES = SPECIES_CONFIGS;
})();

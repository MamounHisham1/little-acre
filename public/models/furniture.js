(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.FURNITURE_SPECIES = window.FURNITURE_SPECIES || {};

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

  function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  function addCyl(parent, rt, rb, h, segs, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  function addRawBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(raw(() => new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  function addLathe(parent, pairs, segs, mat, x = 0, y = 0, z = 0, useRaw = false) {
    const pts = pairs.map(([r, py]) => new THREE.Vector2(Math.max(0.0004, r), py));
    const geo = useRaw ? raw(() => new THREE.LatheGeometry(pts, segs)) : new THREE.LatheGeometry(pts, segs);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function makeRoundedRectShape(w, h, r) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const cr = Math.min(r, hw * 0.9, hh * 0.9);
    const s = new THREE.Shape();
    s.moveTo(-hw + cr, -hh);
    s.lineTo(hw - cr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    s.lineTo(hw, hh - cr);
    s.quadraticCurveTo(hw, hh, hw - cr, hh);
    s.lineTo(-hw + cr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    s.lineTo(-hw, -hh + cr);
    s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
    return s;
  }

  // Plump softly pinched rounded pillow / cushion geometry (raw to control poly budget cleanly)
  function createPillowGeo(w, h, d, opts = {}) {
    const segU = opts.segU || 26;
    const segV = opts.segV || 18;
    const pinch = opts.pinch ?? 0.34;
    const edgeSharp = opts.edgeSharp ?? 0.56;
    const tuftPts = opts.tufts || null;
    const geo = raw(() => new THREE.SphereGeometry(0.5, segU, segV));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * 2;
      let y = pos.getY(i) * 2;
      let z = pos.getZ(i) * 2;
      // Spherified cube puffiness in XZ so corners fill nicely like a sewn pillow
      const rXZ = Math.hypot(x, z);
      const mXZ = Math.max(Math.abs(x), Math.abs(z), 1e-4);
      const sq = THREE.MathUtils.lerp(1.0, rXZ / mXZ, opts.squareness ?? 0.68);
      x *= sq;
      z *= sq;
      const corner = Math.abs(x * z);
      const flare = 1.0 + pinch * 0.16 * corner * corner;
      x *= flare;
      z *= flare;
      const edgeDist = Math.max(0, 1.0 - Math.pow(Math.max(Math.abs(x), Math.abs(z)), 3.2));
      const ySign = y >= 0 ? 1 : -1;
      let yMag = Math.pow(Math.abs(y), edgeSharp);
      const crown = 0.68 + 0.42 * edgeDist - corner * pinch * 0.52;
      let py = ySign * yMag * Math.max(0.08, crown);
      // Slight fabric crease breathing
      py += Math.sin(x * 7.5) * Math.cos(z * 6.5) * 0.014 * edgeDist;
      if (tuftPts) {
        for (let t = 0; t < tuftPts.length; t++) {
          const [tx, tz, depth] = tuftPts[t];
          const dist2 = (x - tx) * (x - tx) + (z - tz) * (z - tz);
          const dimple = Math.exp(-dist2 * 18.0) * depth;
          py -= ySign * dimple;
        }
      }
      pos.setXYZ(i, x * w * 0.5, py * h * 0.5, z * d * 0.5);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Draped rounded-shoulder duvet / comforter blanket covering a bed span with soft hanging flanks
  function createDrapedBlanketGeo(wTop, lTop, dropSide, dropFoot, thickness = 0.048, seed = 41) {
    const nx = 34;
    const nz = 28;
    const totalW = wTop + dropSide * 2;
    const totalL = lTop + dropFoot;
    const halfW = wTop * 0.5;
    const rad = 0.085;
    const ptsTop = [];
    const uvs = [];
    for (let iz = 0; iz <= nz; iz++) {
      const vz = iz / nz;
      const sZ = vz * totalL; // 0 = head fold edge, totalL = foot drop bottom
      for (let ix = 0; ix <= nx; ix++) {
        const vx = ix / nx;
        const sX = (vx - 0.5) * totalW;
        const ax = Math.abs(sX);
        const sxSign = sX >= 0 ? 1 : -1;
        let x, ySide;
        if (ax <= halfW - rad) {
          x = sX;
          ySide = 0;
        } else if (ax <= halfW + rad * 0.57) {
          const ang = ((ax - (halfW - rad)) / (rad * 1.57)) * (Math.PI * 0.5);
          x = sxSign * (halfW - rad + Math.sin(ang) * rad);
          ySide = -(1 - Math.cos(ang)) * rad;
        } else {
          const extra = ax - (halfW + rad * 0.57);
          const wave = Math.sin(vz * Math.PI * 5.0 + seed * 0.7 + sxSign) * 0.012 * Math.min(1, extra / Math.max(0.05, dropSide));
          x = sxSign * (halfW + 0.018 * (extra / Math.max(0.05, dropSide)) + wave);
          ySide = -rad - extra;
        }
        let z, yFoot;
        if (sZ <= lTop - rad) {
          z = sZ - lTop * 0.5;
          yFoot = 0;
        } else if (sZ <= lTop + rad * 0.57) {
          const ang = ((sZ - (lTop - rad)) / (rad * 1.57)) * (Math.PI * 0.5);
          z = (lTop - rad + Math.sin(ang) * rad) - lTop * 0.5;
          yFoot = -(1 - Math.cos(ang)) * rad;
        } else {
          const extra = sZ - (lTop + rad * 0.57);
          const wave = Math.sin(vx * Math.PI * 6.0 + seed) * 0.012 * Math.min(1, extra / Math.max(0.05, dropFoot));
          z = lTop * 0.5 + 0.018 * (extra / Math.max(0.05, dropFoot)) + wave;
          yFoot = -rad - extra;
        }
        const yCorner = Math.min(ySide, yFoot) + (ySide < 0 && yFoot < 0 ? Math.max(ySide, yFoot) * 0.25 : 0);
        const quiltPuff = (Math.sin(vx * Math.PI * 10) * Math.sin(vz * Math.PI * 8)) * 0.008;
        const headRound = vz < 0.06 ? -Math.pow(1 - vz / 0.06, 2) * thickness * 0.35 : 0;
        ptsTop.push(x, yCorner + quiltPuff + headRound + thickness, z);
        uvs.push(vx * 2.2, vz * 2.2);
      }
    }
    const stride = nx + 1;
    const count = stride * (nz + 1);
    const positions = new Float32Array(count * 2 * 3);
    const allUvs = new Float32Array(count * 2 * 2);
    for (let i = 0; i < count; i++) {
      const px = ptsTop[i * 3];
      const py = ptsTop[i * 3 + 1];
      const pz = ptsTop[i * 3 + 2];
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;
      allUvs[i * 2] = uvs[i * 2];
      allUvs[i * 2 + 1] = uvs[i * 2 + 1];
      // Inner offset slightly inward/downward
      positions[(count + i) * 3] = px * 0.965;
      positions[(count + i) * 3 + 1] = py - thickness * 0.85;
      positions[(count + i) * 3 + 2] = pz * 0.975;
      allUvs[(count + i) * 2] = uvs[i * 2];
      allUvs[(count + i) * 2 + 1] = uvs[i * 2 + 1];
    }
    const indices = [];
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * stride + ix;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        indices.push(a, d, b, b, d, c);
        indices.push(count + a, count + b, count + d, count + b, count + c, count + d);
      }
    }
    // Stitch perimeter edges
    for (let ix = 0; ix < nx; ix++) {
      const t0 = ix, t1 = ix + 1;
      indices.push(t0, t1, count + t0, t1, count + t1, count + t0);
      const b0 = nz * stride + ix, b1 = b0 + 1;
      indices.push(b0, count + b0, b1, b1, count + b0, count + b1);
    }
    for (let iz = 0; iz < nz; iz++) {
      const l0 = iz * stride, l1 = l0 + stride;
      indices.push(l0, count + l0, l1, l1, count + l0, count + l1);
      const r0 = iz * stride + nx, r1 = r0 + stride;
      indices.push(r0, r1, count + r0, r1, count + r1, count + r0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(allUvs, 2));
    setGeoIndices(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Procedural fabric & surface textures
  function makePlaidTex(baseHex, stripeA, stripeB, accentHex, seed = 301) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let i = 0; i < w; i += step) {
        ctx.fillStyle = stripeA;
        ctx.globalAlpha = 0.42;
        ctx.fillRect(i + 8, 0, 18, h);
        ctx.fillRect(0, i + 8, w, 18);
        ctx.fillStyle = stripeB;
        ctx.globalAlpha = 0.34;
        ctx.fillRect(i + 34, 0, 10, h);
        ctx.fillRect(0, i + 34, w, 10);
        ctx.fillStyle = accentHex;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(i + 16, 0, 2.5, h);
        ctx.fillRect(0, i + 16, w, 2.5);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
        ctx.fillRect(r() * w, r() * h, 3, 1.5);
      }
    }, 2, 2);
  }

  function makeQuiltTex(baseHex, stitchHex, step = 32) {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = stitchHex;
      ctx.lineWidth = 1.6;
      for (let i = -h; i <= w + h; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i, h);
        ctx.lineTo(i + h, 0);
        ctx.stroke();
      }
      ctx.fillStyle = stitchHex;
      for (let y = 0; y <= h; y += step) {
        for (let x = 0; x <= w; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 3, 3);
  }

  function makeLinenTex(baseHex, seed = 311) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 4) {
        ctx.fillStyle = i % 8 === 0 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)";
        ctx.fillRect(i, 0, 2, h);
        ctx.fillRect(0, i, w, 2);
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,250,240,0.06)" : "rgba(20,16,12,0.05)";
        ctx.fillRect(r() * w, r() * h, 6, 1.5);
      }
    }, 3, 3);
  }

  function makeLeatherTex(baseHex = "#8c4a22", seed = 319) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 180; i++) {
        const x = r() * w, y = r() * h, rad = 10 + r() * 28;
        const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
        g.addColorStop(0, r() < 0.5 ? "rgba(210,130,68,0.09)" : "rgba(48,20,8,0.11)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,220,185,0.04)" : "rgba(28,12,4,0.07)";
        ctx.fillRect(r() * w, r() * h, 2.5, 2.5);
      }
    }, 2, 2);
  }

  function makeGinghamTex(cWhite = "#faf5eb", cTint = "#b94a3e") {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = cWhite;
      ctx.fillRect(0, 0, w, h);
      const cell = 32;
      ctx.fillStyle = cTint;
      ctx.globalAlpha = 0.44;
      for (let i = 0; i < w; i += cell * 2) {
        ctx.fillRect(i, 0, cell, h);
        ctx.fillRect(0, i, w, cell);
      }
      ctx.globalAlpha = 1;
    }, 2, 2);
  }

  function makeCheckerTileTex(hexA, hexB, groutHex = "#b8b4aa", cells = 8) {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = groutHex;
      ctx.fillRect(0, 0, w, h);
      const s = w / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? hexA : hexB;
          ctx.fillRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
        }
      }
    }, 2, 2);
  }

  function makeSubwayTileTex() {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c9c4b8";
      ctx.fillRect(0, 0, w, h);
      const rows = 8, cols = 4;
      const rh = h / rows, cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off + 2;
          const y = r * rh + 2;
          ctx.fillStyle = (r + c) % 3 === 0 ? "#f3eee4" : "#f9f6ef";
          ctx.beginPath();
          safeRoundRect(ctx, x, y, cw - 4, rh - 4, 3);
          ctx.fill();
        }
      }
    }, 2, 1);
  }

  function makeButcherBlockTex(seed = 330) {
    const r = H.mulberry32(seed);
    const tones = ["#c89358", "#b98047", "#d3a067", "#ae753e", "#c28b51"];
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const strips = 12;
      const sh = h / strips;
      for (let i = 0; i < strips; i++) {
        let x = -(r() * 48);
        while (x < w) {
          const len = 46 + r() * 78;
          ctx.fillStyle = tones[Math.floor(r() * tones.length)];
          ctx.fillRect(x, i * sh, len, sh - 1);
          ctx.fillStyle = "rgba(65,36,14,0.28)";
          ctx.fillRect(x, i * sh, 1, sh);
          ctx.fillRect(x, i * sh, len, 1);
          x += len;
        }
      }
      for (let i = 0; i < 360; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,245,220,0.06)";
        ctx.fillRect(r() * w, r() * h, 18 + r() * 28, 1.2);
      }
    }, 2, 1);
  }

  function makeClockDialTex(roman = true, label = "REGULATOR") {
    return H.makeCanvasTex(512, 512, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5, rad = w * 0.47;
      const bg = ctx.createRadialGradient(cx, cy - 30, 18, cx, cy, rad);
      bg.addColorStop(0, "#fffdf6");
      bg.addColorStop(0.82, "#f3e9d2");
      bg.addColorStop(1, "#dfd0b0");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#2b221a";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, rad - 10, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, rad - 28, 0, Math.PI * 2);
      ctx.stroke();

      // Inner decorative filigree ring
      ctx.strokeStyle = "#8a6d3b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rad * 0.54, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
        const major = i % 5 === 0;
        const r0 = major ? rad - 30 : rad - 24;
        const r1 = rad - 12;
        ctx.strokeStyle = "#1f1812";
        ctx.lineWidth = major ? 5 : 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }

      const nums = roman
        ? ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"]
        : ["12", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"];
      ctx.fillStyle = "#1c1510";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
        const cardinal = i % 3 === 0;
        ctx.font = `bold ${cardinal ? 46 : 36}px Georgia, serif`;
        const nr = rad * 0.72;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * nr, cy + Math.sin(a) * nr);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillText(nums[i], 0, 0);
        ctx.restore();
      }
      ctx.font = "600 20px Georgia, serif";
      ctx.fillStyle = "#5a4632";
      ctx.fillText(label, cx, cy - 58);

      // Key winding grommets
      for (const sx of [-1, 1]) {
        ctx.fillStyle = "#8d7039";
        ctx.beginPath();
        ctx.arc(cx + sx * 68, cy + 56, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1a140e";
        ctx.beginPath();
        ctx.arc(cx + sx * 68, cy + 56, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function makePersianRugTex() {
    const r = H.mulberry32(4409);
    return H.makeCanvasTex(512, 512, (ctx, w, h) => {
      // Deep crimson field
      ctx.fillStyle = "#8a2220";
      ctx.fillRect(0, 0, w, h);

      // Outer crimson guard band & navy main floral border
      const drawBorder = (pad, lw, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
      };
      drawBorder(12, 16, "#1f2e48");
      drawBorder(25, 6, "#eadbc0");
      drawBorder(48, 34, "#1b2942");
      drawBorder(70, 6, "#d7a03f");
      drawBorder(80, 10, "#efe2c8");
      drawBorder(91, 4, "#5d1514");

      // Repeating floral rosettes inside wide navy border
      const step = 36;
      const drawMotif = (mx, my, rad, colA, colB) => {
        ctx.save();
        ctx.translate(mx, my);
        for (let k = 0; k < 8; k++) {
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = k % 2 === 0 ? colA : colB;
          ctx.beginPath();
          ctx.ellipse(0, rad * 0.56, rad * 0.25, rad * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#f2e5c9";
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      for (let x = 48; x <= w - 48; x += step) {
        drawMotif(x, 48, 12, "#d8a140", "#b8352c");
        drawMotif(x, h - 48, 12, "#d8a140", "#b8352c");
      }
      for (let y = 48 + step; y <= h - 48 - step; y += step) {
        drawMotif(48, y, 12, "#d8a140", "#b8352c");
        drawMotif(w - 48, y, 12, "#d8a140", "#b8352c");
      }

      // Geometric corner spandrels
      const corners = [[94, 94, 1, 1], [w - 94, 94, -1, 1], [94, h - 94, 1, -1], [w - 94, h - 94, -1, -1]];
      corners.forEach(([cx, cy, sx, sy]) => {
        ctx.fillStyle = "#efe1c6";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + sx * 86, cy);
        ctx.quadraticCurveTo(cx + sx * 42, cy + sy * 42, cx, cy + sy * 86);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#1f2e48";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + sx * 62, cy);
        ctx.quadraticCurveTo(cx + sx * 30, cy + sy * 30, cx, cy + sy * 62);
        ctx.closePath();
        ctx.fill();
        drawMotif(cx + sx * 24, cy + sy * 24, 13, "#d8a140", "#b7362b");
      });

      // Subtle diamond lattice on crimson inner field
      ctx.strokeStyle = "rgba(235, 200, 128, 0.26)";
      ctx.lineWidth = 2;
      for (let y = 118; y <= h - 118; y += 34) {
        for (let x = 118; x <= w - 118; x += 34) {
          ctx.beginPath();
          ctx.moveTo(x, y - 9);
          ctx.lineTo(x + 9, y);
          ctx.lineTo(x, y + 9);
          ctx.lineTo(x - 9, y);
          ctx.closePath();
          ctx.stroke();
        }
      }

      // Central concentric stepped diamond medallion
      const drawDiamond = (rx, ry, fill, stroke, lw = 3) => {
        ctx.beginPath();
        ctx.moveTo(256, 256 - ry);
        ctx.lineTo(256 + rx * 0.45, 256 - ry * 0.62);
        ctx.lineTo(256 + rx, 256);
        ctx.lineTo(256 + rx * 0.45, 256 + ry * 0.62);
        ctx.lineTo(256, 256 + ry);
        ctx.lineTo(256 - rx * 0.45, 256 + ry * 0.62);
        ctx.lineTo(256 - rx, 256);
        ctx.lineTo(256 - rx * 0.45, 256 - ry * 0.62);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
      };
      drawDiamond(128, 134, "#efe2c8", "#d7a03f", 4);
      drawDiamond(108, 114, "#1b2942", "#efe2c8", 3);
      drawDiamond(78, 82, "#d7a03f", "#6a1816", 3);
      drawDiamond(54, 58, "#942522", "#f3e7cc", 3);
      drawMotif(256, 256, 36, "#f2e5c9", "#d8a140");

      // Anchor pendants extending toward rug ends
      for (const sx of [-1, 1]) {
        ctx.fillStyle = "#1b2942";
        ctx.beginPath();
        ctx.moveTo(256 + sx * 130, 256);
        ctx.lineTo(256 + sx * 150, 236);
        ctx.lineTo(256 + sx * 168, 256);
        ctx.lineTo(256 + sx * 150, 276);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#f2e5c9";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Fine woven wool pile grain
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,248,230,0.07)" : "rgba(18,10,8,0.09)";
        ctx.fillRect(r() * w, r() * h, 3, 1.4);
      }
    });
  }

  function makeLandscapePaintingTex() {
    return H.makeCanvasTex(256, 192, (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
      sky.addColorStop(0, "#7eaec9");
      sky.addColorStop(0.65, "#d8e3da");
      sky.addColorStop(1, "#f4d9a6");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sunlit golden disc glow
      const sg = ctx.createRadialGradient(188, 66, 4, 188, 66, 46);
      sg.addColorStop(0, "rgba(255,247,208,0.95)");
      sg.addColorStop(1, "rgba(255,232,165,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(130, 15, 110, 100);

      // Soft rolling hills
      ctx.fillStyle = "#6c8c69";
      ctx.beginPath();
      ctx.moveTo(0, 112);
      ctx.quadraticCurveTo(72, 72, 148, 106);
      ctx.quadraticCurveTo(210, 82, w, 108);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();

      ctx.fillStyle = "#4d7042";
      ctx.beginPath();
      ctx.moveTo(0, 134);
      ctx.quadraticCurveTo(96, 104, 178, 132);
      ctx.quadraticCurveTo(226, 120, w, 128);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();

      // Winding ochre meadow path
      ctx.fillStyle = "#c8a977";
      ctx.beginPath();
      ctx.moveTo(106, h);
      ctx.quadraticCurveTo(118, 150, 92, 124);
      ctx.lineTo(104, 124);
      ctx.quadraticCurveTo(142, 150, 142, h);
      ctx.fill();

      // Distant cozy white cottage & terracotta roof
      ctx.fillStyle = "#f2eadb";
      ctx.fillRect(72, 106, 28, 19);
      ctx.fillStyle = "#a84632";
      ctx.beginPath();
      ctx.moveTo(67, 107);
      ctx.lineTo(86, 92);
      ctx.lineTo(105, 107);
      ctx.fill();
      ctx.fillStyle = "#4e6d39";
      ctx.beginPath();
      ctx.arc(54, 105, 14, 0, Math.PI * 2);
      ctx.arc(122, 108, 11, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Standard wood, metal & ceramic material builders
  function oakMat(hex = "#b7824a", seed = 501, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: H.makePlankTexture(hex, { seed, horizontal: !!opts.horizontal, boards: opts.boards || 6, repX: opts.repX || 1, repY: opts.repY || 1 }),
      roughness: opts.roughness ?? 0.62,
      metalness: 0.03
    });
  }

  function paintedWoodMat(hex, seed = 510, roughness = 0.56) {
    return new THREE.MeshStandardMaterial({
      map: H.makePlankTexture(hex, { seed, boards: 6 }),
      roughness,
      metalness: 0.02
    });
  }

  function brassMat() {
    return new THREE.MeshStandardMaterial({ color: 0xd4a84b, roughness: 0.24, metalness: 0.88 });
  }

  function chromeMat() {
    return new THREE.MeshStandardMaterial({ color: 0xe2e7ec, roughness: 0.14, metalness: 0.94 });
  }

  function ironMat() {
    return new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.52, metalness: 0.78 });
  }

  function bronzeMat() {
    return new THREE.MeshStandardMaterial({ color: 0x8e6939, roughness: 0.34, metalness: 0.86 });
  }

  function porcelainMat(hex = 0xfaf8f3, roughness = 0.12) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });
  }

  function ceramicMat(hex, roughness = 0.22) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness,
      metalness: 0.02,
      clearcoat: 0.86,
      clearcoatRoughness: 0.12
    });
  }

  function glassMat(hex = 0xdaf0f7, opacity = 0.34) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity
    });
  }

  // Warm honey-oak beveled plank interior display plinth (topY: 0.16, skirtY: -0.08)
  function addOakPlinth(group, rx, rz, seed = 601, segs = 58) {
    const floorMat = oakMat("#bf8b52", seed, { horizontal: true, boards: 9, repX: 1.5, repY: 1.5, roughness: 0.58 });
    const pad = H.createTerrainPad(rx, rz, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.14,
      roundness: 0.22,
      segsX: segs,
      segsZ: segs,
      seed,
      mat: floorMat
    });
    group.add(pad);
    // Subtle dark honey chamfered shoe trim skirting lower perimeter
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x7e532b, roughness: 0.64, metalness: 0.02 });
    const innerW = (rx - 0.11) * 2;
    const innerD = (rz - 0.11) * 2;
    addBox(group, innerW + 0.06, 0.036, 0.036, rimMat, 0, GROUND_Y - 0.022, innerD * 0.5 + 0.02);
    addBox(group, innerW + 0.06, 0.036, 0.036, rimMat, 0, GROUND_Y - 0.022, -innerD * 0.5 - 0.02);
    addBox(group, 0.036, 0.036, innerD, rimMat, -innerW * 0.5 - 0.02, GROUND_Y - 0.022, 0);
    addBox(group, 0.036, 0.036, innerD, rimMat, innerW * 0.5 + 0.02, GROUND_Y - 0.022, 0);
    return pad;
  }

  function addTilePlinth(group, rx, rz, tex, borderHex, seed = 650) {
    const tileMat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.30,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22
    });
    const pad = H.createTerrainPad(rx, rz, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.13,
      roundness: 0.18,
      segsX: 58,
      segsZ: 58,
      seed,
      mat: tileMat
    });
    group.add(pad);
    const bMat = new THREE.MeshStandardMaterial({ color: borderHex, roughness: 0.48, metalness: 0.04 });
    const iw = (rx - 0.10) * 2;
    const id = (rz - 0.10) * 2;
    addBox(group, iw + 0.05, 0.038, 0.035, bMat, 0, GROUND_Y - 0.022, id * 0.5 + 0.018);
    addBox(group, iw + 0.05, 0.038, 0.035, bMat, 0, GROUND_Y - 0.022, -id * 0.5 - 0.018);
    addBox(group, 0.035, 0.038, id, bMat, -iw * 0.5 - 0.018, GROUND_Y - 0.022, 0);
    addBox(group, 0.035, 0.038, id, bMat, iw * 0.5 + 0.018, GROUND_Y - 0.022, 0);
  }

  function addCupPull(parent, mat, x, y, z, scale = 1.0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    const hood = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.036, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), mat);
    hood.rotation.x = Math.PI * 0.5;
    hood.scale.set(1.45, 0.65, 0.85);
    g.add(hood);
    const lip = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.035, 0.0055, 8, 18, Math.PI)), mat);
    lip.rotation.z = Math.PI;
    lip.scale.set(1.45, 0.82, 1);
    lip.position.z = 0.012;
    g.add(lip);
    parent.add(g);
    return g;
  }

  function addRaisedPanelDoor(parent, w, h, d, frameMat, panelMat, x, y, z, splitTwo = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const st = Math.min(0.068, w * 0.16);
    // Outer frame rails & stiles
    addBox(g, st, h, d, frameMat, -w * 0.5 + st * 0.5, 0, 0);
    addBox(g, st, h, d, frameMat, w * 0.5 - st * 0.5, 0, 0);
    addBox(g, w - st * 2, st, d, frameMat, 0, h * 0.5 - st * 0.5, 0);
    addBox(g, w - st * 2, st * 1.1, d, frameMat, 0, -h * 0.5 + st * 0.55, 0);
    if (splitTwo) {
      addBox(g, w - st * 2, st * 0.9, d, frameMat, 0, -h * 0.08, 0);
      const topH = h * 0.58 - st * 1.45;
      const topY = h * 0.5 - st - topH * 0.5;
      const botH = h * 0.42 - st * 1.55;
      const botY = -h * 0.5 + st * 1.1 + botH * 0.5;
      addRawBox(g, w - st * 1.9, topH, d * 0.48, panelMat, 0, topY, -d * 0.16);
      addBox(g, w - st * 2.55, topH - 0.048, d * 0.44, frameMat, 0, topY, d * 0.08);
      addRawBox(g, w - st * 1.9, botH, d * 0.48, panelMat, 0, botY, -d * 0.16);
      addBox(g, w - st * 2.55, botH - 0.048, d * 0.44, frameMat, 0, botY, d * 0.08);
    } else {
      const innerH = h - st * 2.1;
      const cy = st * 0.05;
      addRawBox(g, w - st * 1.9, innerH, d * 0.48, panelMat, 0, cy, -d * 0.16);
      addBox(g, w - st * 2.55, innerH - 0.045, d * 0.42, frameMat, 0, cy, d * 0.08);
    }
    parent.add(g);
    return g;
  }

  function addTurnedPost(parent, h, baseR, mat, x, y0, z, collarMat = null) {
    const pts = [
      [baseR * 0.92, 0.00],
      [baseR * 1.06, 0.04],
      [baseR * 0.88, 0.10],
      [baseR * 1.10, 0.17],
      [baseR * 0.95, 0.24],
      [baseR * 0.98, h - 0.16],
      [baseR * 1.16, h - 0.12],
      [baseR * 0.72, h - 0.08],
      [baseR * 1.24, h - 0.04],
      [baseR * 1.14, h - 0.015],
      [0.002, h + 0.01]
    ];
    addLathe(parent, pts, 24, mat, x, y0, z);
    if (collarMat) {
      const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(baseR * 1.02, 0.006, 10, 22)), collarMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(x, y0 + h - 0.12, z);
      parent.add(ring);
    }
  }

  function addCandle(parent, r, h, holderMat, x, y0, z, idleParts, phase = 0) {
    addLathe(parent, [
      [r * 2.5, 0], [r * 2.2, 0.018], [r * 0.72, 0.042], [r * 1.05, 0.075],
      [r * 0.62, 0.105], [r * 1.85, 0.128], [r * 1.6, 0.145], [r * 1.1, 0.14]
    ], 18, holderMat, x, y0, z, true);
    const waxMat = new THREE.MeshStandardMaterial({ color: 0xfbf3e0, roughness: 0.44 });
    const candle = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(r * 0.92, r, h, 14)), waxMat);
    candle.position.set(x, y0 + 0.13 + h * 0.5, z);
    parent.add(candle);
    const fPiv = new THREE.Group();
    fPiv.position.set(x, y0 + 0.13 + h + 0.004, z);
    const outerF = new THREE.Mesh(
      raw(() => new THREE.ConeGeometry(r * 0.85, r * 3.8, 12)),
      new THREE.MeshStandardMaterial({ color: 0xffa629, emissive: 0xff7b00, emissiveIntensity: 1.9, transparent: true, opacity: 0.88, roughness: 0.2 })
    );
    outerF.position.y = r * 1.85;
    const innerF = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(r * 0.48, 10, 8)),
      new THREE.MeshStandardMaterial({ color: 0xfff7c2, emissive: 0xffe478, emissiveIntensity: 2.6, roughness: 0.1 })
    );
    innerF.position.y = r * 1.05;
    innerF.scale.y = 1.65;
    fPiv.add(outerF, innerF);
    parent.add(fPiv);
    if (idleParts) {
      idleParts.push({ mesh: fPiv, axis: "z", base: 0, freq: 6.2 + phase, amp: 0.09, phase });
    }
  }

  function addTrailingIvy(parent, x, y, z, strands = 5, seed = 711) {
    const r = H.mulberry32(seed);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b6327, roughness: 0.84 });
    const leafGeo = HP.createSculptedPetalGeo(0.056, 0.044, 0.008, 0.012, 4, 3);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x457d32, roughness: 0.62, side: THREE.DoubleSide });
    const mats = [];
    const dummy = new THREE.Object3D();
    for (let s = 0; s < strands; s++) {
      const ang = (s / strands) * Math.PI * 1.6 - Math.PI * 0.3 + (r() - 0.5) * 0.25;
      const len = 0.18 + r() * 0.20;
      const pts = [];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        const rad = 0.03 + Math.sin(t * Math.PI * 0.7) * 0.09 + t * 0.04;
        const py = Math.sin(t * Math.PI * 0.55) * 0.05 - Math.pow(t, 1.8) * len;
        pts.push(new THREE.Vector3(x + Math.sin(ang) * rad, y + py, z + Math.cos(ang) * rad));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(raw(() => new THREE.TubeGeometry(curve, 10, 0.0038, 6, false)), stemMat);
      parent.add(tube);
      for (let l = 1; l <= 6; l++) {
        const t = l / 6;
        const p = curve.getPoint(t);
        dummy.position.copy(p);
        dummy.rotation.set(0.75 + r() * 0.7, ang + (l % 2 === 0 ? 0.85 : -0.85), (r() - 0.5) * 0.5);
        const sc = 1.15 - t * 0.45;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
      }
    }
    const inst = new THREE.InstancedMesh(leafGeo, leafMat, mats.length);
    const col = new THREE.Color();
    mats.forEach((m, i) => {
      inst.setMatrixAt(i, m);
      col.setHSL(0.28 + (r() - 0.5) * 0.04, 0.48, 0.34 + r() * 0.14);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }

  // =========================================================================
  // 1. WOODEN BED — Single Country Spindle-Back Solid Oak Bedstead
  // =========================================================================
  function buildWoodenBed() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.32, 1.56, 1001);

    const wood = oakMat("#a9733e", 1002, { roughness: 0.56 });
    const woodDark = oakMat("#8a5a2c", 1003, { roughness: 0.60 });
    const brass = brassMat();
    const mattressMat = new THREE.MeshStandardMaterial({ map: makeQuiltTex("#f7f1e3", "#ddd3be", 30), roughness: 0.86 });
    const duvetMat = new THREE.MeshStandardMaterial({ map: makePlaidTex("#6e8b71", "#4b664f", "#dbe2d2", "#c8a35a", 1004), roughness: 0.88 });
    const cuffMat = new THREE.MeshStandardMaterial({ map: makeLinenTex("#eef0e6", 1005), roughness: 0.86 });
    const pillowMat = new THREE.MeshStandardMaterial({ map: makeLinenTex("#fbf7ee", 1006), roughness: 0.88 });

    const bw = 1.06, bl = 1.98;
    const hx = bw * 0.5, hz = bl * 0.5;

    // 4 turned ball-finial corner posts
    addTurnedPost(group, 1.18, 0.046, wood, -hx, GROUND_Y, -hz, brass);
    addTurnedPost(group, 1.18, 0.046, wood, hx, GROUND_Y, -hz, brass);
    addTurnedPost(group, 0.76, 0.044, wood, -hx, GROUND_Y, hz, brass);
    addTurnedPost(group, 0.76, 0.044, wood, hx, GROUND_Y, hz, brass);

    // Tall arched slatted headboard
    const hbShape = new THREE.Shape();
    hbShape.moveTo(-hx + 0.02, 0);
    hbShape.quadraticCurveTo(0, 0.22, hx - 0.02, 0);
    hbShape.lineTo(hx - 0.02, -0.075);
    hbShape.quadraticCurveTo(0, 0.135, -hx + 0.02, -0.075);
    hbShape.closePath();
    const hbArc = new THREE.Mesh(new THREE.ExtrudeGeometry(hbShape, { depth: 0.056, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }), wood);
    hbArc.position.set(0, GROUND_Y + 0.94, -hz - 0.028);
    group.add(hbArc);
    addBox(group, bw - 0.04, 0.15, 0.042, wood, 0, GROUND_Y + 0.36, -hz);
    addBox(group, bw - 0.14, 0.09, 0.052, woodDark, 0, GROUND_Y + 0.36, -hz);
    for (let i = 0; i < 7; i++) {
      const f = (i / 6) * 2 - 1;
      const sx = f * (hx - 0.13);
      const archLift = (1 - f * f) * 0.17;
      const sh = 0.50 + archLift;
      addLathe(group, [
        [0.013, 0], [0.017, sh * 0.22], [0.012, sh * 0.5], [0.017, sh * 0.76], [0.013, sh]
      ], 14, wood, sx, GROUND_Y + 0.42, -hz, true);
    }

    // Shorter arched slatted footboard
    const fbShape = new THREE.Shape();
    fbShape.moveTo(-hx + 0.02, 0);
    fbShape.quadraticCurveTo(0, 0.11, hx - 0.02, 0);
    fbShape.lineTo(hx - 0.02, -0.062);
    fbShape.quadraticCurveTo(0, 0.042, -hx + 0.02, -0.062);
    fbShape.closePath();
    const fbArc = new THREE.Mesh(new THREE.ExtrudeGeometry(fbShape, { depth: 0.050, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.007, bevelSegments: 2 }), wood);
    fbArc.position.set(0, GROUND_Y + 0.60, hz - 0.025);
    group.add(fbArc);
    addBox(group, bw - 0.04, 0.12, 0.042, wood, 0, GROUND_Y + 0.33, hz);
    for (let i = 0; i < 5; i++) {
      const f = (i / 4) * 2 - 1;
      const sx = f * (hx - 0.16);
      const sh = 0.22 + (1 - f * f) * 0.08;
      addLathe(group, [[0.013, 0], [0.017, sh * 0.5], [0.013, sh]], 14, wood, sx, GROUND_Y + 0.37, hz, true);
    }

    // Side bed rails + interior support slats
    addBox(group, 0.045, 0.145, bl - 0.06, wood, -hx, GROUND_Y + 0.33, 0);
    addBox(group, 0.045, 0.145, bl - 0.06, wood, hx, GROUND_Y + 0.33, 0);
    addBox(group, 0.018, 0.036, bl - 0.14, woodDark, -hx - 0.022, GROUND_Y + 0.33, 0);
    addBox(group, 0.018, 0.036, bl - 0.14, woodDark, hx + 0.022, GROUND_Y + 0.33, 0);

    // Thick beveled ivory quilted mattress
    const matMesh = new THREE.Mesh(HP.createBeveledBox(bw - 0.08, 0.22, bl - 0.11, 0.065, 3, 4, 2, 6), mattressMat);
    matMesh.position.set(0, GROUND_Y + 0.47, 0);
    group.add(matMesh);

    // Draped cozy sage-plaid duvet blanket with soft fold-over cuff
    const duvet = new THREE.Mesh(createDrapedBlanketGeo(bw - 0.03, bl * 0.64, 0.14, 0.11, 0.046, 17), duvetMat);
    duvet.position.set(0, GROUND_Y + 0.56, 0.22);
    group.add(duvet);

    const cuff = new THREE.Mesh(createDrapedBlanketGeo(bw - 0.005, 0.25, 0.145, 0.02, 0.042, 29), cuffMat);
    cuff.position.set(0, GROUND_Y + 0.59, -0.34);
    group.add(cuff);
    // Soft plush duvet fold roll
    const roll = new THREE.Mesh(raw(() => new THREE.CapsuleGeometry(0.034, bw - 0.08, 10, 18)), cuffMat);
    roll.rotation.z = Math.PI * 0.5;
    roll.position.set(0, GROUND_Y + 0.615, -0.45);
    group.add(roll);

    // 1 plump pinched soft cream pillow
    const pillow = new THREE.Mesh(createPillowGeo(0.72, 0.21, 0.44, { pinch: 0.42, squareness: 0.72 }), pillowMat);
    pillow.position.set(0, GROUND_Y + 0.66, -0.68);
    pillow.rotation.x = 0.28;
    group.add(pillow);

    // Subtle bedside woven braided oval mat accent along plinth edge
    const matRim = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.32, 0.34, 0.012, 28)), cuffMat);
    matRim.scale.set(0.68, 1, 1.55);
    matRim.position.set(hx + 0.34, GROUND_Y + 0.006, 0.05);
    group.add(matRim);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. DOUBLE BED — Grand Rustic Farmhouse Four-Poster Paneled Walnut Bed
  // =========================================================================
  function buildDoubleBed() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.66, 1.64, 1020);

    const walnut = oakMat("#5e3c24", 1021, { roughness: 0.52 });
    const walnutHi = oakMat("#764d30", 1022, { roughness: 0.55 });
    const brass = brassMat();
    const mattressMat = new THREE.MeshStandardMaterial({ map: makeQuiltTex("#faf4e8", "#ded2be", 28), roughness: 0.86 });
    const quiltMat = new THREE.MeshStandardMaterial({ map: makeQuiltTex("#b65b4c", "#8f3f33", 28), roughness: 0.85 });
    const sheetMat = new THREE.MeshStandardMaterial({ map: makeLinenTex("#fbf7ef", 1023), roughness: 0.88 });
    const runnerMat = new THREE.MeshStandardMaterial({ map: makePlaidTex("#d5be96", "#8c5c3e", "#efe6d4", "#c59339", 1024), roughness: 0.90 });
    const mustardMat = new THREE.MeshStandardMaterial({ map: makeLinenTex("#d19a38", 1025), roughness: 0.84 });

    const bw = 1.68, bl = 2.04;
    const hx = bw * 0.5, hz = bl * 0.5;

    // 4 stately turned walnut four-poster columns
    for (const sx of [-1, 1]) {
      addTurnedPost(group, 1.72, 0.054, walnut, sx * hx, GROUND_Y, -hz, brass);
      addTurnedPost(group, 1.38, 0.050, walnut, sx * hx, GROUND_Y, hz, brass);
      addBox(group, 0.125, 0.24, 0.125, walnut, sx * hx, GROUND_Y + 0.12, -hz);
      addBox(group, 0.118, 0.22, 0.118, walnut, sx * hx, GROUND_Y + 0.11, hz);
    }

    // Recessed beveled 3-panel headboard + stepped crown cornice
    addBox(group, bw - 0.06, 0.94, 0.068, walnut, 0, GROUND_Y + 0.88, -hz);
    addBox(group, bw + 0.12, 0.055, 0.125, walnutHi, 0, GROUND_Y + 1.38, -hz + 0.015);
    addBox(group, bw + 0.20, 0.065, 0.165, walnut, 0, GROUND_Y + 1.44, -hz + 0.025);
    for (const px of [-0.49, 0, 0.49]) {
      addBox(group, 0.41, 0.58, 0.036, walnutHi, px, GROUND_Y + 0.94, -hz + 0.036);
      addRawBox(group, 0.45, 0.63, 0.016, new THREE.MeshStandardMaterial({ color: 0x3f2615, roughness: 0.66 }), px, GROUND_Y + 0.94, -hz + 0.026);
    }

    // Paneled walnut footboard & side aprons
    addBox(group, bw - 0.06, 0.46, 0.060, walnut, 0, GROUND_Y + 0.48, hz);
    addBox(group, bw + 0.06, 0.055, 0.105, walnutHi, 0, GROUND_Y + 0.72, hz);
    for (const px of [-0.49, 0, 0.49]) {
      addBox(group, 0.40, 0.25, 0.030, walnutHi, px, GROUND_Y + 0.48, hz + 0.03);
    }
    addBox(group, 0.056, 0.19, bl - 0.08, walnut, -hx, GROUND_Y + 0.34, 0);
    addBox(group, 0.056, 0.19, bl - 0.08, walnut, hx, GROUND_Y + 0.34, 0);

    // Plush thick tufted cream mattress
    const matMesh = new THREE.Mesh(HP.createBeveledBox(bw - 0.09, 0.26, bl - 0.12, 0.072, 3, 5, 2, 6), mattressMat);
    matMesh.position.set(0, GROUND_Y + 0.49, 0);
    group.add(matMesh);

    // Draped terracotta-rose quilted comforter blanket
    const comforter = new THREE.Mesh(createDrapedBlanketGeo(bw - 0.02, bl * 0.62, 0.17, 0.11, 0.054, 43), quiltMat);
    comforter.position.set(0, GROUND_Y + 0.60, 0.24);
    group.add(comforter);

    // Turned-back ivory top sheet cuff
    const cuff = new THREE.Mesh(createDrapedBlanketGeo(bw + 0.005, 0.27, 0.175, 0.018, 0.044, 51), sheetMat);
    cuff.position.set(0, GROUND_Y + 0.635, -0.34);
    group.add(cuff);

    // Woven foot throw runner
    const runner = new THREE.Mesh(createDrapedBlanketGeo(bw + 0.022, 0.44, 0.22, 0.015, 0.026, 61), runnerMat);
    runner.position.set(0, GROUND_Y + 0.648, 0.56);
    group.add(runner);

    // 4 plump angled layered pillows (2 ivory rear + 2 mustard contrast front)
    const bigPilGeo = createPillowGeo(0.68, 0.23, 0.46, { pinch: 0.40, squareness: 0.74 });
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(bigPilGeo, sheetMat);
      p.position.set(sx * 0.38, GROUND_Y + 0.76, -0.72);
      p.rotation.set(0.46, sx * -0.06, sx * -0.03);
      group.add(p);
    }
    const accPilGeo = createPillowGeo(0.46, 0.19, 0.38, { pinch: 0.48, squareness: 0.78 });
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(accPilGeo, mustardMat);
      c.position.set(sx * 0.34, GROUND_Y + 0.73, -0.50);
      c.rotation.set(0.62, sx * -0.18, sx * -0.06);
      group.add(c);
    }

    // Subtle flanking corner walnut candle-stool blocks + tiny glowing brass corner lamps
    for (const sx of [-1, 1]) {
      const nx = sx * (hx + 0.34);
      addCyl(group, 0.16, 0.14, 0.44, 16, walnutHi, nx, GROUND_Y + 0.22, -hz + 0.18);
      addCyl(group, 0.19, 0.18, 0.035, 18, walnut, nx, GROUND_Y + 0.45, -hz + 0.18);
      addLathe(group, [[0.06, 0], [0.05, 0.02], [0.022, 0.06], [0.048, 0.13], [0.018, 0.18]], 14, brass, nx, GROUND_Y + 0.47, -hz + 0.18, true);
      const shade = new THREE.Mesh(
        raw(() => new THREE.CylinderGeometry(0.068, 0.115, 0.13, 18, 1, true)),
        new THREE.MeshStandardMaterial({ color: 0xfbf0d8, emissive: 0xffc870, emissiveIntensity: 0.45, roughness: 0.85, side: THREE.DoubleSide })
      );
      shade.position.set(nx, GROUND_Y + 0.67, -hz + 0.18);
      group.add(shade);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. WARDROBE — Stately Tall Heirloom Honey-Oak Double-Door Armoire
  // =========================================================================
  function buildWardrobe() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.24, 1.02, 1030);

    const oak = oakMat("#b57f46", 1031, { roughness: 0.56 });
    const oakDark = oakMat("#8f5f2f", 1032, { roughness: 0.62 });
    const oakPanel = oakMat("#c58f55", 1033, { roughness: 0.54 });
    const brass = brassMat();

    const w = 1.28, d = 0.64;

    // 4 sturdy turned bun feet
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addLathe(group, [
          [0.042, 0], [0.072, 0.032], [0.078, 0.068], [0.056, 0.105], [0.066, 0.125]
        ], 20, oakDark, sx * (w * 0.43), GROUND_Y, sz * (d * 0.40));
      }
    }

    // Molded stepped base plinth
    addBox(group, w + 0.09, 0.065, d + 0.08, oakDark, 0, GROUND_Y + 0.145, 0);
    addBox(group, w + 0.04, 0.045, d + 0.04, oak, 0, GROUND_Y + 0.195, 0);

    // Main armoire carcass + side raised chamfered panels
    const bodyH = 1.84;
    const bodyCY = GROUND_Y + 0.215 + bodyH * 0.5;
    addBox(group, w, bodyH, d, oak, 0, bodyCY, 0);
    for (const sx of [-1, 1]) {
      addBox(group, 0.028, 0.72, d - 0.18, oakPanel, sx * (w * 0.5 + 0.01), GROUND_Y + 1.54, 0);
      addBox(group, 0.028, 0.68, d - 0.18, oakPanel, sx * (w * 0.5 + 0.01), GROUND_Y + 0.72, 0);
    }

    // Twin wide beveled lower linen storage drawers
    const drW = w - 0.11;
    const drH = 0.22;
    for (let i = 0; i < 2; i++) {
      const dy = GROUND_Y + 0.35 + i * 0.255;
      addBox(group, drW, drH, 0.038, oakPanel, 0, dy, d * 0.5 + 0.018);
      addRawBox(group, drW + 0.04, 0.022, 0.032, oakDark, 0, dy + drH * 0.5 + 0.016, d * 0.5 + 0.012);
      addCupPull(group, brass, -0.32, dy, d * 0.5 + 0.038, 1.15);
      addCupPull(group, brass, 0.32, dy, d * 0.5 + 0.038, 1.15);
    }

    // Twin recessed chamfered raised-panel full doors
    const doorW = (w - 0.11) * 0.5 - 0.008;
    const doorH = 1.24;
    const doorY = GROUND_Y + 0.75 + doorH * 0.5;
    addRaisedPanelDoor(group, doorW, doorH, 0.040, oak, oakDark, -doorW * 0.5 - 0.006, doorY, d * 0.5 + 0.02, true);
    addRaisedPanelDoor(group, doorW, doorH, 0.040, oak, oakDark, doorW * 0.5 + 0.006, doorY, d * 0.5 + 0.02, true);
    // Meeting astragal bead molding
    addBox(group, 0.026, doorH + 0.01, 0.022, oakDark, 0, doorY, d * 0.5 + 0.040);

    // Gleaming brass teardrop knobs & oval keyhole escutcheon plate
    for (const sx of [-1, 1]) {
      const kx = sx * 0.068;
      const ky = doorY - 0.04;
      const backplate = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.024, 14, 10)), brass);
      backplate.scale.set(0.75, 1.45, 0.22);
      backplate.position.set(kx, ky, d * 0.5 + 0.042);
      group.add(backplate);
      const knob = addLathe(group, [[0.008, 0], [0.009, 0.024], [0.022, 0.042], [0.014, 0.056], [0.003, 0.064]], 16, brass, kx, ky, d * 0.5 + 0.042, true);
      knob.rotation.x = Math.PI * 0.5;
    }
    const esc = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.016, 0.016, 0.008, 16)), brass);
    esc.rotation.x = Math.PI * 0.5;
    esc.scale.set(0.72, 1, 1.45);
    esc.position.set(0.068, doorY - 0.14, d * 0.5 + 0.043);
    group.add(esc);
    addRawBox(group, 0.005, 0.018, 0.006, ironMat(), 0.068, doorY - 0.14, d * 0.5 + 0.046);

    // Flared stepped dentil crown cornice molding
    const topY = GROUND_Y + 0.215 + bodyH;
    addBox(group, w + 0.06, 0.050, d + 0.06, oakDark, 0, topY + 0.024, 0.01);
    addBox(group, w + 0.14, 0.048, d + 0.13, oak, 0, topY + 0.072, 0.02);
    addBox(group, w + 0.22, 0.058, d + 0.20, oakDark, 0, topY + 0.122, 0.03);
    const dentGeo = raw(() => new THREE.BoxGeometry(0.030, 0.032, 0.028));
    const dentCount = 21;
    const dentInst = new THREE.InstancedMesh(dentGeo, oakPanel, dentCount + 18);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < dentCount; i++) {
      const fx = -0.66 + (i / (dentCount - 1)) * 1.32;
      dummy.position.set(fx, topY + 0.052, d * 0.5 + 0.056);
      dummy.updateMatrix();
      dentInst.setMatrixAt(idx++, dummy.matrix);
    }
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const fz = -d * 0.46 + (i / 8) * (d * 0.92);
        dummy.position.set(sx * (w * 0.5 + 0.048), topY + 0.052, fz);
        dummy.updateMatrix();
        dentInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    dentInst.instanceMatrix.needsUpdate = true;
    group.add(dentInst);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. WOODEN CABINET — Sage-Painted & Butcher-Block Kitchen Hutch Sideboard
  // =========================================================================
  function buildWoodenCabinet() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.46, 1.00, 1040);

    const sage = paintedWoodMat("#79917b", 1041, 0.58);
    const sageDeep = paintedWoodMat("#607762", 1042, 0.62);
    const topOak = new THREE.MeshStandardMaterial({ map: makeButcherBlockTex(1043), roughness: 0.44, metalness: 0.02 });
    const brass = brassMat();
    const iron = ironMat();
    const plateMat = porcelainMat(0xf8f3e8, 0.14);
    const rimBlue = ceramicMat(0x4b6e82, 0.22);
    const vaseMat = ceramicMat(0x527a72, 0.20);

    const w = 1.66, d = 0.58, bodyH = 0.78;
    // Corner block legs & scalloped bottom plinth apron
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(group, 0.08, 0.14, 0.08, sageDeep, sx * (w * 0.5 - 0.042), GROUND_Y + 0.07, sz * (d * 0.5 - 0.042));
      }
    }
    const apronShape = new THREE.Shape();
    apronShape.moveTo(-w * 0.48, 0.11);
    apronShape.lineTo(w * 0.48, 0.11);
    apronShape.lineTo(w * 0.48, 0.0);
    apronShape.quadraticCurveTo(w * 0.32, 0.075, w * 0.16, 0.012);
    apronShape.quadraticCurveTo(0, 0.078, -w * 0.16, 0.012);
    apronShape.quadraticCurveTo(-w * 0.32, 0.075, -w * 0.48, 0.0);
    apronShape.closePath();
    const apron = new THREE.Mesh(new THREE.ExtrudeGeometry(apronShape, { depth: 0.034, bevelEnabled: false }), sageDeep);
    apron.position.set(0, GROUND_Y + 0.025, d * 0.5 - 0.036);
    group.add(apron);

    // Main sideboard carcass
    addBox(group, w, bodyH, d, sage, 0, GROUND_Y + 0.12 + bodyH * 0.5, 0);
    for (const sx of [-1, 1]) {
      addBox(group, 0.024, bodyH - 0.16, d - 0.16, sageDeep, sx * (w * 0.5 + 0.008), GROUND_Y + 0.51, 0);
    }

    // 3 upper beveled cutlery drawers with brass knobs + 3 lower raised-panel doors with iron hinges
    const colW = (w - 0.16) / 3;
    for (let i = 0; i < 3; i++) {
      const cx = (i - 1) * (colW + 0.026);
      // Drawer
      addBox(group, colW, 0.155, 0.036, sage, cx, GROUND_Y + 0.77, d * 0.5 + 0.018);
      const knob = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.020, 14, 10)), brass);
      knob.position.set(cx, GROUND_Y + 0.77, d * 0.5 + 0.052);
      group.add(knob);
      addCyl(group, 0.008, 0.012, 0.024, 10, brass, cx, GROUND_Y + 0.77, d * 0.5 + 0.038, Math.PI * 0.5);

      // Raised-panel door
      addRaisedPanelDoor(group, colW, 0.48, 0.036, sage, sageDeep, cx, GROUND_Y + 0.415, d * 0.5 + 0.018, false);
      const hingeSide = i === 2 ? 1 : -1;
      const hx = cx + hingeSide * (colW * 0.5 - 0.012);
      for (const hy of [GROUND_Y + 0.28, GROUND_Y + 0.55]) {
        addRawBox(group, 0.072, 0.024, 0.012, iron, hx - hingeSide * 0.022, hy, d * 0.5 + 0.039);
        addCyl(group, 0.009, 0.009, 0.054, 10, iron, hx + hingeSide * 0.008, hy, d * 0.5 + 0.039);
      }
      const dKnob = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.018, 12, 10)), brass);
      dKnob.position.set(cx - hingeSide * (colW * 0.36), GROUND_Y + 0.46, d * 0.5 + 0.048);
      group.add(dKnob);
    }

    // Overhanging warm waxed oak butcher-block countertop
    const counterY = GROUND_Y + 0.925;
    addBox(group, w + 0.14, 0.062, d + 0.12, topOak, 0, counterY, 0.015);
    addBox(group, w + 0.12, 0.068, 0.028, topOak, 0, counterY + 0.062, -d * 0.5 - 0.025);

    // Tabletop stoneware vase + dried sprigs
    const surfY = counterY + 0.031;
    addLathe(group, [
      [0.062, 0], [0.092, 0.08], [0.098, 0.16], [0.048, 0.24], [0.044, 0.29], [0.062, 0.32], [0.050, 0.32], [0.036, 0.26]
    ], 24, vaseMat, -0.48, surfY, -0.04);
    const wheatMat = new THREE.MeshStandardMaterial({ color: 0xdab45e, roughness: 0.78 });
    const r = H.mulberry32(1044);
    for (let s = 0; s < 7; s++) {
      const ang = (s / 7) * Math.PI * 2 + 0.3;
      const tilt = 0.14 + r() * 0.24;
      const sh = 0.24 + r() * 0.14;
      const st = new THREE.Group();
      st.position.set(-0.48, surfY + 0.26, -0.04);
      st.rotation.set(Math.sin(ang) * tilt, ang, Math.cos(ang) * tilt);
      addRawBox(st, 0.006, sh, 0.006, wheatMat, 0, sh * 0.5, 0);
      const head = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.016, 8, 6)), wheatMat);
      head.scale.set(0.75, 2.2, 0.75);
      head.position.y = sh;
      st.add(head);
      group.add(st);
    }

    // Stacked cream ceramic plates with subtle rim accent
    for (let p = 0; p < 5; p++) {
      const py = surfY + p * 0.022;
      addLathe(group, [[0.095, 0], [0.145, 0.016], [0.148, 0.022], [0.10, 0.012], [0.002, 0.010]], 26, plateMat, 0.44, py, 0.02, true);
      const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.144, 0.0032, 6, 26)), rimBlue);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0.44, py + 0.020, 0.02);
      group.add(ring);
    }
    // Small lidded cream stoneware canister in center-right
    addLathe(group, [[0.068, 0], [0.076, 0.03], [0.074, 0.15], [0.062, 0.165]], 20, plateMat, 0.08, surfY, -0.06, true);
    addCyl(group, 0.072, 0.072, 0.022, 18, topOak, 0.08, surfY + 0.172, -0.06);
    const lidKnob = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.016, 12, 8)), topOak);
    lidKnob.position.set(0.08, surfY + 0.194, -0.06);
    group.add(lidKnob);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 5. KITCHEN COUNTER — Butcher-Block Galley Prep Counter & Belfast Sink Unit
  // =========================================================================
  function buildKitchenCounter() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.56, 1.06, 1050);

    const cream = paintedWoodMat("#efe8d8", 1051, 0.52);
    const creamShade = paintedWoodMat("#dcd3bf", 1052, 0.58);
    const maple = new THREE.MeshStandardMaterial({ map: makeButcherBlockTex(1053), roughness: 0.42 });
    const sinkMat = porcelainMat(0xfdfcf9, 0.08);
    const brass = brassMat();
    const steel = chromeMat();
    const walnut = oakMat("#5b3a22", 1054, { roughness: 0.54 });
    const bowlCols = [0x6e8c78, 0xd8a85c, 0xf2ead9];

    const w = 1.88, d = 0.68, h = 0.86;
    const sinkW = 0.64, sinkH = 0.27, sinkD = 0.54;

    // Recessed toe-kick
    addBox(group, w - 0.04, 0.10, d - 0.08, creamShade, 0, GROUND_Y + 0.05, -0.025);

    // Base cabinetry body: left & right sections + lower under-sink section
    const sideW = (w - sinkW) * 0.5;
    addBox(group, sideW, h - 0.10, d, cream, -(sinkW + sideW) * 0.5, GROUND_Y + 0.10 + (h - 0.10) * 0.5, 0);
    addBox(group, sideW, h - 0.10, d, cream, (sinkW + sideW) * 0.5, GROUND_Y + 0.10 + (h - 0.10) * 0.5, 0);
    addBox(group, sinkW + 0.02, h - 0.10 - sinkH + 0.02, d, cream, 0, GROUND_Y + 0.10 + (h - 0.10 - sinkH) * 0.5, 0);
    // Back deck behind sink for faucet
    addBox(group, sinkW + 0.02, sinkH, d - sinkD, cream, 0, GROUND_Y + h - sinkH * 0.5, -sinkD * 0.5);

    // Left cabinet bank: 3 graduated shaker drawers with brass cup pulls
    const drYs = [GROUND_Y + 0.24, GROUND_Y + 0.48, GROUND_Y + 0.72];
    const drHs = [0.22, 0.21, 0.17];
    for (let i = 0; i < 3; i++) {
      addBox(group, sideW - 0.07, drHs[i], 0.032, cream, -(sinkW + sideW) * 0.5, drYs[i], d * 0.5 + 0.015);
      addCupPull(group, brass, -(sinkW + sideW) * 0.5, drYs[i], d * 0.5 + 0.033, 1.05);
    }

    // Center twin doors underneath apron-front Belfast sink
    for (const sx of [-1, 1]) {
      addRaisedPanelDoor(group, sinkW * 0.47, 0.44, 0.032, cream, creamShade, sx * (sinkW * 0.245), GROUND_Y + 0.34, d * 0.5 + 0.015);
      const kn = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.017, 12, 10)), brass);
      kn.position.set(sx * 0.055, GROUND_Y + 0.48, d * 0.5 + 0.044);
      group.add(kn);
    }

    // Right shaker cupboard door + upper drawer
    const rx = (sinkW + sideW) * 0.5;
    addBox(group, sideW - 0.07, 0.17, 0.032, cream, rx, GROUND_Y + 0.72, d * 0.5 + 0.015);
    addCupPull(group, brass, rx, GROUND_Y + 0.72, d * 0.5 + 0.033, 1.05);
    addRaisedPanelDoor(group, sideW - 0.07, 0.47, 0.032, cream, creamShade, rx, GROUND_Y + 0.365, d * 0.5 + 0.015);
    const rkn = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.017, 12, 10)), brass);
    rkn.position.set(rx - sideW * 0.33, GROUND_Y + 0.49, d * 0.5 + 0.044);
    group.add(rkn);

    // Hollow glossy clearcoat porcelain Belfast farmhouse apron-front sink
    const wallT = 0.046;
    const sBotY = GROUND_Y + h - sinkH + 0.03;
    const sZ = (d - sinkD) * 0.5 + 0.032; // proud farmhouse apron front
    addBox(group, sinkW, wallT, sinkD, sinkMat, 0, sBotY + wallT * 0.5, sZ);
    addBox(group, sinkW, sinkH, wallT * 1.12, sinkMat, 0, sBotY + sinkH * 0.5, sZ + sinkD * 0.5 - wallT * 0.5);
    addBox(group, sinkW, sinkH, wallT, sinkMat, 0, sBotY + sinkH * 0.5, sZ - sinkD * 0.5 + wallT * 0.5);
    addBox(group, wallT, sinkH, sinkD - wallT, sinkMat, -sinkW * 0.5 + wallT * 0.5, sBotY + sinkH * 0.5, sZ);
    addBox(group, wallT, sinkH, sinkD - wallT, sinkMat, sinkW * 0.5 - wallT * 0.5, sBotY + sinkH * 0.5, sZ);
    // Steel basket strainer drain plug
    addCyl(group, 0.044, 0.036, 0.010, 20, steel, 0, sBotY + wallT + 0.004, sZ);
    addCyl(group, 0.016, 0.016, 0.014, 14, ironMat(), 0, sBotY + wallT + 0.007, sZ);

    // Overhanging thick maple butcher-block counter slabs framing sink cutout
    const ctY = GROUND_Y + h + 0.032;
    addBox(group, sideW + 0.08, 0.064, d + 0.09, maple, -(sinkW + sideW) * 0.5 - 0.032, ctY, 0.018);
    addBox(group, sideW + 0.08, 0.064, d + 0.09, maple, (sinkW + sideW) * 0.5 + 0.032, ctY, 0.018);
    addBox(group, sinkW + 0.04, 0.064, d - sinkD + 0.09, maple, 0, ctY, -sinkD * 0.5 - 0.012);
    // Low upstand maple backsplash
    addBox(group, w + 0.14, 0.11, 0.030, maple, 0, ctY + 0.082, -d * 0.5 - 0.012);

    // Curved gooseneck polished brass twin-handle bridge faucet
    const fBaseY = ctY + 0.032;
    const fZ = -sinkD * 0.5 + 0.005;
    for (const sx of [-1, 1]) {
      addCyl(group, 0.022, 0.028, 0.018, 16, brass, sx * 0.11, fBaseY + 0.009, fZ);
      addCyl(group, 0.014, 0.016, 0.085, 16, brass, sx * 0.11, fBaseY + 0.055, fZ);
      // Cross handle
      addRawBox(group, 0.072, 0.012, 0.012, brass, sx * 0.11, fBaseY + 0.105, fZ);
      addRawBox(group, 0.012, 0.012, 0.072, brass, sx * 0.11, fBaseY + 0.105, fZ);
      addCyl(group, 0.011, 0.011, 0.008, 12, sinkMat, sx * 0.11, fBaseY + 0.115, fZ);
    }
    addCyl(group, 0.013, 0.013, 0.22, 14, brass, 0, fBaseY + 0.068, fZ, 0, 0, Math.PI * 0.5);
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, fBaseY + 0.068, fZ),
      new THREE.Vector3(0, fBaseY + 0.24, fZ + 0.01),
      new THREE.Vector3(0, fBaseY + 0.34, fZ + 0.11),
      new THREE.Vector3(0, fBaseY + 0.30, fZ + 0.22),
      new THREE.Vector3(0, fBaseY + 0.21, fZ + 0.24)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 26, 0.0125, 14, false), brass));
    addCyl(group, 0.014, 0.018, 0.024, 16, brass, 0, fBaseY + 0.20, fZ + 0.24);

    // Side wooden cutting board & bread knife (left)
    const surfY = ctY + 0.032;
    addBox(group, 0.42, 0.030, 0.30, walnut, -0.64, surfY + 0.015, 0.04, 0, 0.12, 0);
    addBox(group, 0.10, 0.024, 0.075, walnut, -0.87, surfY + 0.015, 0.01, 0, 0.12, 0);
    const knife = new THREE.Group();
    knife.position.set(-0.62, surfY + 0.036, 0.07);
    knife.rotation.y = -0.34;
    addRawBox(knife, 0.21, 0.004, 0.028, steel, 0.06, 0, 0);
    addBox(knife, 0.115, 0.018, 0.026, walnut, -0.095, 0.004, 0);
    group.add(knife);

    // Stacked glazed stoneware mixing bowls (right)
    for (let i = 0; i < 3; i++) {
      const sc = 1.0 - i * 0.20;
      const bMat = ceramicMat(bowlCols[i], 0.18);
      addLathe(group, [
        [0.08 * sc, 0], [0.145 * sc, 0.045 * sc], [0.155 * sc, 0.11 * sc],
        [0.140 * sc, 0.11 * sc], [0.128 * sc, 0.048 * sc], [0.003, 0.016 * sc]
      ], 26, bMat, 0.64, surfY + i * 0.038, 0.02);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. KITCHEN STOVE — Vintage Cream & Charcoal Cast-Iron AGA/Farmhouse Range
  // =========================================================================
  function buildKitchenStove() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.38, 1.08, 1060);

    const enamel = porcelainMat(0xf4ecda, 0.12);
    const charcoal = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.48, metalness: 0.62 });
    const chrome = chromeMat();
    const brass = brassMat();
    const copper = new THREE.MeshStandardMaterial({ color: 0xc97342, roughness: 0.22, metalness: 0.90 });
    const redMat = porcelainMat(0xb92c25, 0.16);
    const ovenGlass = new THREE.MeshPhysicalMaterial({ color: 0x16191f, roughness: 0.06, metalness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.04 });
    const tileMat = new THREE.MeshPhysicalMaterial({ map: makeSubwayTileTex(), roughness: 0.22, clearcoat: 0.72 });

    const w = 1.32, d = 0.72, bodyH = 0.76;

    // 4 flared corner claw feet
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const foot = addLathe(group, [
          [0.046, 0], [0.056, 0.024], [0.034, 0.062], [0.044, 0.105], [0.064, 0.14]
        ], 16, charcoal, sx * (w * 0.44), GROUND_Y, sz * (d * 0.41));
        foot.rotation.set(sz * 0.12, 0, -sx * 0.12);
      }
    }

    // Main cream enamel range cabinet body + chamfered top rim
    const baseY = GROUND_Y + 0.13;
    addBox(group, w, bodyH, d, enamel, 0, baseY + bodyH * 0.5, 0);
    addBox(group, w + 0.05, 0.048, d + 0.05, chrome, 0, baseY + bodyH + 0.015, 0.008);
    addBox(group, w - 0.05, 0.036, d - 0.08, charcoal, 0, baseY + bodyH + 0.034, 0.005);

    // 4 recessed burner crowns + raised radial spider cast-iron burner grates
    const burners = [[-0.36, -0.14], [0.36, -0.14], [-0.36, 0.16], [0.36, 0.16]];
    const grateY = baseY + bodyH + 0.062;
    const armGeo = raw(() => new THREE.BoxGeometry(0.115, 0.016, 0.016));
    burners.forEach(([bx, bz]) => {
      addCyl(group, 0.068, 0.078, 0.022, 18, charcoal, bx, baseY + bodyH + 0.054, bz);
      addCyl(group, 0.042, 0.048, 0.014, 16, brass, bx, baseY + bodyH + 0.066, bz);
      const outerR = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.165, 0.009, 8, 26)), charcoal);
      outerR.rotation.x = Math.PI * 0.5;
      outerR.position.set(bx, grateY + 0.018, bz);
      group.add(outerR);
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const arm = new THREE.Mesh(armGeo, charcoal);
        arm.position.set(bx + Math.cos(ang) * 0.108, grateY + 0.020, bz + Math.sin(ang) * 0.108);
        arm.rotation.y = -ang;
        group.add(arm);
      }
    });

    // Cute gleaming copper saucepan cradling on front-right burner
    const px = 0.36, pz = 0.16, py = grateY + 0.028;
    addLathe(group, [[0.105, 0], [0.118, 0.018], [0.122, 0.125], [0.132, 0.132], [0.116, 0.132]], 26, copper, px, py, pz);
    addLathe(group, [[0.126, 0], [0.105, 0.028], [0.028, 0.042], [0.002, 0.045]], 24, copper, px, py + 0.126, pz, true);
    const lidLoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.024, 0.0055, 8, 16, Math.PI)), brass);
    lidLoop.position.set(px, py + 0.168, pz);
    group.add(lidLoop);
    addCyl(group, 0.009, 0.011, 0.24, 12, brass, px + 0.22, py + 0.12, pz + 0.05, 0, -0.22, Math.PI * 0.44);

    // Front control fascia with 6 ribbed chrome-and-red control knobs
    const fasciaY = baseY + bodyH - 0.072;
    addBox(group, w - 0.04, 0.125, 0.042, charcoal, 0, fasciaY, d * 0.5 + 0.016);
    for (let i = 0; i < 6; i++) {
      const kx = -0.49 + (i / 5) * 0.98 + (i >= 3 ? 0.04 : -0.04);
      addCyl(group, 0.032, 0.036, 0.018, 16, chrome, kx, fasciaY, d * 0.5 + 0.040, Math.PI * 0.5);
      addCyl(group, 0.025, 0.027, 0.026, 16, redMat, kx, fasciaY, d * 0.5 + 0.056, Math.PI * 0.5);
      addRawBox(group, 0.008, 0.046, 0.016, chrome, kx, fasciaY, d * 0.5 + 0.070, 0, 0, (i % 3 - 1) * 0.45);
    }

    // Twin recessed beveled oven doors (wide main viewing door + side door) + lower chrome handle rails
    const doorY = baseY + 0.34;
    const fZ = d * 0.5 + 0.022;
    // Main left oven door
    addBox(group, 0.72, 0.48, 0.044, enamel, -0.23, doorY, fZ);
    addBox(group, 0.54, 0.26, 0.028, chrome, -0.23, doorY - 0.02, fZ + 0.018);
    addRawBox(group, 0.49, 0.22, 0.018, ovenGlass, -0.23, doorY - 0.02, fZ + 0.028);
    // Faint warm oven rack bars gleaming inside window
    for (const ry of [-0.05, 0.02]) {
      addRawBox(group, 0.44, 0.006, 0.006, brass, -0.23, doorY + ry, fZ + 0.038);
    }
    // Thick brushed chrome towel rail handle
    addCyl(group, 0.014, 0.014, 0.62, 16, chrome, -0.23, doorY + 0.175, fZ + 0.068, 0, 0, Math.PI * 0.5);
    for (const sx of [-1, 1]) {
      addCyl(group, 0.011, 0.014, 0.052, 12, chrome, -0.23 + sx * 0.27, doorY + 0.175, fZ + 0.040, Math.PI * 0.5);
    }

    // Secondary right tall oven door
    addBox(group, 0.42, 0.48, 0.044, enamel, 0.39, doorY, fZ);
    addBox(group, 0.32, 0.30, 0.020, porcelainMat(0xebe1cc, 0.16), 0.39, doorY - 0.03, fZ + 0.016);
    addCyl(group, 0.013, 0.013, 0.34, 16, chrome, 0.39, doorY + 0.175, fZ + 0.068, 0, 0, Math.PI * 0.5);
    for (const sx of [-1, 1]) {
      addCyl(group, 0.010, 0.013, 0.052, 12, chrome, 0.39 + sx * 0.14, doorY + 0.175, fZ + 0.040, Math.PI * 0.5);
    }

    // Full-width bottom warming drawer
    addBox(group, 1.18, 0.088, 0.034, charcoal, 0.0, baseY + 0.055, fZ - 0.005);
    addCyl(group, 0.009, 0.009, 0.56, 12, chrome, 0.0, baseY + 0.055, fZ + 0.030, 0, 0, Math.PI * 0.5);

    // Upright tiled splashback riser with chrome cap shelf & round brass timer clock
    const spH = 0.52;
    const spY = baseY + bodyH + 0.03 + spH * 0.5;
    addBox(group, w + 0.02, spH, 0.068, charcoal, 0, spY, -d * 0.5 + 0.012);
    addRawBox(group, w - 0.06, spH - 0.06, 0.016, tileMat, 0, spY, -d * 0.5 + 0.046);
    addBox(group, w + 0.06, 0.038, 0.15, chrome, 0, baseY + bodyH + spH + 0.04, -d * 0.5 + 0.042);

    const timerY = spY + 0.04;
    const timerZ = -d * 0.5 + 0.066;
    const bezel = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.095, 0.014, 12, 28)), brass);
    bezel.position.set(0, timerY, timerZ);
    group.add(bezel);
    const dial = new THREE.Mesh(
      raw(() => new THREE.CircleGeometry(0.092, 26)),
      new THREE.MeshStandardMaterial({ map: makeClockDialTex(false, "TIMER"), roughness: 0.35 })
    );
    dial.position.set(0, timerY, timerZ + 0.002);
    group.add(dial);
    addRawBox(group, 0.008, 0.058, 0.004, ironMat(), 0.012, timerY + 0.018, timerZ + 0.007, 0, 0, -0.55);
    addRawBox(group, 0.006, 0.072, 0.004, redMat, -0.016, timerY + 0.020, timerZ + 0.009, 0, 0, 0.72);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 7. REFRIGERATOR — 1950s Retro Pastel Mint-Cream Rounded-Corner Fridge
  // =========================================================================
  function buildRefrigerator() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.12, 1.04, 1070);

    const mint = new THREE.MeshPhysicalMaterial({
      color: 0xb7ded0,
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });
    const mintDeep = new THREE.MeshPhysicalMaterial({ color: 0x99c6b6, roughness: 0.18, clearcoat: 0.9 });
    const gasket = new THREE.MeshStandardMaterial({ color: 0x3b4042, roughness: 0.78 });
    const chrome = chromeMat();
    const charcoal = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.52, metalness: 0.55 });

    const w = 0.86, d = 0.72, bodyH = 1.78;
    // 4 rounded adjustable chrome feet
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addLathe(group, [[0.038, 0], [0.046, 0.018], [0.028, 0.042], [0.036, 0.072]], 18, chrome, sx * 0.34, GROUND_Y, sz * 0.26);
      }
    }

    // Slotted charcoal kickplate toe-grille
    const baseY = GROUND_Y + 0.068;
    addBox(group, w - 0.08, 0.11, d - 0.08, charcoal, 0, baseY + 0.055, -0.01);
    const slatGeo = raw(() => new THREE.BoxGeometry(w - 0.16, 0.010, 0.016));
    for (let i = 0; i < 4; i++) {
      const sl = new THREE.Mesh(slatGeo, chrome);
      sl.position.set(0, baseY + 0.025 + i * 0.020, d * 0.5 - 0.038);
      group.add(sl);
    }

    // Main smoothly rounded-corner vertical extruded cabinet shell
    const cabY = baseY + 0.11;
    const planShape = makeRoundedRectShape(w, d, 0.14);
    const cabGeo = new THREE.ExtrudeGeometry(planShape, {
      depth: bodyH - 0.11,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.035,
      bevelSegments: 4
    });
    cabGeo.rotateX(-Math.PI * 0.5);
    const cab = new THREE.Mesh(cabGeo, mint);
    cab.position.set(0, cabY + 0.04, 0);
    group.add(cab);

    // Soft retro domed roof crown cap
    const dome = new THREE.Mesh(HP.createBeveledBox(w - 0.04, 0.09, d - 0.04, 0.042, 3, 4, 2, 4), mintDeep);
    dome.position.set(0, cabY + bodyH - 0.035, 0);
    group.add(dome);

    // Helper for pillowed rounded protruding retro door
    const addRetroDoor = (dh, cy, zFront) => {
      const sh = makeRoundedRectShape(w - 0.02, dh, 0.12);
      const gGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: false });
      const gm = new THREE.Mesh(gGeo, gasket);
      gm.position.set(0, cy, zFront - 0.01);
      group.add(gm);
      const dGeo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.058,
        bevelEnabled: true,
        bevelThickness: 0.044,
        bevelSize: 0.030,
        bevelSegments: 4
      });
      const dm = new THREE.Mesh(dGeo, mint);
      dm.position.set(0, cy, zFront + 0.008);
      group.add(dm);
    };

    const fZ = d * 0.5 + 0.032;
    addRetroDoor(0.50, cabY + 0.30, fZ);     // lower deep-freezer drawer door
    addRetroDoor(1.06, cabY + 1.14, fZ);     // upper tall fridge door

    // Bold gleaming curved chrome boomerang pull handles
    const vHandle = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.30, cabY + 0.78, fZ + 0.095),
      new THREE.Vector3(-0.32, cabY + 0.85, fZ + 0.165),
      new THREE.Vector3(-0.325, cabY + 1.02, fZ + 0.175),
      new THREE.Vector3(-0.315, cabY + 1.16, fZ + 0.152),
      new THREE.Vector3(-0.295, cabY + 1.21, fZ + 0.095)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(vHandle, 28, 0.018, 14, false), chrome));
    for (const hy of [cabY + 0.79, cabY + 1.20]) {
      addCyl(group, 0.028, 0.034, 0.022, 16, chrome, -0.30, hy, fZ + 0.104, Math.PI * 0.5);
    }

    const hHandle = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, cabY + 0.45, fZ + 0.095),
      new THREE.Vector3(-0.14, cabY + 0.46, fZ + 0.162),
      new THREE.Vector3(0.0, cabY + 0.465, fZ + 0.172),
      new THREE.Vector3(0.14, cabY + 0.46, fZ + 0.162),
      new THREE.Vector3(0.22, cabY + 0.45, fZ + 0.095)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(hHandle, 26, 0.016, 14, false), chrome));
    for (const hx of [-0.21, 0.21]) {
      addCyl(group, 0.026, 0.030, 0.022, 16, chrome, hx, cabY + 0.45, fZ + 0.104, Math.PI * 0.5);
    }

    // Crisp embossed vintage metallic badge crest on upper door
    const badgeTex = H.makeCanvasTex(256, 72, (ctx, bw, bh) => {
      const g = ctx.createLinearGradient(0, 0, 0, bh);
      g.addColorStop(0, "#f5f7f9");
      g.addColorStop(0.5, "#b8c0c8");
      g.addColorStop(1, "#e7ecf0");
      ctx.fillStyle = g;
      ctx.beginPath();
      safeRoundRect(ctx, 6, 8, bw - 12, bh - 16, 24);
      ctx.fill();
      ctx.strokeStyle = "#5a636c";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#263336";
      ctx.font = "italic bold 30px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("FrostBelle", bw * 0.5, bh * 0.52);
    });
    const badge = new THREE.Mesh(
      raw(() => new THREE.BoxGeometry(0.28, 0.068, 0.018)),
      new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.20, metalness: 0.85 })
    );
    badge.position.set(0, cabY + 1.44, fZ + 0.112);
    group.add(badge);
    // Flanking subtle chrome wing accent bars
    for (const sx of [-1, 1]) {
      addRawBox(group, 0.09, 0.012, 0.012, chrome, sx * 0.18, cabY + 1.44, fZ + 0.110);
    }

    // Side chrome barrel hinges
    for (const hy of [cabY + 0.18, cabY + 0.44, cabY + 0.82, cabY + 1.46]) {
      addCyl(group, 0.018, 0.018, 0.072, 14, chrome, w * 0.5 + 0.022, hy, fZ + 0.015);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 8. DINING TABLE — Solid Trestle-Base Country Harvest Oak Farmhouse Table
  // =========================================================================
  function buildDiningTable() {
    const group = new THREE.Group();
    const idleParts = [];
    addOakPlinth(group, 1.76, 1.24, 1080);

    const plankHexes = ["#b47e47", "#a6713c", "#be8851", "#ac7641", "#b9834c", "#a36e3a"];
    const baseOak = oakMat("#956434", 1081, { roughness: 0.58 });
    const pegOak = new THREE.MeshStandardMaterial({ color: 0x5c3a1d, roughness: 0.68 });
    const runnerMat = new THREE.MeshStandardMaterial({ map: makePlaidTex("#f5eee0", "#d9cbb3", "#c8b596", "#8c5c3e", 1088), roughness: 0.88 });
    const brass = brassMat();
    const bowlMat = ceramicMat(0xece4d4, 0.18);

    const tw = 2.08, td = 1.06, topH = 0.76;
    const breadW = 0.13;
    const midLen = tw - breadW * 2;
    const plankCount = 6;
    const gap = 0.008;
    const plankD = (td - gap * (plankCount - 1)) / plankCount;

    // 6 subtly shade-varied beveled thick oak planks
    for (let i = 0; i < plankCount; i++) {
      const pz = -td * 0.5 + plankD * 0.5 + i * (plankD + gap);
      const pm = oakMat(plankHexes[i], 1082 + i, { horizontal: true, boards: 2, roughness: 0.52 });
      addBox(group, midLen - 0.006, 0.058, plankD, pm, 0, GROUND_Y + topH, pz);
    }
    // Overhanging breadboard ends with dark oak dowel pegs
    for (const sx of [-1, 1]) {
      const bx = sx * (midLen * 0.5 + breadW * 0.5);
      addBox(group, breadW, 0.058, td + 0.012, baseOak, bx, GROUND_Y + topH, 0);
      for (let p = -2; p <= 2; p++) {
        addCyl(group, 0.010, 0.010, 0.008, 10, pegOak, bx, GROUND_Y + topH + 0.030, p * 0.20);
      }
    }

    // Twin heavy turned pedestal trestle leg assemblies
    const legX = 0.68;
    for (const sx of [-1, 1]) {
      const x = sx * legX;
      // Wide chamfered arched sled foot
      addBox(group, 0.15, 0.085, 0.88, baseOak, x, GROUND_Y + 0.042, 0);
      for (const sz of [-1, 1]) {
        addBox(group, 0.165, 0.042, 0.16, pegOak, x, GROUND_Y + 0.020, sz * 0.36);
      }
      // Upper tabletop cleat
      addBox(group, 0.14, 0.075, 0.84, baseOak, x, GROUND_Y + topH - 0.065, 0);
      // Heavy lathed baluster twin/central column
      addLathe(group, [
        [0.088, 0.00], [0.098, 0.05], [0.062, 0.12], [0.105, 0.24],
        [0.112, 0.32], [0.064, 0.44], [0.084, 0.50], [0.066, 0.55], [0.088, 0.60]
      ], 26, baseOak, x, GROUND_Y + 0.08, 0);
      // Angled knee brace struts gripping central stretcher
      const brace = addBox(group, 0.064, 0.34, 0.064, baseOak, x - sx * 0.16, GROUND_Y + 0.36, 0, 0, 0, sx * 0.78);
      brace.receiveShadow = true;
    }

    // Pegged mortised central wooden stretcher beam + protruding tusk wedges
    addBox(group, legX * 2 + 0.34, 0.082, 0.086, baseOak, 0, GROUND_Y + 0.24, 0);
    for (const sx of [-1, 1]) {
      addBox(group, 0.028, 0.145, 0.032, pegOak, sx * (legX + 0.115), GROUND_Y + 0.245, 0, 0, 0, sx * -0.14);
    }

    // Crisp draped linen runner across table length
    const surfY = GROUND_Y + topH + 0.030;
    addRawBox(group, tw + 0.02, 0.009, 0.34, runnerMat, 0, surfY + 0.004, 0);
    for (const sx of [-1, 1]) {
      const drop = addRawBox(group, 0.009, 0.18, 0.34, runnerMat, sx * (tw * 0.5 + 0.012), surfY - 0.084, 0, 0, 0, sx * -0.05);
      drop.castShadow = true;
    }

    // Twin brass candlestick holders with glowing cream taper candles
    addCandle(group, 0.015, 0.20, brass, -0.44, surfY + 0.008, 0.0, idleParts, 0.2);
    addCandle(group, 0.015, 0.20, brass, 0.44, surfY + 0.008, 0.0, idleParts, 1.8);

    // Glazed ceramic fruit bowl holding 3 glossy apples
    addLathe(group, [
      [0.095, 0], [0.105, 0.022], [0.195, 0.072], [0.215, 0.122],
      [0.196, 0.125], [0.172, 0.072], [0.082, 0.032], [0.002, 0.028]
    ], 28, bowlMat, 0, surfY + 0.008, 0);
    const apples = [
      { x: -0.068, z: 0.042, y: 0.082, col: 0xc92a22 },
      { x: 0.068, z: 0.038, y: 0.082, col: 0xd99e26 },
      { x: 0.0, z: -0.064, y: 0.084, col: 0x6ea034 }
    ];
    apples.forEach((a) => {
      const am = new THREE.Mesh(
        raw(() => new THREE.SphereGeometry(0.058, 18, 14)),
        porcelainMat(a.col, 0.20)
      );
      am.scale.set(1.06, 0.92, 1.06);
      am.position.set(a.x, surfY + a.y, a.z);
      group.add(am);
      addCyl(group, 0.004, 0.005, 0.028, 6, pegOak, a.x, surfY + a.y + 0.052, a.z, 0.18, 0, -0.12);
    });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 9. WOODEN CHAIRS — Angled Pair of Heirloom Windsor Oak Dining Chairs
  // =========================================================================
  function buildSingleWindsorChair(wood, woodDark, cushionMat = null) {
    const ch = new THREE.Group();
    const seatY = 0.46;

    // 4 gently splayed turned tapered ringed legs
    const legSpecs = [[-0.17, 0.16, 0.12, 0.12], [0.17, 0.16, 0.12, -0.12], [-0.17, -0.16, -0.12, 0.12], [0.17, -0.16, -0.12, -0.12]];
    legSpecs.forEach(([lx, lz, rx, rz]) => {
      const p = new THREE.Group();
      p.position.set(lx, seatY, lz);
      p.rotation.set(rx, 0, rz);
      const leg = addLathe(p, [
        [0.013, -seatY - 0.008], [0.018, -0.34], [0.024, -0.26], [0.017, -0.22],
        [0.024, -0.17], [0.019, -0.08], [0.023, 0.0]
      ], 16, wood, 0, 0, 0);
      leg.castShadow = true;
      ch.add(p);
    });

    // Delicate H-stretchers
    addLathe(ch, [[0.010, -0.18], [0.016, 0], [0.010, 0.18]], 12, woodDark, -0.195, 0.185, 0, true).rotation.x = Math.PI * 0.5;
    addLathe(ch, [[0.010, -0.18], [0.016, 0], [0.010, 0.18]], 12, woodDark, 0.195, 0.185, 0, true).rotation.x = Math.PI * 0.5;
    addLathe(ch, [[0.011, -0.195], [0.014, -0.07], [0.020, 0], [0.014, 0.07], [0.011, 0.195]], 14, woodDark, 0, 0.185, 0, true).rotation.z = Math.PI * 0.5;

    // Softly contoured dished saddle plank seat
    const seatGeo = raw(() => new THREE.CylinderGeometry(0.245, 0.235, 0.048, 32, 4));
    const sp = seatGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      let x = sp.getX(i) * 1.06;
      let y = sp.getY(i);
      let z = sp.getZ(i) * 1.02;
      if (z < 0) x *= 0.88 + 0.12 * (1 + z / 0.245);
      if (y > 0.012) {
        const lScoop = Math.exp(-((x + 0.10) * (x + 0.10) + (z + 0.01) * (z + 0.01)) * 95) * 0.015;
        const rScoop = Math.exp(-((x - 0.10) * (x - 0.10) + (z + 0.01) * (z + 0.01)) * 95) * 0.015;
        const edgeRound = Math.max(0, Math.hypot(x / 0.26, z / 0.25) - 0.82) * 0.045;
        y -= lScoop + rScoop + edgeRound;
      }
      sp.setXYZ(i, x, y, z);
    }
    seatGeo.computeVertexNormals();
    const seat = new THREE.Mesh(seatGeo, wood);
    seat.position.y = seatY;
    ch.add(seat);

    // Curved arched hoop backrest bow + fanned slender vertical spindles
    const backGrp = new THREE.Group();
    backGrp.position.set(0, seatY + 0.015, -0.195);
    backGrp.rotation.x = -0.14;
    const hoopPts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const ang = t * Math.PI;
      const hx = Math.cos(ang) * 0.225;
      const hy = Math.sin(ang) * 0.49;
      const hz = (1 - Math.sin(ang)) * 0.065;
      hoopPts.push(new THREE.Vector3(hx, hy, hz));
    }
    const hoopCurve = new THREE.CatmullRomCurve3(hoopPts);
    backGrp.add(new THREE.Mesh(new THREE.TubeGeometry(hoopCurve, 34, 0.017, 14, false), wood));

    // Mid-height comfort bent crest rail hint
    const midPts = [
      new THREE.Vector3(-0.215, 0.18, 0.048),
      new THREE.Vector3(-0.11, 0.195, -0.008),
      new THREE.Vector3(0.11, 0.195, -0.008),
      new THREE.Vector3(0.215, 0.18, 0.048)
    ];
    backGrp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 22, 0.013, 10, false), woodDark));

    for (let i = 0; i < 7; i++) {
      const f = (i / 6) * 2 - 1;
      const ang = (0.14 + (i / 6) * 0.72) * Math.PI;
      const top = hoopCurve.getPoint(ang / Math.PI);
      const bot = new THREE.Vector3(f * 0.165, 0, Math.abs(f) * 0.042);
      const dir = new THREE.Vector3().subVectors(top, bot);
      const len = dir.length();
      const spMesh = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0068, 0.0082, len, 10)), wood);
      spMesh.position.copy(bot).addScaledVector(dir, 0.5);
      spMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      backGrp.add(spMesh);
    }
    ch.add(backGrp);

    // Optional tied quilted gingham tie-on cushion pad
    if (cushionMat) {
      const pad = new THREE.Mesh(createPillowGeo(0.41, 0.068, 0.37, { pinch: 0.24, squareness: 0.65 }), cushionMat);
      pad.position.set(0, seatY + 0.048, 0.01);
      ch.add(pad);
      for (const sx of [-1, 1]) {
        const tie = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.16, seatY + 0.052, -0.15),
          new THREE.Vector3(sx * 0.21, seatY + 0.060, -0.20),
          new THREE.Vector3(sx * 0.18, seatY + 0.032, -0.24)
        ]);
        ch.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(tie, 10, 0.0065, 6, false)), cushionMat));
      }
    }
    return ch;
  }

  function buildWoodenChairs() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.24, 1.02, 1090);

    const wood = oakMat("#ae7842", 1091, { roughness: 0.54 });
    const woodDark = oakMat("#8d5d2f", 1092, { roughness: 0.60 });
    const gingham = new THREE.MeshStandardMaterial({ map: makeGinghamTex("#faf4e8", "#b9493d"), roughness: 0.88 });

    const leftChair = buildSingleWindsorChair(wood, woodDark, null);
    leftChair.position.set(-0.42, GROUND_Y, 0.04);
    leftChair.rotation.y = 0.42;
    group.add(leftChair);

    const rightChair = buildSingleWindsorChair(wood, woodDark, gingham);
    rightChair.position.set(0.42, GROUND_Y, -0.04);
    rightChair.rotation.y = -0.46;
    group.add(rightChair);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. SOFA — Plush 3-Seater Cottage Sage-Linen Rolled-Arm Farmhouse Sofa
  // =========================================================================
  function buildSofa() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.76, 1.16, 1100);

    const sageLinen = new THREE.MeshStandardMaterial({ map: makeLinenTex("#788f79", 1101), roughness: 0.88 });
    const sageTrim = new THREE.MeshStandardMaterial({ color: 0x5c725d, roughness: 0.86 });
    const walnut = oakMat("#4f331e", 1102, { roughness: 0.48 });
    const brass = brassMat();
    const mustard = new THREE.MeshStandardMaterial({ map: makeLinenTex("#d49c3a", 1103), roughness: 0.86 });
    const terra = new THREE.MeshStandardMaterial({ map: makeLinenTex("#b95d44", 1104), roughness: 0.86 });

    const sw = 2.08, sd = 0.88;

    // 4 short turned dark walnut tapered legs with brass ferrule caps
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = sx * (sw * 0.45), lz = sz * (sd * 0.39);
        addLathe(group, [[0.018, 0], [0.022, 0.04], [0.036, 0.14], [0.042, 0.16]], 16, walnut, lx, GROUND_Y, lz);
        addCyl(group, 0.021, 0.018, 0.040, 14, brass, lx, GROUND_Y + 0.020, lz);
      }
    }

    // Upholstered box plinth + neat piped welt seam + rear frame shell
    addBox(group, sw, 0.18, sd, sageLinen, 0, GROUND_Y + 0.24, 0);
    addBox(group, sw + 0.02, 0.022, sd + 0.02, sageTrim, 0, GROUND_Y + 0.16, 0);
    const backFrame = new THREE.Mesh(HP.createBeveledBox(sw - 0.10, 0.62, 0.20, 0.07, 3, 4, 2, 2), sageLinen);
    backFrame.position.set(0, GROUND_Y + 0.62, -sd * 0.5 + 0.11);
    backFrame.rotation.x = -0.10;
    group.add(backFrame);

    // Classic rounded padded rolled side armrests with front medallion piping
    for (const sx of [-1, 1]) {
      const ax = sx * (sw * 0.5 - 0.06);
      addBox(group, 0.20, 0.34, sd - 0.04, sageLinen, ax, GROUND_Y + 0.45, 0.01);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, sd + 0.02, 26), sageLinen);
      roll.rotation.x = Math.PI * 0.5;
      roll.position.set(ax + sx * 0.045, GROUND_Y + 0.62, 0.01);
      group.add(roll);
      const frontPipe = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.138, 0.010, 10, 24)), sageTrim);
      frontPipe.position.set(ax + sx * 0.045, GROUND_Y + 0.62, sd * 0.5 + 0.015);
      group.add(frontPipe);
    }

    // 3 generous softly beveled deep seat cushions
    const cW = 0.59;
    const seatGeo = createPillowGeo(cW, 0.19, 0.68, { pinch: 0.16, squareness: 0.88, edgeSharp: 0.44 });
    // 3 gently sloped tufted curved plump back cushions
    const backGeo = createPillowGeo(cW - 0.01, 0.21, 0.46, {
      pinch: 0.24, squareness: 0.80, edgeSharp: 0.50,
      tufts: [[-0.36, 0.0, 0.28], [0.36, 0.0, 0.28]]
    });
    const btnGeo = raw(() => new THREE.SphereGeometry(0.015, 10, 8));
    for (let i = -1; i <= 1; i++) {
      const cx = i * (cW + 0.01);
      const sc = new THREE.Mesh(seatGeo, sageLinen);
      sc.position.set(cx, GROUND_Y + 0.415, 0.09);
      group.add(sc);
      const bc = new THREE.Mesh(backGeo, sageLinen);
      bc.position.set(cx, GROUND_Y + 0.69, -0.20);
      bc.rotation.x = Math.PI * 0.42;
      group.add(bc);
      for (const bx of [-0.11, 0.11]) {
        const btn = new THREE.Mesh(btnGeo, sageTrim);
        btn.position.set(cx + bx, GROUND_Y + 0.70, -0.105);
        group.add(btn);
      }
    }

    // 2 angled cozy mustard & terracotta contrast throw pillows
    const tpGeo = createPillowGeo(0.38, 0.16, 0.36, { pinch: 0.52, squareness: 0.80 });
    const pLeft = new THREE.Mesh(tpGeo, mustard);
    pLeft.position.set(-0.70, GROUND_Y + 0.64, -0.02);
    pLeft.rotation.set(1.22, 0.48, -0.22);
    group.add(pLeft);

    const pRight = new THREE.Mesh(tpGeo, terra);
    pRight.position.set(0.70, GROUND_Y + 0.64, 0.0);
    pRight.rotation.set(1.18, -0.54, 0.26);
    group.add(pRight);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. ARMCHAIR — Warm Cognac-Leather Wingback Armchair & Footstool Ottoman
  // =========================================================================
  function buildArmchair() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.32, 1.28, 1110);

    const leather = new THREE.MeshPhysicalMaterial({
      map: makeLeatherTex("#8e4c23", 1111),
      roughness: 0.40,
      metalness: 0.04,
      clearcoat: 0.26,
      clearcoatRoughness: 0.38
    });
    const leatherDark = new THREE.MeshStandardMaterial({ color: 0x623114, roughness: 0.48 });
    const espresso = new THREE.MeshStandardMaterial({ color: 0x352114, roughness: 0.46 });
    const brass = brassMat();
    const knitMat = new THREE.MeshStandardMaterial({ map: makePlaidTex("#f2e8d4", "#dfd2b9", "#faf4e8", "#c8b798", 1112), roughness: 0.94 });

    const chair = new THREE.Group();
    chair.position.set(0, GROUND_Y, -0.24);
    group.add(chair);

    // 4 flared turned espresso timber legs
    [[-0.31, 0.27, 0.10, 0.08], [0.31, 0.27, 0.10, -0.08], [-0.29, -0.28, -0.14, 0.08], [0.29, -0.28, -0.14, -0.08]].forEach(([lx, lz, rx, rz]) => {
      const lp = new THREE.Group();
      lp.position.set(lx, 0.24, lz);
      lp.rotation.set(rx, 0, rz);
      addLathe(lp, [[0.017, -0.245], [0.025, -0.12], [0.038, -0.03], [0.034, 0.01]], 16, espresso, 0, 0, 0);
      chair.add(lp);
    });

    // Seat apron box + antique brass nailhead stud trim
    const apron = new THREE.Mesh(HP.createBeveledBox(0.76, 0.17, 0.72, 0.045, 2, 3, 2, 3), leather);
    apron.position.set(0, 0.30, 0);
    chair.add(apron);
    const studGeo = raw(() => new THREE.SphereGeometry(0.0085, 8, 6));
    const studs = [];
    for (let i = 0; i < 15; i++) {
      studs.push([-0.33 + (i / 14) * 0.66, 0.245, 0.358]);
    }
    const studInst = new THREE.InstancedMesh(studGeo, brass, studs.length);
    const dm = new THREE.Object3D();
    studs.forEach(([sx, sy, sz], idx) => {
      dm.position.set(sx, sy, sz);
      dm.updateMatrix();
      studInst.setMatrixAt(idx, dm.matrix);
    });
    studInst.instanceMatrix.needsUpdate = true;
    chair.add(studInst);

    // Thick plump rounded seat cushion
    const seat = new THREE.Mesh(createPillowGeo(0.62, 0.18, 0.62, { pinch: 0.18, squareness: 0.84, edgeSharp: 0.44 }), leather);
    seat.position.set(0, 0.455, 0.05);
    chair.add(seat);

    // High tufted buttoned cushioned wingback backrest
    const backShell = new THREE.Mesh(HP.createBeveledBox(0.76, 0.78, 0.16, 0.06, 3, 3, 3, 2), leatherDark);
    backShell.position.set(0, 0.78, -0.29);
    backShell.rotation.x = -0.18;
    chair.add(backShell);

    const tufts = [[-0.42, -0.35, 0.28], [0.42, -0.35, 0.28], [0, 0.02, 0.32], [-0.42, 0.36, 0.28], [0.42, 0.36, 0.28]];
    const backCush = new THREE.Mesh(createPillowGeo(0.66, 0.19, 0.70, { pinch: 0.16, squareness: 0.82, edgeSharp: 0.48, tufts }), leather);
    backCush.position.set(0, 0.79, -0.20);
    backCush.rotation.x = Math.PI * 0.44;
    chair.add(backCush);
    const btnGeo = raw(() => new THREE.SphereGeometry(0.015, 10, 8));
    tufts.forEach(([tx, tz]) => {
      const b = new THREE.Mesh(btnGeo, leatherDark);
      b.position.set(tx * 0.30, 0.79 - tz * 0.31, -0.125 + tz * 0.052);
      chair.add(b);
    });

    // Gracefully flared curved sculpted side ear wings
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(0.28, 0.0);
    wingShape.bezierCurveTo(0.32, 0.16, 0.18, 0.26, 0.29, 0.46);
    wingShape.quadraticCurveTo(0.26, 0.60, 0.0, 0.59);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.064, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.022, bevelSegments: 3 });
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, leather);
      wing.position.set(sx * 0.32, 0.56, -0.28);
      wing.rotation.y = Math.PI * 0.5 + sx * 0.24;
      wing.rotation.x = -0.12;
      chair.add(wing);

      // Rolled scrolled armrest
      addBox(chair, 0.14, 0.26, 0.60, leatherDark, sx * 0.34, 0.46, 0.04);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.090, 0.64, 22), leather);
      roll.rotation.x = Math.PI * 0.5;
      roll.position.set(sx * 0.38, 0.59, 0.05);
      chair.add(roll);
    }

    // Soft draped knitted cream folded throw over right arm/seat corner
    const throwGeo = createDrapedBlanketGeo(0.26, 0.38, 0.16, 0.08, 0.032, 77);
    const thr = new THREE.Mesh(throwGeo, knitMat);
    thr.position.set(0.31, 0.665, 0.10);
    thr.rotation.y = -0.14;
    thr.rotation.z = -0.08;
    chair.add(thr);

    // Matching petite upholstered cylindrical footstool ottoman
    const otto = new THREE.Group();
    otto.position.set(0.08, GROUND_Y, 0.60);
    otto.rotation.y = -0.18;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      addLathe(otto, [[0.014, 0], [0.028, 0.14]], 14, espresso, Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18, true);
    }
    const oDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.25, 0.18, 30), leather);
    oDrum.position.y = 0.22;
    otto.add(oDrum);
    const oTop = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.26, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), leather);
    oTop.scale.y = 0.28;
    oTop.position.y = 0.30;
    otto.add(oTop);
    const oBtn = new THREE.Mesh(btnGeo, leatherDark);
    oBtn.position.y = 0.372;
    otto.add(oBtn);
    group.add(otto);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. COFFEE TABLE — Handcrafted Reclaimed-Oak Cottage Coffee Table
  // =========================================================================
  function buildCoffeeTable() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.38, 1.06, 1120);

    const oakA = oakMat("#a87442", 1121, { horizontal: true, boards: 2, roughness: 0.58 });
    const oakB = oakMat("#966537", 1122, { horizontal: true, boards: 2, roughness: 0.62 });
    const walnut = new THREE.MeshStandardMaterial({ color: 0x4b2f19, roughness: 0.54 });
    const mugMat = porcelainMat(0xf7efe0, 0.14);
    const coffeeMat = porcelainMat(0x2d180c, 0.08);
    const potMat = new THREE.MeshStandardMaterial({ color: 0xb85f3a, roughness: 0.78 });
    const succMat = new THREE.MeshStandardMaterial({ color: 0x5d8d59, roughness: 0.58, side: THREE.DoubleSide });

    const w = 1.42, d = 0.78, h = 0.44;
    // 4 chunky chamfered square turned legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = sx * (w * 0.5 - 0.11), lz = sz * (d * 0.5 - 0.10);
        addBox(group, 0.086, 0.12, 0.086, oakB, lx, GROUND_Y + 0.06, lz);
        addLathe(group, [[0.036, 0.11], [0.052, 0.19], [0.034, 0.28], [0.044, 0.34]], 16, oakA, lx, GROUND_Y, lz);
        addBox(group, 0.086, 0.10, 0.086, oakB, lx, GROUND_Y + 0.37, lz);
      }
    }

    // Apron rails
    addBox(group, w - 0.24, 0.072, 0.032, oakB, 0, GROUND_Y + h - 0.062, d * 0.5 - 0.11);
    addBox(group, w - 0.24, 0.072, 0.032, oakB, 0, GROUND_Y + h - 0.062, -d * 0.5 + 0.11);
    addBox(group, 0.032, 0.072, d - 0.22, oakB, -w * 0.5 + 0.12, GROUND_Y + h - 0.062, 0);
    addBox(group, 0.032, 0.072, d - 0.22, oakB, w * 0.5 - 0.12, GROUND_Y + h - 0.062, 0);

    // Spacious slatted lower magazine rack shelf
    addBox(group, w - 0.22, 0.034, 0.045, oakB, 0, GROUND_Y + 0.14, d * 0.5 - 0.11);
    addBox(group, w - 0.22, 0.034, 0.045, oakB, 0, GROUND_Y + 0.14, -d * 0.5 + 0.11);
    const slatGeo = raw(() => HP.createBeveledBox(0.062, 0.018, d - 0.22, 0.004, 1));
    for (let i = 0; i < 11; i++) {
      const sx = -0.51 + (i / 10) * 1.02;
      const sl = new THREE.Mesh(slatGeo, i % 2 === 0 ? oakA : oakB);
      sl.position.set(sx, GROUND_Y + 0.158, 0);
      group.add(sl);
    }

    // Thick chamfered 4-plank tabletop with inlaid walnut butterfly-key accents
    const pD = (d - 0.024) / 4;
    for (let i = 0; i < 4; i++) {
      const pz = -d * 0.5 + pD * 0.5 + i * (pD + 0.008);
      addBox(group, w, 0.056, pD, i % 2 === 0 ? oakA : oakB, 0, GROUND_Y + h, pz);
    }
    const surfY = GROUND_Y + h + 0.029;
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-0.028, -0.046);
    bowShape.lineTo(0.028, -0.046);
    bowShape.lineTo(0.012, 0);
    bowShape.lineTo(0.028, 0.046);
    bowShape.lineTo(-0.028, 0.046);
    bowShape.lineTo(-0.012, 0);
    bowShape.closePath();
    const bowGeo = raw(() => new THREE.ExtrudeGeometry(bowShape, { depth: 0.005, bevelEnabled: false }));
    bowGeo.rotateX(-Math.PI * 0.5);
    for (const bx of [-0.38, 0.36]) {
      const bk = new THREE.Mesh(bowGeo, walnut);
      bk.position.set(bx, surfY - 0.001, 0);
      group.add(bk);
    }

    // Stacked hardcover art books
    const addArtBook = (bw, bh, bd, coverHex, x, y0, z, ry) => {
      const bg = new THREE.Group();
      bg.position.set(x, y0 + bh * 0.5, z);
      bg.rotation.y = ry;
      const cMat = new THREE.MeshStandardMaterial({ color: coverHex, roughness: 0.58 });
      const pMat = new THREE.MeshStandardMaterial({ color: 0xf4ecda, roughness: 0.88 });
      addRawBox(bg, bw - 0.012, bh - 0.008, bd - 0.012, pMat, 0.004, 0, 0);
      addBox(bg, bw, 0.006, bd, cMat, 0, bh * 0.5 - 0.003, 0);
      addBox(bg, bw, 0.006, bd, cMat, 0, -bh * 0.5 + 0.003, 0);
      addBox(bg, 0.010, bh, bd, cMat, -bw * 0.5 + 0.005, 0, 0);
      group.add(bg);
    };
    addArtBook(0.32, 0.036, 0.24, 0x2c475c, -0.34, surfY, 0.06, 0.16);
    addArtBook(0.26, 0.030, 0.20, 0x9c4534, -0.33, surfY + 0.036, 0.05, -0.09);

    // Cream ceramic mug filled with coffee on cork coaster
    addCyl(group, 0.068, 0.068, 0.009, 18, new THREE.MeshStandardMaterial({ color: 0xb99162, roughness: 0.92 }), 0.12, surfY + 0.004, 0.15);
    addLathe(group, [
      [0.044, 0], [0.049, 0.02], [0.050, 0.098], [0.044, 0.098], [0.042, 0.018], [0.002, 0.014]
    ], 22, mugMat, 0.12, surfY + 0.009, 0.15);
    const handle = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.028, 0.007, 10, 18, Math.PI)), mugMat);
    handle.rotation.z = -Math.PI * 0.5;
    handle.position.set(0.168, surfY + 0.058, 0.15);
    group.add(handle);
    addCyl(group, 0.043, 0.043, 0.006, 18, coffeeMat, 0.12, surfY + 0.088, 0.15);

    // Miniature terracotta potted green succulent rosette
    const px = 0.42, pz = -0.06;
    addLathe(group, [
      [0.056, 0], [0.080, 0.105], [0.088, 0.112], [0.088, 0.136], [0.074, 0.136], [0.070, 0.10]
    ], 22, potMat, px, surfY, pz);
    addCyl(group, 0.072, 0.072, 0.016, 16, new THREE.MeshStandardMaterial({ color: 0x473322, roughness: 0.95 }), px, surfY + 0.118, pz);
    const petGeo = HP.createSculptedPetalGeo(0.068, 0.044, 0.014, 0.006, 5, 3);
    const rings = [{ n: 9, tilt: 1.15, sc: 1.0, y: 0.128 }, { n: 7, tilt: 0.78, sc: 0.78, y: 0.136 }, { n: 5, tilt: 0.42, sc: 0.54, y: 0.144 }];
    rings.forEach((rg, ri) => {
      for (let i = 0; i < rg.n; i++) {
        const a = (i / rg.n) * Math.PI * 2 + ri * 0.45;
        const leaf = new THREE.Mesh(petGeo, succMat);
        leaf.rotation.order = "YXZ";
        leaf.rotation.y = a;
        leaf.rotation.x = rg.tilt;
        leaf.scale.setScalar(rg.sc);
        leaf.position.set(px + Math.sin(a) * 0.012, surfY + rg.y, pz + Math.cos(a) * 0.012);
        group.add(leaf);
      }
    });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. BOOKSHELF — Tall Arched-Crown Honey-Walnut 5-Tier Country Bookcase
  // =========================================================================
  function buildBookshelf() {
    const group = new THREE.Group();
    const r = H.mulberry32(1130);
    addOakPlinth(group, 1.22, 0.96, 1131);

    const walnut = oakMat("#7b5130", 1132, { roughness: 0.54 });
    const walnutDark = oakMat("#5d3b20", 1133, { roughness: 0.60 });
    const beadTex = H.makePlankTexture("#6c472a", { seed: 1134, boards: 14, repX: 2, repY: 1 });
    const beadMat = new THREE.MeshStandardMaterial({ map: beadTex, roughness: 0.68 });
    const brass = brassMat();
    const pageMat = new THREE.MeshStandardMaterial({ color: 0xf2e8d2, roughness: 0.88 });
    const potMat = ceramicMat(0x6c8d7a, 0.22);

    const w = 1.18, d = 0.39, h = 1.94;
    // Recessed vertical beadboard back panel
    addRawBox(group, w - 0.05, h - 0.10, 0.026, beadMat, 0, GROUND_Y + h * 0.5 + 0.02, -d * 0.5 + 0.018);
    // Side walls + fluted vertical front pilasters
    for (const sx of [-1, 1]) {
      addBox(group, 0.044, h, d, walnut, sx * (w * 0.5 - 0.022), GROUND_Y + h * 0.5, 0);
      addBox(group, 0.068, h - 0.04, 0.028, walnutDark, sx * (w * 0.5 - 0.032), GROUND_Y + h * 0.5, d * 0.5 + 0.008);
    }

    // Scalloped bottom kick skirt
    const skShape = new THREE.Shape();
    skShape.moveTo(-w * 0.46, 0.14);
    skShape.lineTo(w * 0.46, 0.14);
    skShape.lineTo(w * 0.46, 0);
    skShape.quadraticCurveTo(0, 0.085, -w * 0.46, 0);
    skShape.closePath();
    const skirt = new THREE.Mesh(new THREE.ExtrudeGeometry(skShape, { depth: 0.032, bevelEnabled: false }), walnutDark);
    skirt.position.set(0, GROUND_Y, d * 0.5 - 0.022);
    group.add(skirt);

    // 5 sturdy chamfered shelf boards
    const shelfYs = [0.15, 0.55, 0.94, 1.33, 1.72];
    shelfYs.forEach((sy) => {
      addBox(group, w - 0.04, 0.036, d - 0.01, walnut, 0, GROUND_Y + sy, 0.004);
    });
    // Top cap + molded overhanging cornice + arched crown pediment
    const topY = GROUND_Y + h;
    addBox(group, w + 0.08, 0.044, d + 0.07, walnutDark, 0, topY + 0.02, 0.018);
    addBox(group, w + 0.16, 0.052, d + 0.13, walnut, 0, topY + 0.066, 0.030);
    const archShape = new THREE.Shape();
    archShape.moveTo(-w * 0.54, 0);
    archShape.bezierCurveTo(-w * 0.34, 0.02, -w * 0.22, 0.24, 0, 0.25);
    archShape.bezierCurveTo(w * 0.22, 0.24, w * 0.34, 0.02, w * 0.54, 0);
    archShape.closePath();
    const crown = new THREE.Mesh(new THREE.ExtrudeGeometry(archShape, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.010, bevelSegments: 3 }), walnutDark);
    crown.position.set(0, topY + 0.085, d * 0.5 - 0.02);
    group.add(crown);
    addBox(group, 0.078, 0.11, 0.072, walnut, 0, topY + 0.29, d * 0.5 + 0.008);

    // Pack exactly 42 varied-height, thickness & slightly leaning colorful hardcover books across 4 shelves (wrapped in HP.raw)
    const palette = [0x7e2427, 0x223956, 0x295238, 0xb8862e, 0xeae0c9, 0x5c3349, 0x355f68, 0x8f4628];
    const perShelf = [12, 11, 10, 9]; // sum = 42
    const unitBox = raw(() => new THREE.BoxGeometry(1, 1, 1));
    const coverBox = new THREE.BoxGeometry(1, 1, 1);
    const coverInst = new THREE.InstancedMesh(coverBox, new THREE.MeshStandardMaterial({ roughness: 0.62 }), 42);
    const pageInst = new THREE.InstancedMesh(unitBox, pageMat, 42);
    const bandInst = new THREE.InstancedMesh(unitBox, brass, 84);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let bi = 0;

    for (let s = 0; s < 4; s++) {
      const cnt = perShelf[s];
      const baseY = GROUND_Y + shelfYs[s] + 0.019;
      let cursorX = -w * 0.5 + 0.09;
      for (let k = 0; k < cnt; k++) {
        const thick = 0.036 + r() * 0.034;
        const bh = 0.20 + r() * 0.125;
        const bd = 0.19 + r() * 0.07;
        const lean = (k === cnt - 1 && s % 2 === 0) ? -0.22 : (r() - 0.5) * 0.055;
        const bx = cursorX + thick * 0.5 + (lean < -0.1 ? 0.035 : 0);
        const by = baseY + bh * 0.5 * Math.cos(lean);
        const bz = 0.01 + (r() - 0.5) * 0.04;
        cursorX += thick + 0.006 + (r() < 0.15 ? 0.012 : 0);

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, 0, lean);
        dummy.scale.set(thick, bh, bd);
        dummy.updateMatrix();
        coverInst.setMatrixAt(bi, dummy.matrix);
        col.setHex(palette[(bi * 3 + Math.floor(r() * 3)) % palette.length]);
        col.offsetHSL(0, (r() - 0.5) * 0.06, (r() - 0.5) * 0.07);
        coverInst.setColorAt(bi, col);

        // Recessed cream page block hint
        dummy.position.set(bx, by, bz - 0.008);
        dummy.scale.set(thick * 0.80, bh * 0.94, bd * 0.96);
        dummy.updateMatrix();
        pageInst.setMatrixAt(bi, dummy.matrix);

        // Twin delicate gold spine bands
        for (let g = 0; g < 2; g++) {
          const gy = by + (g === 0 ? 0.28 : -0.28) * bh;
          dummy.position.set(bx - Math.sin(lean) * (g === 0 ? 0.28 : -0.28) * bh, gy, bz + bd * 0.5 + 0.0015);
          dummy.scale.set(thick * 0.92, 0.010, 0.004);
          dummy.updateMatrix();
          bandInst.setMatrixAt(bi * 2 + g, dummy.matrix);
        }
        bi++;
      }
    }
    coverInst.instanceMatrix.needsUpdate = true;
    coverInst.instanceColor.needsUpdate = true;
    pageInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    group.add(coverInst, pageInst, bandInst);

    // Tiny brass L-bookends with finial orbs on shelves 2 & 3
    for (const [bx, sy] of [[0.32, shelfYs[1]], [0.24, shelfYs[2]]]) {
      const by = GROUND_Y + sy + 0.018;
      addBox(group, 0.014, 0.14, 0.11, brass, bx, by + 0.07, 0.02);
      addBox(group, 0.09, 0.010, 0.11, brass, bx + 0.04, by + 0.005, 0.02);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.030, 14, 10), brass);
      orb.position.set(bx + 0.042, by + 0.042, 0.02);
      group.add(orb);
    }
    // Glazed stoneware pot with trailing emerald ivy on top shelf right corner
    const potY = GROUND_Y + shelfYs[3] + 0.018;
    addLathe(group, [[0.056, 0], [0.086, 0.06], [0.080, 0.14], [0.064, 0.16]], 20, potMat, 0.36, potY, 0.04);
    addTrailingIvy(group, 0.36, potY + 0.15, 0.04, 4, 1138);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. FIREPLACE — Dressed-Stone Hearth Chimney & Carved Cream Georgian Mantel
  // =========================================================================
  function buildFireplace() {
    const group = new THREE.Group();
    const idleParts = [];
    addOakPlinth(group, 1.48, 1.10, 1140);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: H.makeStoneTexture("#9c9589", { seed: 1141, mortar: "#6c665c", rows: 9, cols: 6, repX: 1.5, repY: 2.0 }),
      roughness: 0.90
    });
    const firebrickMat = new THREE.MeshStandardMaterial({
      map: H.makeStoneTexture("#4c3329", { seed: 1142, mortar: "#281c17", rows: 8, cols: 5 }),
      roughness: 0.92
    });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.56, metalness: 0.08 });
    const cream = paintedWoodMat("#f4ede0", 1143, 0.44);
    const creamTrim = paintedWoodMat("#e7decb", 1144, 0.48);
    const iron = ironMat();
    const brass = brassMat();
    const barkMat = oakMat("#5a3b24", 1145, { roughness: 0.92 });
    const emberMat = new THREE.MeshStandardMaterial({ color: 0x481409, emissive: 0xff4b0c, emissiveIntensity: 1.85, roughness: 0.85 });

    // Thick projecting beveled dark slate hearth floor pad
    addBox(group, 1.66, 0.095, 0.96, slateMat, 0, GROUND_Y + 0.046, 0.10);
    const hTop = GROUND_Y + 0.094;

    // Dressed-stone chimney breast behind & rising tall above mantel
    addBox(group, 1.38, 1.18, 0.46, stoneMat, 0, hTop + 0.59, -0.18);
    addBox(group, 1.18, 1.06, 0.40, stoneMat, 0, hTop + 1.66, -0.21);
    addBox(group, 1.28, 0.072, 0.46, stoneMat, 0, hTop + 2.20, -0.21);

    // Dark recessed firebrick firebox interior
    const fbW = 0.78, fbH = 0.68;
    addRawBox(group, fbW, fbH, 0.04, firebrickMat, 0, hTop + fbH * 0.5, -0.26);
    addRawBox(group, 0.04, fbH, 0.34, firebrickMat, -fbW * 0.5, hTop + fbH * 0.5, -0.10);
    addRawBox(group, 0.04, fbH, 0.34, firebrickMat, fbW * 0.5, hTop + fbH * 0.5, -0.10);
    addBox(group, fbW + 0.12, 0.06, 0.14, slateMat, 0, hTop + fbH + 0.03, 0.06);
    for (const sx of [-1, 1]) {
      addBox(group, 0.12, fbH, 0.14, slateMat, sx * (fbW * 0.5 + 0.05), hTop + fbH * 0.5, 0.06);
    }

    // Iron basket grate, glowing crimson-orange ember coals & stacked oak logs
    const grateZ = -0.02;
    addRawBox(group, 0.54, 0.024, 0.28, iron, 0, hTop + 0.08, grateZ);
    for (const sx of [-1, 1]) {
      addCyl(group, 0.016, 0.020, 0.19, 10, iron, sx * 0.27, hTop + 0.095, grateZ + 0.14);
      const fin = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.028, 12, 8)), brass);
      fin.position.set(sx * 0.27, hTop + 0.205, grateZ + 0.14);
      group.add(fin);
    }
    for (let i = 0; i < 6; i++) {
      addRawBox(group, 0.016, 0.13, 0.016, iron, -0.22 + (i / 5) * 0.44, hTop + 0.14, grateZ + 0.14, 0.22, 0, 0);
    }
    addRawBox(group, 0.54, 0.018, 0.018, iron, 0, hTop + 0.18, grateZ + 0.16);

    const r = H.mulberry32(1146);
    const coalGeo = raw(() => new THREE.DodecahedronGeometry(0.046, 0));
    const coalInst = new THREE.InstancedMesh(coalGeo, emberMat, 18);
    const dm = new THREE.Object3D();
    for (let i = 0; i < 18; i++) {
      dm.position.set((r() - 0.5) * 0.42, hTop + 0.105 + r() * 0.048, grateZ + (r() - 0.5) * 0.20);
      dm.rotation.set(r() * 3, r() * 3, r() * 3);
      dm.scale.set(0.8 + r() * 0.6, 0.55 + r() * 0.45, 0.8 + r() * 0.5);
      dm.updateMatrix();
      coalInst.setMatrixAt(i, dm.matrix);
    }
    coalInst.instanceMatrix.needsUpdate = true;
    group.add(coalInst);

    // Stacked firewood logs
    [
      { x: 0, y: 0.16, z: grateZ + 0.03, rx: 0, ry: 0.14, rz: Math.PI * 0.48, len: 0.48, rad: 0.052 },
      { x: -0.04, y: 0.20, z: grateZ - 0.04, rx: 0, ry: -0.24, rz: Math.PI * 0.53, len: 0.45, rad: 0.048 },
      { x: 0.05, y: 0.23, z: grateZ + 0.0, rx: 0.25, ry: 0.32, rz: Math.PI * 0.42, len: 0.40, rad: 0.044 }
    ].forEach((lg) => {
      addCyl(group, lg.rad * 0.9, lg.rad, lg.len, 12, barkMat, lg.x, hTop + lg.y, lg.z, lg.rx, lg.ry, lg.rz);
    });

    // Shimmering translucent 3D stylized golden-amber flame tongues (idleParts)
    const flameColors = [
      { c: 0xff5a12, e: 0xff3b00, o: 0.84, s: 1.0 },
      { c: 0xff9f1a, e: 0xff7b00, o: 0.86, s: 0.84 },
      { c: 0xffe66d, e: 0xffc933, o: 0.92, s: 0.58 }
    ];
    for (let f = 0; f < 7; f++) {
      const fx = (f - 3) * 0.062 + (r() - 0.5) * 0.025;
      const fz = grateZ + (r() - 0.5) * 0.09;
      const fh = 0.22 + (1 - Math.abs(f - 3) / 3.4) * 0.18;
      const fc = flameColors[f % 3];
      const piv = new THREE.Group();
      piv.position.set(fx, hTop + 0.19, fz);
      const fGeo = raw(() => new THREE.ConeGeometry(0.056 * fc.s, fh, 12, 4));
      const fp = fGeo.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const py = fp.getY(i) + fh * 0.5;
        const t = py / fh;
        fp.setX(i, fp.getX(i) + Math.sin(t * Math.PI * 1.6 + f) * 0.024 * t);
      }
      fGeo.computeVertexNormals();
      const fm = new THREE.Mesh(fGeo, new THREE.MeshStandardMaterial({
        color: fc.c, emissive: fc.e, emissiveIntensity: 2.2, transparent: true, opacity: fc.o, roughness: 0.2
      }));
      fm.position.y = fh * 0.5;
      piv.add(fm);
      group.add(piv);
      idleParts.push({ mesh: piv, axis: "z", base: 0, freq: 4.8 + f * 0.7, amp: 0.14, phase: f * 0.9 });
    }

    // Carved cream-painted Georgian wood surround mantel & fluted pilasters
    const surZ = 0.125;
    for (const sx of [-1, 1]) {
      const px = sx * 0.58;
      addBox(group, 0.22, 0.14, 0.18, creamTrim, px, hTop + 0.07, surZ);
      addBox(group, 0.18, 0.72, 0.14, cream, px, hTop + 0.50, surZ);
      for (const fl of [-0.045, 0, 0.045]) {
        addRawBox(group, 0.016, 0.62, 0.016, creamTrim, px + fl, hTop + 0.50, surZ + 0.072);
      }
      // Corner rosette medallion block
      addBox(group, 0.21, 0.21, 0.16, creamTrim, px, hTop + 0.95, surZ + 0.008);
      const ros = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.058, 0.012, 8, 20)), cream);
      ros.position.set(px, hTop + 0.95, surZ + 0.092);
      group.add(ros);
    }
    // Frieze & deep stepped crown mantel shelf
    addBox(group, 1.02, 0.22, 0.14, cream, 0, hTop + 0.95, surZ);
    addBox(group, 0.32, 0.12, 0.032, creamTrim, 0, hTop + 0.95, surZ + 0.075);
    addBox(group, 1.50, 0.055, 0.28, creamTrim, 0, hTop + 1.09, surZ + 0.04);
    addBox(group, 1.62, 0.068, 0.34, cream, 0, hTop + 1.145, surZ + 0.06);

    // Vintage arched brass mantel clock + twin tall taper candles
    const mTop = hTop + 1.18;
    const mcShape = makeRoundedRectShape(0.24, 0.20, 0.09);
    const mcGeo = new THREE.ExtrudeGeometry(mcShape, { depth: 0.10, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.010, bevelSegments: 2 });
    const mc = new THREE.Mesh(mcGeo, oakMat("#54331d", 1148));
    mc.position.set(0, mTop + 0.11, surZ + 0.01);
    group.add(mc);
    const mDial = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.068, 22)), new THREE.MeshStandardMaterial({ map: makeClockDialTex(true, ""), roughness: 0.32 }));
    mDial.position.set(0, mTop + 0.12, surZ + 0.124);
    group.add(mDial);
    const mBez = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.070, 0.009, 10, 24)), brass);
    mBez.position.set(0, mTop + 0.12, surZ + 0.124);
    group.add(mBez);
    addCandle(group, 0.015, 0.22, brass, -0.54, mTop, surZ + 0.08, idleParts, 0.5);
    addCandle(group, 0.015, 0.22, brass, 0.54, mTop, surZ + 0.08, idleParts, 2.1);

    // Gilt-framed cozy painted landscape canvas mounted above on chimney breast
    const picY = hTop + 1.72, picZ = -0.005;
    addBox(group, 0.84, 0.62, 0.052, brass, 0, picY, picZ);
    const canvas = new THREE.Mesh(
      raw(() => new THREE.PlaneGeometry(0.72, 0.50)),
      new THREE.MeshStandardMaterial({ map: makeLandscapePaintingTex(), roughness: 0.55 })
    );
    canvas.position.set(0, picY, picZ + 0.030);
    group.add(canvas);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 15. WALL CLOCK — Carved Mahogany Regulator Gallery Pendulum Wall Clock
  // =========================================================================
  function buildWallClock() {
    const group = new THREE.Group();
    const idleParts = [];
    addOakPlinth(group, 1.04, 0.86, 1150);

    const wainscot = paintedWoodMat("#e8dec9", 1151, 0.60);
    const oakTrim = oakMat("#a97542", 1152, { roughness: 0.56 });
    const mahog = oakMat("#5a2219", 1153, { roughness: 0.32 });
    const mahogDark = new THREE.MeshStandardMaterial({ color: 0x38130d, roughness: 0.36 });
    const brass = brassMat();
    const handMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.26, metalness: 0.82 });

    // Neat compact wainscot oak display backing panel with braced easel feet
    addBox(group, 1.24, 1.88, 0.075, wainscot, 0, GROUND_Y + 0.94, -0.14);
    addBox(group, 1.32, 0.14, 0.11, oakTrim, 0, GROUND_Y + 0.07, -0.14);
    addBox(group, 1.34, 0.068, 0.13, oakTrim, 0, GROUND_Y + 1.90, -0.14);
    for (const sx of [-1, 1]) {
      addBox(group, 0.06, 1.82, 0.095, oakTrim, sx * 0.60, GROUND_Y + 0.95, -0.14);
      addBox(group, 0.08, 0.12, 0.42, oakTrim, sx * 0.46, GROUND_Y + 0.06, -0.22);
      addBox(group, 0.06, 0.85, 0.06, oakTrim, sx * 0.46, GROUND_Y + 0.46, -0.29, 0.32, 0, 0);
    }

    // Mahogany regulator gallery pendulum clock body
    const cZ = -0.02;
    const dialY = GROUND_Y + 1.32;
    addBox(group, 0.56, 0.56, 0.17, mahog, 0, dialY, cZ - 0.005);
    addBox(group, 0.42, 0.68, 0.15, mahog, 0, GROUND_Y + 0.72, cZ - 0.01);
    addRawBox(group, 0.30, 0.56, 0.02, mahogDark, 0, GROUND_Y + 0.72, cZ + 0.015);

    // Fluted slender side columns framing dial & pendulum case
    for (const sx of [-1, 1]) {
      addLathe(group, [[0.024, 0], [0.028, 0.04], [0.020, 0.08], [0.022, 0.52], [0.020, 0.56], [0.029, 0.60]], 16, mahogDark, sx * 0.215, GROUND_Y + 0.42, cZ + 0.065);
      addLathe(group, [[0.026, 0], [0.030, 0.04], [0.023, 0.48], [0.032, 0.54]], 16, mahogDark, sx * 0.285, dialY - 0.27, cZ + 0.075);
    }

    // Arched crest bonnet pediment + 3 turned brass finials
    addBox(group, 0.66, 0.052, 0.22, mahogDark, 0, dialY + 0.30, cZ + 0.01);
    const archS = new THREE.Shape();
    archS.moveTo(-0.30, 0);
    archS.quadraticCurveTo(0, 0.28, 0.30, 0);
    archS.closePath();
    const bonnet = new THREE.Mesh(new THREE.ExtrudeGeometry(archS, { depth: 0.17, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 3 }), mahog);
    bonnet.position.set(0, dialY + 0.32, cZ - 0.08);
    group.add(bonnet);
    const finialPts = [[0.022, 0], [0.012, 0.03], [0.032, 0.068], [0.018, 0.105], [0.004, 0.145]];
    addLathe(group, finialPts, 18, brass, 0, dialY + 0.48, cZ + 0.02);
    for (const sx of [-1, 1]) {
      const f = addLathe(group, finialPts, 14, brass, sx * 0.27, dialY + 0.325, cZ + 0.02, true);
      f.scale.setScalar(0.75);
    }

    // Lower scalloped apron & hanging turned drop finials
    addBox(group, 0.48, 0.055, 0.19, mahogDark, 0, GROUND_Y + 0.37, cZ + 0.01);
    const dropPts = [[0.004, 0], [0.024, 0.05], [0.014, 0.09], [0.028, 0.12]];
    addLathe(group, dropPts, 16, mahogDark, 0, GROUND_Y + 0.23, cZ + 0.02);
    for (const sx of [-1, 1]) {
      const df = addLathe(group, dropPts, 14, brass, sx * 0.19, GROUND_Y + 0.26, cZ + 0.05, true);
      df.scale.setScalar(0.72);
    }

    // Large crisp circular painted ivory Roman-numeral dial face + brass bezel
    const dialTex = makeClockDialTex(true, "REGULATOR");
    const dialFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.242, 40),
      new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.30 })
    );
    dialFace.position.set(0, dialY, cZ + 0.112);
    group.add(dialFace);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.246, 0.024, 16, 44), brass);
    bezel.position.set(0, dialY, cZ + 0.118);
    group.add(bezel);

    // Rotating ornate dark spade hour & minute hands (idleParts)
    const hrPiv = new THREE.Group();
    hrPiv.position.set(0, dialY, cZ + 0.124);
    hrPiv.rotation.z = 0.55;
    addRawBox(hrPiv, 0.016, 0.125, 0.005, handMat, 0, 0.052, 0);
    const hrSpade = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.018, 4)), handMat);
    hrSpade.position.set(0, 0.105, 0.003);
    hrPiv.add(hrSpade);
    group.add(hrPiv);
    idleParts.push({ mesh: hrPiv, axis: "z", base: 0.55, spin: -0.025 });

    const minPiv = new THREE.Group();
    minPiv.position.set(0, dialY, cZ + 0.111);
    minPiv.rotation.z = -0.82;
    addRawBox(minPiv, 0.011, 0.185, 0.005, handMat, 0, 0.080, 0);
    const minSpade = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.014, 4)), handMat);
    minSpade.position.set(0, 0.162, 0.003);
    minPiv.add(minSpade);
    group.add(minPiv);
    idleParts.push({ mesh: minPiv, axis: "z", base: -0.82, spin: -0.30 });

    const pin = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.014, 12, 10)), brass);
    pin.position.set(0, dialY, cZ + 0.116);
    group.add(pin);

    // Swinging brass disc pendulum inside recessed glazed chamber (idleParts)
    const pendPiv = new THREE.Group();
    pendPiv.position.set(0, GROUND_Y + 0.99, cZ + 0.052);
    addCyl(pendPiv, 0.006, 0.006, 0.44, 10, brass, 0, -0.22, 0);
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.086, 26, 16), brass);
    bob.scale.set(1.0, 1.0, 0.30);
    bob.position.y = -0.44;
    pendPiv.add(bob);
    group.add(pendPiv);
    idleParts.push({ mesh: pendPiv, axis: "z", base: 0, freq: 2.35, amp: 0.15, phase: 0 });

    // Glazed lower viewing door frame & clearcoat glass pane
    const dZ = cZ + 0.090;
    addBox(group, 0.34, 0.036, 0.026, mahog, 0, GROUND_Y + 0.99, dZ);
    addBox(group, 0.34, 0.036, 0.026, mahog, 0, GROUND_Y + 0.45, dZ);
    addBox(group, 0.036, 0.56, 0.026, mahog, -0.155, GROUND_Y + 0.72, dZ);
    addBox(group, 0.036, 0.56, 0.026, mahog, 0.155, GROUND_Y + 0.72, dZ);
    const pane = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.28, 0.50)), glassMat(0xeaf5fa, 0.24));
    pane.position.set(0, GROUND_Y + 0.72, dZ + 0.002);
    group.add(pane);
    const dialGlass = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.24, 32)), glassMat(0xf4fafc, 0.16));
    dialGlass.position.set(0, dialY, cZ + 0.120);
    group.add(dialGlass);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 16. FLOOR LAMP — Vintage Turned Antique-Brass & Walnut Standing Lamp
  // =========================================================================
  function buildFloorLamp() {
    const group = new THREE.Group();
    addOakPlinth(group, 0.92, 0.92, 1160);

    const brass = new THREE.MeshStandardMaterial({ color: 0xc99c42, roughness: 0.26, metalness: 0.88 });
    const brassDark = new THREE.MeshStandardMaterial({ color: 0x9c762e, roughness: 0.34, metalness: 0.84 });
    const walnut = oakMat("#4f2f1a", 1161, { roughness: 0.40 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff8df, emissive: 0xffd578, emissiveIntensity: 2.5, roughness: 0.15 });

    // Heavy stepped weighted beveled circular base with turned walnut tier
    addLathe(group, [
      [0.29, 0.00], [0.295, 0.024], [0.265, 0.044], [0.235, 0.056],
      [0.215, 0.072], [0.16, 0.095], [0.088, 0.128], [0.052, 0.165], [0.036, 0.20]
    ], 38, brass, 0, GROUND_Y, 0);
    addLathe(group, [
      [0.228, 0.056], [0.206, 0.082], [0.152, 0.104], [0.140, 0.104]
    ], 36, walnut, 0, GROUND_Y + 0.004, 0);

    // Slender tapered ringed brass column + walnut turned mid-barrel grip + twin decorative bead collars
    addLathe(group, [
      [0.032, 0.19], [0.026, 0.42], [0.042, 0.46], [0.025, 0.50], [0.023, 0.72]
    ], 24, brass, 0, GROUND_Y, 0);
    addLathe(group, [
      [0.028, 0.72], [0.046, 0.80], [0.052, 0.92], [0.044, 1.04], [0.028, 1.12]
    ], 28, walnut, 0, GROUND_Y, 0);
    addLathe(group, [
      [0.026, 1.12], [0.042, 1.155], [0.022, 1.19], [0.019, 1.56],
      [0.036, 1.60], [0.020, 1.64], [0.022, 1.82]
    ], 24, brass, 0, GROUND_Y, 0);
    // Decorative brass socket cluster & warm glowing pearl bulb
    const bulbY = GROUND_Y + 1.89;
    addCyl(group, 0.034, 0.028, 0.075, 18, brassDark, 0, bulbY - 0.04, 0);
    const bulb = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.052, 18, 14)), bulbMat);
    bulb.scale.set(0.88, 1.18, 0.88);
    bulb.position.y = bulbY + 0.025;
    group.add(bulb);

    // Delicate arched brass shade harp wire + spider struts
    const harpPts = [
      new THREE.Vector3(-0.024, bulbY - 0.055, 0),
      new THREE.Vector3(-0.125, bulbY + 0.02, 0),
      new THREE.Vector3(-0.115, bulbY + 0.19, 0),
      new THREE.Vector3(0, bulbY + 0.255, 0),
      new THREE.Vector3(0.115, bulbY + 0.19, 0),
      new THREE.Vector3(0.125, bulbY + 0.02, 0),
      new THREE.Vector3(0.024, bulbY - 0.055, 0)
    ];
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(harpPts), 30, 0.0055, 8, false), brass));
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2;
      addRawBox(group, 0.006, 0.006, 0.23, brassDark, Math.sin(a) * 0.115, bulbY + 0.245, Math.cos(a) * 0.115, 0, a, 0);
    }

    // Twin fine dangling brass pull-chains with acorn finial drops
    const beadGeo = raw(() => new THREE.SphereGeometry(0.0046, 8, 6));
    const beads = [];
    for (const [sx, len] of [[-0.068, 0.22], [0.068, 0.16]]) {
      const n = Math.round(len / 0.011);
      for (let i = 0; i < n; i++) {
        beads.push([sx, bulbY - 0.045 - i * 0.011, 0.015]);
      }
      addLathe(group, [[0.002, 0], [0.013, 0.016], [0.012, 0.032], [0.004, 0.042]], 12, brass, sx, bulbY - 0.045 - len - 0.036, 0.015, true);
    }
    const bInst = new THREE.InstancedMesh(beadGeo, brass, beads.length);
    const dm = new THREE.Object3D();
    beads.forEach(([bx, by, bz], i) => {
      dm.position.set(bx, by, bz);
      dm.updateMatrix();
      bInst.setMatrixAt(i, dm.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);

    // Classic flared warm translucent glowing pleated ivory-linen lampshade
    const rSegs = 96, hSegs = 12;
    const pleats = 32;
    const shH = 0.44, rTop = 0.225, rBot = 0.395;
    const shadeGeo = raw(() => new THREE.CylinderGeometry(rTop, rBot, shH, rSegs, hSegs, true));
    const sp = shadeGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
      const ang = Math.atan2(z, x);
      const rad = Math.hypot(x, z);
      const v = (y + shH * 0.5) / shH; // 0 bot -> 1 top
      const bell = Math.sin(v * Math.PI) * -0.022;
      const pleat = Math.sin(ang * pleats) * (0.012 - v * 0.004);
      const nr = rad + bell + pleat;
      sp.setXYZ(i, Math.cos(ang) * nr, y, Math.sin(ang) * nr);
    }
    shadeGeo.computeVertexNormals();

    const shadeTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#f7e7c4");
      g.addColorStop(0.45, "#fff4d9");
      g.addColorStop(0.72, "#ffe8b4");
      g.addColorStop(1, "#f4ddb0");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = "rgba(165, 125, 68, 0.14)";
        ctx.fillRect(x, 0, 2, h);
      }
    });
    const shadeMat = new THREE.MeshStandardMaterial({
      map: shadeTex,
      emissive: new THREE.Color(0xffbe5e),
      emissiveIntensity: 0.58,
      roughness: 0.76,
      side: THREE.DoubleSide
    });
    const shade = new THREE.Mesh(shadeGeo, shadeMat);
    shade.position.y = bulbY + 0.04;
    group.add(shade);

    // Rolled gold grosgrain trim bands + top turned brass cap finial
    const topTrim = new THREE.Mesh(new THREE.TorusGeometry(rTop, 0.011, 12, 48), brassDark);
    topTrim.rotation.x = Math.PI * 0.5;
    topTrim.position.y = bulbY + 0.04 + shH * 0.5;
    group.add(topTrim);
    const botTrim = new THREE.Mesh(new THREE.TorusGeometry(rBot, 0.013, 12, 56), brassDark);
    botTrim.rotation.x = Math.PI * 0.5;
    botTrim.position.y = bulbY + 0.04 - shH * 0.5;
    group.add(botTrim);
    addLathe(group, [[0.022, 0], [0.012, 0.02], [0.026, 0.05], [0.010, 0.08], [0.002, 0.10]], 18, brass, 0, bulbY + 0.258, 0);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 17. CARPET — Artisan Woven Persian-Country Medallion Area Rug with Fringes
  // =========================================================================
  function buildCarpet() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.68, 1.28, 1170, 72);

    const rugW = 2.66, rugD = 1.92, thick = 0.020;
    const rugTex = makePersianRugTex();
    const rugMat = new THREE.MeshStandardMaterial({
      map: rugTex,
      roughness: 0.90,
      metalness: 0.0
    });
    const backMat = new THREE.MeshStandardMaterial({ color: 0xcabaa0, roughness: 0.95 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d2b44, roughness: 0.88 });
    const fringeMat = new THREE.MeshStandardMaterial({ color: 0xf4ead6, roughness: 0.86 });

    // Subdivided cloth rug slab with gentle micro-ripple thickness above GROUND_Y
    const nx = 64, nz = 46;
    const topGeo = raw(() => new THREE.BoxGeometry(rugW, thick, rugD, nx, 2, nz));
    const pos = topGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ux = x / (rugW * 0.5);
      const uz = z / (rugD * 0.5);
      const edgeEnv = Math.min(1, (1 - Math.abs(ux)) * 14, (1 - Math.abs(uz)) * 14);
      const ripple = (Math.sin(x * 3.8 + z * 1.4) * 0.0038 + Math.cos(z * 4.6 - x * 1.7) * 0.0030) * (0.35 + 0.65 * Math.abs(ux));
      const bevelY = y > 0 ? y * (0.38 + 0.62 * Math.sqrt(Math.max(0, edgeEnv))) : y;
      pos.setY(i, Math.max(-thick * 0.5, bevelY + ripple));
    }
    topGeo.computeVertexNormals();
    const rug = new THREE.Mesh(topGeo, [trimMat, trimMat, rugMat, backMat, trimMat, trimMat]);
    rug.position.set(0, GROUND_Y + thick * 0.5 + 0.002, 0);
    group.add(rug);

    // Subtle overcast woven selvedge cord edging along both long sides
    for (const sz of [-1, 1]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, rugW, 14, 16), trimMat);
      cord.rotation.z = Math.PI * 0.5;
      cord.position.set(0, GROUND_Y + 0.011, sz * (rugD * 0.5));
      group.add(cord);
    }
    // Bound ivory heading bar on both short ends
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, rugD, 12, 14), fringeMat);
      bar.rotation.x = Math.PI * 0.5;
      bar.position.set(sx * (rugW * 0.5 + 0.004), GROUND_Y + 0.0095, 0);
      group.add(bar);
    }

    // Rows of fine instanced silky ivory twisted fringe tassels lining both short ends (HP.raw)
    const r = H.mulberry32(1172);
    const perSide = 68;
    const tasselGeo = raw(() => new THREE.CylinderGeometry(0.0038, 0.0056, 0.145, 7, 2));
    tasselGeo.rotateZ(Math.PI * 0.5);
    const knotGeo = raw(() => new THREE.SphereGeometry(0.0068, 7, 5));
    const tInst = new THREE.InstancedMesh(tasselGeo, fringeMat, perSide * 2);
    const kInst = new THREE.InstancedMesh(knotGeo, fringeMat, perSide * 2);
    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    let idx = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const fz = -rugD * 0.488 + (i / (perSide - 1)) * (rugD * 0.976);
        const lenSc = 0.88 + r() * 0.24;
        const yaw = (r() - 0.5) * 0.16;
        dm.position.set(sx * (rugW * 0.5 + 0.012), GROUND_Y + 0.007, fz);
        dm.rotation.set(0, 0, 0);
        dm.scale.setScalar(1);
        dm.updateMatrix();
        kInst.setMatrixAt(idx, dm.matrix);

        dm.position.set(sx * (rugW * 0.5 + 0.012 + 0.072 * lenSc), GROUND_Y + 0.0055, fz + Math.sin(yaw) * 0.035);
        dm.rotation.set(0, yaw, 0);
        dm.scale.set(lenSc, 0.85, 1.0);
        dm.updateMatrix();
        tInst.setMatrixAt(idx, dm.matrix);
        const v = 0.92 + r() * 0.08;
        col.setRGB(v, v * 0.97, v * 0.91);
        tInst.setColorAt(idx, col);
        idx++;
      }
    }
    tInst.instanceMatrix.needsUpdate = true;
    tInst.instanceColor.needsUpdate = true;
    kInst.instanceMatrix.needsUpdate = true;
    group.add(kInst, tInst);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. CURTAINS — Framed Cottage Window with Sinusoidally-Pleated Tieback Drapes
  // =========================================================================
  function createPleatedCurtainPanel(side, width, height, pinchFrac = 0.40) {
    // side: -1 left panel, +1 right panel; origin x=0 is outer edge, extends inward toward -side * width
    const nx = 44, ny = 48;
    const positions = [];
    const uvs = [];
    const indices = [];
    const folds = 6.5;
    for (let iy = 0; iy <= ny; iy++) {
      const v = iy / ny; // 0 = top rod, 1 = bottom hem
      const y = -v * height;
      const dPinch = (v - (1 - pinchFrac));
      const gather = Math.exp(-(dPinch * dPinch) / 0.048); // strong pinch waist near pinchFrac from bottom
      const flareBot = v > (1 - pinchFrac) ? Math.pow((v - (1 - pinchFrac)) / pinchFrac, 1.35) * 0.14 : 0;
      const curWidth = width * (1.0 - gather * 0.62 + flareBot);
      const outerPull = gather * width * 0.06;
      for (let ix = 0; ix <= nx; ix++) {
        const u = ix / nx; // 0 outer -> 1 inner
        const xLocal = -side * (outerPull + u * curWidth);
        const amp = (0.056 + (1 - v) * 0.010) * (1.0 - gather * 0.35);
        const wave = Math.sin(u * Math.PI * 2 * folds + side * 0.6) * amp;
        const bulge = Math.sin(u * Math.PI) * gather * 0.045;
        const driftZ = Math.pow(v, 1.6) * 0.025 + wave + bulge;
        positions.push(xLocal, y, driftZ);
        uvs.push(u * 2.0, v * 2.8);
      }
    }
    const stride = nx + 1;
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iy * stride + ix;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        if (side === -1) indices.push(a, d, b, b, d, c);
        else indices.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndices(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildCurtains() {
    const group = new THREE.Group();
    const windClusters = [];
    addOakPlinth(group, 1.48, 0.96, 1180);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.82 });
    const trimMat = paintedWoodMat("#faf6ee", 1181, 0.44);
    const iron = ironMat();
    const brass = brassMat();
    const roseMat = new THREE.MeshStandardMaterial({ map: makeLinenTex("#b97478", 1182), roughness: 0.86, side: THREE.DoubleSide });
    const sheerMat = new THREE.MeshStandardMaterial({ color: 0xfaf5ea, roughness: 0.90, transparent: true, opacity: 0.56, side: THREE.DoubleSide });
    const goldCord = new THREE.MeshStandardMaterial({ color: 0xd4a23e, roughness: 0.42, metalness: 0.45 });

    // Compact plastered architectural cottage window backdrop wall + rear base cleats
    const wallW = 2.02, wallH = 2.16, wZ = -0.14;
    addBox(group, 0.36, wallH, 0.11, wallMat, -0.83, GROUND_Y + wallH * 0.5, wZ);
    addBox(group, 0.36, wallH, 0.11, wallMat, 0.83, GROUND_Y + wallH * 0.5, wZ);
    addBox(group, 1.32, 0.56, 0.11, wallMat, 0, GROUND_Y + 0.28, wZ);
    addBox(group, 1.32, 0.34, 0.11, wallMat, 0, GROUND_Y + wallH - 0.17, wZ);
    addBox(group, wallW + 0.08, 0.12, 0.14, trimMat, 0, GROUND_Y + 0.06, wZ);
    addBox(group, wallW + 0.10, 0.06, 0.15, trimMat, 0, GROUND_Y + wallH + 0.02, wZ);
    for (const sx of [-1, 1]) {
      addBox(group, 0.09, 0.10, 0.44, trimMat, sx * 0.84, GROUND_Y + 0.05, wZ - 0.18);
    }

    // Bright sunlit cottage sky-meadow painted glass backdrop inside window recess
    const winSky = new THREE.Mesh(
      raw(() => new THREE.PlaneGeometry(1.26, 1.24)),
      new THREE.MeshStandardMaterial({ map: makeLandscapePaintingTex(), emissive: 0xffeacc, emissiveIntensity: 0.22, roughness: 0.4 })
    );
    winSky.position.set(0, GROUND_Y + 1.19, wZ - 0.04);
    group.add(winSky);
    const winGlass = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(1.26, 1.24)), glassMat(0xdcf0fa, 0.32));
    winGlass.position.set(0, GROUND_Y + 1.19, wZ + 0.01);
    group.add(winGlass);

    // Clearcoat mullioned wooden window sash frame + sill & corbels
    const wy = GROUND_Y + 1.19;
    addBox(group, 1.38, 0.065, 0.14, trimMat, 0, wy + 0.63, wZ + 0.015);
    addBox(group, 1.48, 0.065, 0.20, trimMat, 0, wy - 0.63, wZ + 0.045);
    addBox(group, 0.065, 1.26, 0.14, trimMat, -0.66, wy, wZ + 0.015);
    addBox(group, 0.065, 1.26, 0.14, trimMat, 0.66, wy, wZ + 0.015);
    addRawBox(group, 0.036, 1.22, 0.055, trimMat, 0, wy, wZ + 0.02);
    addRawBox(group, 1.24, 0.032, 0.055, trimMat, 0, wy + 0.21, wZ + 0.02);
    addRawBox(group, 1.24, 0.032, 0.055, trimMat, 0, wy - 0.21, wZ + 0.02);
    for (const sx of [-1, 1]) {
      addBox(group, 0.065, 0.10, 0.11, trimMat, sx * 0.58, wy - 0.71, wZ + 0.07);
    }

    // Dark wrought-iron curtain rod + standoff brackets + ornate sphere finials
    const rodY = GROUND_Y + 1.98, rodZ = wZ + 0.16;
    addCyl(group, 0.019, 0.019, 2.20, 18, iron, 0, rodY, rodZ, 0, 0, Math.PI * 0.5);
    for (const bx of [-0.96, 0, 0.96]) {
      addCyl(group, 0.010, 0.012, 0.14, 10, iron, bx, rodY, rodZ - 0.065, Math.PI * 0.5);
      addCyl(group, 0.028, 0.028, 0.016, 12, iron, bx, rodY, wZ + 0.055, Math.PI * 0.5);
    }
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 14), iron);
      fin.position.set(sx * 1.13, rodY, rodZ);
      group.add(fin);
      const colR = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.026, 0.008, 10, 18)), brass);
      colR.rotation.y = Math.PI * 0.5;
      colR.position.set(sx * 1.075, rodY, rodZ);
      group.add(colR);
    }

    // Airy inner sheer cream voile drapes + brass eyelet rings + sumptuous dusty-rose pleated curtains
    const drapeH = 1.88;
    const ringGeo = raw(() => new THREE.TorusGeometry(0.028, 0.006, 8, 18));
    for (const side of [-1, 1]) {
      const sheer = new THREE.Mesh(createPleatedCurtainPanel(side, 0.56, drapeH - 0.04, 0.25), sheerMat);
      sheer.scale.z = 0.45;
      sheer.position.set(side * 0.68, rodY - 0.04, rodZ - 0.055);
      group.add(sheer);

      const panelPiv = new THREE.Group();
      panelPiv.position.set(side * 0.98, rodY - 0.032, rodZ + 0.015);
      const panel = new THREE.Mesh(createPleatedCurtainPanel(side, 0.72, drapeH, 0.40), roseMat);
      panelPiv.add(panel);
      group.add(panelPiv);
      windClusters.push({ group: panelPiv, baseQuat: panelPiv.quaternion.clone(), amp: 0.014, phase: side > 0 ? 0 : 1.4 });

      for (let i = 0; i < 7; i++) {
        const rx = side * (0.96 - (i / 6) * 0.68);
        const rg = new THREE.Mesh(ringGeo, brass);
        rg.rotation.y = Math.PI * 0.5;
        rg.position.set(rx, rodY, rodZ);
        group.add(rg);
      }

      // Sculpted braided golden-tassel tieback cord wrapping cinched waist
      const ty = rodY - 0.032 - drapeH * 0.60;
      const tieCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.01, ty + 0.03, wZ + 0.07),
        new THREE.Vector3(side * 0.95, ty - 0.02, rodZ + 0.095),
        new THREE.Vector3(side * 0.68, ty - 0.035, rodZ + 0.088),
        new THREE.Vector3(side * 0.66, ty + 0.01, rodZ - 0.035),
        new THREE.Vector3(side * 1.01, ty + 0.03, wZ + 0.07)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(tieCurve, 28, 0.014, 10, true), goldCord));
      // Hanging golden silk tassel
      addLathe(group, [[0.026, 0], [0.020, 0.075], [0.008, 0.105], [0.020, 0.128], [0.006, 0.15]], 16, goldCord, side * 0.67, ty - 0.18, rodZ + 0.055, true);
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. WOODEN SHELVES — Triple-Tier Floating Live-Edge Oak Display Shelves
  // =========================================================================
  function createLiveEdgeShelfGeo(w, thick, d, seed = 1190) {
    const nx = 28, nz = 8;
    const geo = raw(() => new THREE.BoxGeometry(w, thick, d, nx, 2, nz));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (z > d * 0.35) {
        const wave = Math.sin(x * 5.2 + seed) * 0.018 + Math.cos(x * 9.8 - seed * 1.3) * 0.009;
        const slope = (y / (thick * 0.5)) * -0.007;
        pos.setZ(i, z + wave + slope);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildWoodenShelves() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.28, 0.92, 1190);

    const shiplap = new THREE.MeshStandardMaterial({
      map: H.makePlankTexture("#efeae0", { seed: 1191, horizontal: true, boards: 12 }),
      roughness: 0.72
    });
    const frameMat = paintedWoodMat("#dfd8ca", 1192, 0.66);
    const liveOak = oakMat("#a8723d", 1193, { horizontal: true, boards: 2, roughness: 0.50 });
    const barkEdge = new THREE.MeshStandardMaterial({ color: 0x5c3a1f, roughness: 0.86 });
    const iron = ironMat();
    const brass = brassMat();
    const amberGlass = new THREE.MeshPhysicalMaterial({ color: 0xb86218, roughness: 0.10, clearcoat: 1.0, transparent: true, opacity: 0.82 });
    const creamCer = ceramicMat(0xf4eee2, 0.16);
    const sageCer = ceramicMat(0x6d8e7b, 0.20);
    const cobaltCer = ceramicMat(0x3a5c80, 0.18);
    const terraPot = new THREE.MeshStandardMaterial({ color: 0xba603b, roughness: 0.78 });

    // Whitewashed shiplap timber display backing board + rear bracing easel feet
    const bw = 1.56, bh = 1.88, bZ = -0.18;
    addBox(group, bw, bh, 0.068, shiplap, 0, GROUND_Y + bh * 0.5, bZ);
    addBox(group, bw + 0.08, 0.08, 0.095, frameMat, 0, GROUND_Y + 0.04, bZ);
    addBox(group, bw + 0.08, 0.06, 0.095, frameMat, 0, GROUND_Y + bh + 0.02, bZ);
    for (const sx of [-1, 1]) {
      addBox(group, 0.055, bh, 0.09, frameMat, sx * (bw * 0.5 + 0.015), GROUND_Y + bh * 0.5, bZ);
      addBox(group, 0.08, 0.10, 0.44, frameMat, sx * 0.62, GROUND_Y + 0.05, bZ - 0.18);
      addBox(group, 0.05, 0.88, 0.05, frameMat, sx * 0.62, GROUND_Y + 0.48, bZ - 0.28, 0.28, 0, 0);
    }

    // 3 floating live-edge oak tiers supported by 6 curved forged wrought-iron scroll L-brackets
    const shelfYs = [GROUND_Y + 0.56, GROUND_Y + 1.08, GROUND_Y + 1.58];
    const sw = 1.32, sd = 0.29;
    shelfYs.forEach((sy, idx) => {
      const plank = new THREE.Mesh(createLiveEdgeShelfGeo(sw, 0.048, sd, 1194 + idx * 7), [barkEdge, barkEdge, liveOak, liveOak, barkEdge, liveOak]);
      plank.position.set(0, sy, bZ + 0.034 + sd * 0.5);
      group.add(plank);

      for (const sx of [-0.46, 0.46]) {
        const bz0 = bZ + 0.042;
        addRawBox(group, 0.026, 0.22, 0.012, iron, sx, sy - 0.13, bz0);
        addRawBox(group, 0.026, 0.012, 0.23, iron, sx, sy - 0.028, bz0 + 0.115);
        const scroll = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx, sy - 0.21, bz0 + 0.01),
          new THREE.Vector3(sx, sy - 0.13, bz0 + 0.07),
          new THREE.Vector3(sx, sy - 0.075, bz0 + 0.125),
          new THREE.Vector3(sx, sy - 0.032, bz0 + 0.20)
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(scroll, 18, 0.0085, 8, false), iron));
      }
    });

    // Bottom shelf props: speckled ceramic crocks + stacked dinner bowls
    const y0 = shelfYs[0] + 0.024, pZ = bZ + 0.18;
    addLathe(group, [[0.075, 0], [0.088, 0.06], [0.084, 0.22], [0.072, 0.24], [0.082, 0.258]], 22, creamCer, -0.44, y0, pZ);
    addLathe(group, [[0.060, 0], [0.072, 0.05], [0.068, 0.17], [0.060, 0.188]], 20, cobaltCer, -0.24, y0, pZ + 0.02);
    for (let i = 0; i < 4; i++) {
      addLathe(group, [[0.062, 0], [0.105, 0.038], [0.108, 0.054], [0.098, 0.054], [0.058, 0.012]], 22, i % 2 === 0 ? creamCer : sageCer, 0.12, y0 + i * 0.028, pZ, true);
    }
    addLathe(group, [[0.068, 0], [0.084, 0.08], [0.062, 0.16], [0.056, 0.20], [0.070, 0.22]], 20, sageCer, 0.44, y0, pZ);

    // Middle shelf props: amber glass mason spice jars + leaning painted ceramic art plate
    const y1 = shelfYs[1] + 0.024;
    const labelMat = new THREE.MeshStandardMaterial({ color: 0xf6ebd2, roughness: 0.85 });
    for (let j = 0; j < 4; j++) {
      const jx = -0.48 + j * 0.15;
      const jh = j % 2 === 0 ? 0.16 : 0.125;
      addLathe(group, [[0.046, 0], [0.052, 0.02], [0.052, jh - 0.03], [0.038, jh], [0.038, jh + 0.015]], 18, amberGlass, jx, y1, pZ + (j % 2) * 0.02, true);
      addCyl(group, 0.041, 0.041, 0.024, 16, brass, jx, y1 + jh + 0.020, pZ + (j % 2) * 0.02);
      addCyl(group, 0.0535, 0.0535, 0.048, 16, labelMat, jx, y1 + jh * 0.46, pZ + (j % 2) * 0.02, 0, -0.5, 0);
    }
    // Leaning tiny botanical willow art plate
    const plateTex = H.makeCanvasTex(192, 192, (ctx, w, h) => {
      ctx.fillStyle = "#faf6ee";
      ctx.beginPath(); ctx.arc(96, 96, 94, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#345b86"; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(96, 96, 82, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(96, 96, 68, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 6; k++) {
        ctx.save(); ctx.translate(96, 96); ctx.rotate((k / 6) * Math.PI * 2);
        ctx.fillStyle = "#3a6696";
        ctx.beginPath(); ctx.ellipse(0, 32, 11, 22, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = "#26466b";
      ctx.beginPath(); ctx.arc(96, 96, 12, 0, Math.PI * 2); ctx.fill();
    });
    const artPlate = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(0.145, 0.135, 0.018, 28)),
      new THREE.MeshPhysicalMaterial({ map: plateTex, roughness: 0.16, clearcoat: 0.9 })
    );
    artPlate.position.set(0.36, y1 + 0.14, pZ - 0.06);
    artPlate.rotation.set(Math.PI * 0.40, 0, 0);
    group.add(artPlate);

    // Top shelf props: trailing potted emerald ivy + paired miniature stoneware pitchers
    const y2 = shelfYs[2] + 0.024;
    addLathe(group, [[0.060, 0], [0.088, 0.12], [0.096, 0.145], [0.082, 0.145]], 20, terraPot, -0.38, y2, pZ + 0.01);
    addTrailingIvy(group, -0.38, y2 + 0.135, pZ + 0.04, 6, 1198);
    addLathe(group, [[0.056, 0], [0.072, 0.07], [0.042, 0.15], [0.054, 0.185]], 18, creamCer, 0.08, y2, pZ, true);
    addLathe(group, [[0.048, 0], [0.064, 0.05], [0.052, 0.12]], 18, cobaltCer, 0.34, y2, pZ + 0.01, true);
    for (let i = 0; i < 3; i++) {
      addLathe(group, [[0.052, 0], [0.085, 0.024], [0.088, 0.032]], 18, creamCer, 0.50, y2 + i * 0.020, pZ, true);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 20. BATHROOM SINK — Fluted Victorian Porcelain Pedestal Washbasin
  // =========================================================================
  function buildBathroomSink() {
    const group = new THREE.Group();
    addTilePlinth(group, 1.04, 1.02, makeCheckerTileTex("#f5f3ec", "#c6d6cd", "#a8b4ad", 8), 0x8ea095, 1200);

    const porc = porcelainMat(0xfdfcf9, 0.08);
    const chrome = chromeMat();
    const hotMat = porcelainMat(0xc8322b, 0.18);
    const coldMat = porcelainMat(0x2d6aa6, 0.18);
    const towelMat = new THREE.MeshStandardMaterial({ map: makeLinenTex("#7fb1d3", 1201), roughness: 0.92 });
    const soapMat = new THREE.MeshPhysicalMaterial({ color: 0xf4d8c8, roughness: 0.32, clearcoat: 0.35 });

    // Flared stepped octagonal plinth base + fluted Victorian porcelain column pedestal
    addLathe(group, [
      [0.23, 0.00], [0.235, 0.036], [0.20, 0.062], [0.18, 0.095], [0.13, 0.132]
    ], 8, porc, 0, GROUND_Y, -0.02);

    const colGeo = raw(() => new THREE.CylinderGeometry(0.082, 0.105, 0.56, 80, 18));
    const cp = colGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const ang = Math.atan2(z, x);
      const rad = Math.hypot(x, z);
      const v = (y + 0.28) / 0.56;
      const entasis = 1.0 + Math.sin(v * Math.PI) * 0.10;
      const flute = Math.cos(ang * 8) * 0.0085 * Math.sin(v * Math.PI);
      const nr = rad * entasis - Math.abs(flute);
      cp.setXYZ(i, Math.cos(ang) * nr, y, Math.sin(ang) * nr);
    }
    colGeo.computeVertexNormals();
    const col = new THREE.Mesh(colGeo, porc);
    col.position.set(0, GROUND_Y + 0.40, -0.02);
    group.add(col);
    addLathe(group, [[0.092, 0], [0.145, 0.052], [0.175, 0.088]], 16, porc, 0, GROUND_Y + 0.65, -0.02);

    // Broad rimmed hollow oval glossy clearcoat porcelain washbasin
    const basinPts = [
      [0.002, 0.00], [0.16, 0.012], [0.26, 0.065], [0.305, 0.145],
      [0.345, 0.162], [0.355, 0.185], [0.335, 0.204], [0.285, 0.202],
      [0.265, 0.165], [0.215, 0.085], [0.12, 0.052], [0.002, 0.048]
    ];
    const basin = addLathe(group, basinPts, 44, porc, 0, GROUND_Y + 0.71, 0.02);
    basin.scale.set(1.16, 1.0, 0.84);
    // Flat rear deck bridge ledge & curved arched Victorian splashback lip
    addBox(group, 0.62, 0.062, 0.145, porc, 0, GROUND_Y + 0.875, -0.19);
    const spShape = new THREE.Shape();
    spShape.moveTo(-0.32, 0);
    spShape.lineTo(0.32, 0);
    spShape.lineTo(0.30, 0.075);
    spShape.quadraticCurveTo(0, 0.175, -0.30, 0.075);
    spShape.closePath();
    const splash = new THREE.Mesh(new THREE.ExtrudeGeometry(spShape, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }), porc);
    splash.position.set(0, GROUND_Y + 0.895, -0.265);
    group.add(splash);

    // Recessed chrome drain plug & overflow ring
    addCyl(group, 0.030, 0.024, 0.008, 18, chrome, 0, GROUND_Y + 0.761, 0.02);
    const ovf = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.013, 0.003, 8, 16)), chrome);
    ovf.position.set(0, GROUND_Y + 0.855, -0.155);
    group.add(ovf);

    // Polished chrome curved bridge gooseneck faucet with twin cross handles
    const fy = GROUND_Y + 0.906, fz = -0.185;
    for (const [sx, capMat] of [[-1, hotMat], [1, coldMat]]) {
      addCyl(group, 0.020, 0.025, 0.018, 16, chrome, sx * 0.11, fy + 0.009, fz);
      addCyl(group, 0.012, 0.014, 0.072, 14, chrome, sx * 0.11, fy + 0.048, fz);
      addBox(group, 0.068, 0.011, 0.011, chrome, sx * 0.11, fy + 0.090, fz);
      addBox(group, 0.011, 0.011, 0.068, chrome, sx * 0.11, fy + 0.090, fz);
      addCyl(group, 0.010, 0.010, 0.008, 12, capMat, sx * 0.11, fy + 0.099, fz);
    }
    addCyl(group, 0.011, 0.011, 0.22, 12, chrome, 0, fy + 0.056, fz, 0, 0, Math.PI * 0.5);
    const spout = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, fy + 0.056, fz),
      new THREE.Vector3(0, fy + 0.19, fz + 0.02),
      new THREE.Vector3(0, fy + 0.245, fz + 0.105),
      new THREE.Vector3(0, fy + 0.195, fz + 0.18),
      new THREE.Vector3(0, fy + 0.145, fz + 0.19)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(spout, 24, 0.011, 12, false), chrome));

    // Chrome P-trap drain pipe behind pedestal neck
    const ptrap = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, GROUND_Y + 0.72, -0.02),
      new THREE.Vector3(0, GROUND_Y + 0.56, -0.04),
      new THREE.Vector3(0, GROUND_Y + 0.51, -0.12),
      new THREE.Vector3(0, GROUND_Y + 0.57, -0.19),
      new THREE.Vector3(0, GROUND_Y + 0.57, -0.28)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(ptrap, 22, 0.019, 12, false), chrome));
    addCyl(group, 0.036, 0.036, 0.014, 16, chrome, 0, GROUND_Y + 0.57, -0.285, Math.PI * 0.5);

    // Scalloped porcelain soap dish + rounded soap bar on left rim ledge
    const dish = addLathe(group, [[0.032, 0], [0.058, 0.014], [0.052, 0.018], [0.028, 0.008]], 20, porc, -0.23, fy, fz + 0.02, true);
    dish.scale.set(1.25, 1, 0.82);
    const soap = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.038, 16, 12)), soapMat);
    soap.scale.set(1.28, 0.44, 0.78);
    soap.position.set(-0.23, fy + 0.024, fz + 0.02);
    soap.rotation.y = 0.22;
    group.add(soap);

    // Side chrome towel bar & folded sky-blue hand towel on right side of basin
    const tx = 0.415, ty = GROUND_Y + 0.81;
    for (const sz of [-0.14, 0.14]) {
      addCyl(group, 0.008, 0.008, 0.08, 10, chrome, tx - 0.04, ty, sz, 0, 0, Math.PI * 0.5);
    }
    addCyl(group, 0.009, 0.009, 0.34, 14, chrome, tx, ty, 0, Math.PI * 0.5);
    const towelGeo = raw(() => new THREE.CylinderGeometry(0.024, 0.024, 0.22, 16, 1, false, 0, Math.PI));
    towelGeo.rotateX(Math.PI * 0.5);
    const tLoop = new THREE.Mesh(towelGeo, towelMat);
    tLoop.position.set(tx, ty + 0.002, 0);
    group.add(tLoop);
    addBox(group, 0.018, 0.32, 0.22, towelMat, tx + 0.018, ty - 0.16, 0);
    addBox(group, 0.016, 0.28, 0.21, towelMat, tx - 0.017, ty - 0.14, 0);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 21. BATHTUB — Antique Double-Ended Roll-Top Clawfoot Soaking Tub
  // =========================================================================
  function createClawfootTubGeo() {
    // Closed hollow stadium/oval loft: center base -> outer flared belly -> rolled lip -> inner concave cavity -> center floor
    const uSegs = 68;
    const profile = [
      // [scaleR, y, endLiftFactor]
      [0.02, 0.00, 0.0],
      [0.42, 0.005, 0.0],
      [0.72, 0.022, 0.02],
      [0.83, 0.09, 0.08],
      [0.89, 0.22, 0.22],
      [0.95, 0.38, 0.52],
      [1.00, 0.50, 0.85],
      [1.055, 0.545, 0.98],
      [1.085, 0.578, 1.02],
      [1.068, 0.618, 1.06],
      [1.022, 0.630, 1.08],
      [0.972, 0.610, 1.04],
      [0.950, 0.560, 0.92],
      [0.912, 0.42, 0.56],
      [0.855, 0.25, 0.24],
      [0.785, 0.115, 0.08],
      [0.68, 0.062, 0.02],
      [0.38, 0.052, 0.0],
      [0.02, 0.050, 0.0]
    ];
    const vCount = profile.length;
    const rxBase = 0.90, rzBase = 0.44;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let iv = 0; iv < vCount; iv++) {
      const [sr, py, lift] = profile[iv];
      for (let iu = 0; iu <= uSegs; iu++) {
        const u = iu / uSegs;
        const ang = u * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        // Slightly squircle oval for iconic vintage double-ended boat tub fullness
        const sq = 0.88 + 0.12 * (ca * ca * ca * ca + sa * sa * sa * sa);
        const x = ca * rxBase * sr / Math.sqrt(sq);
        const z = sa * rzBase * sr / Math.sqrt(sq);
        const y = py + Math.pow(Math.abs(ca), 2.4) * 0.115 * lift;
        positions.push(x, y, z);
        uvs.push(u * 2, iv / (vCount - 1));
      }
    }
    const stride = uSegs + 1;
    for (let iv = 0; iv < vCount - 1; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        indices.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndices(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildBathtub() {
    const group = new THREE.Group();
    const idleParts = [];
    addTilePlinth(group, 1.62, 1.12, makeCheckerTileTex("#49505a", "#3d434c", "#292d34", 6), 0x2f343c, 1210);

    const porc = porcelainMat(0xfdfcf9, 0.06);
    porc.side = THREE.DoubleSide;
    const bronze = bronzeMat();
    const brass = brassMat();
    const teak = oakMat("#a8733d", 1211, { horizontal: true, boards: 4, roughness: 0.48 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      map: H.makeWaterTexture("#5ec4cc", { seed: 1212, repX: 2, repY: 1 }),
      color: 0x7ddbe0,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.82
    });
    const foamMat = new THREE.MeshPhysicalMaterial({
      color: 0xfbfdff,
      roughness: 0.18,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.90
    });

    // Hollow sculpted curved flared boat-shaped porcelain tub shell
    const tubY = GROUND_Y + 0.15;
    const tub = new THREE.Mesh(createClawfootTubGeo(), porc);
    tub.position.set(0, tubY, 0);
    group.add(tub);

    // 4 sculpted antique-bronze ball-and-claw corner feet
    [[-0.58, 0.27], [0.58, 0.27], [-0.58, -0.27], [0.58, -0.27]].forEach(([fx, fz]) => {
      const sx = fx > 0 ? 1 : -1, sz = fz > 0 ? 1 : -1;
      const fg = new THREE.Group();
      fg.position.set(fx, GROUND_Y, fz);
      fg.rotation.y = Math.atan2(sx * 0.6, sz);
      // Gripped bronze ball
      const ball = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.044, 16, 12)), brass);
      ball.position.set(0, 0.044, 0.058);
      fg.add(ball);
      // Curved acanthus knee leg embracing tub belly
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.072, 0.052),
        new THREE.Vector3(0, 0.135, 0.075),
        new THREE.Vector3(0, 0.205, 0.032),
        new THREE.Vector3(0, 0.255, -0.042)
      ]);
      fg.add(new THREE.Mesh(new THREE.TubeGeometry(legCurve, 16, 0.030, 12, false), bronze));
      // 3 arched talons gripping sphere
      for (const tc of [-0.45, 0, 0.45]) {
        const talon = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.088, 0.056),
          new THREE.Vector3(Math.sin(tc) * 0.045, 0.062, 0.058 + Math.cos(tc) * 0.044),
          new THREE.Vector3(Math.sin(tc) * 0.038, 0.022, 0.058 + Math.cos(tc) * 0.036)
        ]);
        fg.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(talon, 8, 0.009, 6, false)), bronze));
      }
      group.add(fg);
    });

    // Shimmering aqua rippled bathwater peeking inside + pearlescent foamy bubble clusters
    const waterGeo = raw(() => new THREE.CircleGeometry(1, 44));
    waterGeo.rotateX(-Math.PI * 0.5);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.scale.set(0.84, 1, 0.395);
    water.position.set(0, tubY + 0.47, 0);
    group.add(water);

    const r = H.mulberry32(1214);
    const bubGeo = raw(() => new THREE.SphereGeometry(1, 10, 8));
    const bubCount = 72;
    const bubInst = new THREE.InstancedMesh(bubGeo, foamMat, bubCount);
    const dm = new THREE.Object3D();
    for (let i = 0; i < bubCount; i++) {
      const a = r() * Math.PI * 2;
      const rad = Math.sqrt(r());
      const bx = Math.cos(a) * rad * 0.72;
      const bz = Math.sin(a) * rad * 0.32;
      const br = 0.022 + r() * 0.044;
      dm.position.set(bx, tubY + 0.468 + r() * 0.026, bz);
      dm.scale.set(br * 1.15, br * 0.72, br * 1.1);
      dm.updateMatrix();
      bubInst.setMatrixAt(i, dm.matrix);
    }
    bubInst.instanceMatrix.needsUpdate = true;
    group.add(bubInst);

    // Tall freestanding polished brass gooseneck telephone-showerhead floor faucet pillar
    const px = 0.0, pz = -0.56;
    for (const sx of [-0.095, 0.095]) {
      addLathe(group, [[0.048, 0], [0.044, 0.02], [0.020, 0.055]], 16, brass, px + sx, GROUND_Y, pz, true);
      addCyl(group, 0.013, 0.014, 0.84, 14, brass, px + sx, GROUND_Y + 0.44, pz);
      // Porcelain hot/cold lever handle
      addCyl(group, 0.016, 0.016, 0.042, 12, brass, px + sx, GROUND_Y + 0.87, pz + 0.028, Math.PI * 0.5);
      addCyl(group, 0.008, 0.011, 0.068, 12, porc, px + sx + (sx > 0 ? 0.036 : -0.036), GROUND_Y + 0.90, pz + 0.046, 0, 0, sx > 0 ? -0.8 : 0.8);
    }
    addCyl(group, 0.016, 0.016, 0.22, 14, brass, px, GROUND_Y + 0.86, pz, 0, 0, Math.PI * 0.5);
    // Tub filler spout projecting over rolled back rim
    const filler = new THREE.CatmullRomCurve3([
      new THREE.Vector3(px, GROUND_Y + 0.86, pz),
      new THREE.Vector3(px, GROUND_Y + 0.93, pz + 0.11),
      new THREE.Vector3(px, GROUND_Y + 0.89, pz + 0.24),
      new THREE.Vector3(px, GROUND_Y + 0.81, pz + 0.28)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(filler, 20, 0.015, 12, false), brass));
    // Cradled vintage brass telephone hand-shower
    addCyl(group, 0.010, 0.010, 0.19, 12, porc, px, GROUND_Y + 0.97, pz - 0.01, 0, 0, Math.PI * 0.5);
    addLathe(group, [[0.010, 0], [0.022, 0.03], [0.048, 0.055], [0.044, 0.062]], 18, brass, px + 0.11, GROUND_Y + 0.97, pz - 0.01, true).rotation.z = -Math.PI * 0.42;

    // Neat slatted warm honey-teak bath caddy tray spanning center rim
    const cy = tubY + 0.635;
    for (let s = -1; s <= 1; s++) {
      addBox(group, 0.072, 0.022, 0.96, teak, s * 0.080, cy, 0);
    }
    for (const sz of [-0.36, 0.36]) {
      addRawBox(group, 0.24, 0.026, 0.022, teak, 0, cy - 0.018, sz);
    }
    // Rolled cream washcloth & amber glass glowing candle jar on caddy
    const rollT = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.044, 0.044, 0.16, 18)), new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.92 }));
    rollT.rotation.z = Math.PI * 0.5;
    rollT.position.set(0, cy + 0.055, -0.18);
    group.add(rollT);
    const sponge = new THREE.Mesh(HP.createDisplacedRock(0.048, 2, 1218, 0.08, 0.16), new THREE.MeshStandardMaterial({ color: 0xdfb968, roughness: 0.96 }));
    sponge.scale.set(1.2, 0.72, 0.95);
    sponge.position.set(0.02, cy + 0.042, 0.18);
    group.add(sponge);
    addCyl(group, 0.036, 0.034, 0.072, 16, new THREE.MeshPhysicalMaterial({ color: 0xb66622, roughness: 0.14, clearcoat: 0.95, transparent: true, opacity: 0.85 }), -0.02, cy + 0.047, 0.02);
    const cf = new THREE.Mesh(
      raw(() => new THREE.ConeGeometry(0.010, 0.032, 10)),
      new THREE.MeshStandardMaterial({ color: 0xffb338, emissive: 0xff8208, emissiveIntensity: 2.2 })
    );
    cf.position.set(-0.02, cy + 0.098, 0.02);
    group.add(cf);
    idleParts.push({ mesh: cf, axis: "z", base: 0, freq: 5.8, amp: 0.10, phase: 0.7 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 22. WASHBASIN — Antique Turned-Oak Dry Washstand with Basin & Pitcher Ewer
  // =========================================================================
  function buildWashbasin() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.08, 0.98, 1220);

    const oak = oakMat("#a56f3a", 1221, { roughness: 0.56 });
    const oakDark = oakMat("#835427", 1222, { roughness: 0.62 });
    const creamCer = porcelainMat(0xf8f3e6, 0.10);
    const cobalt = porcelainMat(0x1f4987, 0.12);
    const brass = brassMat();
    const towelA = new THREE.MeshStandardMaterial({ map: makeLinenTex("#f4ede0", 1223), roughness: 0.92 });
    const towelB = new THREE.MeshStandardMaterial({ map: makeLinenTex("#dfd5c2", 1224), roughness: 0.92 });
    const stripedCloth = new THREE.MeshStandardMaterial({ map: makePlaidTex("#f6f0e4", "#2c558e", "#f6f0e4", "#2c558e", 1225), roughness: 0.90 });
    const soapMat = new THREE.MeshStandardMaterial({ color: 0xe9d7b5, roughness: 0.64 });

    const w = 0.84, d = 0.58, h = 0.78;
    // 4 turned honey-oak bobbin/tapered legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addLathe(group, [
          [0.018, 0.00], [0.022, 0.06], [0.032, 0.14], [0.024, 0.20], [0.034, 0.25],
          [0.028, 0.44], [0.036, 0.52], [0.028, 0.58], [0.035, 0.77]
        ], 18, oak, sx * (w * 0.5 - 0.055), GROUND_Y, sz * (d * 0.5 - 0.055));
      }
    }

    // Lower square towel shelf
    const shelfY = GROUND_Y + 0.22;
    addBox(group, w - 0.10, 0.034, d - 0.10, oak, 0, shelfY, 0);

    // Upper apron housing a shallow single beveled drawer with brass knob
    const apY = GROUND_Y + h - 0.10;
    addBox(group, w - 0.10, 0.15, d - 0.10, oakDark, 0, apY, 0);
    addBox(group, w - 0.22, 0.115, 0.030, oak, 0, apY, d * 0.5 - 0.042);
    const knob = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.017, 12, 10)), brass);
    knob.position.set(0, apY, d * 0.5 - 0.012);
    group.add(knob);

    // Tabletop + three-sided low scrolled gallery backsplash
    const topY = GROUND_Y + h;
    addBox(group, w + 0.06, 0.040, d + 0.06, oak, 0, topY, 0);
    const backS = new THREE.Shape();
    backS.moveTo(-w * 0.5, 0);
    backS.lineTo(w * 0.5, 0);
    backS.lineTo(w * 0.5, 0.11);
    backS.quadraticCurveTo(0, 0.20, -w * 0.5, 0.11);
    backS.closePath();
    const gallery = new THREE.Mesh(new THREE.ExtrudeGeometry(backS, { depth: 0.026, bevelEnabled: false }), oak);
    gallery.position.set(0, topY + 0.018, -d * 0.5 - 0.012);
    group.add(gallery);
    for (const sx of [-1, 1]) {
      addBox(group, 0.026, 0.10, d + 0.01, oak, sx * (w * 0.5 + 0.006), topY + 0.065, 0);
    }

    // Classic cobalt-rimmed enameled cream ceramic washbasin bowl (hollow lathed)
    const surfY = topY + 0.020;
    addLathe(group, [
      [0.002, 0.00], [0.115, 0.004], [0.165, 0.045], [0.225, 0.125],
      [0.245, 0.145], [0.232, 0.156], [0.205, 0.128], [0.145, 0.048], [0.098, 0.018], [0.002, 0.016]
    ], 36, creamCer, -0.02, surfY, 0.02);
    const bowlRim = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.009, 12, 40), cobalt);
    bowlRim.rotation.x = Math.PI * 0.5;
    bowlRim.position.set(-0.02, surfY + 0.150, 0.02);
    group.add(bowlRim);

    // Matching slender gracefully curved swan-neck pouring pitcher ewer nested inside basin
    const ewer = new THREE.Group();
    ewer.position.set(0.01, surfY + 0.018, 0.0);
    ewer.rotation.z = -0.08;
    addLathe(ewer, [
      [0.002, 0.00], [0.068, 0.006], [0.062, 0.032], [0.112, 0.115],
      [0.105, 0.185], [0.056, 0.265], [0.058, 0.325], [0.088, 0.365],
      [0.076, 0.370], [0.048, 0.325], [0.046, 0.255]
    ], 34, creamCer, 0, 0, 0);
    const ewerBand = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.112, 0.006, 10, 32)), cobalt);
    ewerBand.rotation.x = Math.PI * 0.5;
    ewerBand.position.y = 0.122;
    ewer.add(ewerBand);
    const ewerLip = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.082, 0.0065, 10, 30)), cobalt);
    ewerLip.rotation.x = Math.PI * 0.5;
    ewerLip.position.y = 0.366;
    ewer.add(ewerLip);
    // Pinched pouring lip & sweeping arched handle
    const spout = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.028, 0.062, 12)), creamCer);
    spout.rotation.z = Math.PI * 0.58;
    spout.position.set(-0.085, 0.358, 0);
    ewer.add(spout);
    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.065, 0.345, 0),
      new THREE.Vector3(0.145, 0.365, 0),
      new THREE.Vector3(0.165, 0.265, 0),
      new THREE.Vector3(0.132, 0.165, 0),
      new THREE.Vector3(0.098, 0.135, 0)
    ]);
    ewer.add(new THREE.Mesh(new THREE.TubeGeometry(hCurve, 24, 0.0115, 12, false), cobalt));
    group.add(ewer);

    // Lower shelf: neatly folded stack of 3 thick linen towels + wooden soap dish & scrubbing bar
    const sy = shelfY + 0.017;
    for (let t = 0; t < 3; t++) {
      const tw = new THREE.Mesh(HP.createBeveledBox(0.36 - t * 0.015, 0.058, 0.30 - t * 0.01, 0.024, 2, 2, 1, 2), t % 2 === 0 ? towelA : towelB);
      tw.position.set(-0.11, sy + 0.029 + t * 0.056, 0.01);
      tw.rotation.y = (t - 1) * 0.04;
      group.add(tw);
    }
    addBox(group, 0.14, 0.018, 0.10, oakDark, 0.22, sy + 0.009, 0.04, 0, -0.16, 0);
    const sBar = new THREE.Mesh(HP.createBeveledBox(0.105, 0.036, 0.068, 0.012, 2), soapMat);
    sBar.position.set(0.22, sy + 0.034, 0.04);
    sBar.rotation.y = -0.16;
    group.add(sBar);

    // Side wooden towel dowel bar draped with striped fringed hand cloth
    const dx = w * 0.5 + 0.10, dy = GROUND_Y + h - 0.04;
    for (const sz of [-0.17, 0.17]) {
      addCyl(group, 0.011, 0.014, 0.11, 10, oakDark, dx - 0.055, dy, sz, 0, 0, Math.PI * 0.5);
    }
    addCyl(group, 0.012, 0.012, 0.44, 14, oak, dx, dy, 0, Math.PI * 0.5);
    addBox(group, 0.016, 0.36, 0.25, stripedCloth, dx + 0.016, dy - 0.18, 0);
    addBox(group, 0.014, 0.31, 0.24, stripedCloth, dx - 0.016, dy - 0.155, 0);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 23. STORAGE CHEST — Domed Barrel-Lid Weathered Oak & Iron-Banded Trunk
  // =========================================================================
  function buildStorageChest() {
    const group = new THREE.Group();
    addOakPlinth(group, 1.32, 1.02, 1230);

    const oakTones = ["#7e542e", "#714a27", "#895d35", "#6c4625"];
    const oakEnd = oakMat("#764e2a", 1231, { horizontal: true, boards: 7, roughness: 0.68 });
    const iron = new THREE.MeshStandardMaterial({
      map: H.makeMetalTexture("#2e3034", { seed: 1232, ribs: 6 }),
      roughness: 0.46,
      metalness: 0.82
    });
    const brass = brassMat();

    const w = 1.34, d = 0.72, boxH = 0.50;
    const baseY = GROUND_Y + 0.04;

    // Corner sled riser feet
    for (const sx of [-1, 1]) {
      addBox(group, 0.12, 0.048, d + 0.02, oakEnd, sx * (w * 0.5 - 0.07), GROUND_Y + 0.024, 0);
    }

    // Core lower body + individual bevel-planked horizontal slats on front & back
    addRawBox(group, w - 0.04, boxH, d - 0.04, oakEnd, 0, baseY + boxH * 0.5, 0);
    const pH = boxH / 4;
    for (let i = 0; i < 4; i++) {
      const py = baseY + pH * (i + 0.5);
      const pm = oakMat(oakTones[i], 1234 + i, { horizontal: true, boards: 2, roughness: 0.66 });
      for (const sz of [-1, 1]) {
        addBox(group, w, pH - 0.006, 0.036, pm, 0, py, sz * (d * 0.5 - 0.012));
      }
      for (const sx of [-1, 1]) {
        addBox(group, 0.036, pH - 0.006, d - 0.02, pm, sx * (w * 0.5 - 0.012), py, 0);
      }
    }

    // Gracefully curved slatted vaulted barrel hinged lid
    const lidY = baseY + boxH;
    const radZ = d * 0.5;
    const radY = 0.255;
    const cheekShape = new THREE.Shape();
    cheekShape.absellipse(0, 0, radZ, radY, 0, Math.PI, false, 0);
    cheekShape.closePath();
    const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
    cheekGeo.rotateY(Math.PI * 0.5);
    for (const sx of [-1, 1]) {
      const ck = new THREE.Mesh(cheekGeo, oakEnd);
      ck.position.set(sx * (w * 0.5 - 0.022) - 0.021, lidY, 0);
      group.add(ck);
    }
    const slats = 11;
    const slatGeo = raw(() => HP.createBeveledBox(w + 0.01, 0.032, 0.092, 0.006, 1));
    for (let i = 0; i < slats; i++) {
      const ang = ((i + 0.5) / slats) * Math.PI;
      const sz = Math.cos(ang) * radZ;
      const sy = Math.sin(ang) * radY;
      const sm = new THREE.Mesh(slatGeo, oakMat(oakTones[i % oakTones.length], 1240 + i, { horizontal: true, boards: 1, roughness: 0.65 }));
      sm.position.set(0, lidY + sy, sz);
      sm.rotation.x = ang - Math.PI * 0.5;
      group.add(sm);
    }

    // 3 riveted dark hammered-iron vertical strap bands wrapping box & domed lid
    const bandXs = [-w * 0.44, 0, w * 0.44];
    const rivetGeo = raw(() => new THREE.SphereGeometry(0.0105, 8, 6));
    const rivets = [];
    bandXs.forEach((bx) => {
      for (const sz of [-1, 1]) {
        addRawBox(group, 0.068, boxH + 0.02, 0.018, iron, bx, baseY + boxH * 0.5, sz * (d * 0.5 + 0.011));
        for (let ry = 0; ry < 4; ry++) {
          rivets.push([bx, baseY + 0.06 + ry * 0.125, sz * (d * 0.5 + 0.020)]);
        }
      }
      // Curved elliptical lid strap
      const strapPts = [];
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI;
        strapPts.push(new THREE.Vector3(bx, lidY + Math.sin(a) * (radY + 0.018), Math.cos(a) * (radZ + 0.018)));
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 26, 0.024, 8, false), iron));
      for (let k = 1; k <= 7; k++) {
        const a = (k / 8) * Math.PI;
        rivets.push([bx, lidY + Math.sin(a) * (radY + 0.038), Math.cos(a) * (radZ + 0.038)]);
      }
      // Rear hinge barrel knuckle
      addCyl(group, 0.022, 0.022, 0.095, 12, iron, bx, lidY, -d * 0.5 - 0.022, 0, 0, Math.PI * 0.5);
    });
    const revInst = new THREE.InstancedMesh(rivetGeo, brass, rivets.length);
    const dm = new THREE.Object3D();
    rivets.forEach(([rx, ry, rz], i) => {
      dm.position.set(rx, ry, rz);
      dm.updateMatrix();
      revInst.setMatrixAt(i, dm.matrix);
    });
    revInst.instanceMatrix.needsUpdate = true;
    group.add(revInst);

    // Decorative reinforced brass corner guards
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const cy of [baseY + 0.042, lidY - 0.032]) {
          addBox(group, 0.11, 0.082, 0.11, brass, sx * (w * 0.5 - 0.036), cy, sz * (d * 0.5 - 0.036));
        }
      }
    }

    // Bold front iron hasp lockplate with keyhole & hanging antique brass padlock
    const fZ = d * 0.5 + 0.022;
    addBox(group, 0.16, 0.18, 0.018, iron, 0, lidY - 0.08, fZ);
    addBox(group, 0.078, 0.15, 0.022, iron, 0, lidY + 0.01, fZ + 0.012, -0.14, 0, 0);
    const staple = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.022, 0.006, 8, 16)), iron);
    staple.rotation.y = Math.PI * 0.5;
    staple.position.set(0, lidY - 0.068, fZ + 0.020);
    group.add(staple);
    // Hanging brass padlock
    const shackle = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.028, 0.0065, 10, 20, Math.PI)), chromeMat());
    shackle.position.set(0, lidY - 0.108, fZ + 0.036);
    group.add(shackle);
    const lockBody = new THREE.Mesh(HP.createBeveledBox(0.088, 0.098, 0.038, 0.012, 2), brass);
    lockBody.position.set(0, lidY - 0.152, fZ + 0.036);
    group.add(lockBody);
    addRawBox(group, 0.010, 0.026, 0.008, iron, 0, lidY - 0.156, fZ + 0.056);

    // Twin swinging curved side forged-iron bail carrying rings
    for (const sx of [-1, 1]) {
      const px = sx * (w * 0.5 + 0.016);
      addCyl(group, 0.054, 0.058, 0.018, 16, iron, px, baseY + boxH * 0.62, 0, 0, 0, Math.PI * 0.5);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.014, 12, 26), iron);
      ring.rotation.y = Math.PI * 0.5;
      ring.rotation.x = 0.0;
      ring.position.set(px + sx * 0.022, baseY + boxH * 0.62 - 0.072, 0);
      ring.rotation.z = sx * 0.22;
      group.add(ring);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // REGISTER ALL 23 FURNITURE SPECIES
  // =========================================================================
  Object.assign(window.FURNITURE_SPECIES, {
    wooden_bed: {
      name: "Wooden Bed",
      latin: "Spindle-Back Solid Oak Bedstead",
      color: "#6e8b71",
      sub: "Bedroom · Single Oak Frame & Sage-Plaid Duvet",
      camera: { theta: 0.58, phi: 1.18, radius: 3.9, target: [0, 0.68, 0] },
      build: buildWoodenBed
    },
    double_bed: {
      name: "Double Bed",
      latin: "Four-Poster Paneled Walnut Bed",
      color: "#b65b4c",
      sub: "Bedroom · Farmhouse Queen & Terracotta Quilt",
      camera: { theta: 0.58, phi: 1.18, radius: 4.6, target: [0, 0.86, 0] },
      build: buildDoubleBed
    },
    wardrobe: {
      name: "Wardrobe",
      latin: "Heirloom Honey-Oak Armoire",
      color: "#b57f46",
      sub: "Storage · Double-Door Cabinet & Linen Drawers",
      camera: { theta: 0.44, phi: 1.24, radius: 4.1, target: [0, 1.24, 0] },
      build: buildWardrobe
    },
    wooden_cabinet: {
      name: "Wooden Cabinet",
      latin: "Sage & Butcher-Block Sideboard",
      color: "#79917b",
      sub: "Kitchen · Country Hutch Buffet & Stoneware",
      camera: { theta: 0.44, phi: 1.20, radius: 3.6, target: [0, 0.72, 0] },
      build: buildWoodenCabinet
    },
    kitchen_counter: {
      name: "Kitchen Counter",
      latin: "Galley Prep Unit & Belfast Sink",
      color: "#efe8d8",
      sub: "Kitchen · Maple Butcher-Block & Brass Faucet",
      camera: { theta: 0.46, phi: 1.18, radius: 3.8, target: [0, 0.74, 0] },
      build: buildKitchenCounter
    },
    kitchen_stove: {
      name: "Kitchen Stove",
      latin: "Vintage Cream Cast-Iron Range",
      color: "#c97342",
      sub: "Kitchen · Farmhouse Cooker & Copper Saucepan",
      camera: { theta: 0.46, phi: 1.20, radius: 3.7, target: [0, 0.88, 0] },
      build: buildKitchenStove
    },
    refrigerator: {
      name: "Refrigerator",
      latin: "1950s Retro Mint-Cream Fridge",
      color: "#b7ded0",
      sub: "Kitchen · Rounded Enamel & Chrome Boomerang Pulls",
      camera: { theta: 0.48, phi: 1.24, radius: 3.8, target: [0, 1.14, 0] },
      build: buildRefrigerator
    },
    dining_table: {
      name: "Dining Table",
      latin: "Trestle-Base Harvest Oak Table",
      color: "#b47e47",
      sub: "Dining · 6-Plank Top, Runner & Candlesticks",
      camera: { theta: 0.56, phi: 1.18, radius: 4.2, target: [0, 0.68, 0] },
      build: buildDiningTable
    },
    wooden_chairs: {
      name: "Wooden Chairs",
      latin: "Pair of Windsor Oak Chairs",
      color: "#b9493d",
      sub: "Dining · Saddle Seats & Tied Gingham Cushion",
      camera: { theta: 0.44, phi: 1.22, radius: 3.1, target: [0, 0.66, 0] },
      build: buildWoodenChairs
    },
    sofa: {
      name: "Sofa",
      latin: "3-Seater Sage-Linen Farmhouse Sofa",
      color: "#788f79",
      sub: "Living Room · Rolled Arms & Contrast Pillows",
      camera: { theta: 0.48, phi: 1.20, radius: 4.1, target: [0, 0.66, 0] },
      build: buildSofa
    },
    armchair: {
      name: "Armchair",
      latin: "Cognac-Leather Wingback & Ottoman",
      color: "#8e4c23",
      sub: "Reading Nook · Tufted Wingback & Knit Throw",
      camera: { theta: 0.56, phi: 1.20, radius: 3.6, target: [0, 0.72, 0.08] },
      build: buildArmchair
    },
    coffee_table: {
      name: "Coffee Table",
      latin: "Reclaimed-Oak Living-Room Table",
      color: "#a87442",
      sub: "Living Room · Slatted Shelf, Books & Succulent",
      camera: { theta: 0.52, phi: 1.14, radius: 3.2, target: [0, 0.48, 0] },
      build: buildCoffeeTable
    },
    bookshelf: {
      name: "Bookshelf",
      latin: "Arched-Crown 5-Tier Library Case",
      color: "#7b5130",
      sub: "Study · Honey-Walnut Shelves & 42 Hardcovers",
      camera: { theta: 0.42, phi: 1.24, radius: 4.1, target: [0, 1.24, 0] },
      build: buildBookshelf
    },
    fireplace: {
      name: "Fireplace",
      latin: "Dressed-Stone Hearth & Georgian Mantel",
      color: "#ff8c24",
      sub: "Living Room · Flickering Flames & Landscape Art",
      camera: { theta: 0.42, phi: 1.24, radius: 4.4, target: [0, 1.28, 0] },
      build: buildFireplace
    },
    wall_clock: {
      name: "Wall Clock",
      latin: "Mahogany Regulator Pendulum Clock",
      color: "#5a2219",
      sub: "Accent · Roman Dial, Rotating Hands & Pendulum",
      camera: { theta: 0.36, phi: 1.24, radius: 3.6, target: [0, 1.14, 0] },
      build: buildWallClock
    },
    floor_lamp: {
      name: "Floor Lamp",
      latin: "Antique-Brass & Walnut Reading Lamp",
      color: "#ffd078",
      sub: "Lighting · Pull-Chains & Glowing Pleated Shade",
      camera: { theta: 0.42, phi: 1.24, radius: 3.9, target: [0, 1.28, 0] },
      build: buildFloorLamp
    },
    carpet: {
      name: "Carpet",
      latin: "Woven Persian-Country Medallion Rug",
      color: "#8a2220",
      sub: "Flooring · Ornate Crimson Weave & Ivory Fringe",
      camera: { theta: 0.48, phi: 0.96, radius: 3.9, target: [0, 0.20, 0] },
      build: buildCarpet
    },
    curtains: {
      name: "Curtains",
      latin: "Pleated Dusty-Rose Window Drapes",
      color: "#b97478",
      sub: "Window · Mullioned Glass & Golden Tiebacks",
      camera: { theta: 0.36, phi: 1.24, radius: 4.2, target: [0, 1.22, 0] },
      build: buildCurtains
    },
    wooden_shelves: {
      name: "Wooden Shelves",
      latin: "Live-Edge Triple Floating Shelves",
      color: "#a8723d",
      sub: "Pantry · Forged Brackets, Amber Jars & Ivy",
      camera: { theta: 0.40, phi: 1.24, radius: 3.8, target: [0, 1.14, 0] },
      build: buildWoodenShelves
    },
    bathroom_sink: {
      name: "Bathroom Sink",
      latin: "Fluted Victorian Pedestal Washbasin",
      color: "#7fb1d3",
      sub: "Bath · Porcelain Basin, Bridge Tap & Towel Bar",
      camera: { theta: 0.46, phi: 1.20, radius: 2.9, target: [0, 0.72, 0] },
      build: buildBathroomSink
    },
    bathtub: {
      name: "Bathtub",
      latin: "Double-Ended Roll-Top Clawfoot Tub",
      color: "#7ddbe0",
      sub: "Bath · Bronze Feet, Brass Pillar & Bubble Bath",
      camera: { theta: 0.54, phi: 1.16, radius: 3.9, target: [0, 0.64, 0] },
      build: buildBathtub
    },
    washbasin: {
      name: "Washbasin",
      latin: "Oak Dry Washstand & Ceramic Ewer",
      color: "#1f4987",
      sub: "Bedroom · Cobalt-Rimmed Basin & Linen Towels",
      camera: { theta: 0.48, phi: 1.20, radius: 3.1, target: [0, 0.72, 0] },
      build: buildWashbasin
    },
    storage_chest: {
      name: "Storage Chest",
      latin: "Domed Oak & Iron-Banded Trunk",
      color: "#7e542e",
      sub: "Storage · Riveted Straps & Antique Brass Padlock",
      camera: { theta: 0.52, phi: 1.18, radius: 3.2, target: [0, 0.56, 0] },
      build: buildStorageChest
    }
  });
})();

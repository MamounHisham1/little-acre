(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.PRODUCTION_SPECIES = window.PRODUCTION_SPECIES || {};

  // =========================================================================
  // Shared Geometry, Material & Canvas Texture Helpers
  // =========================================================================
  const raw = (fn) => (HP ? HP.raw(fn) : fn());
  function markShared(geo) {
    if (geo) {
      geo.userData = geo.userData || {};
      geo.userData.hpShared = true;
    }
    return geo;
  }

  function makeBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeRawBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(
      HP ? HP.createBeveledBox(w, h, d, Math.min(Math.abs(w), Math.abs(h), Math.abs(d)) * 0.08, 1, 1, 1, 1) : raw(() => new THREE.BoxGeometry(w, h, d)),
      mat
    );
    m.position.set(x, y, z);
    return m;
  }

  function makeCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeRawCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const rs = Math.max(segs || 18, 22);
    const m = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(rt, rb, h, rs, 2)), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeStrut(p0, p1, r, mat, segs = 12, useRaw = false) {
    const a = new THREE.Vector3(p0[0], p0[1], p0[2]);
    const b = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return new THREE.Group();
    const geo = useRaw
      ? raw(() => new THREE.CylinderGeometry(r, r, len, Math.max(segs, 18), 2))
      : new THREE.CylinderGeometry(r, r, len, Math.max(segs, 16));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len));
    return mesh;
  }

  function makeTube(pts, r, mat, tubularSegs = 24, radialSegs = 10, useRaw = false) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const geo = useRaw
      ? raw(() => new THREE.TubeGeometry(curve, tubularSegs, r, radialSegs, false))
      : new THREE.TubeGeometry(curve, tubularSegs, r, radialSegs, false);
    return new THREE.Mesh(geo, mat);
  }

  function makeHelixTube(radius, height, turns, tubeR, mat, segs = 96, radSegs = 8) {
    const pts = [];
    const count = Math.max(24, turns * 8);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const a = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, t * height, Math.sin(a) * radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.Mesh(raw(() => new THREE.TubeGeometry(curve, segs, tubeR, radSegs, false)), mat);
  }

  function safeRoundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rr = Math.min(r, w * 0.5, h * 0.5);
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

  function makeCopperHammeredTexture(seed = 5001) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c96e3b";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 480; i++) {
        const x = r() * w, y = r() * h, rad = 4 + r() * 8;
        const g = ctx.createRadialGradient(x - rad * 0.25, y - rad * 0.25, 1, x, y, rad);
        g.addColorStop(0, "rgba(255, 200, 152, 0.30)");
        g.addColorStop(1, "rgba(92, 38, 14, 0.22)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 2);
  }

  function makeMillstoneTexture(seed = 5002) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5;
      ctx.fillStyle = "#8d8a82";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(40,38,34,0.16)";
        ctx.fillRect(r() * w, r() * h, 2 + r() * 2, 2 + r() * 2);
      }
      ctx.strokeStyle = "rgba(42, 40, 36, 0.55)";
      ctx.lineWidth = 3;
      for (let s = 0; s < 10; s++) {
        const a = (s / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
        ctx.lineTo(cx + Math.cos(a + 0.38) * 124, cy + Math.sin(a + 0.38) * 124);
        ctx.stroke();
        for (let hIdx = 1; hIdx <= 3; hIdx++) {
          const da = a + hIdx * 0.14;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(da) * (42 + hIdx * 14), cy + Math.sin(da) * (42 + hIdx * 14));
          ctx.lineTo(cx + Math.cos(da + 0.24) * 124, cy + Math.sin(da + 0.24) * 124);
          ctx.stroke();
        }
        ctx.lineWidth = 3;
      }
      ctx.fillStyle = "#2d2b28";
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function makeBrickTexture(base = "#a8442e", mortar = "#cfc5b4", seed = 5003) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = mortar;
      ctx.fillRect(0, 0, w, h);
      const rows = 10, cols = 5;
      const rh = h / rows, cw = w / cols;
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * (cw * 0.5);
        for (let col = -1; col <= cols; col++) {
          ctx.fillStyle = base;
          ctx.fillRect(col * cw + off + 2, row * rh + 2, cw - 4, rh - 4);
          ctx.fillStyle = r() < 0.5 ? `rgba(255,220,180,${0.05 + r() * 0.10})` : `rgba(30,10,6,${0.06 + r() * 0.14})`;
          ctx.fillRect(col * cw + off + 2, row * rh + 2, cw - 4, rh - 4);
        }
      }
    }, 2, 2);
  }

  function makeTileTexture(base = "#e9e3d5", grout = "#a79f90", rows = 8, cols = 8) {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = grout;
      ctx.fillRect(0, 0, w, h);
      const rh = h / rows, cw = w / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? base : "#dfd7c6";
          ctx.beginPath();
          safeRoundRect(ctx, c * cw + 2.5, r * rh + 2.5, cw - 5, rh - 5, 4);
          ctx.fill();
        }
      }
    }, 2, 2);
  }

  function makeDiamondPlateTexture(base = "#b8c2cc") {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let y = 12; y < h; y += 24) {
        for (let x = 12; x < w; x += 24) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(((x + y) / 24) % 2 === 0 ? Math.PI * 0.25 : -Math.PI * 0.25);
          ctx.fillStyle = "rgba(255,255,255,0.42)";
          ctx.fillRect(-7, -2.2, 14, 4.4);
          ctx.fillStyle = "rgba(35,44,54,0.28)";
          ctx.fillRect(-6, 1.5, 13, 2);
          ctx.restore();
        }
      }
    }, 3, 3);
  }

  function makeGaugeTexture(needle = -0.5, accent = "#1e78c8") {
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5;
      ctx.fillStyle = "#f5f4ee";
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2d333b";
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, 43, Math.PI * 0.85, Math.PI * 1.9);
      ctx.stroke();
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.8 + (i / 8) * Math.PI * 1.4;
        ctx.strokeStyle = "#1f2328";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 35, cy + Math.sin(a) * 35);
        ctx.lineTo(cx + Math.cos(a) * 49, cy + Math.sin(a) * 49);
        ctx.stroke();
      }
      ctx.strokeStyle = "#cc241c";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(needle) * 38, cy + Math.sin(needle) * 38);
      ctx.stroke();
      ctx.fillStyle = "#1f2328";
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function makeDigitalStripTexture(text = "42°C  READY") {
    return H.makeCanvasTex(256, 64, (ctx, w, h) => {
      ctx.fillStyle = "#132128";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#48b8c4";
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = "#45f0df";
      ctx.font = "bold 28px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, w * 0.56, h * 0.52);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === 0 ? "#45f0df" : "#256970";
        ctx.beginPath();
        ctx.arc(22 + i * 16, h * 0.5, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function makeFlourWoodTexture(seed = 5004) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c99c68";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(95,60,26,0.08)";
        ctx.fillRect(0, i * (h / 12), w, h / 12 - 1);
      }
      const g = ctx.createRadialGradient(w * 0.48, h * 0.52, 8, w * 0.48, h * 0.52, 102);
      g.addColorStop(0, "rgba(252, 249, 240, 0.88)");
      g.addColorStop(0.55, "rgba(250, 245, 232, 0.44)");
      g.addColorStop(1, "rgba(250, 245, 232, 0.0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 360; i++) {
        ctx.fillStyle = `rgba(255,252,245,${0.18 + r() * 0.42})`;
        ctx.beginPath();
        ctx.arc(w * 0.14 + r() * w * 0.72, h * 0.18 + r() * h * 0.64, 1 + r() * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function makeGrainTexture(seed = 5005, base = "#e2b542") {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2000; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,235,160,0.48)" : "rgba(130,90,20,0.38)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2 + r() * 2.5, 1 + r() * 1.3, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 2);
  }

  function makeBurlapTexture(seed = 5006, tint = "#cbb082", label = "") {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(85, 62, 34, 0.20)";
      ctx.lineWidth = 2;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
      for (let i = 0; i < 280; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,250,236,0.08)";
        ctx.fillRect(r() * w, r() * h, 4, 4);
      }
      if (label) {
        ctx.strokeStyle = "rgba(130, 56, 30, 0.55)";
        ctx.lineWidth = 4;
        ctx.strokeRect(48, 92, 160, 70);
        ctx.fillStyle = "rgba(116, 44, 22, 0.72)";
        ctx.font = "bold 28px serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 128, 128);
      }
    });
  }

  function makeBrassMeshTexture() {
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "rgba(194, 152, 62, 0.22)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(176, 132, 42, 0.85)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i <= w; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
    }, 3, 3);
  }

  function makeHoneycombTexture() {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#e39f1a";
      ctx.fillRect(0, 0, w, h);
      const r = 10, dx = r * 1.5, dy = r * Math.sqrt(3);
      ctx.strokeStyle = "#b56c08";
      ctx.lineWidth = 2;
      for (let row = -1; row < h / dy + 1; row++) {
        for (let col = -1; col < w / dx + 1; col++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 ? dy * 0.5 : 0);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const px = cx + Math.cos(a) * (r - 1);
            const py = cy + Math.sin(a) * (r - 1);
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = (row + col) % 3 === 0 ? "#f4be3a" : "#e39f18";
          ctx.fill();
          ctx.stroke();
        }
      }
    });
  }

  function makeWorkshopPad(rx, rz, kind = "stone", seed = 5100) {
    let mat;
    if (kind === "plank") {
      mat = new THREE.MeshStandardMaterial({
        map: H.makePlankTexture("#8f6740", { seed, boards: 10, repX: 2, repY: 2 }),
        roughness: 0.86
      });
    } else if (kind === "tile") {
      mat = new THREE.MeshStandardMaterial({
        map: makeTileTexture("#dad2c3", "#8d8578", 8, 8),
        roughness: 0.72
      });
    } else if (kind === "soil") {
      mat = new THREE.MeshStandardMaterial({
        map: H.makeSoilTexture("#5c4a35", { seed, repX: 2, repY: 2 }),
        roughness: 0.94
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        map: H.makeStoneTexture("#98948b", { seed, rows: 6, cols: 5, repX: 2, repY: 2 }),
        roughness: 0.88
      });
    }
    return H.createTerrainPad(rx, rz, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.28,
      roundness: 0.36,
      segsX: 96,
      segsZ: 96,
      mat
    });
  }

  function makeEnamel(hex, opts = {}) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: opts.roughness ?? 0.28,
      metalness: opts.metalness ?? 0.22,
      clearcoat: opts.clearcoat ?? 0.72,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.15
    });
  }

  function makeStainless(seed = 5201, ribs = 20) {
    return new THREE.MeshStandardMaterial({
      map: H.makeMetalTexture("#d6dfe6", { seed, ribs }),
      roughness: 0.22,
      metalness: 0.88
    });
  }

  function makeCopper(seed = 5202) {
    return new THREE.MeshStandardMaterial({
      map: makeCopperHammeredTexture(seed),
      roughness: 0.26,
      metalness: 0.86
    });
  }

  function makeBrass(hex = 0xd9a838) {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.24, metalness: 0.88 });
  }

  function makeIron(hex = 0x262b30, rough = 0.56, metal = 0.68) {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
  }

  function makeClearGlass(opacity = 0.34, tint = 0xe2f4fc) {
    const m = new THREE.MeshPhysicalMaterial({
      color: tint,
      roughness: 0.06,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity,
      depthWrite: false
    });
    m.userData = { noShadow: true };
    return m;
  }

  function makeOak(hex = "#9a6c3e", seed = 5203, horiz = false, boards = 8) {
    return new THREE.MeshStandardMaterial({
      map: H.makePlankTexture(hex, { seed, horizontal: horiz, boards }),
      roughness: 0.78
    });
  }

  function addDialGauge(parent, r, x, y, z, rotY = 0, bezelMat, needle = -0.5, accent = "#1e78c8") {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const body = makeRawCyl(r, r, r * 0.44, 18, bezelMat);
    body.rotation.x = Math.PI * 0.5;
    g.add(body);
    const face = new THREE.Mesh(
      raw(() => new THREE.CircleGeometry(r * 0.86, 18)),
      new THREE.MeshStandardMaterial({ map: makeGaugeTexture(needle, accent), roughness: 0.22 })
    );
    face.position.z = r * 0.235;
    g.add(face);
    parent.add(g);
    return g;
  }

  function makeSack(sx, sy, sz, burlapMat, tieMat, fillMat, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 16), burlapMat);
    body.scale.set(sx, sy, sz);
    body.position.y = 0.22 * sy;
    g.add(body);
    g.add(makeRawCyl(0.088 * sx, 0.12 * sx, 0.06, 14, tieMat, 0, 0.41 * sy, 0));
    g.add(makeRawCyl(0.145 * sx, 0.082 * sx, 0.10, 14, burlapMat, 0, 0.47 * sy, 0));
    if (fillMat) {
      g.add(makeRawCyl(0.128 * sx, 0.08 * sx, 0.04, 14, fillMat, 0, 0.505 * sy, 0));
    }
    return g;
  }

  function makeSpokedWheel(r, tubeR, spokes, rimMat, spokeMat) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(r, tubeR, 14, 30), rimMat));
    const spGeo = markShared(raw(() => new THREE.CylinderGeometry(tubeR * 0.52, tubeR * 0.62, r * 1.9, 8)));
    for (let i = 0; i < spokes; i++) {
      const sp = new THREE.Mesh(spGeo, spokeMat || rimMat);
      sp.rotation.z = (i / spokes) * Math.PI;
      g.add(sp);
    }
    const hub = makeRawCyl(tubeR * 2.1, tubeR * 2.1, tubeR * 2.6, 14, spokeMat || rimMat);
    hub.rotation.x = Math.PI * 0.5;
    g.add(hub);
    return g;
  }

  function finalizeGroup(group, idleParts) {
    H.enableShadows(group);
    group.traverse((o) => {
      if (o.isMesh && o.material && o.material.userData && o.material.userData.noShadow) {
        o.castShadow = false;
      }
    });
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 1. flour_mill — Oak-framed twin grooved granite grist millstone stand
  // =========================================================================
  function buildFlourMill() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.48, 1.42, "stone", 5301));

    const oak = makeOak("#875b32", 5302, false, 6);
    const cedar = makeOak("#b67b45", 5303, true, 8);
    const stoneSide = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#88857d", { seed: 5304, rows: 3, cols: 8 }), roughness: 0.92 });
    const stoneFace = new THREE.MeshStandardMaterial({ map: makeMillstoneTexture(5305), roughness: 0.90 });
    const iron = makeIron();
    const flourMat = new THREE.MeshStandardMaterial({ color: 0xf7f3e6, roughness: 0.94 });
    const burlap = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(5306, "#c9aa76", "FLOUR"), roughness: 0.94 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x6e4b22, roughness: 0.88 });
    const grainMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(5307), roughness: 0.84 });

    // Heavy pegged oak stand pedestal
    const standY = GROUND_Y + 0.58;
    for (const [lx, lz] of [[-0.56, -0.56], [0.56, -0.56], [-0.56, 0.56], [0.56, 0.56]]) {
      group.add(makeBox(0.14, 0.60, 0.14, oak, lx, GROUND_Y + 0.30, lz));
    }
    group.add(makeBox(1.26, 0.10, 0.10, oak, 0, GROUND_Y + 0.24, 0.54));
    group.add(makeBox(1.26, 0.10, 0.10, oak, 0, GROUND_Y + 0.24, -0.54));
    group.add(makeBox(0.10, 0.10, 1.20, oak, -0.54, GROUND_Y + 0.24, 0));
    group.add(makeBox(0.10, 0.10, 1.20, oak, 0.54, GROUND_Y + 0.24, 0));
    group.add(makeBox(1.42, 0.11, 1.42, oak, 0, standY, 0));
    // Vertical forged-iron drive shaft beneath stand
    group.add(makeCyl(0.068, 0.068, 0.62, 16, iron, 0, GROUND_Y + 0.30, 0));
    group.add(makeCyl(0.24, 0.24, 0.09, 20, iron, 0, GROUND_Y + 0.26, 0));

    // Twin massive circular carved grooved granite millstones (lower bedstone + rotating upper runner stone)
    const bedStone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.63, 0.24, 34),
      [stoneSide, stoneFace, stoneSide]
    );
    bedStone.position.set(0, standY + 0.17, 0);
    group.add(bedStone);

    const runnerPivot = new THREE.Group();
    runnerPivot.position.set(0, standY + 0.42, 0);
    const runnerStone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.60, 0.61, 0.25, 34),
      [stoneSide, stoneFace, stoneSide]
    );
    runnerPivot.add(runnerStone);
    // Iron tension banding hoops clasping the runner stone
    const hoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.615, 0.018, 8, 36)), iron);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.y = 0.05;
    runnerPivot.add(hoop);
    runnerPivot.add(makeRawBox(0.32, 0.04, 0.07, iron, 0, 0.13, 0)); // iron rynd bar over eye hole
    group.add(runnerPivot);
    idleParts.push({ mesh: runnerPivot, axis: "y", base: 0, spin: 0.72 });

    // Partial cutaway curved timber casing curb hugging back 220° so carved grooved stones remain heroically visible
    const curb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.69, 0.69, 0.54, 28, 1, true, Math.PI * 0.42, Math.PI * 1.18),
      cedar.clone()
    );
    curb.material.side = THREE.DoubleSide;
    curb.position.set(0, standY + 0.30, 0);
    group.add(curb);
    const rimArc = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.69, 0.032, 8, 28, Math.PI * 1.18)), oak);
    rimArc.rotation.x = Math.PI * 0.5;
    rimArc.rotation.z = -Math.PI * 0.08;
    rimArc.position.set(0, standY + 0.56, 0);
    group.add(rimArc);

    // Tall oak gallows horse frame suspending pyramidal cedar grain feed hopper above central eye hole
    for (const sx of [-0.62, 0.62]) {
      group.add(makeBox(0.095, 1.24, 0.095, oak, sx, standY + 0.65, -0.06));
    }
    group.add(makeBox(1.42, 0.095, 0.14, oak, 0, standY + 1.24, -0.06));
    const hopper = makeCyl(0.46, 0.11, 0.58, 4, cedar, 0, standY + 1.08, 0);
    hopper.rotation.y = Math.PI * 0.25;
    group.add(hopper);
    const grainTop = makeRawCyl(0.40, 0.28, 0.06, 4, grainMat, 0, standY + 1.32, 0);
    grainTop.rotation.y = Math.PI * 0.25;
    group.add(grainTop);
    // Feed shoe trough guiding grain into central eye
    const shoe = makeBox(0.16, 0.08, 0.24, cedar, 0, standY + 0.72, 0.04);
    shoe.rotation.x = 0.24;
    group.add(shoe);

    // Wooden side flour discharge chute dusted with ivory flour -> waiting burlap flour sack
    const chute = new THREE.Group();
    chute.position.set(0.56, standY + 0.10, 0.38);
    chute.rotation.y = 0.58;
    chute.rotation.x = 0.42;
    chute.add(makeBox(0.24, 0.035, 0.56, cedar, 0, 0, 0.20));
    chute.add(makeBox(0.03, 0.11, 0.56, cedar, -0.11, 0.05, 0.20));
    chute.add(makeBox(0.03, 0.11, 0.56, cedar, 0.11, 0.05, 0.20));
    chute.add(makeRawBox(0.18, 0.025, 0.52, flourMat, 0, 0.025, 0.20));
    group.add(chute);

    // Flour cascade stream & soft dust mound around base of sack
    const stream = makeRawCyl(0.038, 0.024, 0.34, 10, flourMat, 0.80, GROUND_Y + 0.52, 0.72);
    stream.rotation.z = -0.16;
    group.add(stream);
    group.add(makeSack(1.06, 1.05, 1.0, burlap, twine, flourMat, 0.86, GROUND_Y, 0.76));
    const dust = makeRawCyl(0.30, 0.38, 0.018, 18, flourMat, 0.86, GROUND_Y + 0.008, 0.76);
    group.add(dust);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 2. dairy_machine — Brushed stainless-steel pasteurizer skid unit
  // =========================================================================
  function buildDairyMachine() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.62, 1.26, "tile", 5401));

    const steel = makeStainless(5402, 22);
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeaf1f7, roughness: 0.12, metalness: 0.94 });
    const diamond = new THREE.MeshStandardMaterial({ map: makeDiamondPlateTexture("#bcc6cf"), roughness: 0.36, metalness: 0.78 });
    const iron = makeIron(0x2a313a);
    const valveRed = makeEnamel(0xd1241e);
    const panelBlue = makeEnamel(0x1b66a8);

    // Diamond-plate stainless skid base frame with adjustable leveling feet
    const skidY = GROUND_Y + 0.15;
    group.add(makeBox(2.44, 0.12, 1.48, diamond, 0, skidY, 0));
    for (const sx of [-1.08, 0, 1.08]) {
      for (const sz of [-0.62, 0.62]) {
        group.add(makeRawCyl(0.055, 0.068, 0.10, 12, iron, sx, GROUND_Y + 0.05, sz));
      }
    }

    // Twin insulated vertical jacketed stainless tanks with domed clamp lids
    for (const [tx, th] of [[-0.68, 1.32], [0.12, 1.18]]) {
      const tankR = 0.42;
      group.add(makeCyl(tankR, tankR, th, 32, steel, tx, skidY + 0.22 + th * 0.5, -0.06));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(tankR, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), chrome);
      dome.scale.set(1, 0.46, 1);
      dome.position.set(tx, skidY + 0.22 + th, -0.06);
      group.add(dome);
      // Heavy sanitary bolted clamp ring around dome seam
      const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(tankR + 0.025, 0.024, 10, 32)), iron);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(tx, skidY + 0.22 + th, -0.06);
      group.add(ring);
      // Hatch manway lid + motor agitator crown
      group.add(makeCyl(0.14, 0.15, 0.07, 18, steel, tx + 0.14, skidY + 0.36 + th, 0.08));
      group.add(makeCyl(0.085, 0.095, 0.22, 14, panelBlue, tx - 0.10, skidY + 0.42 + th, -0.10));
      // 4 tubular legs supporting each tank above skid
      for (let l = 0; l < 4; l++) {
        const a = (l / 4) * Math.PI * 2 + 0.4;
        group.add(makeRawCyl(0.032, 0.032, 0.24, 10, chrome, tx + Math.cos(a) * 0.30, skidY + 0.14, -0.06 + Math.sin(a) * 0.30));
      }
      // Circular brass/blue sanitary pressure dial gauge facing +Z
      addDialGauge(group, 0.095, tx, skidY + 0.22 + th * 0.68, 0.38, 0, chrome, tx < 0 ? -0.45 : -1.05, "#1982d4");
    }

    // Looping arched sanitary chrome heat-exchanger tube bank bridging tanks & right heat-exchanger plates
    group.add(makeBox(0.56, 0.86, 0.48, steel, 0.86, skidY + 0.56, -0.12));
    for (let p = 0; p < 9; p++) {
      group.add(makeRawBox(0.022, 0.78, 0.52, p % 2 === 0 ? chrome : iron, 0.64 + p * 0.055, skidY + 0.56, -0.12));
    }
    for (let i = 0; i < 4; i++) {
      const y = skidY + 0.46 + i * 0.20;
      group.add(makeTube([
        [-0.30, y, 0.26],
        [-0.08, y + 0.08, 0.34],
        [0.18, y + 0.02, 0.34],
        [0.64, y, 0.22]
      ], 0.026, chrome, 20, 10, true));
    }
    // High overhead arched pasteurizer holding transfer loops
    for (const oz of [-0.06, 0.08]) {
      group.add(makeTube([
        [-0.68, skidY + 1.66, oz],
        [-0.50, skidY + 2.02, oz],
        [-0.08, skidY + 2.02, oz],
        [0.12, skidY + 1.54, oz]
      ], 0.032, chrome, 22, 12, false));
    }

    // Blue stainless automation control box on front-right post
    group.add(makeRawCyl(0.03, 0.03, 1.05, 10, chrome, 0.86, skidY + 0.56, 0.48));
    group.add(makeBox(0.42, 0.48, 0.16, panelBlue, 0.86, skidY + 1.18, 0.48));
    const screen = new THREE.Mesh(
      raw(() => new THREE.PlaneGeometry(0.32, 0.11)),
      new THREE.MeshStandardMaterial({ map: makeDigitalStripTexture("72.4°C OK"), emissive: 0x165e66, emissiveIntensity: 0.45 })
    );
    screen.position.set(0.86, skidY + 1.29, 0.563);
    group.add(screen);
    addDialGauge(group, 0.065, 0.76, skidY + 1.09, 0.565, 0, chrome, -0.3);
    addDialGauge(group, 0.065, 0.96, skidY + 1.09, 0.565, 0, chrome, -1.2, "#24a852");

    // Red sanitary butterfly valve handles along foreground manifold
    for (const [vx, vy, vz] of [[-0.68, skidY + 0.34, 0.42], [0.12, skidY + 0.34, 0.42], [0.46, skidY + 0.66, 0.30]]) {
      group.add(makeRawCyl(0.044, 0.044, 0.08, 12, chrome, vx, vy, vz).rotateX(Math.PI * 0.5));
      group.add(makeRawBox(0.16, 0.028, 0.028, valveRed, vx + 0.06, vy + 0.03, vz + 0.05).rotateZ(0.35));
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 3. cheese_maker — Hammered-copper curd kettle vat + rotating harp paddle
  // =========================================================================
  function buildCheeseMaker() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.62, 1.32, "tile", 5501));

    const copper = makeCopper(5502);
    const brass = makeBrass();
    const iron = makeIron(0x23272d);
    const brick = new THREE.MeshStandardMaterial({ map: makeBrickTexture("#9e4a34", "#d6ccba", 5503), roughness: 0.86 });
    const tile = new THREE.MeshStandardMaterial({ map: makeTileTexture("#efe9dc", "#9f9788", 6, 6), roughness: 0.48 });
    const curdMat = new THREE.MeshStandardMaterial({ color: 0xfbf4d8, roughness: 0.32, metalness: 0.02 });
    const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf0c954, roughness: 0.58 });
    const rindMat = new THREE.MeshStandardMaterial({ color: 0xd9a432, roughness: 0.68 });
    const oak = makeOak("#a47444", 5504, true, 7);
    const steel = makeStainless(5505, 16);

    // Circular tiled brick hearth plinth housing the copper vat (-X side)
    const vx = -0.38;
    group.add(makeCyl(0.76, 0.82, 0.64, 28, brick, vx, GROUND_Y + 0.32, 0));
    group.add(makeCyl(0.81, 0.79, 0.075, 28, tile, vx, GROUND_Y + 0.66, 0));
    // Warm recessed ash/firebox door on front of hearth
    group.add(makeBox(0.36, 0.30, 0.10, iron, vx, GROUND_Y + 0.24, 0.75));
    group.add(makeRawBox(0.24, 0.07, 0.02, new THREE.MeshStandardMaterial({ color: 0xff8a22, emissive: 0xff5a08, emissiveIntensity: 0.85 }), vx, GROUND_Y + 0.28, 0.805));

    // Gleaming hammered-copper circular curd kettle vat ringed with brass rivets
    const vat = makeCyl(0.68, 0.58, 0.54, 34, copper, vx, GROUND_Y + 0.90, 0);
    group.add(vat);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.044, 14, 38), brass);
    lip.rotation.x = Math.PI * 0.5;
    lip.position.set(vx, GROUND_Y + 1.17, 0);
    group.add(lip);
    const rivetGeo = markShared(raw(() => new THREE.SphereGeometry(0.018, 6, 5)));
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const rv = new THREE.Mesh(rivetGeo, brass);
      rv.position.set(vx + Math.cos(a) * 0.675, GROUND_Y + 1.07, Math.sin(a) * 0.675);
      group.add(rv);
    }
    // Warm creamy milk curd surface brimming inside kettle
    group.add(makeRawCyl(0.64, 0.64, 0.04, 30, curdMat, vx, GROUND_Y + 1.10, 0));

    // Overhead arched cast-iron gantry with rotating twin-arm curd-cutting harp paddle (idleParts)
    group.add(makeTube([
      [vx - 0.74, GROUND_Y + 0.68, 0],
      [vx - 0.74, GROUND_Y + 1.62, 0],
      [vx - 0.42, GROUND_Y + 1.92, 0],
      [vx + 0.42, GROUND_Y + 1.92, 0],
      [vx + 0.74, GROUND_Y + 1.62, 0],
      [vx + 0.74, GROUND_Y + 0.68, 0]
    ], 0.044, iron, 28, 12, false));
    group.add(makeCyl(0.14, 0.16, 0.24, 18, iron, vx, GROUND_Y + 1.96, 0));
    group.add(makeCyl(0.09, 0.09, 0.08, 14, brass, vx, GROUND_Y + 2.11, 0));

    const harp = new THREE.Group();
    harp.position.set(vx, GROUND_Y + 1.88, 0);
    harp.add(makeRawCyl(0.032, 0.032, 0.92, 12, steel, 0, -0.44, 0));
    harp.add(makeRawBox(0.92, 0.036, 0.036, brass, 0, -0.34, 0));
    for (const sx of [-1, 1]) {
      harp.add(makeRawBox(0.022, 0.48, 0.022, steel, sx * 0.44, -0.58, 0));
      harp.add(makeRawBox(0.32, 0.022, 0.022, steel, sx * 0.28, -0.80, 0));
      for (let w = 0; w < 4; w++) {
        harp.add(makeRawCyl(0.005, 0.005, 0.46, 5, steel, sx * (0.16 + w * 0.08), -0.57, 0));
      }
    }
    group.add(harp);
    idleParts.push({ mesh: harp, axis: "y", base: 0, spin: 0.9 });

    // Wood draining side table (+X side) holding perforated stainless cheese hoop mold & pale-gold wheel
    const tx = 0.84;
    group.add(makeBox(0.86, 0.075, 1.06, oak, tx, GROUND_Y + 0.76, 0.06));
    for (const [lx, lz] of [[-0.34, -0.42], [0.34, -0.42], [-0.34, 0.42], [0.34, 0.42]]) {
      group.add(makeBox(0.075, 0.76, 0.075, oak, tx + lx, GROUND_Y + 0.38, 0.06 + lz));
    }
    group.add(makeBox(0.76, 0.045, 0.94, oak, tx, GROUND_Y + 0.26, 0.06));
    // Perforated stainless cheese hoop mold
    group.add(makeCyl(0.18, 0.18, 0.22, 22, steel, tx - 0.08, GROUND_Y + 0.91, -0.20));
    group.add(makeRawCyl(0.165, 0.165, 0.05, 18, curdMat, tx - 0.08, GROUND_Y + 1.01, -0.20));
    // Fresh pale-gold wheel of aged farmstead cheese with neat display wedge slice
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.14, 28, 1, false, 0, Math.PI * 1.72),
      [rindMat, cheeseMat, rindMat]
    );
    wheel.position.set(tx + 0.04, GROUND_Y + 0.87, 0.28);
    group.add(wheel);
    // Resting lower-shelf aging wheel
    group.add(makeCyl(0.20, 0.20, 0.13, 24, rindMat, tx, GROUND_Y + 0.35, 0.06));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 4. butter_churn — Iron-hooped oak barrel rotary churn on A-frame trestle
  // =========================================================================
  function buildButterChurn() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.36, 1.24, "plank", 5601));

    const oak = makeOak("#9e6b3b", 5602, false, 12);
    const frameOak = makeOak("#784e29", 5603, false, 6);
    const iron = makeIron(0x252a30);
    const butterMat = new THREE.MeshPhysicalMaterial({ color: 0xf7d75c, roughness: 0.30, clearcoat: 0.35 });
    const bowlMat = new THREE.MeshStandardMaterial({ color: 0xb6844e, roughness: 0.68 });
    const handleWood = new THREE.MeshStandardMaterial({ color: 0xc8955c, roughness: 0.7 });

    // Twin sturdy pegged A-frame oak trestle legs
    const axleY = GROUND_Y + 1.04;
    for (const sx of [-0.62, 0.62]) {
      group.add(makeStrut([sx, GROUND_Y + 0.02, -0.52], [sx, axleY + 0.06, 0], 0.048, frameOak, 8, false));
      group.add(makeStrut([sx, GROUND_Y + 0.02, 0.52], [sx, axleY + 0.06, 0], 0.048, frameOak, 8, false));
      group.add(makeBox(0.08, 0.09, 0.88, frameOak, sx, GROUND_Y + 0.32, 0));
      group.add(makeBox(0.11, 0.09, 1.18, frameOak, sx, GROUND_Y + 0.045, 0));
      // Iron pillow-block journal bearing atop A-frame apex
      group.add(makeBox(0.14, 0.14, 0.16, iron, sx, axleY + 0.04, 0));
    }
    group.add(makeBox(1.32, 0.08, 0.09, frameOak, 0, GROUND_Y + 0.32, -0.36));
    group.add(makeBox(1.32, 0.08, 0.09, frameOak, 0, GROUND_Y + 0.32, 0.36));

    // Rotating horizontal iron-hooped oak barrel drum + geared side hand-crank (idleParts)
    const drumPivot = new THREE.Group();
    drumPivot.position.set(0, axleY, 0);

    // Classic convex coopered barrel lathe profile aligned along X
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const y = (t - 0.5) * 0.98;
      const r = 0.36 + Math.sin(t * Math.PI) * 0.135;
      pts.push(new THREE.Vector2(r, y));
    }
    const barrelGeo = new THREE.LatheGeometry(pts, 32);
    barrelGeo.rotateZ(Math.PI * 0.5);
    drumPivot.add(new THREE.Mesh(barrelGeo, oak));
    // Solid circular end heads
    for (const sx of [-1, 1]) {
      const head = makeRawCyl(0.365, 0.365, 0.04, 28, frameOak, sx * 0.47, 0, 0);
      head.rotation.z = Math.PI * 0.5;
      drumPivot.add(head);
    }
    // 4 forged-iron tension barrel hoops
    for (const [hx, hr] of [[-0.41, 0.42], [-0.18, 0.485], [0.18, 0.485], [0.41, 0.42]]) {
      const hoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(hr, 0.017, 10, 34)), iron);
      hoop.rotation.y = Math.PI * 0.5;
      hoop.position.x = hx;
      drumPivot.add(hoop);
    }
    // Latched oval inspection hatch lid on front face of barrel
    const hatch = makeBox(0.32, 0.24, 0.065, frameOak, 0, 0, 0.485);
    drumPivot.add(hatch);
    drumPivot.add(makeRawBox(0.38, 0.036, 0.036, iron, 0, 0, 0.525));
    drumPivot.add(makeRawCyl(0.032, 0.032, 0.07, 10, iron, 0, 0, 0.555).rotateX(Math.PI * 0.5));

    // Side axle & forged-iron geared hand-crank handle (+X end)
    drumPivot.add(makeRawCyl(0.042, 0.042, 1.54, 14, iron).rotateZ(Math.PI * 0.5));
    const gear = makeSpokedWheel(0.24, 0.026, 5, iron, iron);
    gear.rotation.y = Math.PI * 0.5;
    gear.position.x = 0.74;
    drumPivot.add(gear);
    drumPivot.add(makeRawBox(0.036, 0.34, 0.048, iron, 0.80, 0.14, 0));
    const grip = makeCyl(0.028, 0.032, 0.22, 12, handleWood, 0.91, 0.29, 0);
    grip.rotation.z = Math.PI * 0.5;
    drumPivot.add(grip);

    group.add(drumPivot);
    idleParts.push({ mesh: drumPivot, axis: "x", base: 0, spin: 1.15 });

    // Wooden catch bowl heaped with golden butter mounds + wooden paddle beside trestle
    const bowlPts = [
      new THREE.Vector2(0.005, 0),
      new THREE.Vector2(0.18, 0),
      new THREE.Vector2(0.29, 0.14),
      new THREE.Vector2(0.31, 0.22),
      new THREE.Vector2(0.27, 0.22),
      new THREE.Vector2(0.23, 0.11),
      new THREE.Vector2(0.005, 0.06)
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 28), bowlMat);
    bowl.position.set(0.0, GROUND_Y, 0.74);
    group.add(bowl);
    for (const [bx, by, bz, br] of [[0, 0.20, 0.74, 0.13], [-0.11, 0.17, 0.77, 0.095], [0.10, 0.18, 0.70, 0.10], [0.02, 0.27, 0.73, 0.085]]) {
      const scoop = new THREE.Mesh(raw(() => new THREE.SphereGeometry(br, 16, 12)), butterMat);
      scoop.scale.set(1.12, 0.82, 0.98);
      scoop.position.set(bx, GROUND_Y + by, bz);
      group.add(scoop);
    }
    const paddle = makeBox(0.09, 0.018, 0.34, handleWood, 0.18, GROUND_Y + 0.23, 0.78);
    paddle.rotation.set(0.36, -0.45, -0.25);
    group.add(paddle);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 5. yogurt_maker — Ivory & stainless dairy incubator cabinet with 12 glass jars
  // =========================================================================
  function buildYogurtMaker() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.28, 1.16, "tile", 5701));

    const ivory = makeEnamel(0xf3eee2, { roughness: 0.26, clearcoat: 0.78 });
    const steel = makeStainless(5702, 18);
    const copper = makeCopper(5703);
    const brass = makeBrass();
    const dark = makeIron(0x283038);
    const glass = makeClearGlass(0.28, 0xdff5fc);
    const vanilla = new THREE.MeshStandardMaterial({ color: 0xfbf6e8, roughness: 0.32 });
    const blush = new THREE.MeshStandardMaterial({ color: 0xf4b6be, roughness: 0.32 });
    const lidGold = makeEnamel(0xe0a93a);
    const stripMat = new THREE.MeshStandardMaterial({
      map: makeDigitalStripTexture("43.0°C  06h"),
      emissive: 0x1ea89e,
      emissiveIntensity: 0.55,
      roughness: 0.2
    });

    // Rubber leveling feet
    for (const [fx, fz] of [[-0.56, -0.38], [0.56, -0.38], [-0.56, 0.38], [0.56, 0.38]]) {
      group.add(makeRawCyl(0.055, 0.068, 0.08, 12, dark, fx, GROUND_Y + 0.04, fz));
    }

    // Hollow-fronted ivory incubator cabinet shell so 12 jars stay vividly visible behind clearcoat door
    const cabY = GROUND_Y + 0.10;
    const cw = 1.34, ch = 1.24, cd = 0.90;
    group.add(makeBox(cw, 0.14, cd, ivory, 0, cabY + 0.07, 0));         // base
    group.add(makeBox(cw, 0.22, cd, ivory, 0, cabY + ch - 0.11, 0));   // header bezel
    group.add(makeBox(0.11, ch, cd, ivory, -cw * 0.5 + 0.055, cabY + ch * 0.5, 0)); // left wall
    group.add(makeBox(0.11, ch, cd, ivory, cw * 0.5 - 0.055, cabY + ch * 0.5, 0));  // right wall
    group.add(makeBox(cw - 0.12, ch - 0.16, 0.10, steel, 0, cabY + ch * 0.5, -cd * 0.5 + 0.05)); // brushed interior rear

    // Curved brushed stainless top fermentation dome
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, cw - 0.08, 28, 1, false, 0, Math.PI), steel);
    dome.rotation.set(0, 0, Math.PI * 0.5);
    dome.scale.set(0.58, 1.0, 0.96);
    dome.position.set(0, cabY + ch, 0);
    group.add(dome);
    group.add(makeCyl(0.11, 0.13, 0.10, 18, steel, 0, cabY + ch + 0.28, 0));

    // Glowing teal indicator dial strip across header fascia
    const strip = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.86, 0.14)), stripMat);
    strip.position.set(-0.08, cabY + ch - 0.10, cd * 0.5 + 0.004);
    group.add(strip);
    group.add(makeRawCyl(0.048, 0.048, 0.05, 14, steel, 0.48, cabY + ch - 0.10, cd * 0.5 + 0.025).rotateX(Math.PI * 0.5));

    // 2 neat stainless shelving trays lined with 12 lidded petite glass yogurt jars (HP.raw)
    const jarGlassGeo = markShared(raw(() => new THREE.CylinderGeometry(0.068, 0.072, 0.19, 14)));
    const jarFillGeo = markShared(raw(() => new THREE.CylinderGeometry(0.060, 0.064, 0.14, 12)));
    const jarLidGeo = markShared(raw(() => new THREE.CylinderGeometry(0.073, 0.073, 0.036, 14)));

    for (let shelf = 0; shelf < 2; shelf++) {
      const sy = cabY + 0.24 + shelf * 0.42;
      group.add(makeBox(cw - 0.24, 0.038, cd - 0.22, steel, 0, sy, 0.02));
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const jx = -0.34 + col * 0.34;
          const jz = -0.14 + row * 0.28;
          const fill = new THREE.Mesh(jarFillGeo, (shelf + col + row) % 2 === 0 ? blush : vanilla);
          fill.position.set(jx, sy + 0.095, jz);
          group.add(fill);
          const outer = new THREE.Mesh(jarGlassGeo, glass);
          outer.position.set(jx, sy + 0.115, jz);
          group.add(outer);
          const lid = new THREE.Mesh(jarLidGeo, lidGold);
          lid.position.set(jx, sy + 0.22, jz);
          group.add(lid);
        }
      }
    }

    // Framed clearcoat glass front viewing door + brushed vertical pull handle
    const doorZ = cd * 0.5 + 0.012;
    const dBot = cabY + 0.15, dTop = cabY + ch - 0.23, dMid = (dBot + dTop) * 0.5, dH = dTop - dBot;
    group.add(makeRawBox(cw - 0.24, dH, 0.022, glass, 0, dMid, doorZ));
    group.add(makeRawBox(cw - 0.18, 0.045, 0.042, steel, 0, dTop, doorZ));
    group.add(makeRawBox(cw - 0.18, 0.045, 0.042, steel, 0, dBot, doorZ));
    group.add(makeRawBox(0.045, dH, 0.042, steel, -cw * 0.5 + 0.11, dMid, doorZ));
    group.add(makeRawBox(0.045, dH, 0.042, steel, cw * 0.5 - 0.11, dMid, doorZ));
    group.add(makeStrut([cw * 0.5 - 0.11, dMid - 0.20, doorZ + 0.06], [cw * 0.5 - 0.11, dMid + 0.20, doorZ + 0.06], 0.017, steel, 10, true));

    // Side copper thermometer probe & curved brass dial
    group.add(makeTube([[cw * 0.5, cabY + 0.68, 0], [cw * 0.5 + 0.18, cabY + 0.72, 0.04], [cw * 0.5 + 0.22, cabY + 1.02, 0.08]], 0.022, copper, 16, 10, false));
    addDialGauge(group, 0.095, cw * 0.5 + 0.22, cabY + 1.12, 0.08, 0.25, brass, -0.35, "#24a89d");

    // Vertical chrome corner accents, door hinges & top steam breather ring
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeCyl(0.028, 0.028, ch, 16, steel, sx * (cw * 0.5), cabY + ch * 0.5, sz * (cd * 0.5)));
      }
    }
    const ventRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 10, 26), brass);
    ventRing.rotation.x = Math.PI * 0.5;
    ventRing.position.set(0, cabY + ch + 0.24, 0);
    group.add(ventRing);
    for (const hy of [0.34, 0.78]) {
      group.add(makeCyl(0.022, 0.022, 0.10, 14, steel, -cw * 0.5 + 0.09, cabY + hy, doorZ + 0.02));
    }
    // Front brass rotary control bezels & brushed stainless side milk-culture pitcher
    for (const kx of [-0.30, 0.0, 0.30]) {
      const bz = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 10, 24), brass);
      bz.position.set(kx, cabY + ch - 0.12, doorZ + 0.012);
      group.add(bz);
    }
    const pitX = -cw * 0.5 - 0.26;
    group.add(makeCyl(0.115, 0.145, 0.36, 26, steel, pitX, GROUND_Y + 0.18, 0.18));
    const pitLip = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.014, 12, 28), brass);
    pitLip.rotation.x = Math.PI * 0.5;
    pitLip.position.set(pitX, GROUND_Y + 0.36, 0.18);
    group.add(pitLip);
    group.add(makeTube([[pitX - 0.12, GROUND_Y + 0.31, 0.18], [pitX - 0.22, GROUND_Y + 0.25, 0.18], [pitX - 0.21, GROUND_Y + 0.13, 0.18], [pitX - 0.13, GROUND_Y + 0.09, 0.18]], 0.014, steel, 20, 12, false));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 6. bakery_oven — Beehive vaulted red-brick wood-fired artisan hearth oven
  // =========================================================================
  function buildBakeryOven() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.62, 1.66, "stone", 5801));

    const brick = new THREE.MeshStandardMaterial({ map: makeBrickTexture("#b0422b", "#d6ccba", 5802), roughness: 0.86 });
    const stone = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#8f8a80", { seed: 5803, rows: 5, cols: 5 }), roughness: 0.90 });
    const limestone = new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 0.80 });
    const darkSoots = new THREE.MeshStandardMaterial({ color: 0x1c1715, roughness: 0.96 });
    const iron = makeIron();
    const bark = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#5c3d24", { seed: 5804, boards: 5 }), roughness: 0.94 });
    const logEnd = new THREE.MeshStandardMaterial({ color: 0xd7b37f, roughness: 0.85 });
    const peelWood = makeOak("#bd8e56", 5805, false, 4);
    const loafMat = new THREE.MeshStandardMaterial({ color: 0xd28b32, roughness: 0.72 });
    const scoreMat = new THREE.MeshStandardMaterial({ color: 0xf2d7a2, roughness: 0.85 });
    const emberMat = new THREE.MeshStandardMaterial({ color: 0xff5a12, emissive: 0xff3c00, emissiveIntensity: 1.1, roughness: 0.6 });
    const flameMat = new THREE.MeshStandardMaterial({ color: 0xffc62e, emissive: 0xff8e0a, emissiveIntensity: 1.25, roughness: 0.25 });

    // Thick arched stone masonry base with recessed firewood nook underneath
    const hearthY = GROUND_Y + 0.86;
    group.add(makeBox(0.42, 0.84, 1.62, stone, -0.68, GROUND_Y + 0.42, -0.06));
    group.add(makeBox(0.42, 0.84, 1.62, stone, 0.68, GROUND_Y + 0.42, -0.06));
    group.add(makeBox(1.76, 0.84, 0.42, stone, 0, GROUND_Y + 0.42, -0.68));
    group.add(makeBox(1.12, 0.22, 1.38, stone, 0, GROUND_Y + 0.74, 0.04));

    // Neat stacked split firewood logs stored inside arched lower nook (HP.raw)
    const logGeo = markShared(raw(() => new THREE.CylinderGeometry(0.068, 0.072, 0.78, 9)));
    logGeo.rotateX(Math.PI * 0.5);
    const rows = [5, 5, 4, 3];
    rows.forEach((cnt, rIdx) => {
      for (let i = 0; i < cnt; i++) {
        const lg = new THREE.Mesh(logGeo, [bark, logEnd, logEnd]);
        lg.position.set(-(cnt - 1) * 0.078 + i * 0.156, GROUND_Y + 0.07 + rIdx * 0.118, 0.18 + (rIdx % 2) * 0.03);
        group.add(lg);
      }
    });

    // Protruding limestone hearth deck ledge
    group.add(makeBox(1.94, 0.13, 1.98, limestone, 0, hearthY, 0.08));

    // Beehive vaulted red-brick dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.54),
      brick
    );
    dome.scale.set(1.0, 0.96, 1.04);
    dome.position.set(0, hearthY + 0.04, -0.08);
    group.add(dome);

    // Recessed brick-arched front oven tunnel mouth (+Z)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, hearthY + 0.06, 0.68);
    for (const sx of [-0.36, 0.36]) {
      archGroup.add(makeBox(0.18, 0.34, 0.42, brick, sx, 0.17, 0));
    }
    const archRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.11, 14, 24, Math.PI), brick);
    archRing.position.set(0, 0.34, 0.06);
    archGroup.add(archRing);
    // Dark recessed interior fire chamber backplate
    const voidBack = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.35, 22)), darkSoots);
    voidBack.position.set(0, 0.30, -0.02);
    archGroup.add(voidBack);
    archGroup.add(makeRawBox(0.62, 0.32, 0.06, darkSoots, 0, 0.16, -0.04));

    // Glowing amber ember bed & animated 3D stylized flame tongues
    const emberGeo = markShared(raw(() => new THREE.DodecahedronGeometry(0.055, 0)));
    for (let e = 0; e < 7; e++) {
      const em = new THREE.Mesh(emberGeo, emberMat);
      em.position.set(-0.22 + e * 0.072, 0.045, 0.06 + (e % 2) * 0.05);
      em.scale.set(1.2, 0.6, 1.0);
      archGroup.add(em);
    }
    const flameGeo = markShared(raw(() => new THREE.ConeGeometry(0.055, 0.24, 8)));
    for (let f = 0; f < 5; f++) {
      const fl = new THREE.Mesh(flameGeo, f % 2 === 0 ? flameMat : emberMat);
      fl.position.set(-0.16 + f * 0.08, 0.15 + (f === 2 ? 0.04 : 0), 0.07);
      fl.scale.set(1, 0.85 + (f === 2 ? 0.35 : 0), 0.7);
      archGroup.add(fl);
      idleParts.push({ mesh: fl, axis: "z", base: (f - 2) * 0.08, freq: 6.4 + f * 1.1, amp: 0.14, phase: f * 0.9 });
    }
    group.add(archGroup);

    // Tall tapered brick flue chimney with iron damper collar & rain hood
    group.add(makeCyl(0.20, 0.28, 0.98, 22, brick, 0, hearthY + 1.06, 0.42));
    group.add(makeCyl(0.25, 0.23, 0.08, 22, limestone, 0, hearthY + 1.56, 0.42));
    group.add(makeRawCyl(0.018, 0.018, 0.56, 8, iron, 0, hearthY + 1.24, 0.42).rotateZ(Math.PI * 0.5));
    group.add(makeCyl(0.04, 0.32, 0.16, 20, iron, 0, hearthY + 1.76, 0.42));
    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * Math.PI * 2;
      group.add(makeRawCyl(0.012, 0.012, 0.18, 6, iron, Math.cos(a) * 0.18, hearthY + 1.65, 0.42 + Math.sin(a) * 0.18));
    }

    // Long-handled wooden baker's peel resting on limestone ledge holding a scored golden boule loaf
    const peel = new THREE.Group();
    peel.position.set(0.10, hearthY + 0.085, 0.88);
    peel.rotation.y = 0.24;
    peel.add(makeBox(0.36, 0.022, 0.40, peelWood, 0, 0, 0));
    peel.add(makeRawCyl(0.022, 0.024, 0.92, 10, peelWood, 0, 0.01, 0.64).rotateX(Math.PI * 0.5));
    const boule = new THREE.Mesh(new THREE.SphereGeometry(0.155, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), loafMat);
    boule.scale.set(1.06, 0.72, 1.0);
    boule.position.set(0, 0.01, -0.02);
    peel.add(boule);
    // Crisp decorative pale flour-dusted cross scores atop loaf
    for (const ang of [-0.45, 0.45]) {
      const sc = makeRawBox(0.18, 0.016, 0.024, scoreMat, 0, 0.115, -0.02);
      sc.rotation.y = ang;
      peel.add(sc);
    }
    group.add(peel);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 7. bread_station — Butcher-block oak artisan baker's workbench
  // =========================================================================
  function buildBreadStation() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.58, 1.24, "plank", 5901));

    const oak = makeOak("#95673a", 5902, false, 6);
    const flourTop = new THREE.MeshStandardMaterial({ map: makeFlourWoodTexture(5903), roughness: 0.76 });
    const maple = new THREE.MeshStandardMaterial({ color: 0xdab078, roughness: 0.58 });
    const doughMat = new THREE.MeshStandardMaterial({ color: 0xf7ebd2, roughness: 0.74 });
    const crust = new THREE.MeshStandardMaterial({ color: 0xcf8730, roughness: 0.68 });
    const score = new THREE.MeshStandardMaterial({ color: 0xf3dca8, roughness: 0.85 });
    const ceramic = makeEnamel(0x3a728c, { roughness: 0.22, clearcoat: 0.85 });
    const iron = makeIron(0x282d33);
    const steel = makeStainless(5904, 16);
    const banneton = new THREE.MeshStandardMaterial({ color: 0xd6ba86, roughness: 0.90 });
    const burlap = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(5905, "#ece6d8", "FLOUR"), roughness: 0.92 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x7a572c });
    const flour = new THREE.MeshStandardMaterial({ color: 0xfaf7ee, roughness: 0.95 });

    const topY = GROUND_Y + 0.86;
    const tw = 2.18, td = 1.06;
    // Heavy butcher-block top with flour-dusted canvas texture on upper face
    const topMesh = new THREE.Mesh(
      new THREE.BoxGeometry(tw, 0.11, td),
      [oak, oak, flourTop, oak, oak, oak]
    );
    topMesh.position.set(0, topY, 0);
    group.add(topMesh);
    // 4 stout oak workbench legs & apron skirt
    for (const [lx, lz] of [[-0.96, -0.42], [0.96, -0.42], [-0.96, 0.42], [0.96, 0.42]]) {
      group.add(makeBox(0.10, 0.82, 0.10, oak, lx, GROUND_Y + 0.41, lz));
    }
    group.add(makeBox(tw - 0.16, 0.12, td - 0.18, oak, 0, topY - 0.11, 0));

    // Lower slatted oak shelf
    for (let s = 0; s < 6; s++) {
      group.add(makeRawBox(tw - 0.16, 0.032, 0.12, oak, 0, GROUND_Y + 0.24, -0.35 + s * 0.14));
    }
    // Stacked woven proofing bannetons & white flour sack on lower shelf
    for (const [bx, bz, stack] of [[-0.58, 0.04, 3], [-0.08, -0.06, 2]]) {
      for (let k = 0; k < stack; k++) {
        group.add(makeRawCyl(0.18, 0.14, 0.09, 18, banneton, bx, GROUND_Y + 0.30 + k * 0.075, bz));
      }
    }
    group.add(makeSack(1.0, 0.88, 0.92, burlap, twine, flour, 0.56, GROUND_Y + 0.255, 0.02));

    // Plump risen dough mound + turned maple rolling pin (left-center)
    const dough = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), doughMat);
    dough.scale.set(1.18, 0.74, 1.02);
    dough.position.set(-0.22, topY + 0.052, 0.06);
    group.add(dough);
    const pin = new THREE.Group();
    pin.position.set(-0.18, topY + 0.095, 0.34);
    pin.rotation.y = 0.26;
    pin.add(makeCyl(0.036, 0.036, 0.34, 16, maple).rotateZ(Math.PI * 0.5));
    pin.add(makeRawCyl(0.017, 0.017, 0.54, 12, maple).rotateZ(Math.PI * 0.5));
    group.add(pin);

    // Braided wire cooling rack holding 3 scored crusty golden baguettes (right side)
    const rx = 0.56;
    group.add(makeRawBox(0.76, 0.02, 0.54, iron, rx, topY + 0.075, 0.04));
    for (let i = -3; i <= 3; i++) {
      group.add(makeRawCyl(0.005, 0.005, 0.74, 5, steel, rx, topY + 0.086, 0.04 + i * 0.075).rotateZ(Math.PI * 0.5));
    }
    for (let b = 0; b < 3; b++) {
      const bz = -0.11 + b * 0.15;
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.52, 8, 16), crust);
      bag.rotation.z = Math.PI * 0.5;
      bag.scale.set(1.0, 1.0, 0.78);
      bag.position.set(rx, topY + 0.125, bz);
      group.add(bag);
      for (let sc = -2; sc <= 2; sc++) {
        const mark = makeRawBox(0.055, 0.014, 0.02, score, rx + sc * 0.10, topY + 0.168, bz);
        mark.rotation.y = 0.52;
        group.add(mark);
      }
    }

    // Glazed ceramic mixing bowl (left side)
    const bPts = [
      new THREE.Vector2(0.005, 0), new THREE.Vector2(0.14, 0), new THREE.Vector2(0.24, 0.16),
      new THREE.Vector2(0.25, 0.22), new THREE.Vector2(0.22, 0.22), new THREE.Vector2(0.19, 0.10),
      new THREE.Vector2(0.005, 0.06)
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bPts, 24), ceramic);
    bowl.position.set(-0.76, topY + 0.055, -0.06);
    group.add(bowl);
    group.add(makeRawCyl(0.19, 0.14, 0.05, 18, flour, -0.76, topY + 0.20, -0.06));

    // Vertical iron hanging utensil backrail with scraper, whisk & paddle
    const backZ = -td * 0.5 + 0.06;
    for (const sx of [-0.88, 0.88]) {
      group.add(makeRawCyl(0.024, 0.024, 0.88, 10, iron, sx, topY + 0.46, backZ));
    }
    group.add(makeRawCyl(0.022, 0.022, 1.88, 12, iron, 0, topY + 0.88, backZ).rotateZ(Math.PI * 0.5));
    // Upper small spice/jar shelf attached to rail posts
    group.add(makeBox(1.80, 0.04, 0.22, oak, 0, topY + 0.62, backZ + 0.08));
    // Hanging utensils
    group.add(makeRawBox(0.14, 0.11, 0.012, steel, -0.42, topY + 0.72, backZ + 0.04)); // bench scraper
    group.add(makeRawBox(0.15, 0.032, 0.028, maple, -0.42, topY + 0.78, backZ + 0.04));
    group.add(makeRawCyl(0.014, 0.014, 0.22, 8, steel, 0.0, topY + 0.74, backZ + 0.04)); // whisk
    const whiskHead = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.055, 8, 6)), steel);
    whiskHead.scale.set(0.8, 1.4, 0.8);
    whiskHead.position.set(0.0, topY + 0.56, backZ + 0.04);
    group.add(whiskHead);
    group.add(makeRawBox(0.11, 0.30, 0.016, maple, 0.44, topY + 0.68, backZ + 0.04)); // bread board/paddle

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 8. jam_maker — Tiled farm kitchen preserve counter & copper jam cauldron
  // =========================================================================
  function buildJamMaker() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.56, 1.24, "tile", 6001));

    const tileMat = new THREE.MeshStandardMaterial({ map: makeTileTexture("#f2ece0", "#aba293", 8, 8), roughness: 0.42 });
    const creamWood = makeEnamel(0xe6dcc8, { roughness: 0.46, clearcoat: 0.32 });
    const copper = makeCopper(6002);
    const brass = makeBrass();
    const iron = makeIron();
    const jamRuby = new THREE.MeshPhysicalMaterial({ color: 0x8f0d24, emissive: 0x3b040e, emissiveIntensity: 0.24, roughness: 0.12, clearcoat: 1.0 });
    const jamApricot = new THREE.MeshPhysicalMaterial({ color: 0xe87b16, roughness: 0.14, clearcoat: 1.0 });
    const glass = makeClearGlass(0.32);
    const wood = makeOak("#ad7c48", 6003, false, 4);
    const flameBlue = new THREE.MeshStandardMaterial({ color: 0x38b6ff, emissive: 0x1a94ff, emissiveIntensity: 1.1 });

    // Tiled farm kitchen preserve counter cabinet + backsplash
    const cy = GROUND_Y + 0.82;
    group.add(makeBox(2.08, 0.80, 1.06, creamWood, 0, GROUND_Y + 0.40, 0));
    group.add(makeBox(2.18, 0.09, 1.14, tileMat, 0, cy, 0));
    group.add(makeBox(2.14, 1.08, 0.09, tileMat, 0, cy + 0.56, -0.52));
    // Front cabinet panel doors & brass knobs
    for (const dx of [-0.66, 0, 0.66]) {
      group.add(makeRawBox(0.54, 0.62, 0.03, tileMat, dx, GROUND_Y + 0.40, 0.535));
      const kn = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.028, 10, 8)), brass);
      kn.position.set(dx + 0.18, GROUND_Y + 0.44, 0.565);
      group.add(kn);
    }

    // Ringed brass gas burner + blue flame ring (-X center)
    const kx = -0.34;
    group.add(makeCyl(0.40, 0.42, 0.075, 24, iron, kx, cy + 0.08, 0.04));
    const bRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.31, 0.022, 8, 28)), brass);
    bRing.rotation.x = Math.PI * 0.5;
    bRing.position.set(kx, cy + 0.125, 0.04);
    group.add(bRing);
    const fRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.33, 0.016, 6, 26)), flameBlue);
    fRing.rotation.x = Math.PI * 0.5;
    fRing.position.set(kx, cy + 0.14, 0.04);
    group.add(fRing);

    // Wide gleaming hammered-copper preserving cauldron brimming with glossy deep-ruby berry jam
    group.add(makeCyl(0.50, 0.38, 0.36, 34, copper, kx, cy + 0.31, 0.04));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.028, 12, 34), brass);
    lip.rotation.x = Math.PI * 0.5;
    lip.position.set(kx, cy + 0.49, 0.04);
    group.add(lip);
    for (const sx of [-1, 1]) {
      const hdl = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.095, 0.018, 8, 18, Math.PI)), brass);
      hdl.position.set(kx + sx * 0.50, cy + 0.42, 0.04);
      hdl.rotation.z = -sx * Math.PI * 0.45;
      group.add(hdl);
    }
    group.add(makeRawCyl(0.46, 0.46, 0.03, 28, jamRuby, kx, cy + 0.45, 0.04));

    // Gently stirring angled wooden paddle inside cauldron (idleParts)
    const stirPiv = new THREE.Group();
    stirPiv.position.set(kx, cy + 0.46, 0.04);
    const spoon = makeCyl(0.020, 0.024, 0.68, 10, wood, 0.12, 0.24, 0);
    spoon.rotation.z = -0.38;
    stirPiv.add(spoon);
    group.add(stirPiv);
    idleParts.push({ mesh: stirPiv, axis: "y", base: 0, spin: 0.78 });

    // Overhead gleaming copper steam hood chimney
    const hood = makeCyl(0.20, 0.62, 0.46, 4, copper, kx, cy + 1.38, -0.02);
    hood.rotation.y = Math.PI * 0.25;
    group.add(hood);
    group.add(makeCyl(0.16, 0.17, 0.42, 20, copper, kx, cy + 1.78, -0.02));

    // Wire basket of fresh ruby berries + neatly filled gleaming red & apricot lidded mason jars (+X side)
    group.add(makeRawCyl(0.20, 0.16, 0.12, 16, iron, 0.56, cy + 0.10, -0.22));
    const berryGeo = markShared(raw(() => new THREE.SphereGeometry(0.034, 8, 6)));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const b = new THREE.Mesh(berryGeo, jamRuby);
      b.position.set(0.56 + Math.cos(a) * (i < 7 ? 0.10 : 0.04), cy + 0.16 + (i >= 7 ? 0.04 : 0), -0.22 + Math.sin(a) * (i < 7 ? 0.10 : 0.04));
      group.add(b);
    }
    const jFill = markShared(raw(() => new THREE.CylinderGeometry(0.062, 0.064, 0.145, 14)));
    const jOut = markShared(raw(() => new THREE.CylinderGeometry(0.070, 0.072, 0.18, 14)));
    const jLid = markShared(raw(() => new THREE.CylinderGeometry(0.072, 0.072, 0.032, 14)));
    for (let i = 0; i < 6; i++) {
      const jx = 0.34 + (i % 3) * 0.21;
      const jz = 0.12 + Math.floor(i / 3) * 0.22;
      const fill = new THREE.Mesh(jFill, i % 2 === 0 ? jamRuby : jamApricot);
      fill.position.set(jx, cy + 0.125, jz);
      group.add(fill);
      const out = new THREE.Mesh(jOut, glass);
      out.position.set(jx, cy + 0.14, jz);
      group.add(out);
      const lid = new THREE.Mesh(jLid, brass);
      lid.position.set(jx, cy + 0.24, jz);
      group.add(lid);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.009, 8, 22), brass);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(jx, cy + 0.228, jz);
      group.add(collar);
    }
    // Woven brass basket lip rings, plump top garnish berries & hanging copper skimmer ladle on backsplash rail
    for (const ry of [0.06, 0.11, 0.16]) {
      const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.172 + (ry - 0.06) * 0.34, 0.011, 10, 28), brass);
      bRing.rotation.x = Math.PI * 0.5;
      bRing.position.set(0.56, cy + ry, -0.22);
      group.add(bRing);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const topBerry = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 12), i % 2 === 0 ? jamRuby : jamApricot);
      topBerry.position.set(0.56 + Math.cos(a) * 0.085, cy + 0.188, -0.22 + Math.sin(a) * 0.085);
      group.add(topBerry);
    }
    group.add(makeTube([[0.18, cy + 0.84, -0.42], [0.92, cy + 0.84, -0.42]], 0.016, brass, 20, 12, false));
    for (const [lx, rBowl] of [[0.38, 0.082], [0.64, 0.068]]) {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 20), brass);
      hook.position.set(lx, cy + 0.82, -0.415);
      group.add(hook);
      group.add(makeTube([[lx, cy + 0.80, -0.41], [lx, cy + 0.50, -0.40]], 0.011, wood, 16, 10, false));
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(rBowl, 20, 14, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), copper);
      bowl.rotation.x = Math.PI * 0.5;
      bowl.position.set(lx, cy + 0.43, -0.39);
      group.add(bowl);
    }
    // Lower rolled copper floor preserving jug sitting cleanly at front-right corner of hearth pad
    group.add(makeCyl(0.11, 0.15, 0.34, 24, copper, 1.18, GROUND_Y + 0.17, 0.34));
    const jugRim = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.014, 10, 26), brass);
    jugRim.rotation.x = Math.PI * 0.5;
    jugRim.position.set(1.18, GROUND_Y + 0.34, 0.34);
    group.add(jugRim);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 9. juice_press — Twin-post crimson-iron hydraulic cider rack press
  // =========================================================================
  function buildJuicePress() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.38, 1.32, "stone", 6101));

    const crimson = makeEnamel(0xac1f1b);
    const iron = makeIron();
    const steel = makeStainless(6102, 18);
    const oak = makeOak("#bc8442", 6103, false, 6);
    const cider = new THREE.MeshPhysicalMaterial({ color: 0xd98a18, roughness: 0.10, clearcoat: 1.0, transparent: true, opacity: 0.86 });
    const glass = makeClearGlass(0.38, 0xf2f7fa);
    const appleRed = makeEnamel(0xc82622, { roughness: 0.28, clearcoat: 0.65 });

    // Heavy splayed crimson-iron floor feet & support table frame
    const basinY = GROUND_Y + 0.66;
    for (const sx of [-0.62, 0.62]) {
      group.add(makeBox(0.14, 0.12, 1.06, crimson, sx, GROUND_Y + 0.06, 0));
      group.add(makeBox(0.11, 1.72, 0.13, crimson, sx, GROUND_Y + 0.92, 0));
      group.add(makeStrut([sx, GROUND_Y + 0.08, 0.46], [sx, basinY, 0.04], 0.036, crimson, 8, true));
      group.add(makeStrut([sx, GROUND_Y + 0.08, -0.46], [sx, basinY, -0.04], 0.036, crimson, 8, true));
    }
    group.add(makeBox(1.48, 0.17, 0.22, crimson, 0, GROUND_Y + 1.78, 0)); // massive crown arch crosshead
    group.add(makeCyl(0.15, 0.16, 0.20, 18, iron, 0, GROUND_Y + 1.80, 0));  // brass/iron threaded bushing nut
    group.add(makeBox(1.26, 0.09, 0.84, crimson, 0, basinY - 0.06, 0));

    // Wide flanged stainless catch basin pooled with glistening amber-gold fresh cider + spout
    group.add(makeCyl(0.56, 0.50, 0.14, 34, steel, 0, basinY + 0.05, 0));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.025, 10, 34), steel);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.set(0, basinY + 0.12, 0);
    group.add(rim);
    group.add(makeRawCyl(0.51, 0.51, 0.03, 30, cider, 0, basinY + 0.10, 0));
    // Angled front pouring spout & cider trickle stream -> glass jug carafe
    const spout = makeBox(0.14, 0.05, 0.34, steel, 0, basinY + 0.02, 0.58);
    spout.rotation.x = 0.28;
    group.add(spout);
    group.add(makeRawCyl(0.016, 0.011, 0.24, 8, cider, 0, basinY - 0.12, 0.72));

    // Glass jug carafe resting underneath spout filled with cider
    const jugX = 0, jugZ = 0.72;
    group.add(makeRawCyl(0.16, 0.14, 0.28, 20, cider, jugX, GROUND_Y + 0.16, jugZ));
    group.add(makeCyl(0.175, 0.155, 0.34, 22, glass, jugX, GROUND_Y + 0.18, jugZ));
    group.add(makeRawCyl(0.052, 0.095, 0.11, 16, glass, jugX, GROUND_Y + 0.39, jugZ));
    const jugHdl = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.075, 0.014, 6, 14, Math.PI)), glass);
    jugHdl.position.set(0.14, GROUND_Y + 0.31, jugZ);
    jugHdl.rotation.z = -Math.PI * 0.5;
    group.add(jugHdl);

    // Thick circular slatted golden oak press cage braced by dual bolted iron hoops (HP.raw)
    const cageR = 0.38;
    const slatGeo = markShared(raw(() => new THREE.BoxGeometry(0.072, 0.62, 0.032)));
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const sl = new THREE.Mesh(slatGeo, oak);
      sl.position.set(Math.cos(a) * cageR, basinY + 0.42, Math.sin(a) * cageR);
      sl.rotation.y = -a + Math.PI * 0.5;
      group.add(sl);
    }
    group.add(makeRawCyl(cageR - 0.025, cageR - 0.025, 0.50, 20, cider, 0, basinY + 0.36, 0));
    for (const hy of [0.26, 0.58]) {
      const hp = new THREE.Mesh(raw(() => new THREE.TorusGeometry(cageR + 0.026, 0.018, 10, 34)), iron);
      hp.rotation.x = Math.PI * 0.5;
      hp.position.set(0, basinY + hy, 0);
      group.add(hp);
    }
    // Pressing oak platen block inside top of cage
    group.add(makeCyl(cageR - 0.03, cageR - 0.03, 0.09, 24, oak, 0, basinY + 0.72, 0));
    group.add(makeCyl(0.14, 0.16, 0.08, 16, iron, 0, basinY + 0.80, 0));

    // Vertical 14-turn helical steel screw spindle topped with spoked cast-iron flywheel wheel
    const screwGrp = new THREE.Group();
    screwGrp.position.set(0, basinY + 0.82, 0);
    screwGrp.add(makeRawCyl(0.044, 0.044, 0.88, 16, steel, 0, 0.44, 0));
    screwGrp.add(makeHelixTube(0.052, 0.80, 14, 0.011, steel, 112, 6));
    const wheel = makeSpokedWheel(0.46, 0.034, 6, iron, crimson);
    wheel.rotation.x = Math.PI * 0.5;
    wheel.position.y = 0.88;
    screwGrp.add(wheel);
    screwGrp.add(makeRawCyl(0.024, 0.024, 0.16, 10, oak, 0.42, 0.96, 0));
    group.add(screwGrp);
    idleParts.push({ mesh: screwGrp, axis: "y", base: 0, freq: 0.9, amp: 0.55, phase: 0 });

    // Accent cluster of shiny red orchard apples resting near carafe
    const aGeo = markShared(raw(() => new THREE.SphereGeometry(0.072, 12, 10)));
    for (const [ax, az] of [[0.42, 0.64], [0.55, 0.56], [0.46, 0.48]]) {
      const ap = new THREE.Mesh(aGeo, appleRed);
      ap.position.set(ax, GROUND_Y + 0.068, az);
      group.add(ap);
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 10. fruit_dryer — Cedar & stainless solar/convection dehydrator cabinet
  // =========================================================================
  function buildFruitDryer() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.42, 1.32, "plank", 6201));

    const cedar = makeOak("#a96b38", 6202, true, 9);
    const darkCedar = makeOak("#7a4a24", 6203, false, 6);
    const steel = makeStainless(6204, 18);
    const solarGlass = makeClearGlass(0.40, 0xcbe8f8);
    const absorber = new THREE.MeshStandardMaterial({ color: 0x1e2328, roughness: 0.72, metalness: 0.35 });
    const meshMat = new THREE.MeshStandardMaterial({ map: makeBrassMeshTexture(), transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const appleMat = new THREE.MeshStandardMaterial({ color: 0xd12c26, roughness: 0.55 });
    const citrusMat = new THREE.MeshStandardMaterial({ color: 0xf48b1a, roughness: 0.48 });
    const apricotMat = new THREE.MeshStandardMaterial({ color: 0xf2b92c, roughness: 0.52 });

    const cw = 1.18, ch = 1.48, cd = 0.86;
    const by = GROUND_Y + 0.14;
    // Corner timber feet
    for (const [lx, lz] of [[-0.52, -0.36], [0.52, -0.36], [-0.52, 0.36], [0.52, 0.36]]) {
      group.add(makeBox(0.10, 0.16, 0.10, darkCedar, lx, GROUND_Y + 0.08, lz));
    }
    // Open-front vertical cedar cabinet shell
    group.add(makeBox(cw, 0.08, cd, darkCedar, 0, by + 0.04, 0));
    group.add(makeBox(cw, 0.08, cd, darkCedar, 0, by + ch, 0));
    group.add(makeBox(0.08, ch, cd, cedar, -cw * 0.5 + 0.04, by + ch * 0.5, 0));
    group.add(makeBox(0.08, ch, cd, cedar, cw * 0.5 - 0.04, by + ch * 0.5, 0));
    group.add(makeBox(cw - 0.08, ch, 0.08, steel, 0, by + ch * 0.5, -cd * 0.5 + 0.04));

    // 5 stacked slatted drying trays dotted with colorful crimson apples, citrus rounds & golden apricots (HP.raw)
    const sliceGeo = markShared(raw(() => new THREE.CylinderGeometry(0.056, 0.056, 0.018, 12)));
    const mats = [appleMat, citrusMat, apricotMat];
    for (let t = 0; t < 5; t++) {
      const ty = by + 0.22 + t * 0.26;
      const pull = (t === 1 || t === 3) ? 0.14 : 0.02;
      group.add(makeRawBox(cw - 0.18, 0.028, cd - 0.18, darkCedar, 0, ty, pull));
      group.add(makeRawBox(cw - 0.24, 0.012, cd - 0.24, meshMat, 0, ty + 0.01, pull));
      const fMat = mats[t % 3];
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 4; c++) {
          const sl = new THREE.Mesh(sliceGeo, fMat);
          sl.position.set(-0.34 + c * 0.225, ty + 0.026, pull - 0.16 + r * 0.30);
          group.add(sl);
        }
      }
    }

    // Front double framed mesh doors left partially swung open so trays shine clearly
    for (const sx of [-1, 1]) {
      const doorPiv = new THREE.Group();
      doorPiv.position.set(sx * (cw * 0.5 - 0.04), by + ch * 0.5, cd * 0.5);
      doorPiv.rotation.y = sx * 1.18;
      const dw = cw * 0.46;
      const ox = -sx * dw * 0.5;
      doorPiv.add(makeRawBox(dw, 0.06, 0.036, darkCedar, ox, ch * 0.46, 0));
      doorPiv.add(makeRawBox(dw, 0.06, 0.036, darkCedar, ox, -ch * 0.46, 0));
      doorPiv.add(makeRawBox(0.055, ch * 0.96, 0.036, darkCedar, ox - dw * 0.46, 0, 0));
      doorPiv.add(makeRawBox(0.055, ch * 0.96, 0.036, darkCedar, ox + dw * 0.46, 0, 0));
      doorPiv.add(makeRawBox(dw - 0.08, ch * 0.86, 0.010, meshMat, ox, 0, 0));
      group.add(doorPiv);
    }

    // Sloped glossy glass upper solar collector hood
    const hood = new THREE.Group();
    hood.position.set(0, by + ch + 0.20, 0);
    hood.rotation.x = 0.34;
    hood.add(makeBox(cw + 0.06, 0.12, cd + 0.18, steel, 0, -0.04, 0));
    hood.add(makeRawBox(cw - 0.06, 0.02, cd + 0.04, absorber, 0, 0.022, 0));
    hood.add(makeRawBox(cw - 0.04, 0.024, cd + 0.08, solarGlass, 0, 0.055, 0));
    group.add(hood);

    // Small rooftop spinning stainless whirlybird turbine vent (idleParts)
    const ventY = by + ch + 0.46;
    group.add(makeCyl(0.11, 0.13, 0.24, 18, steel, 0, ventY - 0.08, -0.22));
    const turbine = new THREE.Group();
    turbine.position.set(0, ventY + 0.12, -0.22);
    turbine.add(makeRawCyl(0.15, 0.15, 0.03, 18, steel, 0, 0.09, 0));
    turbine.add(makeRawCyl(0.15, 0.15, 0.03, 18, steel, 0, -0.09, 0));
    const finGeo = markShared(raw(() => new THREE.BoxGeometry(0.016, 0.18, 0.055)));
    for (let f = 0; f < 10; f++) {
      const a = (f / 10) * Math.PI * 2;
      const fn = new THREE.Mesh(finGeo, steel);
      fn.position.set(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15);
      fn.rotation.y = -a + 0.48;
      turbine.add(fn);
    }
    group.add(turbine);
    idleParts.push({ mesh: turbine, axis: "y", base: 0, spin: 2.6 });

    // Side analog temperature/humidity dial gauge, brass hinge knuckles & roof drip trim
    addDialGauge(group, 0.095, cw * 0.5 + 0.03, by + ch * 0.72, 0.06, Math.PI * 0.5, makeBrass(), -0.42, "#d47926");
    for (const sx of [-1, 1]) {
      for (const hy of [0.34, 1.12]) {
        group.add(makeCyl(0.024, 0.024, 0.12, 14, makeBrass(), sx * (cw * 0.5 + 0.01), by + hy, cd * 0.5 + 0.01));
      }
      group.add(makeBox(0.055, 0.055, cd + 0.22, steel, sx * (cw * 0.5 + 0.02), by + ch + 0.24, 0).rotateX(0.34));
    }
    // Rooftop stainless turbine dome cap & collar rings
    const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.152, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), steel);
    capDome.position.set(0, ventY + 0.21, -0.22);
    group.add(capDome);
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.018, 12, 30), makeBrass());
    collarRing.rotation.x = Math.PI * 0.5;
    collarRing.position.set(0, ventY - 0.14, -0.22);
    group.add(collarRing);
    // Side copper warm-air recirculating riser pipe with brass union collars
    const copperPipe = makeCopper(6219);
    const brassTrim = makeBrass();
    group.add(makeTube([[-cw * 0.5, by + 0.28, -0.14], [-cw * 0.5 - 0.22, by + 0.34, -0.14], [-cw * 0.5 - 0.22, by + ch - 0.18, -0.14], [-cw * 0.5, by + ch - 0.10, -0.14]], 0.042, copperPipe, 30, 14, false));
    for (const py of [0.56, 0.96]) {
      const union = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 10, 26), brassTrim);
      union.rotation.x = Math.PI * 0.5;
      union.position.set(-cw * 0.5 - 0.22, by + py, -0.14);
      group.add(union);
    }
    // Cedar orchard harvest crate beside dryer (+X) brimming with whole apples, citrus & apricots
    const crX = cw * 0.5 + 0.34, crZ = 0.22;
    group.add(makeBox(0.46, 0.24, 0.38, darkCedar, crX, GROUND_Y + 0.12, crZ));
    const fruitMats = [appleMat, citrusMat, apricotMat];
    for (let fi = 0; fi < 9; fi++) {
      const fx = crX - 0.13 + (fi % 3) * 0.13;
      const fz = crZ - 0.10 + Math.floor(fi / 3) * 0.10;
      const fr = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), fruitMats[fi % 3]);
      fr.position.set(fx, GROUND_Y + 0.255 + (fi % 2) * 0.018, fz);
      group.add(fr);
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 11. oil_press — Green-enamel cast-iron & brass cold-press olive oil expeller
  // =========================================================================
  function buildOilPress() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.52, 1.18, "stone", 6301));

    const green = makeEnamel(0x1f6b3c);
    const iron = makeIron();
    const brass = makeBrass(0xd9a938);
    const bronze = new THREE.MeshStandardMaterial({ color: 0xb07c38, roughness: 0.34, metalness: 0.82 });
    const steel = makeStainless(6302, 18);
    const oliveMat = makeEnamel(0x2d3a1e, { roughness: 0.24, clearcoat: 0.72 });
    const oilMat = new THREE.MeshPhysicalMaterial({ color: 0xdfb118, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.86 });
    const terra = new THREE.MeshStandardMaterial({ color: 0xbe5f38, roughness: 0.78 });

    // Heavy cast-iron bolted pedestal stand
    group.add(makeBox(1.48, 0.14, 0.78, iron, -0.14, GROUND_Y + 0.07, 0));
    group.add(makeBox(1.18, 0.66, 0.56, green, -0.18, GROUND_Y + 0.46, 0));

    // Heavy flanged horizontal ribbed barrel screw cylinder extending toward +X
    const axisY = GROUND_Y + 0.96;
    group.add(makeBox(0.68, 0.44, 0.52, green, -0.44, axisY, 0)); // gearbox crankcase
    const barrel = makeCyl(0.17, 0.19, 0.88, 26, bronze, 0.30, axisY, 0);
    barrel.rotation.z = Math.PI * 0.5;
    group.add(barrel);
    // Flanged compression ribs gripping screw barrel
    for (let r = 0; r < 5; r++) {
      const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.195 - r * 0.005, 0.022, 10, 26)), iron);
      ring.rotation.y = Math.PI * 0.5;
      ring.position.set(-0.02 + r * 0.16, axisY, 0);
      group.add(ring);
    }
    // End pomace extrusion die cone & locking brass handwheel
    const die = makeCyl(0.06, 0.16, 0.20, 18, brass, 0.82, axisY, 0);
    die.rotation.z = -Math.PI * 0.5;
    group.add(die);

    // Tall conical brushed stainless upper hopper heaped with dark glossy olives
    group.add(makeCyl(0.46, 0.12, 0.58, 28, steel, 0.06, axisY + 0.46, 0));
    const hLip = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.46, 0.022, 8, 32)), brass);
    hLip.rotation.x = Math.PI * 0.5;
    hLip.position.set(0.06, axisY + 0.75, 0);
    group.add(hLip);
    const oliveGeo = markShared(raw(() => new THREE.SphereGeometry(0.048, 9, 7)));
    const rng = H.mulberry32(6309);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 0.36;
      const ol = new THREE.Mesh(oliveGeo, oliveMat);
      ol.scale.set(1.25, 0.86, 0.92);
      ol.position.set(0.06 + Math.cos(a) * rad, axisY + 0.73 + (1 - rad / 0.38) * 0.12, Math.sin(a) * rad);
      ol.rotation.y = rng() * Math.PI;
      group.add(ol);
    }

    // Perforated bronze drip tray spout pouring a slender translucent golden oil ribbon into terra-cotta pitcher
    group.add(makeBox(0.56, 0.06, 0.32, brass, 0.44, axisY - 0.26, 0));
    const lipSpout = makeBox(0.28, 0.04, 0.12, brass, 0.78, axisY - 0.31, 0);
    lipSpout.rotation.z = -0.34;
    group.add(lipSpout);
    group.add(makeRawCyl(0.015, 0.010, 0.30, 8, oilMat, 0.90, GROUND_Y + 0.50, 0));

    // Sculpted terra-cotta olive oil pitcher resting cleanly on stone pad
    const pPts = [
      new THREE.Vector2(0.005, 0), new THREE.Vector2(0.14, 0), new THREE.Vector2(0.23, 0.16),
      new THREE.Vector2(0.21, 0.30), new THREE.Vector2(0.095, 0.40), new THREE.Vector2(0.12, 0.47),
      new THREE.Vector2(0.095, 0.47), new THREE.Vector2(0.078, 0.39)
    ];
    const pitcher = new THREE.Mesh(new THREE.LatheGeometry(pPts, 24), terra);
    pitcher.position.set(0.90, GROUND_Y, 0);
    group.add(pitcher);
    const pHdl = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.11, 0.020, 8, 16, Math.PI)), terra);
    pHdl.position.set(1.06, GROUND_Y + 0.30, 0);
    pHdl.rotation.z = -Math.PI * 0.5;
    group.add(pHdl);
    group.add(makeRawCyl(0.09, 0.09, 0.02, 16, oilMat, 0.90, GROUND_Y + 0.43, 0));

    // Side spoked cast-iron flywheel on rear/viewer-side shaft (idleParts)
    const fly = makeSpokedWheel(0.46, 0.042, 6, iron, brass);
    fly.position.set(-0.46, axisY, 0.36);
    group.add(fly);
    idleParts.push({ mesh: fly, axis: "z", base: 0, spin: -2.0 });

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 12. honey_extractor — Gleaming stainless radial drum on 3 vivid yellow legs
  // =========================================================================
  function buildHoneyExtractor() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.32, 1.32, "plank", 6401));

    const steel = makeStainless(6402, 24);
    const yellow = makeEnamel(0xf0b814);
    const iron = makeIron();
    const brass = makeBrass();
    const acrylic = makeClearGlass(0.30, 0xf2fbff);
    const combMat = new THREE.MeshStandardMaterial({ map: makeHoneycombTexture(), roughness: 0.48 });
    const frameWood = new THREE.MeshStandardMaterial({ color: 0xc89a5c, roughness: 0.78 });
    const honeyMat = new THREE.MeshPhysicalMaterial({ color: 0xe6970e, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.88 });

    const drumR = 0.54, drumH = 0.96, drumBot = GROUND_Y + 0.52;
    // Open-top stainless outer cylindrical drum shell + conical floor + rolled rim rings
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(drumR, drumR, drumH, 38, 1, true),
      steel.clone()
    );
    shell.material.side = THREE.DoubleSide;
    shell.position.set(0, drumBot + drumH * 0.5, 0);
    group.add(shell);
    group.add(makeCyl(drumR, 0.08, 0.14, 32, steel, 0, drumBot - 0.05, 0));
    group.add(makeRawCyl(drumR - 0.02, drumR - 0.02, 0.03, 28, honeyMat, 0, drumBot + 0.08, 0));
    for (const ry of [0.06, 0.48, 0.96]) {
      const bead = new THREE.Mesh(raw(() => new THREE.TorusGeometry(drumR + 0.012, 0.018, 10, 38)), steel);
      bead.rotation.x = Math.PI * 0.5;
      bead.position.set(0, drumBot + ry, 0);
      group.add(bead);
    }

    // 3 splayed vivid yellow-painted steel tripod legs
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI * 0.35;
      group.add(makeStrut(
        [Math.cos(a) * (drumR + 0.03), drumBot + 0.46, Math.sin(a) * (drumR + 0.03)],
        [Math.cos(a) * 0.74, GROUND_Y + 0.02, Math.sin(a) * 0.74],
        0.036, yellow, 10, false
      ));
      group.add(makeRawCyl(0.068, 0.072, 0.03, 12, iron, Math.cos(a) * 0.74, GROUND_Y + 0.015, Math.sin(a) * 0.74));
    }

    // Rotating internal radial basket holding 4 vertical golden hexagonal honeycomb frames + crank (idleParts)
    const spinGrp = new THREE.Group();
    spinGrp.position.set(0, drumBot + drumH, 0);
    spinGrp.add(makeRawCyl(0.028, 0.028, drumH + 0.18, 12, steel, 0, -drumH * 0.42, 0));
    const innerRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.45, 0.014, 6, 26)), steel);
    innerRing.rotation.x = Math.PI * 0.5;
    innerRing.position.y = -0.22;
    spinGrp.add(innerRing);
    for (let f = 0; f < 4; f++) {
      const a = (f / 4) * Math.PI * 2 + 0.4;
      const fg = new THREE.Group();
      fg.rotation.y = a;
      fg.add(makeRawBox(0.36, 0.62, 0.036, combMat, 0.24, -0.44, 0));
      fg.add(makeRawBox(0.40, 0.038, 0.052, frameWood, 0.24, -0.13, 0));
      fg.add(makeRawBox(0.40, 0.032, 0.048, frameWood, 0.24, -0.75, 0));
      spinGrp.add(fg);
    }
    // Angled forged hand-crank arm above top gearbox
    spinGrp.add(makeStrut([0, 0.20, 0], [0.34, 0.26, 0], 0.019, iron, 8, true));
    spinGrp.add(makeCyl(0.025, 0.028, 0.16, 12, frameWood, 0.34, 0.34, 0));
    group.add(spinGrp);
    idleParts.push({ mesh: spinGrp, axis: "y", base: 0, spin: 1.8 });

    // Crossed cast-iron top bridge bar & bevel gear crown housing
    group.add(makeBox(drumR * 2 + 0.14, 0.068, 0.11, yellow, 0, drumBot + drumH + 0.04, 0));
    group.add(makeBox(0.22, 0.14, 0.18, iron, 0, drumBot + drumH + 0.13, 0));

    // Crystal-clear semicircular acrylic lid panels (front flap slightly propped to glimpse golden honeycomb!)
    const lidGeo = markShared(raw(() => new THREE.CylinderGeometry(drumR - 0.01, drumR - 0.01, 0.018, 28, 1, false, 0, Math.PI)));
    const lidBack = new THREE.Mesh(lidGeo, acrylic);
    lidBack.position.set(0, drumBot + drumH + 0.01, -0.02);
    lidBack.rotation.y = Math.PI * 0.5;
    group.add(lidBack);
    const lidFront = new THREE.Mesh(lidGeo, acrylic);
    lidFront.position.set(0, drumBot + drumH + 0.01, 0.03);
    lidFront.rotation.y = -Math.PI * 0.5;
    lidFront.rotation.x = -0.28;
    group.add(lidFront);

    // Lower brass honey gate valve dripping golden honey into waiting glass jar (+Z)
    group.add(makeCyl(0.055, 0.055, 0.18, 14, brass, 0, drumBot + 0.08, drumR + 0.06).rotateX(Math.PI * 0.5));
    group.add(makeRawBox(0.09, 0.14, 0.028, brass, 0, drumBot + 0.12, drumR + 0.14));
    group.add(makeRawCyl(0.016, 0.010, 0.34, 8, honeyMat, 0, GROUND_Y + 0.38, drumR + 0.16));
    group.add(makeRawCyl(0.135, 0.14, 0.24, 18, honeyMat, 0, GROUND_Y + 0.13, drumR + 0.16));
    group.add(makeCyl(0.15, 0.155, 0.30, 20, acrylic, 0, GROUND_Y + 0.16, drumR + 0.16));

    // Yellow mounting gusset collars, lid knob handles & companion filled jar on plank pad
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI * 0.35;
      group.add(makeBox(0.11, 0.24, 0.11, yellow, Math.cos(a) * (drumR + 0.03), drumBot + 0.44, Math.sin(a) * (drumR + 0.03)));
    }
    const brassCap = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.022, 12, 34), brass);
    brassCap.rotation.x = Math.PI * 0.5;
    brassCap.position.set(0, drumBot + drumH - 0.02, 0);
    group.add(brassCap);
    // Second sealed honey jar parked beside collecting jar
    group.add(makeCyl(0.125, 0.13, 0.22, 22, honeyMat, 0.38, GROUND_Y + 0.12, drumR + 0.08));
    group.add(makeCyl(0.14, 0.145, 0.27, 24, acrylic, 0.38, GROUND_Y + 0.145, drumR + 0.08));
    group.add(makeCyl(0.132, 0.132, 0.042, 22, brass, 0.38, GROUND_Y + 0.295, drumR + 0.08));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 13. egg_incubator — Cream & clearcoat display-dome hatchery box with 20 eggs
  // =========================================================================
  function buildEggIncubator() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.32, 1.18, "plank", 6501));

    const cream = makeEnamel(0xf2e9d6, { roughness: 0.26, clearcoat: 0.72 });
    const trim = makeEnamel(0xd46326, { roughness: 0.32 });
    const dark = makeIron(0x2d3238);
    const steel = makeStainless(6502, 14);
    const domeGlass = makeClearGlass(0.28, 0xfff8eb);
    const eggIvory = new THREE.MeshStandardMaterial({ color: 0xf6eedf, roughness: 0.56 });
    const eggBrown = new THREE.MeshStandardMaterial({ color: 0xcf9b6c, roughness: 0.58 });
    const eggSpec = new THREE.MeshStandardMaterial({ color: 0xe6cda8, roughness: 0.62 });
    const bulbGlow = new THREE.MeshStandardMaterial({ color: 0xffd26a, emissive: 0xffa01a, emissiveIntensity: 1.35, roughness: 0.15 });
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.20, depthWrite: false });
    haloMat.userData = { noShadow: true };
    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x7fd4f2, roughness: 0.08, transparent: true, opacity: 0.78 });

    // Sturdy rubber feet + pedestal skirt
    for (const [fx, fz] of [[-0.64, -0.44], [0.64, -0.44], [-0.64, 0.44], [0.64, 0.44]]) {
      group.add(makeRawCyl(0.068, 0.082, 0.11, 14, dark, fx, GROUND_Y + 0.055, fz));
    }
    const baseY = GROUND_Y + 0.38;
    group.add(makeBox(1.52, 0.56, 1.12, cream, 0, baseY, 0));
    group.add(makeBox(1.58, 0.09, 1.18, trim, 0, baseY + 0.28, 0));

    // Side ventilation louvers
    for (const sx of [-0.765, 0.765]) {
      for (let i = 0; i < 5; i++) {
        group.add(makeRawBox(0.025, 0.026, 0.48, dark, sx, baseY - 0.10 + i * 0.062, 0));
      }
    }
    // Front red humidity dial & glowing digital readout
    addDialGauge(group, 0.105, -0.36, baseY + 0.02, 0.565, 0, trim, -0.62, "#d93026");
    const disp = new THREE.Mesh(
      raw(() => new THREE.PlaneGeometry(0.54, 0.14)),
      new THREE.MeshStandardMaterial({ map: makeDigitalStripTexture("37.5°C 55%"), emissive: 0x8f4e12, emissiveIntensity: 0.42 })
    );
    disp.position.set(0.24, baseY + 0.04, 0.563);
    group.add(disp);

    // Side clear water refill cup reservoir
    group.add(makeRawCyl(0.085, 0.072, 0.20, 16, waterMat, 0.88, baseY - 0.08, 0.24));
    group.add(makeCyl(0.098, 0.084, 0.24, 18, domeGlass, 0.88, baseY - 0.06, 0.24));
    group.add(makeStrut([0.74, baseY - 0.14, 0.24], [0.84, baseY - 0.14, 0.24], 0.020, dark, 8, true));

    // Tilting slatted cradle tray filled with 20 warm speckled ivory & brown oval eggs (4 rows x 5 cols, HP.raw)
    const trayPiv = new THREE.Group();
    trayPiv.position.set(0, baseY + 0.35, 0);
    trayPiv.add(makeRawBox(1.26, 0.032, 0.88, steel));
    for (let r = 0; r < 5; r++) {
      trayPiv.add(makeRawBox(1.24, 0.038, 0.018, trim, 0, 0.024, -0.36 + r * 0.18));
    }
    const eggGeo = markShared(raw(() => new THREE.SphereGeometry(0.062, 14, 10)));
    const eggMats = [eggIvory, eggBrown, eggSpec];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        const egg = new THREE.Mesh(eggGeo, eggMats[(r * 3 + c) % 3]);
        egg.scale.set(0.88, 1.24, 0.88);
        egg.position.set(-0.46 + c * 0.23, 0.082, -0.27 + r * 0.18);
        egg.rotation.z = 0.22;
        trayPiv.add(egg);
      }
    }
    group.add(trayPiv);
    idleParts.push({ mesh: trayPiv, axis: "x", base: 0, freq: 0.75, amp: 0.14, phase: 0 });

    // Soft warm-amber glowing heating bulb halo inside top rear of dome
    group.add(makeBox(1.48, 0.56, 0.20, cream, 0, baseY + 0.56, -0.44));
    const bulb = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.095, 16, 12)), bulbGlow);
    bulb.position.set(0, baseY + 0.72, -0.24);
    group.add(bulb);
    const halo = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.28, 16, 12)), haloMat);
    halo.position.set(0, baseY + 0.68, -0.18);
    group.add(halo);

    // Sloped panoramic transparent hinged display dome
    group.add(makeBox(1.52, 0.06, 0.36, cream, 0, baseY + 0.84, -0.34));
    const frontSlope = makeRawBox(1.42, 0.028, 0.86, domeGlass, 0, baseY + 0.60, 0.18);
    frontSlope.rotation.x = 0.54;
    group.add(frontSlope);
    for (const sx of [-0.71, 0.71]) {
      const sShape = new THREE.Shape();
      sShape.moveTo(-0.34, 0);
      sShape.lineTo(0.54, 0);
      sShape.lineTo(0.54, 0.06);
      sShape.lineTo(-0.18, 0.52);
      sShape.lineTo(-0.34, 0.52);
      sShape.closePath();
      const sGeo = raw(() => new THREE.ExtrudeGeometry(sShape, { depth: 0.022, bevelEnabled: false }));
      sGeo.rotateY(-Math.PI * 0.5);
      const pane = new THREE.Mesh(sGeo, domeGlass);
      pane.position.set(sx + 0.011, baseY + 0.31, 0);
      group.add(pane);
    }

    // Brushed dome perimeter frame trim, front hinged curved lifting handle & rear hinges
    group.add(makeTube([
      [-0.22, baseY + 0.41, 0.54],
      [-0.22, baseY + 0.47, 0.64],
      [0.22, baseY + 0.47, 0.64],
      [0.22, baseY + 0.41, 0.54]
    ], 0.018, steel, 20, 10, false));
    for (const sx of [-0.52, 0.52]) {
      group.add(makeCyl(0.032, 0.032, 0.14, 16, steel, sx, baseY + 0.85, -0.48).rotateZ(Math.PI * 0.5));
    }
    group.add(makeBox(1.52, 0.045, 0.045, trim, 0, baseY + 0.39, 0.55));
    const glowPip = new THREE.MeshStandardMaterial({ color: 0xff3b28, emissive: 0xff220c, emissiveIntensity: 0.9 });
    for (let i = 0; i < 3; i++) {
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), i === 0 ? glowPip : bulbGlow);
      led.position.set(0.04 + i * 0.10, baseY - 0.12, 0.57);
      group.add(led);
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 14. sausage_maker — Burgundy-enamel & stainless vertical piston stuffer
  // =========================================================================
  function buildSausageMaker() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.48, 1.18, "tile", 6601));

    const burgundy = makeEnamel(0x7c1724);
    const steel = makeStainless(6602, 20);
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeaf1f7, roughness: 0.12, metalness: 0.94 });
    const butcher = makeOak("#bd8e58", 6603, true, 10);
    const legOak = makeOak("#835931", 6604, false, 6);
    const sausageMat = makeEnamel(0xa93224, { roughness: 0.34, clearcoat: 0.48 });
    const iron = makeIron();
    const glass = makeClearGlass(0.35);

    // Sturdy hardwood butcher cutting block table
    const topY = GROUND_Y + 0.80;
    group.add(makeBox(1.94, 0.12, 1.04, butcher, 0, topY, 0));
    for (const [lx, lz] of [[-0.84, -0.40], [0.84, -0.40], [-0.84, 0.40], [0.84, 0.40]]) {
      group.add(makeBox(0.10, 0.76, 0.10, legOak, lx, GROUND_Y + 0.38, lz));
    }
    group.add(makeBox(1.76, 0.045, 0.86, legOak, 0, GROUND_Y + 0.24, 0));

    // Vintage burgundy-enamel bolted stuffer base plate (-X side)
    const sx = -0.42;
    group.add(makeBox(0.68, 0.09, 0.56, burgundy, sx, topY + 0.10, -0.02));
    // Twin vertical threaded steel guide rods
    for (const ox of [-0.26, 0.26]) {
      group.add(makeCyl(0.026, 0.026, 0.94, 14, chrome, sx + ox, topY + 0.59, -0.02));
    }
    // Gleaming tilting stainless cylindrical meat canister + heavy top gearbox arch
    group.add(makeCyl(0.195, 0.195, 0.56, 28, steel, sx, topY + 0.42, -0.02));
    group.add(makeCyl(0.036, 0.036, 0.42, 14, chrome, sx, topY + 0.84, -0.02));
    group.add(makeBox(0.70, 0.18, 0.26, burgundy, sx, topY + 1.08, -0.02));
    // Side vertical geared crank wheel (idleParts)
    const crank = makeSpokedWheel(0.24, 0.022, 5, iron, burgundy);
    crank.position.set(sx - 0.36, topY + 1.08, 0.04);
    crank.rotation.y = Math.PI * 0.5;
    crank.add(makeRawCyl(0.020, 0.022, 0.14, 10, legOak, 0.20, 0, 0.08).rotateX(Math.PI * 0.5));
    group.add(crank);
    idleParts.push({ mesh: crank, axis: "x", base: 0, spin: 1.5 });

    // Curved tapered gleaming steel stuffing horn nozzle guiding coiled plump sausage ring
    group.add(makeTube([
      [sx + 0.14, topY + 0.22, 0.04],
      [sx + 0.34, topY + 0.18, 0.06],
      [sx + 0.52, topY + 0.13, 0.06]
    ], 0.034, chrome, 16, 12, false));

    // Coiled plump linked ring of warm spice-red sausages resting neatly on cutting block (+X side)
    const linkGeo = markShared(raw(() => new THREE.CapsuleGeometry(0.044, 0.11, 6, 12)));
    linkGeo.rotateZ(Math.PI * 0.5);
    const cx = 0.34, cz = 0.08;
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const a = t * Math.PI * 3.1;
      const rad = 0.09 + t * 0.25;
      const lk = new THREE.Mesh(linkGeo, sausageMat);
      lk.position.set(cx + Math.cos(a) * rad, topY + 0.102, cz + Math.sin(a) * rad);
      lk.rotation.y = -a + Math.PI * 0.5;
      group.add(lk);
    }

    // Trio of colorful butcher spice jars lined behind sausage coil
    const spiceCols = [0xc2341c, 0x3b352e, 0xd8a832];
    for (let i = 0; i < 3; i++) {
      const jx = 0.22 + i * 0.19;
      group.add(makeRawCyl(0.052, 0.052, 0.13, 12, new THREE.MeshStandardMaterial({ color: spiceCols[i], roughness: 0.8 }), jx, topY + 0.13, -0.34));
      group.add(makeRawCyl(0.058, 0.058, 0.16, 14, glass, jx, topY + 0.14, -0.34));
      group.add(makeRawCyl(0.060, 0.060, 0.028, 12, makeBrass(), jx, topY + 0.23, -0.34));
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 15. meat_smoker — Horizontal-offset forged-iron barrel + upright cedar locker
  // =========================================================================
  function buildMeatSmoker() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.74, 1.24, "stone", 6701));

    const iron = makeIron(0x202328, 0.64, 0.72);
    const ironTrim = makeIron(0x363b42, 0.48, 0.76);
    const cedar = makeOak("#8f552d", 6702, false, 7);
    const oak = makeOak("#ad7c4a", 6703, true, 4);
    const brass = makeBrass();
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6ecf0, roughness: 0.18, metalness: 0.92 });
    const ember = new THREE.MeshStandardMaterial({ color: 0xff6214, emissive: 0xff3b00, emissiveIntensity: 1.05 });

    // Upright cedar-paneled vertical smoking locker tower (-X side)
    const tx = -0.82;
    group.add(makeBox(0.76, 1.72, 0.78, iron, tx, GROUND_Y + 0.92, 0));
    group.add(makeBox(0.66, 1.54, 0.05, cedar, tx, GROUND_Y + 0.92, 0.39));
    group.add(makeRawBox(0.68, 0.04, 0.07, ironTrim, tx, GROUND_Y + 1.38, 0.40));
    group.add(makeRawBox(0.68, 0.04, 0.07, ironTrim, tx, GROUND_Y + 0.46, 0.40));
    group.add(makeRawCyl(0.018, 0.018, 0.24, 8, chrome, tx + 0.26, GROUND_Y + 0.96, 0.44));
    // Stout vertical iron chimney stack with rain damper cap
    group.add(makeCyl(0.11, 0.125, 0.78, 18, iron, tx, GROUND_Y + 2.12, 0));
    group.add(makeCyl(0.03, 0.20, 0.11, 18, ironTrim, tx, GROUND_Y + 2.58, 0));

    // Heavy horizontal offset smoking barrel drum (center)
    const bx = 0.06, by = GROUND_Y + 0.96;
    const barrel = makeCyl(0.42, 0.42, 1.12, 28, iron, bx, by, 0);
    barrel.rotation.z = Math.PI * 0.5;
    group.add(barrel);
    // Hinged curved lid handle coil & banding straps
    for (const ox of [-0.42, 0.42]) {
      const band = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.43, 0.018, 8, 28)), ironTrim);
      band.rotation.y = Math.PI * 0.5;
      band.position.set(bx + ox, by, 0);
      group.add(band);
    }
    group.add(makeRawCyl(0.020, 0.020, 0.58, 10, chrome, bx, by + 0.04, 0.48).rotateZ(Math.PI * 0.5));
    addDialGauge(group, 0.095, bx, by + 0.26, 0.38, 0, brass, -0.38, "#d43c1e");

    // 4 tubular iron legs + lower firewood rack + spoked side transport wheels
    for (const lx of [-1.08, -0.56, -0.34, 0.52]) {
      for (const lz of [-0.30, 0.30]) {
        group.add(makeRawCyl(0.030, 0.030, 0.72, 10, iron, lx, GROUND_Y + 0.36, lz));
      }
    }
    group.add(makeBox(1.06, 0.04, 0.58, ironTrim, 0.08, GROUND_Y + 0.24, 0));
    for (let i = 0; i < 6; i++) {
      const lg = makeRawCyl(0.056, 0.060, 0.50, 8, cedar, -0.26 + i * 0.13, GROUND_Y + 0.31, 0);
      lg.rotation.x = Math.PI * 0.5;
      group.add(lg);
    }

    // Slatted front oak seasoning ledge attached to horizontal drum
    for (let s = 0; s < 4; s++) {
      group.add(makeRawBox(0.96, 0.028, 0.068, oak, bx, by - 0.14, 0.46 + s * 0.08));
    }

    // Lower offset side charcoal firebox drum (+X end) with glowing vented draft door
    const fx = 0.86, fy = GROUND_Y + 0.68;
    const fbox = makeCyl(0.32, 0.32, 0.68, 24, iron, fx, fy, 0);
    fbox.rotation.z = Math.PI * 0.5;
    group.add(fbox);
    group.add(makeRawCyl(0.18, 0.18, 0.04, 16, ironTrim, fx + 0.34, fy, 0).rotateZ(Math.PI * 0.5));
    // Glowing amber ember vents glowing subtly inside firebox intake slots
    for (let v = -2; v <= 2; v++) {
      group.add(makeRawBox(0.02, 0.14, 0.026, ember, fx + 0.362, fy, v * 0.055));
    }
    group.add(makeRawCyl(0.026, 0.026, 0.42, 8, iron, fx + 0.22, GROUND_Y + 0.21, -0.20));
    group.add(makeRawCyl(0.026, 0.026, 0.42, 8, iron, fx + 0.22, GROUND_Y + 0.21, 0.20));

    // Spoked iron transport wheels on rear/locker side + firebox lift handle + locker brass thermometer
    for (const sz of [-0.36, 0.36]) {
      const wh = makeSpokedWheel(0.22, 0.026, 6, iron, ironTrim);
      wh.position.set(tx - 0.18, GROUND_Y + 0.22, sz);
      group.add(wh);
    }
    group.add(makeTube([
      [fx + 0.18, fy + 0.26, -0.22],
      [fx + 0.52, fy + 0.34, -0.22],
      [fx + 0.52, fy + 0.34, 0.22],
      [fx + 0.18, fy + 0.26, 0.22]
    ], 0.020, chrome, 20, 10, false));
    addDialGauge(group, 0.082, tx, GROUND_Y + 1.54, 0.42, 0, brass, -0.72, "#d46a1e");
    // Top firebox warming plate + hinged arched lid handle
    group.add(makeBox(0.46, 0.036, 0.34, ironTrim, fx, fy + 0.34, 0));
    group.add(makeCyl(0.018, 0.018, 0.36, 14, chrome, fx, fy + 0.06, 0.36).rotateZ(Math.PI * 0.5));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 16. compost_machine — Forest-green hexagonal dual-chamber rotating tumbler
  // =========================================================================
  function buildCompostMachine() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.52, 1.24, "soil", 6801));

    const green = makeEnamel(0x1f6e38, { roughness: 0.36, clearcoat: 0.48 });
    const dark = makeIron(0x22262b, 0.50, 0.62);
    const brass = makeBrass();
    const humusMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#2d1f14", { seed: 6802 }), roughness: 0.96 });

    // Wide tubular steel X-frame stand
    const axleY = GROUND_Y + 0.96;
    for (const sx of [-0.78, 0.78]) {
      group.add(makeStrut([sx, GROUND_Y + 0.03, -0.52], [sx, axleY + 0.04, 0], 0.036, dark, 12, false));
      group.add(makeStrut([sx, GROUND_Y + 0.03, 0.52], [sx, axleY + 0.04, 0], 0.036, dark, 12, false));
      group.add(makeRawCyl(0.048, 0.048, 0.06, 12, dark, sx, GROUND_Y + 0.03, -0.52));
      group.add(makeRawCyl(0.048, 0.048, 0.06, 12, dark, sx, GROUND_Y + 0.03, 0.52));
    }
    group.add(makeRawCyl(0.028, 0.028, 1.56, 10, dark, 0, GROUND_Y + 0.14, -0.44).rotateZ(Math.PI * 0.5));
    group.add(makeRawCyl(0.028, 0.028, 1.56, 10, dark, 0, GROUND_Y + 0.14, 0.44).rotateZ(Math.PI * 0.5));

    // Dual-chamber horizontal hexagonal ribbed rotating compost tumbler drum (idleParts)
    const drumPiv = new THREE.Group();
    drumPiv.position.set(0, axleY, 0);
    drumPiv.add(makeRawCyl(0.036, 0.036, 1.78, 12, dark).rotateZ(Math.PI * 0.5));
    const hexDrum = makeCyl(0.54, 0.54, 1.38, 6, green);
    hexDrum.rotation.z = Math.PI * 0.5;
    drumPiv.add(hexDrum);
    // Center chamber divider band & end reinforcing rings
    for (const rx of [-0.66, 0, 0.66]) {
      const band = makeRawCyl(0.565, 0.565, 0.06, 6, dark, rx, 0, 0);
      band.rotation.z = Math.PI * 0.5;
      drumPiv.add(band);
    }
    // Dual sliding black aeration hatch doors with recessed grip slots
    for (const dx of [-0.34, 0.34]) {
      drumPiv.add(makeRawBox(0.52, 0.38, 0.048, dark, dx, 0, 0.465));
      drumPiv.add(makeRawBox(0.22, 0.045, 0.035, green, dx, 0, 0.495));
      // Brass breather vent grilles on opposing end face
      drumPiv.add(makeRawCyl(0.068, 0.068, 0.03, 12, brass, dx < 0 ? -0.70 : 0.70, 0.24, 0).rotateZ(Math.PI * 0.5));
      drumPiv.add(makeRawCyl(0.068, 0.068, 0.03, 12, brass, dx < 0 ? -0.70 : 0.70, -0.24, 0).rotateZ(Math.PI * 0.5));
    }
    // Geared side hand-crank wheel (+X end)
    const crank = makeSpokedWheel(0.26, 0.025, 6, dark, green);
    crank.rotation.y = Math.PI * 0.5;
    crank.position.x = 0.88;
    crank.add(makeRawCyl(0.022, 0.022, 0.16, 10, brass, 0.22, 0, 0.09).rotateX(Math.PI * 0.5));
    drumPiv.add(crank);
    group.add(drumPiv);
    idleParts.push({ mesh: drumPiv, axis: "x", base: 0.2, spin: 0.85 });

    // Neat black roller catch-tray filled with rich dark humus parked directly below tumbler
    group.add(makeBox(1.22, 0.20, 0.76, dark, 0, GROUND_Y + 0.15, 0));
    const humus = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.58, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      humusMat
    );
    humus.scale.set(0.96, 0.24, 0.58);
    humus.position.set(0, GROUND_Y + 0.22, 0);
    group.add(humus);
    for (const [wx, wz] of [[-0.48, -0.34], [0.48, -0.34], [-0.48, 0.34], [0.48, 0.34]]) {
      group.add(makeRawCyl(0.055, 0.055, 0.04, 12, dark, wx, GROUND_Y + 0.055, wz).rotateX(Math.PI * 0.5));
    }

    // Molded longitudinal corner aeration ribs + rich humus clods (seed = 3rd arg!)
    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2;
      const rib = makeBox(1.36, 0.045, 0.045, dark, 0, Math.cos(a) * 0.50, Math.sin(a) * 0.50);
      rib.rotation.x = -a;
      drumPiv.add(rib);
    }
    for (const sx of [-0.78, 0.78]) {
      group.add(makeCyl(0.088, 0.088, 0.14, 20, dark, sx, axleY, 0).rotateZ(Math.PI * 0.5));
      const col = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 10, 22), brass);
      group.add(col);
      col.rotation.y = Math.PI * 0.5;
      col.position.set(sx, axleY, 0);
    }
    for (let c = 0; c < 7; c++) {
      const clod = new THREE.Mesh(HP.createDisplacedRock(0.085, 2, 6840 + c * 9, 0.06, 0.11), humusMat);
      clod.scale.set(1.25, 0.58, 1.0);
      clod.position.set(-0.42 + c * 0.14, GROUND_Y + 0.29, ((c % 3) - 1) * 0.15);
      group.add(clod);
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 17. feed_mixer — Towering cobalt-blue vertical conical auger ration mixer
  // =========================================================================
  function buildFeedMixer() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.52, 1.52, "stone", 6901));

    const cobalt = makeEnamel(0x165ab6);
    const dark = makeIron(0x232830);
    const steel = makeStainless(6902, 18);
    const yellow = makeEnamel(0xebb218);
    const rationMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(6903, "#d8a83b"), roughness: 0.90 });

    // 4 flanged I-beam steel support legs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const lx = Math.cos(a) * 0.68, lz = Math.sin(a) * 0.68;
      group.add(makeBox(0.11, 1.18, 0.11, dark, lx, GROUND_Y + 0.59, lz));
      group.add(makeRawBox(0.22, 0.036, 0.22, dark, lx, GROUND_Y + 0.018, lz));
    }
    // Bottom electric drive motor & planetary gear reducer under tub floor
    group.add(makeCyl(0.32, 0.36, 0.32, 20, dark, 0, GROUND_Y + 0.36, 0));
    group.add(makeCyl(0.19, 0.19, 0.48, 18, yellow, -0.44, GROUND_Y + 0.34, 0).rotateZ(Math.PI * 0.5));

    // Towering wide flared circular conical vertical mixing tub
    const tubBot = GROUND_Y + 0.56, tubH = 1.62;
    const tub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.96, 0.60, tubH, 36, 1, true),
      cobalt.clone()
    );
    tub.material.side = THREE.DoubleSide;
    tub.position.set(0, tubBot + tubH * 0.5, 0);
    group.add(tub);
    group.add(makeCyl(0.60, 0.58, 0.10, 30, dark, 0, tubBot, 0));
    for (const [ry, rr] of [[0.45, 0.71], [1.08, 0.85], [1.62, 0.965]]) {
      const band = new THREE.Mesh(raw(() => new THREE.TorusGeometry(rr, 0.028, 10, 38)), ry > 1.5 ? yellow : dark);
      band.rotation.x = Math.PI * 0.5;
      band.position.set(0, tubBot + ry, 0);
      group.add(band);
    }

    // Swirling golden corn-and-hay ration mound inside upper opening
    const ration = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.86, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      rationMat
    );
    ration.scale.set(1.0, 0.34, 1.0);
    ration.position.set(0, tubBot + tubH - 0.16, 0);
    group.add(ration);

    // Spiral vertical steel mixing auger screw peeking cleanly up the center (idleParts)
    const auger = new THREE.Group();
    auger.position.set(0, tubBot + 0.90, 0);
    auger.add(makeRawCyl(0.10, 0.24, 1.02, 18, steel, 0, 0.50, 0));
    const flightPts = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const a = t * Math.PI * 6;
      const r = 0.56 * (1 - t * 0.72);
      flightPts.push(new THREE.Vector3(Math.cos(a) * r, t * 0.96, Math.sin(a) * r));
    }
    auger.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(flightPts), 54, 0.042, 8, false)), steel));
    group.add(auger);
    idleParts.push({ mesh: auger, axis: "y", base: 0, spin: 1.45 });

    // Side hinged discharge chute conveyor tongue (+X front)
    const chute = new THREE.Group();
    chute.position.set(0.68, tubBot + 0.28, 0.28);
    chute.rotation.y = -0.38;
    chute.add(makeBox(0.82, 0.11, 0.44, yellow, 0.34, -0.06, 0).rotateZ(-0.18));
    chute.add(makeRawBox(0.78, 0.03, 0.34, dark, 0.34, 0.005, 0).rotateZ(-0.18));
    chute.add(makeRawBox(0.08, 0.42, 0.48, dark, -0.02, 0.18, 0));
    group.add(chute);

    // Metal side inspection ladder (+Z-left face)
    const lad = new THREE.Group();
    lad.rotation.y = -0.78;
    for (const sx of [-0.17, 0.17]) {
      lad.add(makeStrut([sx, GROUND_Y + 0.04, 0.78], [sx, tubBot + tubH + 0.14, 1.04], 0.019, steel, 8, true));
    }
    for (let r = 0; r < 7; r++) {
      const t = r / 6;
      const rung = makeRawCyl(0.012, 0.012, 0.34, 6, steel, 0, GROUND_Y + 0.26 + t * 1.78, 0.80 + t * 0.22);
      rung.rotation.z = Math.PI * 0.5;
      lad.add(rung);
    }
    group.add(lad);

    // Bolted viewing sight-port windows, cross-braces & hydraulic discharge door actuator
    const portGlass = makeClearGlass(0.45, 0xf2cd6a);
    for (const pa of [-0.35, 0.35]) {
      const rMid = 0.78;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.024, 10, 24), steel);
      rim.position.set(Math.sin(pa) * rMid, tubBot + 0.92, Math.cos(pa) * rMid);
      rim.rotation.y = pa;
      group.add(rim);
      const gl = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.115, 20)), portGlass);
      gl.position.set(Math.sin(pa) * (rMid + 0.005), tubBot + 0.92, Math.cos(pa) * (rMid + 0.005));
      gl.rotation.y = pa;
      group.add(gl);
    }
    group.add(makeStrut([0.62, tubBot + 0.76, 0.24], [0.98, tubBot + 0.28, 0.40], 0.026, steel, 14, false));
    group.add(makeStrut([-0.48, GROUND_Y + 0.24, 0.48], [0.48, GROUND_Y + 0.24, 0.48], 0.026, dark, 12, false));
    group.add(makeStrut([-0.48, GROUND_Y + 0.24, -0.48], [0.48, GROUND_Y + 0.24, -0.48], 0.026, dark, 12, false));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 18. grain_cleaner — Sage-green & oak tiered vibrating screen fanning-mill
  // =========================================================================
  function buildGrainCleaner() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.56, 1.38, "plank", 7001));

    const sage = makeEnamel(0x528060, { roughness: 0.40, clearcoat: 0.42 });
    const oak = makeOak("#9e6f3f", 7002, false, 6);
    const dark = makeIron(0x2b3036);
    const steel = makeStainless(7003, 14);
    const meshMat = new THREE.MeshStandardMaterial({ map: makeBrassMeshTexture(), transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const grainMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(7004), roughness: 0.84 });

    // Pegged oak timber structural frame
    for (const [lx, lz] of [[-0.58, -0.56], [0.58, -0.56], [-0.58, 0.56], [0.58, 0.56]]) {
      group.add(makeBox(0.095, 1.42, 0.095, oak, lx, GROUND_Y + 0.71, lz));
    }
    for (const sy of [0.28, 1.36]) {
      group.add(makeBox(1.26, 0.08, 0.08, oak, 0, GROUND_Y + sy, -0.56));
      group.add(makeBox(1.26, 0.08, 0.08, oak, 0, GROUND_Y + sy, 0.56));
      group.add(makeBox(0.08, 0.08, 1.22, oak, -0.58, GROUND_Y + sy, 0));
      group.add(makeBox(0.08, 0.08, 1.22, oak, 0.58, GROUND_Y + sy, 0));
    }
    // Recessed sage side cheek housing panels (rear half)
    for (const sx of [-0.56, 0.56]) {
      group.add(makeBox(0.045, 0.96, 0.58, sage, sx, GROUND_Y + 0.84, -0.26));
    }

    // Tall pyramidal top feed hopper loaded with golden grain
    const hop = makeCyl(0.58, 0.16, 0.62, 4, sage, 0, GROUND_Y + 1.72, -0.02);
    hop.rotation.y = Math.PI * 0.25;
    group.add(hop);
    const hopRim = makeRawBox(0.86, 0.06, 0.86, oak, 0, GROUND_Y + 2.02, -0.02);
    group.add(hopRim);
    group.add(makeRawBox(0.74, 0.04, 0.74, grainMat, 0, GROUND_Y + 2.04, -0.02));

    // Angled stacked triple brass-mesh reciprocating sieve shaker drawers (idleParts)
    const shaker = new THREE.Group();
    shaker.position.set(0, GROUND_Y + 0.86, 0.14);
    for (let s = 0; s < 3; s++) {
      const dg = new THREE.Group();
      dg.position.set(0, (s - 1) * 0.23, (1 - s) * 0.08);
      dg.rotation.x = 0.22;
      dg.add(makeBox(1.02, 0.065, 0.045, oak, 0, 0, 0.44));
      dg.add(makeBox(1.02, 0.065, 0.045, oak, 0, 0, -0.44));
      dg.add(makeBox(0.045, 0.065, 0.88, oak, -0.49, 0, 0));
      dg.add(makeBox(0.045, 0.065, 0.88, oak, 0.49, 0, 0));
      dg.add(makeRawBox(0.94, 0.012, 0.84, meshMat, 0, 0, 0));
      shaker.add(dg);
    }
    group.add(shaker);
    idleParts.push({ mesh: shaker, axis: "z", base: 0, freq: 9.5, amp: 0.032, phase: 0 });

    // Scroll-shaped centrifugal blower fan housing + crank wheel on +X side (idleParts)
    const fan = makeCyl(0.42, 0.42, 0.26, 26, sage, 0.70, GROUND_Y + 0.84, -0.22);
    fan.rotation.z = Math.PI * 0.5;
    group.add(fan);
    group.add(makeBox(0.24, 0.34, 0.42, sage, 0.70, GROUND_Y + 1.06, -0.02).rotateX(0.32));
    const crank = makeSpokedWheel(0.34, 0.028, 6, dark, oak);
    crank.rotation.y = Math.PI * 0.5;
    crank.position.set(0.88, GROUND_Y + 0.84, -0.22);
    crank.add(makeRawCyl(0.022, 0.024, 0.16, 10, oak, 0.28, 0, 0.09).rotateX(Math.PI * 0.5));
    group.add(crank);
    idleParts.push({ mesh: crank, axis: "x", base: 0, spin: 2.5 });

    // Twin front cleaned-grain discharge spouts feeding a wooden bushel catch basket
    for (const sx of [-0.26, 0.26]) {
      const sp = makeBox(0.26, 0.08, 0.46, steel, sx, GROUND_Y + 0.44, 0.72);
      sp.rotation.x = 0.42;
      group.add(sp);
    }
    const basket = makeCyl(0.44, 0.32, 0.38, 22, oak, 0, GROUND_Y + 0.19, 0.90);
    group.add(basket);
    group.add(makeRawCyl(0.40, 0.36, 0.04, 20, grainMat, 0, GROUND_Y + 0.37, 0.90));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 19. grain_grinder — Chunky crimson-iron electric hammermill & grain crusher
  // =========================================================================
  function buildGrainGrinder() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.56, 1.24, "stone", 7101));

    const crimson = makeEnamel(0xb6201c);
    const galv = makeStainless(7102, 16);
    const iron = makeIron(0x282d34);
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.92 });
    const grainMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(7103), roughness: 0.85 });
    const burlap = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(7104, "#c8a872", "MEAL"), roughness: 0.94 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x6f4c24 });

    // Heavy bolted angle-iron sled frame
    const sledY = GROUND_Y + 0.09;
    group.add(makeBox(1.88, 0.14, 1.06, iron, -0.08, sledY, 0));

    // Wide thick cylindrical flanged crimson hammermill grinding drum housing (-X side)
    const mx = -0.34, my = sledY + 0.62;
    group.add(makeBox(0.54, 0.44, 0.56, crimson, mx, sledY + 0.26, 0));
    const drum = makeCyl(0.46, 0.46, 0.44, 30, crimson, mx, my, 0);
    drum.rotation.x = Math.PI * 0.5;
    group.add(drum);
    const boltGeo = markShared(raw(() => new THREE.CylinderGeometry(0.018, 0.018, 0.04, 6)));
    boltGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bt = new THREE.Mesh(boltGeo, galv);
      bt.position.set(mx + Math.cos(a) * 0.40, my + Math.sin(a) * 0.40, 0.23);
      group.add(bt);
    }

    // Sloped galvanized upper funnel hopper loaded with golden grain
    const hop = makeCyl(0.48, 0.14, 0.62, 4, galv, mx - 0.04, my + 0.66, 0);
    hop.rotation.y = Math.PI * 0.25;
    group.add(hop);
    const gTop = makeRawCyl(0.42, 0.30, 0.05, 4, grainMat, mx - 0.04, my + 0.92, 0);
    gTop.rotation.y = Math.PI * 0.25;
    group.add(gTop);

    // Heavy ribbed finned electric drive motor (+X side)
    const ex = 0.46, ey = sledY + 0.36;
    const mBody = makeCyl(0.24, 0.24, 0.54, 22, iron, ex, ey, -0.02);
    mBody.rotation.x = Math.PI * 0.5;
    group.add(mBody);
    const finGeo = markShared(raw(() => new THREE.BoxGeometry(0.022, 0.06, 0.42)));
    for (let f = 0; f < 12; f++) {
      const a = (f / 12) * Math.PI * 2;
      const fn = new THREE.Mesh(finGeo, crimson);
      fn.position.set(ex + Math.cos(a) * 0.245, ey + Math.sin(a) * 0.245, -0.02);
      fn.rotation.z = a + Math.PI * 0.5;
      group.add(fn);
    }
    group.add(makeBox(0.18, 0.14, 0.18, iron, ex, ey + 0.28, -0.02)); // terminal junction box

    // Twin rubber V-belt drive linking spinning drum & motor pulleys (+Z side, idleParts)
    const pBig = makeSpokedWheel(0.23, 0.036, 5, iron, galv);
    pBig.position.set(mx, my, 0.34);
    group.add(pBig);
    const pSmall = makeSpokedWheel(0.13, 0.032, 4, iron, galv);
    pSmall.position.set(ex, ey, 0.34);
    group.add(pSmall);
    idleParts.push({ mesh: pBig, axis: "z", base: 0, spin: 4.2 });
    idleParts.push({ mesh: pSmall, axis: "z", base: 0, spin: 7.4 });
    for (const oz of [0.315, 0.365]) {
      group.add(makeStrut([mx + 0.08, my + 0.21, oz], [ex + 0.05, ey + 0.12, oz], 0.015, beltMat, 6, true));
      group.add(makeStrut([mx - 0.06, my - 0.21, oz], [ex - 0.05, ey - 0.12, oz], 0.015, beltMat, 6, true));
    }

    // Cyclone collector separator column + bagger spout (-X far end) & burlap grain sack
    const cx = -1.02;
    group.add(makeTube([[mx - 0.34, my + 0.26, 0], [cx + 0.14, my + 0.96, 0], [cx, my + 0.92, 0]], 0.078, galv, 18, 12, false));
    group.add(makeCyl(0.24, 0.24, 0.44, 22, galv, cx, my + 0.72, 0));
    group.add(makeCyl(0.24, 0.08, 0.44, 22, galv, cx, my + 0.28, 0));
    group.add(makeCyl(0.085, 0.085, 0.34, 14, galv, cx, my + 1.08, 0));
    group.add(makeSack(0.95, 1.08, 0.92, burlap, twine, grainMat, cx, GROUND_Y, 0));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 20. milk_bottling — Stainless automated dairy bottling conveyor line (10 bottles)
  // =========================================================================
  function buildMilkBottling() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.88, 1.18, "tile", 7201));

    const steel = makeStainless(7202, 22);
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeaf2f8, roughness: 0.12, metalness: 0.94 });
    const belt = new THREE.MeshStandardMaterial({ color: 0x264b68, roughness: 0.62 });
    const iron = makeIron();
    const milkWhite = makeEnamel(0xfafaf6, { roughness: 0.12, clearcoat: 1.0 });
    const foilRed = makeEnamel(0xd12020, { roughness: 0.22, metalness: 0.45, clearcoat: 0.8 });

    // Twin-rail motorized roller conveyor belt bench spanning X
    const convW = 2.66, convY = GROUND_Y + 0.72;
    group.add(makeBox(convW, 0.10, 0.48, steel, -0.18, convY, 0.12));
    group.add(makeRawBox(convW - 0.06, 0.025, 0.32, belt, -0.18, convY + 0.056, 0.12));
    for (const sz of [-0.04, 0.28]) {
      group.add(makeRawCyl(0.011, 0.011, convW - 0.08, 8, chrome, -0.18, convY + 0.16, sz).rotateZ(Math.PI * 0.5));
    }
    for (const lx of [-1.36, -0.22, 0.94]) {
      for (const lz of [-0.06, 0.30]) {
        group.add(makeRawCyl(0.028, 0.028, 0.72, 10, steel, lx, GROUND_Y + 0.36, lz));
      }
    }

    // Tall overhead cylindrical stainless milk holding tank bridging center-left
    const tx = -0.34;
    for (const ox of [-0.46, 0.46]) {
      group.add(makeRawCyl(0.036, 0.036, 1.32, 12, steel, tx + ox, GROUND_Y + 0.98, -0.28));
    }
    group.add(makeCyl(0.46, 0.46, 0.72, 30, steel, tx, convY + 1.02, -0.12));
    const tDome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), chrome);
    tDome.scale.set(1, 0.42, 1);
    tDome.position.set(tx, convY + 1.38, -0.12);
    group.add(tDome);
    addDialGauge(group, 0.085, tx, convY + 1.04, 0.35, 0, chrome, -0.55);

    // 4-nozzle drop filler carousel head suspended over belt (idleParts)
    const carousel = new THREE.Group();
    carousel.position.set(tx, convY + 0.56, 0.12);
    carousel.add(makeCyl(0.24, 0.26, 0.12, 22, chrome, 0, 0, 0));
    for (let n = 0; n < 4; n++) {
      const a = (n / 4) * Math.PI * 2;
      carousel.add(makeRawCyl(0.018, 0.011, 0.18, 10, chrome, Math.cos(a) * 0.15, -0.13, Math.sin(a) * 0.15));
    }
    group.add(carousel);
    idleParts.push({ mesh: carousel, axis: "y", base: 0, spin: 1.3 });

    // Side capping turret arm downstream (+X of filler)
    group.add(makeBox(0.24, 0.74, 0.24, steel, 0.46, convY + 0.38, -0.22));
    group.add(makeBox(0.22, 0.14, 0.48, foilRed, 0.46, convY + 0.66, -0.02));
    group.add(makeCyl(0.065, 0.075, 0.22, 16, chrome, 0.46, convY + 0.48, 0.12));

    // 10 glossy white glass milk bottles with crimson foil caps marching cleanly along belt (HP.raw)
    const bBodyGeo = markShared(raw(() => new THREE.CylinderGeometry(0.056, 0.058, 0.18, 14)));
    const bNeckGeo = markShared(raw(() => new THREE.CylinderGeometry(0.026, 0.056, 0.085, 14)));
    const bCapGeo = markShared(raw(() => new THREE.CylinderGeometry(0.030, 0.030, 0.028, 12)));
    for (let i = 0; i < 10; i++) {
      const bx = -1.30 + i * 0.245;
      const body = new THREE.Mesh(bBodyGeo, milkWhite);
      body.position.set(bx, convY + 0.155, 0.12);
      group.add(body);
      const neck = new THREE.Mesh(bNeckGeo, milkWhite);
      neck.position.set(bx, convY + 0.285, 0.12);
      group.add(neck);
      const cap = new THREE.Mesh(bCapGeo, foilRed);
      cap.position.set(bx, convY + 0.34, 0.12);
      group.add(cap);
    }

    // Wire dairy delivery crate packed with 4 bottles at exit (+X end)
    const crX = 1.42, crY = GROUND_Y + 0.18;
    group.add(makeBox(0.46, 0.03, 0.46, iron, crX, GROUND_Y + 0.015, 0.12));
    for (const [cx, cz] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]]) {
      group.add(makeRawCyl(0.011, 0.011, 0.32, 6, chrome, crX + cx, crY, 0.12 + cz));
    }
    for (const ry of [0.12, 0.24, 0.33]) {
      group.add(makeRawBox(0.44, 0.016, 0.016, chrome, crX, GROUND_Y + ry, -0.09));
      group.add(makeRawBox(0.44, 0.016, 0.016, chrome, crX, GROUND_Y + ry, 0.33));
      group.add(makeRawBox(0.016, 0.016, 0.44, chrome, crX - 0.21, GROUND_Y + ry, 0.12));
      group.add(makeRawBox(0.016, 0.016, 0.44, chrome, crX + 0.21, GROUND_Y + ry, 0.12));
    }
    for (const [bx, bz] of [[-0.09, -0.09], [0.09, -0.09], [-0.09, 0.09], [0.09, 0.09]]) {
      const cb = new THREE.Mesh(bBodyGeo, milkWhite);
      cb.position.set(crX + bx, GROUND_Y + 0.12, 0.12 + bz);
      group.add(cb);
      const nk = new THREE.Mesh(bNeckGeo, milkWhite);
      nk.position.set(crX + bx, GROUND_Y + 0.25, 0.12 + bz);
      group.add(nk);
      const cp = new THREE.Mesh(bCapGeo, foilRed);
      cp.position.set(crX + bx, GROUND_Y + 0.305, 0.12 + bz);
      group.add(cp);
    }

    // Feed manifold pipe from holding tank to filler carousel, end rollers & E-stop control pedestal
    group.add(makeTube([
      [tx, convY + 0.68, -0.12],
      [tx, convY + 0.64, 0.02],
      [tx, convY + 0.60, 0.12]
    ], 0.044, chrome, 18, 14, false));
    for (const rx of [-1.49, 1.13]) {
      group.add(makeCyl(0.056, 0.056, 0.44, 22, chrome, rx, convY + 0.01, 0.12).rotateX(Math.PI * 0.5));
    }
    group.add(makeCyl(0.13, 0.13, 0.34, 20, iron, -1.24, convY - 0.14, -0.14).rotateX(Math.PI * 0.5));
    group.add(makeBox(0.24, 0.24, 0.16, steel, 0.88, convY + 0.36, -0.18));
    group.add(makeCyl(0.045, 0.045, 0.05, 16, foilRed, 0.88, convY + 0.38, -0.08).rotateX(Math.PI * 0.5));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 21. fruit_packing — Blue & stainless wash/grade 16-roller sorting conveyor
  // =========================================================================
  function buildFruitPacking() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.92, 1.38, "plank", 7301));

    const blue = makeEnamel(0x1b64b2);
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6eef4, roughness: 0.16, metalness: 0.92 });
    const oak = makeOak("#b5844c", 7302, true, 6);
    const canvas = new THREE.MeshStandardMaterial({ color: 0xe2d7be, roughness: 0.88 });
    const appleRed = makeEnamel(0xc9221d, { roughness: 0.22, clearcoat: 0.72 });
    const appleGold = makeEnamel(0xeab520, { roughness: 0.24, clearcoat: 0.70 });
    const dark = makeIron();

    const bedY = GROUND_Y + 0.78;
    // Industrial blue side rails & 6 sturdy legs
    group.add(makeBox(2.26, 0.14, 0.075, blue, 0.14, bedY, -0.34));
    group.add(makeBox(2.26, 0.14, 0.075, blue, 0.14, bedY, 0.34));
    for (const lx of [-0.90, 0.14, 1.18]) {
      for (const lz of [-0.34, 0.34]) {
        group.add(makeRawCyl(0.032, 0.032, 0.78, 10, dark, lx, GROUND_Y + 0.39, lz));
      }
    }

    // 16 parallel gleaming chrome cylindrical sorting rollers (HP.raw)
    const rollerGeo = markShared(raw(() => new THREE.CylinderGeometry(0.038, 0.038, 0.62, 14)));
    rollerGeo.rotateX(Math.PI * 0.5);
    const rGroup = [];
    for (let i = 0; i < 16; i++) {
      const rx = -0.84 + i * 0.132;
      const rl = new THREE.Mesh(rollerGeo, chrome);
      rl.position.set(rx, bedY + 0.03, 0);
      group.add(rl);
      rGroup.push(rl);
    }

    // Slanted wooden receiving dump hopper (-X end) tumbling shiny crimson apples
    const hop = new THREE.Group();
    hop.position.set(-1.32, bedY + 0.28, 0);
    hop.rotation.z = -0.34;
    hop.add(makeBox(0.76, 0.05, 0.80, oak, 0, 0, 0));
    hop.add(makeBox(0.76, 0.28, 0.05, oak, 0, 0.14, -0.39));
    hop.add(makeBox(0.76, 0.28, 0.05, oak, 0, 0.14, 0.39));
    hop.add(makeBox(0.05, 0.28, 0.80, oak, -0.37, 0.14, 0));
    group.add(hop);
    for (const lz of [-0.34, 0.34]) {
      group.add(makeRawCyl(0.032, 0.032, 1.02, 10, dark, -1.56, GROUND_Y + 0.51, lz));
    }

    // Overhead cushioned wash/brushing hood arch with internal rotating roller brush (idleParts)
    group.add(makeBox(0.72, 0.44, 0.82, blue, -0.24, bedY + 0.32, 0));
    const brush = makeRawCyl(0.11, 0.11, 0.66, 16, new THREE.MeshStandardMaterial({ color: 0xf4e8c4, roughness: 0.92 }), -0.24, bedY + 0.17, 0);
    brush.rotation.x = Math.PI * 0.5;
    group.add(brush);
    idleParts.push({ mesh: brush, axis: "z", base: 0, spin: 4.5 });

    // Twin angled canvas-padded side chute trays guiding graded fruit toward +Z foreground
    for (const cx of [0.38, 0.98]) {
      const ch = new THREE.Group();
      ch.position.set(cx, bedY - 0.10, 0.58);
      ch.rotation.x = 0.36;
      ch.add(makeBox(0.46, 0.03, 0.48, blue, 0, 0, 0));
      ch.add(makeRawBox(0.42, 0.018, 0.44, canvas, 0, 0.022, 0));
      group.add(ch);
    }

    // Helper for slatted wooden shipping crate brimming with sorted fruit (HP.raw apples)
    const fruitGeo = markShared(raw(() => new THREE.SphereGeometry(0.066, 10, 8)));
    function addFruitCrate(cx, cz, fMat) {
      group.add(makeRawBox(0.56, 0.03, 0.46, oak, cx, GROUND_Y + 0.015, cz));
      for (let s = 0; s < 3; s++) {
        const sy = GROUND_Y + 0.09 + s * 0.125;
        group.add(makeRawBox(0.56, 0.095, 0.028, oak, cx, sy, cz - 0.22));
        group.add(makeRawBox(0.56, 0.095, 0.028, oak, cx, sy, cz + 0.22));
        group.add(makeRawBox(0.028, 0.095, 0.46, oak, cx - 0.27, sy, cz));
        group.add(makeRawBox(0.028, 0.095, 0.46, oak, cx + 0.27, sy, cz));
      }
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const ap = new THREE.Mesh(fruitGeo, fMat);
          ap.position.set(cx - 0.14 + c * 0.14, GROUND_Y + 0.39 + ((r + c) % 2) * 0.02, cz - 0.09 + r * 0.18);
          group.add(ap);
        }
      }
    }
    addFruitCrate(0.38, 0.86, appleRed);
    addFruitCrate(1.00, 0.86, appleGold);

    // Apples tumbling down hopper and riding cleanly along the chrome rollers
    const beltPositions = [
      [-1.36, bedY + 0.40, -0.14, 0], [-1.22, bedY + 0.34, 0.12, 0], [-1.10, bedY + 0.30, -0.04, 1],
      [-0.74, bedY + 0.11, -0.12, 0], [-0.60, bedY + 0.11, 0.10, 1],
      [0.24, bedY + 0.11, -0.10, 0], [0.42, bedY + 0.11, 0.12, 0],
      [0.72, bedY + 0.11, -0.08, 1], [0.96, bedY + 0.11, 0.09, 1], [1.14, bedY + 0.11, -0.04, 0]
    ];
    for (const [ax, ay, az, isGold] of beltPositions) {
      const ap = new THREE.Mesh(fruitGeo, isGold ? appleGold : appleRed);
      ap.position.set(ax, ay, az);
      group.add(ap);
    }

    // Overhead stainless wash spray header pipe & side drive motor housing
    group.add(makeTube([
      [-0.56, bedY + 0.46, -0.36],
      [-0.56, bedY + 0.68, 0],
      [0.08, bedY + 0.68, 0],
      [0.08, bedY + 0.46, -0.36]
    ], 0.026, chrome, 24, 12, false));
    group.add(makeCyl(0.14, 0.14, 0.36, 22, blue, 1.06, bedY - 0.16, -0.44).rotateX(Math.PI * 0.5));
    group.add(makeBox(0.32, 0.16, 0.12, dark, 1.06, bedY - 0.02, -0.44));
    for (const cx of [-0.56, 0.14, 0.84]) {
      group.add(makeStrut([cx, GROUND_Y + 0.22, -0.34], [cx, GROUND_Y + 0.22, 0.34], 0.022, dark, 12, false));
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 22. sugar_refinery — Brass, copper & steel cane evaporator skid tower
  // =========================================================================
  function buildSugarRefinery() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeWorkshopPad(1.78, 1.48, "stone", 7401));

    const copper = makeCopper(7402);
    const brass = makeBrass(0xdca938);
    const steel = makeStainless(7403, 18);
    const diamond = new THREE.MeshStandardMaterial({ map: makeDiamondPlateTexture("#aeb8c2"), roughness: 0.42, metalness: 0.78 });
    const iron = makeIron(0x282e36);
    const pipeWrap = new THREE.MeshStandardMaterial({ color: 0xded9ce, roughness: 0.56, metalness: 0.16 });
    const whiteBurlap = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(7404, "#ece7dc", "SUGAR"), roughness: 0.92 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x806034 });
    const sugarMat = new THREE.MeshStandardMaterial({ color: 0xfdfcf8, roughness: 0.72 });
    const sightGlass = makeClearGlass(0.45, 0xf2b94e);

    // Heavy riveted steel skid platform
    const skidY = GROUND_Y + 0.12;
    group.add(makeBox(2.62, 0.16, 1.88, diamond, 0, skidY, 0));

    // Paired tall gleaming cylindrical copper vacuum boiling pans
    for (const [px, pr, ph] of [[-0.68, 0.48, 1.48], [0.48, 0.42, 1.28]]) {
      const baseH = 0.34;
      group.add(makeCyl(pr * 0.76, pr * 0.90, baseH, 26, iron, px, skidY + 0.08 + baseH * 0.5, -0.14));
      group.add(makeCyl(pr, pr, ph, 34, copper, px, skidY + 0.08 + baseH + ph * 0.5, -0.14));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(pr, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), brass);
      dome.scale.set(1, 0.52, 1);
      dome.position.set(px, skidY + 0.08 + baseH + ph, -0.14);
      group.add(dome);
      // Bolted brass flange belly bands
      for (const frac of [0.22, 0.62, 1.0]) {
        const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(pr + 0.025, 0.024, 10, 34)), brass);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(px, skidY + 0.08 + baseH + ph * frac, -0.14);
        group.add(ring);
      }
      // Round brass-rimmed sight glass portholes showing warm amber boiling syrup
      for (const py of [0.46, 0.80]) {
        const rim = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.105, 0.020, 8, 20)), brass);
        rim.position.set(px, skidY + 0.08 + baseH + ph * py, -0.14 + pr + 0.01);
        group.add(rim);
        const pane = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.095, 18)), sightGlass);
        pane.position.set(px, skidY + 0.08 + baseH + ph * py, -0.14 + pr + 0.012);
        group.add(pane);
      }
    }

    // Bold overarching U-shaped insulated steam vapor pipe with bolted brass flanges linking pans
    group.add(makeTube([
      [-0.68, skidY + 2.12, -0.14],
      [-0.68, skidY + 2.66, -0.14],
      [-0.10, skidY + 2.74, -0.14],
      [0.48, skidY + 2.52, -0.14],
      [0.48, skidY + 1.92, -0.14]
    ], 0.115, pipeWrap, 30, 14, false));
    for (const [fx, fy] of [[-0.68, skidY + 2.26], [0.48, skidY + 2.08]]) {
      const fl = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.145, 0.025, 8, 20)), brass);
      fl.rotation.x = Math.PI * 0.5;
      fl.position.set(fx, fy, -0.14);
      group.add(fl);
    }
    // Secondary vapor condenser drop pipe behind right pan
    group.add(makeTube([
      [0.72, skidY + 1.56, -0.14],
      [1.08, skidY + 1.56, -0.14],
      [1.12, skidY + 0.42, -0.14]
    ], 0.068, copper, 20, 12, false));

    // Riveted steel catwalk grate landing, handrails & short access ladder (+Z foreground)
    const catY = skidY + 0.94;
    group.add(makeBox(1.88, 0.065, 0.54, diamond, -0.12, catY, 0.58));
    for (const lx of [-1.00, 0.76]) {
      group.add(makeRawCyl(0.028, 0.028, 0.92, 10, iron, lx, skidY + 0.48, 0.80));
      group.add(makeRawCyl(0.020, 0.020, 0.58, 8, brass, lx, catY + 0.30, 0.82));
    }
    group.add(makeRawCyl(0.020, 0.020, 1.78, 10, brass, -0.12, catY + 0.58, 0.82).rotateZ(Math.PI * 0.5));
    group.add(makeRawCyl(0.015, 0.015, 1.78, 8, brass, -0.12, catY + 0.30, 0.82).rotateZ(Math.PI * 0.5));

    // Short angled steel ladder stepping down off right end of catwalk
    for (const lz of [0.44, 0.72]) {
      group.add(makeStrut([0.78, catY, lz], [1.22, skidY + 0.08, lz], 0.018, iron, 8, true));
    }
    for (let r = 0; r < 4; r++) {
      const t = (r + 0.5) / 4;
      group.add(makeRawCyl(0.011, 0.011, 0.28, 6, steel, 0.78 + t * 0.44, catY - t * (catY - skidY - 0.08), 0.58).rotateX(Math.PI * 0.5));
    }

    // Central analog steam-pressure gauge instrument panel suspended between boiling pans
    group.add(makeBox(0.38, 0.52, 0.12, iron, -0.06, catY + 0.48, 0.28));
    addDialGauge(group, 0.095, -0.06, catY + 0.60, 0.345, 0, brass, -0.4, "#c9421c");
    addDialGauge(group, 0.075, -0.06, catY + 0.37, 0.345, 0, brass, -1.15, "#228b4e");
    // Slow-spinning brass steam bleed valve wheel mounted beside panel (idleParts)
    const valve = makeSpokedWheel(0.14, 0.018, 5, brass, copper);
    valve.position.set(-0.06, catY + 0.12, 0.36);
    group.add(valve);
    idleParts.push({ mesh: valve, axis: "z", base: 0, spin: 0.75 });

    // Bagged white burlap cane-sugar sacks stacked neatly beneath left-front base
    group.add(makeSack(0.95, 1.0, 0.90, whiteBurlap, twine, sugarMat, -0.58, skidY + 0.08, 0.62));
    group.add(makeSack(0.92, 0.94, 0.88, whiteBurlap, twine, sugarMat, -0.10, skidY + 0.08, 0.66));
    group.add(makeSack(0.88, 0.86, 0.86, whiteBurlap, twine, sugarMat, 0.36, skidY + 0.08, 0.62));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // Registry Registration (22 Exact Keys)
  // =========================================================================
  Object.assign(window.PRODUCTION_SPECIES, {
    flour_mill: {
      name: "Flour Mill",
      latin: "Twin-Stone Oak Grist Mill",
      color: "#9e7346",
      sub: "Production · Rotating Granite Millstones & Hopper",
      camera: { theta: 0.52, phi: 1.20, radius: 4.1, target: [0.05, 0.98, 0.05] },
      build: buildFlourMill
    },
    dairy_machine: {
      name: "Dairy Processing Machine",
      latin: "Stainless Milk Pasteurizer Skid",
      color: "#c6d2dc",
      sub: "Production · Jacketed Tanks & Heat Exchanger",
      camera: { theta: 0.44, phi: 1.20, radius: 4.4, target: [0.05, 1.05, 0] },
      build: buildDairyMachine
    },
    cheese_maker: {
      name: "Cheese Maker",
      latin: "Copper Curd Kettle & Harp",
      color: "#c96e3b",
      sub: "Production · Brick Hearth, Agitator & Aging Table",
      camera: { theta: 0.46, phi: 1.18, radius: 4.4, target: [0.05, 1.05, 0] },
      build: buildCheeseMaker
    },
    butter_churn: {
      name: "Butter Churn",
      latin: "Coopered Oak Barrel Churn",
      color: "#9e6b3b",
      sub: "Production · A-Frame Trestle, Crank & Butter Bowl",
      camera: { theta: 0.50, phi: 1.20, radius: 3.6, target: [0, 0.88, 0.1] },
      build: buildButterChurn
    },
    yogurt_maker: {
      name: "Yogurt Maker",
      latin: "Cultured Dairy Incubator Cabinet",
      color: "#45c4b8",
      sub: "Production · 12 Glass Yogurt Jars & Digital Strip",
      camera: { theta: 0.40, phi: 1.22, radius: 3.4, target: [0, 0.88, 0] },
      build: buildYogurtMaker
    },
    bakery_oven: {
      name: "Bakery Oven",
      latin: "Wood-Fired Brick Hearth Oven",
      color: "#b0422b",
      sub: "Production · Vaulted Dome, Embers & Baker's Peel",
      camera: { theta: 0.42, phi: 1.20, radius: 4.6, target: [0, 1.25, 0.15] },
      build: buildBakeryOven
    },
    bread_station: {
      name: "Bread Making Station",
      latin: "Artisan Baker's Butcher Block",
      color: "#cf8730",
      sub: "Production · Dough, 3 Baguettes & Proofing Baskets",
      camera: { theta: 0.44, phi: 1.18, radius: 4.1, target: [0, 0.96, 0] },
      build: buildBreadStation
    },
    jam_maker: {
      name: "Jam Maker",
      latin: "Copper Preserve Cauldron Counter",
      color: "#9c162c",
      sub: "Production · Berry Jam, Steam Hood & Mason Jars",
      camera: { theta: 0.42, phi: 1.20, radius: 4.2, target: [0, 1.18, 0] },
      build: buildJamMaker
    },
    juice_press: {
      name: "Juice Press",
      latin: "Hydraulic Rack-and-Cloth Cider Press",
      color: "#ac1f1b",
      sub: "Production · Helical Screw, Oak Cage & Cider Jug",
      camera: { theta: 0.46, phi: 1.20, radius: 4.1, target: [0, 1.18, 0.08] },
      build: buildJuicePress
    },
    fruit_dryer: {
      name: "Fruit Dryer",
      latin: "Solar Convection Dehydrator",
      color: "#d47926",
      sub: "Production · 5 Fruit Trays, Mesh Doors & Turbine",
      camera: { theta: 0.44, phi: 1.20, radius: 4.0, target: [0, 1.08, 0.05] },
      build: buildFruitDryer
    },
    oil_press: {
      name: "Oil Press",
      latin: "Cold-Press Olive Oil Expeller",
      color: "#1f6b3c",
      sub: "Production · Olive Hopper, Oil Stream & Flywheel",
      camera: { theta: 0.42, phi: 1.20, radius: 3.9, target: [0.05, 0.88, 0] },
      build: buildOilPress
    },
    honey_extractor: {
      name: "Honey Extractor",
      latin: "Radial Stainless Drum Extractor",
      color: "#f0b814",
      sub: "Production · Honeycomb Frames, Acrylic Lid & Jar",
      camera: { theta: 0.48, phi: 1.16, radius: 3.8, target: [0, 0.98, 0.05] },
      build: buildHoneyExtractor
    },
    egg_incubator: {
      name: "Egg Incubator",
      latin: "Clear-Dome Cabinet Hatchery",
      color: "#e6b862",
      sub: "Production · 20 Speckled Eggs & Heat Bulb Halo",
      camera: { theta: 0.44, phi: 1.16, radius: 3.4, target: [0, 0.72, 0] },
      build: buildEggIncubator
    },
    sausage_maker: {
      name: "Sausage Maker",
      latin: "Vertical Piston Butcher Stuffer",
      color: "#7c1724",
      sub: "Production · Cutting Block, Nozzle & Linked Ring",
      camera: { theta: 0.42, phi: 1.18, radius: 3.8, target: [0, 0.96, 0] },
      build: buildSausageMaker
    },
    meat_smoker: {
      name: "Meat Smoker",
      latin: "Offset Barrel & Cedar Smokehouse",
      color: "#383d44",
      sub: "Production · Glowing Firebox, Locker & Chimney",
      camera: { theta: 0.42, phi: 1.20, radius: 4.8, target: [-0.08, 1.22, 0] },
      build: buildMeatSmoker
    },
    compost_machine: {
      name: "Compost Machine",
      latin: "Dual-Chamber Hexagonal Tumbler",
      color: "#1f6e38",
      sub: "Production · Rotating Drum, Crank & Humus Tray",
      camera: { theta: 0.48, phi: 1.20, radius: 3.8, target: [0, 0.86, 0] },
      build: buildCompostMachine
    },
    feed_mixer: {
      name: "Feed Mixer",
      latin: "Vertical Conical Auger Mixer",
      color: "#165ab6",
      sub: "Production · Spiral Auger, Ration & Ladder",
      camera: { theta: 0.52, phi: 1.14, radius: 4.8, target: [0, 1.25, 0] },
      build: buildFeedMixer
    },
    grain_cleaner: {
      name: "Grain Cleaner",
      latin: "Tiered Sieve Fanning Mill",
      color: "#528060",
      sub: "Production · Triple Brass Mesh & Blower Fan",
      camera: { theta: 0.50, phi: 1.20, radius: 4.4, target: [0.06, 1.10, 0.08] },
      build: buildGrainCleaner
    },
    grain_grinder: {
      name: "Grain Grinder",
      latin: "Electric Hammermill Crusher",
      color: "#b6201c",
      sub: "Production · V-Belt Drive, Cyclone & Meal Sack",
      camera: { theta: 0.44, phi: 1.20, radius: 4.2, target: [-0.15, 0.98, 0] },
      build: buildGrainGrinder
    },
    milk_bottling: {
      name: "Milk Bottling Machine",
      latin: "Automated Dairy Conveyor Line",
      color: "#d12020",
      sub: "Production · 4-Nozzle Filler & 10 Milk Bottles",
      camera: { theta: 0.44, phi: 1.18, radius: 4.9, target: [0, 1.05, 0.05] },
      build: buildMilkBottling
    },
    fruit_packing: {
      name: "Fruit Packing Machine",
      latin: "16-Roller Orchard Grading Line",
      color: "#1b64b2",
      sub: "Production · Brush Hood, Chutes & Fruit Crates",
      camera: { theta: 0.46, phi: 1.16, radius: 5.0, target: [-0.08, 0.88, 0.15] },
      build: buildFruitPacking
    },
    sugar_refinery: {
      name: "Sugar Refinery",
      latin: "Copper Vacuum Pan Evaporator",
      color: "#d48438",
      sub: "Production · Twin Copper Pans, Catwalk & Sacks",
      camera: { theta: 0.44, phi: 1.20, radius: 5.2, target: [0, 1.38, 0.05] },
      build: buildSugarRefinery
    }
  });
})();

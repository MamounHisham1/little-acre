(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  if (!H) {
    throw new Error("PLACE_HELPERS must be loaded before infrastructure.js");
  }

  const {
    mulberry32,
    makeCanvasTex,
    makePlankTexture,
    makeShingleTexture,
    makeStoneTexture,
    makeMetalTexture,
    makeSoilTexture,
    makeGrassPadTexture,
    makeWaterTexture,
    createTerrainPad,
    addShingledSlope,
    addRidgeCapTiles,
    enableShadows,
    GROUND_Y
  } = H;

  const HP = window.HP || null;
  const raw = (fn) => (HP && HP.raw ? HP.raw(fn) : fn());
  const UP = new THREE.Vector3(0, 1, 0);

  window.INFRA_SPECIES = window.INFRA_SPECIES || {};

  // =========================================================================
  // SHARED GEOMETRY, TEXTURE & INSTANCING HELPERS
  // =========================================================================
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

  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function box(w, h, d, mat, x = 0, y = 0, z = 0) {
    return mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  }

  function rawBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    return mesh(raw(() => new THREE.BoxGeometry(w, h, d)), mat, x, y, z);
  }

  function bevelBox(w, h, d, mat, x = 0, y = 0, z = 0, rad = 0.015, segs = 1) {
    const geo = HP && HP.createBeveledBox
      ? raw(() => HP.createBeveledBox(w, h, d, rad, segs))
      : raw(() => new THREE.BoxGeometry(w, h, d));
    return mesh(geo, mat, x, y, z);
  }

  function cyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    return mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat, x, y, z);
  }

  function strut(pA, pB, radius, mat, radialSegs = 8) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    if (len < 1e-5) return new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, radialSegs), mat);
    m.position.copy(pA).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // HP.createDisplacedRock(radius, detail, seed, strataAmp, ridgeAmp) — seed is ALWAYS 3rd arg
  function makeRockUnit(detail, seed, strataAmp = 0.06, ridgeAmp = 0.12) {
    if (HP && HP.createDisplacedRock) {
      return raw(() => HP.createDisplacedRock(1.0, detail, seed, strataAmp, ridgeAmp));
    }
    return raw(() => new THREE.DodecahedronGeometry(1.0, 1));
  }

  function makeWaterMat(hex = "#237e93", seed = 3100, opts = {}) {
    const tex = opts.map || makeWaterTexture(hex, { seed, repX: opts.repX || 2, repY: opts.repY || 2 });
    const Ctor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const cfg = {
      map: tex,
      roughness: opts.roughness ?? 0.08,
      metalness: opts.metalness ?? 0.06,
      transparent: opts.transparent ?? true,
      opacity: opts.opacity ?? 0.86
    };
    if (THREE.MeshPhysicalMaterial) {
      cfg.clearcoat = 0.96;
      cfg.clearcoatRoughness = 0.04;
    }
    return new Ctor(cfg);
  }

  function makeFlowWaterTex(baseHex = "#1e7c94", seed = 3105) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 140; i++) {
        ctx.fillStyle = r() < 0.55 ? "rgba(182,238,248,0.22)" : "rgba(14,68,84,0.20)";
        const x = r() * w, y = r() * h;
        ctx.fillRect(x, y, 22 + r() * 58, 1.8 + r() * 2.6);
      }
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = "rgba(235,252,255,0.34)";
        ctx.fillRect(r() * w, r() * h, 14 + r() * 32, 1.5);
      }
    }, 3, 1);
  }

  function makeStripPadTex(opts = {}) {
    const r = mulberry32(opts.seed || 3110);
    const grass = opts.grass || "#4f7732";
    const strip = opts.strip || "#9a8262";
    const vertical = !!opts.vertical;
    const halfFrac = opts.halfFrac ?? 0.16;
    return makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = grass;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2800; i++) {
        ctx.fillStyle = r() < 0.48 ? "rgba(130,174,72,0.22)" : "rgba(28,54,18,0.18)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2 + r() * 5.5, 1.2 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      const span = (vertical ? w : h) * halfFrac;
      const mid = (vertical ? w : h) * 0.5;
      const g = vertical
        ? ctx.createLinearGradient(mid - span * 1.45, 0, mid + span * 1.45, 0)
        : ctx.createLinearGradient(0, mid - span * 1.45, 0, mid + span * 1.45);
      g.addColorStop(0, "rgba(154,130,98,0)");
      g.addColorStop(0.25, strip);
      g.addColorStop(0.75, strip);
      g.addColorStop(1, "rgba(154,130,98,0)");
      ctx.fillStyle = g;
      if (vertical) ctx.fillRect(mid - span * 1.45, 0, span * 2.9, h);
      else ctx.fillRect(0, mid - span * 1.45, w, span * 2.9);
      for (let i = 0; i < 1200; i++) {
        const px = r() * w, py = r() * h;
        const dist = Math.abs((vertical ? px : py) - mid);
        if (dist < span * 1.15) {
          ctx.fillStyle = r() < 0.5 ? "rgba(44,34,24,0.18)" : "rgba(220,202,174,0.18)";
          ctx.beginPath();
          ctx.arc(px, py, 1 + r() * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }

  function makeInstancedRocks(items, geo, baseHex, seed, roughness = 0.88, tintFn = null) {
    const r = mulberry32(seed);
    const mat = new THREE.MeshStandardMaterial({ color: baseHex, roughness });
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx ?? r() * 0.5, it.ry ?? r() * Math.PI * 2, it.rz ?? r() * 0.5);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (tintFn) {
        tintFn(col, r, it, i);
      } else {
        const sh = 0.74 + r() * 0.36;
        const warm = (r() - 0.45) * 0.08;
        col.setRGB(
          THREE.MathUtils.clamp(sh + warm, 0.25, 1),
          THREE.MathUtils.clamp(sh + warm * 0.35 + (r() < 0.2 ? 0.05 : 0), 0.25, 1),
          THREE.MathUtils.clamp(sh - warm * 0.8, 0.25, 1)
        );
      }
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  function addGrassTufts(grp, coords, seed, heightRange = [0.11, 0.22]) {
    const r = mulberry32(seed);
    const bladeGeo = raw(() => new THREE.ConeGeometry(0.017, 1.0, 4));
    bladeGeo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5c8a37, roughness: 0.85 });
    const perTuft = 6;
    const inst = new THREE.InstancedMesh(bladeGeo, mat, coords.length * perTuft);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let idx = 0;
    for (const [cx, cy, cz] of coords) {
      for (let b = 0; b < perTuft; b++) {
        const a = (b / perTuft) * Math.PI * 2 + r() * 0.5;
        const h = heightRange[0] + r() * (heightRange[1] - heightRange[0]);
        dummy.position.set(cx + Math.cos(a) * 0.035, cy - 0.01, cz + Math.sin(a) * 0.035);
        dummy.rotation.set(Math.sin(a) * (0.28 + r() * 0.28), a, Math.cos(a) * (0.28 + r() * 0.28));
        dummy.scale.set(0.8 + r() * 0.5, h, 0.5 + r() * 0.3);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        col.setHSL(0.24 + (r() - 0.5) * 0.05, 0.44 + r() * 0.14, 0.33 + r() * 0.14);
        inst.setColorAt(idx, col);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    grp.add(inst);
  }

  function addLantern(grp, ironMat, glassMat, x, y, z, scale = 1, hanging = false) {
    const lg = new THREE.Group();
    lg.position.set(x, y, z);
    lg.scale.setScalar(scale);
    const yOff = hanging ? -0.32 : 0;
    if (hanging) {
      lg.add(mesh(raw(() => new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6)), ironMat, 0, -0.07, 0));
    } else {
      lg.add(box(0.22, 0.05, 0.22, ironMat, 0, 0.025, 0));
      lg.add(cyl(0.06, 0.09, 0.07, 8, ironMat, 0, 0.08, 0));
    }
    const base = hanging ? yOff : 0.11;
    lg.add(cyl(0.095, 0.072, 0.035, 6, ironMat, 0, base + 0.015, 0));
    lg.add(cyl(0.11, 0.082, 0.21, 6, glassMat, 0, base + 0.13, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      lg.add(strut(
        new THREE.Vector3(Math.cos(a) * 0.082, base + 0.02, Math.sin(a) * 0.082),
        new THREE.Vector3(Math.cos(a) * 0.114, base + 0.24, Math.sin(a) * 0.114),
        0.008, ironMat, 5
      ));
    }
    lg.add(cyl(0.02, 0.15, 0.12, 6, ironMat, 0, base + 0.295, 0));
    lg.add(mesh(raw(() => new THREE.SphereGeometry(0.028, 8, 6)), ironMat, 0, base + 0.36, 0));
    grp.add(lg);
    return lg;
  }

  function addHandwheel(grp, radius, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.set(rx, ry, rz);
    const rim = mesh(new THREE.TorusGeometry(radius, radius * 0.15, 10, 22), mat);
    rim.rotation.x = Math.PI * 0.5;
    wg.add(rim);
    wg.add(cyl(radius * 0.22, radius * 0.25, radius * 0.3, 12, mat));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sp = mesh(raw(() => new THREE.CylinderGeometry(radius * 0.085, radius * 0.09, radius * 1.85, 6)), mat);
      sp.rotation.set(0, a, Math.PI * 0.5);
      wg.add(sp);
    }
    grp.add(wg);
    return wg;
  }

  function addReedGroup(grp, windClusters, x, y, z, count, seed, hBase = 0.52) {
    const r = mulberry32(seed);
    const rg = new THREE.Group();
    rg.position.set(x, y, z);
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x41722e, roughness: 0.8 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x5c371e, roughness: 0.9 });
    const bGeo = raw(() => new THREE.ConeGeometry(0.017, 1.0, 4));
    bGeo.translate(0, 0.5, 0);
    for (let i = 0; i < count; i++) {
      const ox = (r() - 0.5) * 0.28, oz = (r() - 0.5) * 0.28;
      const h = hBase + r() * 0.36;
      const b = mesh(bGeo, stalkMat, ox, 0, oz);
      b.scale.set(1, h, 0.45);
      b.rotation.set((r() - 0.5) * 0.32, r() * Math.PI, (r() - 0.5) * 0.32);
      rg.add(b);
      if (i % 3 === 0) {
        rg.add(mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.01, h, 5)), stalkMat, ox, h * 0.5, oz));
        rg.add(mesh(raw(() => new THREE.CapsuleGeometry(0.02, 0.1, 4, 8)), headMat, ox, h * 0.88, oz));
      }
    }
    grp.add(rg);
    windClusters.push({ group: rg, baseQuat: rg.quaternion.clone(), phase: r() * Math.PI * 2, amp: 0.052 });
  }

  function makePadWithTrough(rx, rz, topY, depthFn, mat, segsX = 56, segsZ = 56, seed = 3200) {
    const pad = createTerrainPad(rx, rz, { mat, topY, skirtY: -0.18, bevel: 0.34, segsX, segsZ, seed });
    const pos = pad.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const edgeX = THREE.MathUtils.smoothstep(Math.abs(x), rx - 0.42, rx - 0.06);
      const edgeZ = THREE.MathUtils.smoothstep(Math.abs(z), rz - 0.42, rz - 0.06);
      const fade = 1 - Math.max(edgeX, edgeZ) * 0.35;
      const d = depthFn(x, z) * fade;
      if (d !== 0) pos.setY(i, pos.getY(i) + d);
    }
    pad.geometry.computeVertexNormals();
    return pad;
  }

  // =========================================================================
  // 1. WOODEN FENCE
  // =========================================================================
  function buildWoodenFence() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3001, halfFrac: 0.17 }), roughness: 0.94 });
    group.add(createTerrainPad(2.35, 1.25, { mat: padMat, seed: 3002 }));

    const cedarMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#956a41", { seed: 3003, boards: 6 }), roughness: 0.86 });
    const railMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#a4794f", { seed: 3004, horizontal: true, boards: 4, repX: 2 }), roughness: 0.88 });
    const capMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#6d4a2b", { seed: 3005, boards: 4 }), roughness: 0.89 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.48, metalness: 0.78 });

    const postXs = [-1.74, -0.58, 0.58, 1.74];
    const postH = 1.06;
    const collarRocks = [];
    const r = mulberry32(3006);
    // 4 chamfered beveled posts with pitched caps & clustered 3D stone base collars
    postXs.forEach((px, idx) => {
      const jitZ = (r() - 0.5) * 0.018;
      group.add(box(0.16, postH, 0.16, cedarMat, px, GROUND_Y + postH * 0.5 - 0.02, jitZ));
      const cap = cyl(0.02, 0.135, 0.09, 4, capMat, px, GROUND_Y + postH + 0.02, jitZ);
      cap.rotation.y = Math.PI * 0.25;
      group.add(cap);
      // Stone collar around every post base (14 stones/post)
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + r() * 0.25;
        const tier = k % 2;
        const rad = 0.145 + tier * 0.045 + r() * 0.03;
        collarRocks.push({
          x: px + Math.cos(a) * rad,
          y: GROUND_Y + (tier === 0 ? 0.055 : 0.025),
          z: jitZ + Math.sin(a) * rad,
          sx: 0.068 + r() * 0.036,
          sy: 0.044 + r() * 0.028,
          sz: 0.062 + r() * 0.034
        });
      }
      // 3 mortised horizontal split rails spanning each bay with protruding nail heads
      if (idx < postXs.length - 1) {
        const midX = (px + postXs[idx + 1]) * 0.5;
        const span = postXs[idx + 1] - px + 0.12;
        for (let ri = 0; ri < 3; ri++) {
          const ry = GROUND_Y + 0.28 + ri * 0.30 + (r() - 0.5) * 0.015;
          const rail = box(span, 0.105, 0.048, railMat, midX, ry, (ri % 2 === 0 ? 0.065 : -0.065));
          rail.rotation.z = (r() - 0.5) * 0.025;
          group.add(rail);
          for (const ex of [px, postXs[idx + 1]]) {
            group.add(mesh(raw(() => new THREE.CylinderGeometry(0.01, 0.01, 0.016, 6)), ironMat, ex, ry + 0.02, ri % 2 === 0 ? 0.092 : -0.092));
            group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
          }
        }
      }
    });
    // Diagonal mortised brace rail across center bay
    group.add(strut(new THREE.Vector3(-0.56, GROUND_Y + 0.28, 0), new THREE.Vector3(0.56, GROUND_Y + 0.88, 0), 0.038, capMat, 6));
    // Scattered border pebbles along fence line
    for (let i = 0; i < 64; i++) {
      collarRocks.push({
        x: (r() * 2 - 1) * 2.02,
        y: GROUND_Y + 0.016,
        z: (r() * 2 - 1) * 0.62,
        sx: 0.028 + r() * 0.032,
        sy: 0.016 + r() * 0.018,
        sz: 0.026 + r() * 0.03
      });
    }
    group.add(makeInstancedRocks(collarRocks, makeRockUnit(2, 3007, 0.06, 0.11), 0x8b847a, 3008));

    const tufts = [];
    for (let i = 0; i < 42; i++) {
      tufts.push([(r() * 2 - 1) * 2.05, GROUND_Y, (r() < 0.5 ? -1 : 1) * (0.24 + r() * 0.68)]);
    }
    addGrassTufts(group, tufts, 3009, [0.1, 0.22]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. STONE FENCE
  // =========================================================================
  function buildStoneFence() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3011, strip: "#867b69", halfFrac: 0.2 }), roughness: 0.95 });
    group.add(createTerrainPad(2.35, 1.32, { mat: padMat, seed: 3012 }));

    const r = mulberry32(3013);
    const mortarMat = new THREE.MeshStandardMaterial({ color: 0x5c584e, roughness: 0.96 });
    const wallLen = 3.72;
    // Recessed dark dry-stack shadow core so tiny real stone gaps show deep crevices
    group.add(raw(() => { const g = new THREE.BoxGeometry(wallLen - 0.18, 0.68, 0.14, 14, 4, 1); const m = new THREE.Mesh(g, mortarMat); m.position.set(0, GROUND_Y + 0.34, 0); return m; }));

    // 5 staggered courses of real individual 3D HP.createDisplacedRock fieldstones via InstancedMesh
    const rocks = [];
    const courses = 5;
    for (let c = 0; c < courses; c++) {
      const y = GROUND_Y + 0.085 + c * 0.155;
      const halfThick = THREE.MathUtils.lerp(0.24, 0.175, c / (courses - 1));
      const countX = 16;
      const step = wallLen / countX;
      for (const side of [-1, 1]) {
        for (let i = 0; i < countX; i++) {
          const stagger = ((c + (side > 0 ? 1 : 0)) % 2) * (step * 0.45);
          const x = -wallLen * 0.5 + (i + 0.5) * step + stagger - step * 0.22;
          if (Math.abs(x) > wallLen * 0.5) continue;
          rocks.push({
            x: x + (r() - 0.5) * 0.025,
            y: y + (r() - 0.5) * 0.018,
            z: side * (halfThick * 0.62 + (r() - 0.5) * 0.018),
            rx: (r() - 0.5) * 0.18,
            ry: (r() - 0.5) * 0.38,
            rz: (r() - 0.5) * 0.14,
            sx: 0.125 + r() * 0.042,
            sy: 0.088 + r() * 0.022,
            sz: halfThick * (0.58 + r() * 0.18)
          });
        }
      }
      // Close-off end header stones
      for (const ex of [-wallLen * 0.5, wallLen * 0.5]) {
        rocks.push({
          x: ex,
          y,
          z: (r() - 0.5) * 0.05,
          rx: (r() - 0.5) * 0.14,
          ry: Math.PI * 0.5 + (r() - 0.5) * 0.25,
          rz: (r() - 0.5) * 0.12,
          sx: halfThick * 0.9,
          sy: 0.09,
          sz: 0.115
        });
      }
    }
    // Base mossy tumble pebbles
    for (let i = 0; i < 48; i++) {
      rocks.push({
        x: (r() * 2 - 1) * 2.02,
        y: GROUND_Y + 0.02,
        z: (r() < 0.5 ? -1 : 1) * (0.32 + r() * 0.36),
        sx: 0.036 + r() * 0.042,
        sy: 0.022 + r() * 0.022,
        sz: 0.034 + r() * 0.038
      });
    }
    const rockGeo = makeRockUnit(2, 3014, 0.08, 0.14);
    group.add(makeInstancedRocks(rocks, rockGeo, 0x948d80, 3015, 0.9, (col, rng) => {
      const pick = rng();
      if (pick < 0.22) col.setRGB(0.49 + rng() * 0.14, 0.56 + rng() * 0.13, 0.42 + rng() * 0.1); // mossy grey-green
      else if (pick < 0.62) { const v = 0.68 + rng() * 0.26; col.setRGB(v, v * 0.96, v * 0.89); } // warm tan-grey
      else { const v = 0.56 + rng() * 0.24; col.setRGB(v * 0.94, v * 0.96, v); } // cool slate grey
    }));

    // Flat beveled flagstone capstones crowning wall top
    const capCount = 9;
    const capStep = (wallLen + 0.1) / capCount;
    for (let i = 0; i < capCount; i++) {
      const shade = 0x8d887e + Math.round((r() - 0.5) * 14) * 0x010101;
      const capMat = new THREE.MeshStandardMaterial({ color: shade, roughness: 0.86 });
      const cx = -(wallLen + 0.1) * 0.5 + (i + 0.5) * capStep;
      const cap = bevelBox(capStep * 0.93, 0.115, 0.52 + (r() - 0.5) * 0.04, capMat, cx, GROUND_Y + 0.885 + (r() - 0.5) * 0.008, (r() - 0.5) * 0.015, 0.024, 2);
      cap.rotation.y = (r() - 0.5) * 0.04;
      group.add(cap);
    }

    const tufts = [];
    for (let i = 0; i < 40; i++) {
      tufts.push([(r() * 2 - 1) * 2.08, GROUND_Y, (r() < 0.5 ? -1 : 1) * (0.34 + r() * 0.62)]);
    }
    addGrassTufts(group, tufts, 3016, [0.1, 0.22]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. METAL FENCE
  // =========================================================================
  function buildMetalFence() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3021, strip: "#a29d93", halfFrac: 0.17 }), roughness: 0.93 });
    group.add(createTerrainPad(2.38, 1.25, { mat: padMat, seed: 3022 }));

    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#928d85", { seed: 3023, repX: 1, repY: 2 }), roughness: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xbcb8af, roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.34, metalness: 0.88 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a24b, roughness: 0.3, metalness: 0.86 });

    // Low stone curb plinth connecting piers
    group.add(box(3.75, 0.2, 0.28, stoneMat, 0, GROUND_Y + 0.08, 0));
    group.add(box(3.78, 0.06, 0.33, capMat, 0, GROUND_Y + 0.2, 0));

    // Twin stone-capped masonry end piers with spherical cast-iron finials
    for (const sx of [-1.76, 1.76]) {
      group.add(box(0.52, 0.22, 0.52, capMat, sx, GROUND_Y + 0.09, 0));
      group.add(box(0.44, 1.18, 0.44, stoneMat, sx, GROUND_Y + 0.78, 0));
      group.add(box(0.54, 0.09, 0.54, capMat, sx, GROUND_Y + 1.4, 0));
      group.add(box(0.42, 0.07, 0.42, capMat, sx, GROUND_Y + 1.48, 0));
      group.add(cyl(0.06, 0.09, 0.08, 12, ironMat, sx, GROUND_Y + 1.55, 0));
      group.add(mesh(new THREE.SphereGeometry(0.095, 16, 12), ironMat, sx, GROUND_Y + 1.66, 0));
    }

    // Twin upper & lower horizontal lock rails
    const span = 3.16;
    for (const ry of [0.36, 0.52, 1.08, 1.26]) {
      group.add(box(span, 0.036, 0.036, ironMat, 0, GROUND_Y + ry, 0));
    }

    // Instanced vertical spear-point finial pickets + collars
    const pCount = 21;
    const shaftGeo = raw(() => new THREE.CylinderGeometry(0.014, 0.014, 1.12, 8));
    const spearGeo = raw(() => new THREE.ConeGeometry(0.032, 0.13, 4));
    const colGeo = raw(() => new THREE.CylinderGeometry(0.024, 0.024, 0.026, 8));
    const sInst = new THREE.InstancedMesh(shaftGeo, ironMat, pCount);
    const spInst = new THREE.InstancedMesh(spearGeo, ironMat, pCount);
    const cInst = new THREE.InstancedMesh(colGeo, goldMat, pCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pCount; i++) {
      const px = -1.42 + (i / (pCount - 1)) * 2.84;
      dummy.position.set(px, GROUND_Y + 0.78, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, GROUND_Y + 1.40, 0);
      dummy.rotation.set(0, Math.PI * 0.25, 0);
      dummy.scale.set(1, 1, 0.58);
      dummy.updateMatrix();
      spInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, GROUND_Y + 1.325, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
    }
    sInst.instanceMatrix.needsUpdate = spInst.instanceMatrix.needsUpdate = cInst.instanceMatrix.needsUpdate = true;
    group.add(sInst, spInst, cInst);

    // Decorative upper & lower frieze scroll rings between twin lock rails
    const ringGeo = raw(() => new THREE.TorusGeometry(0.068, 0.011, 8, 18));
    const rInst = new THREE.InstancedMesh(ringGeo, ironMat, (pCount - 1) * 2);
    let ri = 0;
    for (let i = 0; i < pCount - 1; i++) {
      const mx = -1.42 + ((i + 0.5) / (pCount - 1)) * 2.84;
      for (const ry of [0.44, 1.17]) {
        dummy.position.set(mx, GROUND_Y + ry, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, ry < 0.6 ? 0.88 : 1.0, 1);
        dummy.updateMatrix();
        rInst.setMatrixAt(ri++, dummy.matrix);
      }
    }
    rInst.instanceMatrix.needsUpdate = true;
    group.add(rInst);

    // Ornamental base border rocks + grass tufts
    const r = mulberry32(3024);
    const pebs = [];
    for (let i = 0; i < 62; i++) {
      pebs.push({ x: (r() * 2 - 1) * 2.1, y: GROUND_Y + 0.015, z: (r() < 0.5 ? -1 : 1) * (0.24 + r() * 0.34), sx: 0.03 + r() * 0.03, sy: 0.018 + r() * 0.015, sz: 0.028 + r() * 0.028 });
    }
    group.add(makeInstancedRocks(pebs, makeRockUnit(2, 3025, 0.05, 0.09), 0x8f8c86, 3026));
    const tufts = Array.from({ length: 34 }, () => [(r() * 2 - 1) * 2.08, GROUND_Y, (r() < 0.5 ? -1 : 1) * (0.28 + r() * 0.62)]);
    addGrassTufts(group, tufts, 3027);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. WHITE PICKET FENCE (17 exact dog-ear pointed pickets!)
  // =========================================================================
  function buildWhitePicketFence() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3031, grass: "#558237", strip: "#7b5e42", halfFrac: 0.14 }), roughness: 0.94 });
    group.add(createTerrainPad(2.35, 1.25, { mat: padMat, seed: 3032 }));

    const whiteMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#f7f3ea", { seed: 3033, boards: 6 }), roughness: 0.58 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.52 });

    // Molded square cap-ball end posts
    for (const sx of [-1.74, 1.74]) {
      group.add(box(0.21, 0.14, 0.21, creamMat, sx, GROUND_Y + 0.07, 0));
      group.add(box(0.155, 1.04, 0.155, whiteMat, sx, GROUND_Y + 0.54, 0));
      group.add(box(0.205, 0.055, 0.205, creamMat, sx, GROUND_Y + 1.07, 0));
      group.add(box(0.17, 0.045, 0.17, creamMat, sx, GROUND_Y + 1.12, 0));
      group.add(cyl(0.036, 0.055, 0.05, 14, creamMat, sx, GROUND_Y + 1.16, 0));
      group.add(mesh(new THREE.SphereGeometry(0.088, 20, 14), creamMat, sx, GROUND_Y + 1.255, 0));
    }
    // Dual horizontal rear stringer rails
    for (const ry of [0.34, 0.80]) {
      group.add(box(3.38, 0.078, 0.048, whiteMat, 0, GROUND_Y + ry, -0.025));
    }

    // 17 crisp beveled pointed dog-ear vertical pickets
    const picketShape = new THREE.Shape();
    const pw = 0.068, ph = 0.82, peak = 0.96, shoulder = 0.89;
    picketShape.moveTo(-pw, 0);
    picketShape.lineTo(pw, 0);
    picketShape.lineTo(pw, ph);
    picketShape.lineTo(pw * 0.72, shoulder);
    picketShape.lineTo(0, peak);
    picketShape.lineTo(-pw * 0.72, shoulder);
    picketShape.lineTo(-pw, ph);
    picketShape.closePath();
    const picketGeo = raw(() => new THREE.ExtrudeGeometry(picketShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2
    }));
    picketGeo.translate(0, 0, -0.012);
    const pCount = 17;
    const pInst = new THREE.InstancedMesh(picketGeo, whiteMat, pCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pCount; i++) {
      const px = -1.49 + (i / (pCount - 1)) * 2.98;
      dummy.position.set(px, GROUND_Y + 0.08, 0.022);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
    }
    pInst.instanceMatrix.needsUpdate = true;
    group.add(pInst);

    // Cheerful multi-tone cottage border pebbles along front & back of flowerbed strip
    const r = mulberry32(3034);
    const pebs = [];
    for (const sz of [-0.28, 0.28]) {
      for (let i = 0; i < 48; i++) {
        pebs.push({
          x: -1.90 + (i / 47) * 3.80 + (r() - 0.5) * 0.03,
          y: GROUND_Y + 0.032,
          z: sz + (r() - 0.5) * 0.05,
          sx: 0.052 + r() * 0.022,
          sy: 0.034 + r() * 0.018,
          sz: 0.046 + r() * 0.020
        });
      }
    }
    for (let i = 0; i < 36; i++) {
      pebs.push({
        x: (r() * 2 - 1) * 1.88,
        y: GROUND_Y + 0.018,
        z: (r() * 2 - 1) * 0.24,
        sx: 0.024 + r() * 0.022,
        sy: 0.014 + r() * 0.012,
        sz: 0.022 + r() * 0.020
      });
    }
    group.add(makeInstancedRocks(pebs, makeRockUnit(2, 3035, 0.04, 0.08), 0xc9c0b0, 3036, 0.84));
    // Cheerful tiny blooms & tufts
    const bCols = [0xf26b7a, 0xf8cf4c, 0x9b82e8, 0xffffff];
    const bGeo = raw(() => new THREE.SphereGeometry(0.032, 7, 5));
    const tufts = [];
    for (let i = 0; i < 36; i++) {
      const tx = (r() * 2 - 1) * 1.98;
      const tz = (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.52);
      tufts.push([tx, GROUND_Y, tz]);
      if (i % 3 === 0) group.add(mesh(bGeo, new THREE.MeshStandardMaterial({ color: bCols[i % 4], roughness: 0.55 }), tx, GROUND_Y + 0.16, tz));
    }
    addGrassTufts(group, tufts, 3037, [0.09, 0.18]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 5. WOODEN FARM GATE
  // =========================================================================
  function buildWoodenFarmGate() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3041, strip: "#9e907b", vertical: true, halfFrac: 0.34 }), roughness: 0.94 });
    group.add(createTerrainPad(2.48, 1.92, { mat: padMat, seed: 3042 }));

    const postMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#6d4c2e", { seed: 3043, boards: 6 }), roughness: 0.88 });
    const gateMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#9e7247", { seed: 3044, horizontal: true, boards: 5 }), roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.42, metalness: 0.86 });

    // Heavy twin hinge posts with pitched caps & short angled anchor fence wings
    const pxH = 1.48;
    const rocks = [];
    const r = mulberry32(3045);
    for (const sx of [-1, 1]) {
      const hx = sx * pxH;
      group.add(box(0.24, 1.38, 0.24, postMat, hx, GROUND_Y + 0.67, 0));
      const cap = cyl(0.03, 0.21, 0.14, 4, postMat, hx, GROUND_Y + 1.42, 0);
      cap.rotation.y = Math.PI * 0.25;
      group.add(cap);
      // Outer short wing stub
      const ox = sx * 2.08;
      group.add(box(0.15, 1.02, 0.15, postMat, ox, GROUND_Y + 0.49, 0));
      for (const ry of [0.36, 0.78]) group.add(box(0.62, 0.095, 0.048, gateMat, sx * 1.78, GROUND_Y + ry, 0));
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        rocks.push({ x: hx + Math.cos(a) * 0.21, y: GROUND_Y + 0.045, z: Math.sin(a) * 0.21, sx: 0.082, sy: 0.052, sz: 0.072 });
      }
      // Double cross-braced X-frame ranch gate leaf swung partially welcomingly ajar
      const leaf = new THREE.Group();
      leaf.position.set(sx * (pxH - 0.12), GROUND_Y + 0.16, 0);
      leaf.rotation.y = sx === -1 ? -0.44 : 0.56;
      const lw = 1.30, lh = 1.02, dir = -sx;
      // Top, middle, bottom rails + end & center vertical stiles
      for (const ry of [0.06, 0.51, lh - 0.06]) leaf.add(box(lw, 0.1, 0.06, gateMat, dir * lw * 0.5, ry, 0));
      for (const f of [0.04, 0.5, 0.96]) leaf.add(box(0.1, lh, 0.072, postMat, dir * lw * f, lh * 0.5, 0));
      // Twin diagonal X-braces inside each half-bay
      for (const [f0, f1] of [[0.06, 0.48], [0.52, 0.94]]) {
        leaf.add(strut(new THREE.Vector3(dir * lw * f0, 0.09, 0.018), new THREE.Vector3(dir * lw * f1, lh - 0.09, 0.018), 0.032, gateMat, 6));
        leaf.add(strut(new THREE.Vector3(dir * lw * f1, 0.09, -0.018), new THREE.Vector3(dir * lw * f0, lh - 0.09, -0.018), 0.032, gateMat, 6));
      }
      // Forged dark-iron strap hinges & vertical drop-latch pin
      for (const hy of [0.16, lh - 0.16]) {
        leaf.add(cyl(0.024, 0.024, 0.1, 10, ironMat, 0, hy, 0));
        leaf.add(box(0.46, 0.048, 0.088, ironMat, dir * 0.22, hy, 0));
      }
      if (sx === 1) {
        leaf.add(box(0.14, 0.04, 0.09, ironMat, dir * (lw + 0.04), 0.56, 0));
        leaf.add(cyl(0.018, 0.018, 0.52, 8, ironMat, dir * (lw - 0.04), 0.34, 0.052));
      }
      group.add(leaf);
    }
    // Scattered gravel pebbles across driveway entry pad
    for (let i = 0; i < 82; i++) {
      rocks.push({
        x: (r() * 2 - 1) * 1.48,
        y: GROUND_Y + 0.016,
        z: (r() * 2 - 1) * 1.56,
        sx: 0.028 + r() * 0.036,
        sy: 0.015 + r() * 0.018,
        sz: 0.026 + r() * 0.034
      });
    }
    group.add(makeInstancedRocks(rocks, makeRockUnit(2, 3046, 0.06, 0.11), 0x8f877b, 3047));
    const tufts = Array.from({ length: 34 }, () => [(r() < 0.5 ? -1 : 1) * (1.55 + r() * 0.68), GROUND_Y, (r() * 2 - 1) * 1.58]);
    addGrassTufts(group, tufts, 3048);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. STONE GATE
  // =========================================================================
  function buildStoneGate() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3051, strip: "#a29a8c", vertical: true, halfFrac: 0.34 }), roughness: 0.94 });
    group.add(createTerrainPad(2.48, 1.92, { mat: padMat, seed: 3052 }));

    const r = mulberry32(3053);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x67635a, roughness: 0.95 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.8 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.34, metalness: 0.88 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe6a6, emissive: 0xffaa33, emissiveIntensity: 2.2, roughness: 0.2 });

    const pxG = 1.46;
    const pRocks = [];
    // Grand flanked coursed 3D fieldstone twin gate pillars with stepped pyramid capstones & pier lanterns
    for (const sx of [-1, 1]) {
      const cx = sx * pxG;
      group.add(rawBox(0.56, 1.72, 0.56, coreMat, cx, GROUND_Y + 0.86, 0));
      for (let c = 0; c < 8; c++) {
        const y = GROUND_Y + 0.11 + c * 0.205;
        const hw = THREE.MathUtils.lerp(0.32, 0.27, c / 7);
        for (let f = 0; f < 4; f++) {
          const ang = f * Math.PI * 0.5;
          const nx = Math.cos(ang), nz = Math.sin(ang);
          const tx = -nz, tz = nx;
          for (let k = -1; k <= 1; k++) {
            const off = k * 0.20 + (c % 2 === 0 ? 0.04 : -0.04);
            pRocks.push({
              x: cx + nx * hw + tx * off,
              y: y + (r() - 0.5) * 0.016,
              z: nz * hw + tz * off,
              ry: ang + (r() - 0.5) * 0.2,
              sx: 0.115 + r() * 0.026,
              sy: 0.105 + r() * 0.02,
              sz: 0.135 + r() * 0.028
            });
          }
        }
      }
      // Stepped capstone pyramid
      group.add(box(0.84, 0.11, 0.84, capMat, cx, GROUND_Y + 1.77, 0));
      group.add(box(0.68, 0.09, 0.68, capMat, cx, GROUND_Y + 1.87, 0));
      const pyr = cyl(0.24, 0.44, 0.16, 4, capMat, cx, GROUND_Y + 1.99, 0);
      pyr.rotation.y = Math.PI * 0.25;
      group.add(pyr);
      // Warm glowing wrought-iron pier lantern
      addLantern(group, ironMat, glowMat, cx, GROUND_Y + 2.06, 0, 1.15, false);

      // Paired arched decorative wrought-iron gate leaf swung gently ajar
      const leaf = new THREE.Group();
      leaf.position.set(sx * (pxG - 0.34), GROUND_Y + 0.14, 0);
      leaf.rotation.y = sx === -1 ? -0.36 : 0.44;
      const lw = 1.08, dir = -sx;
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const f = i / 10;
        const h = 1.12 + Math.sin(f * Math.PI * 0.5) * 0.44;
        pts.push(new THREE.Vector3(dir * f * lw, h, 0));
      }
      leaf.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.022, 8, false), ironMat));
      for (const ry of [0.12, 0.28, 1.06]) {
        leaf.add(rawBox(lw, 0.032, 0.032, ironMat, dir * lw * 0.5, ry, 0));
      }
      for (let i = 0; i <= 8; i++) {
        const f = i / 8;
        const h = 1.12 + Math.sin(f * Math.PI * 0.5) * 0.44;
        leaf.add(mesh(raw(() => new THREE.CylinderGeometry(0.013, 0.013, h - 0.12, 6)), ironMat, dir * f * lw, (h + 0.12) * 0.5, 0));
        if (i > 0 && i < 8) {
          const sp = mesh(raw(() => new THREE.ConeGeometry(0.028, 0.1, 4)), ironMat, dir * f * lw, h + 0.055, 0);
          leaf.add(sp);
          const rg = mesh(raw(() => new THREE.TorusGeometry(0.052, 0.009, 6, 14)), ironMat, dir * (f - 0.062) * lw, 0.2, 0);
          leaf.add(rg);
        }
      }
      leaf.add(mesh(raw(() => new THREE.TorusGeometry(0.11, 0.012, 6, 16)), ironMat, dir * lw * 0.72, 0.72, 0));
      group.add(leaf);
    }
    group.add(makeInstancedRocks(pRocks, makeRockUnit(2, 3054, 0.07, 0.13), 0x8e8980, 3055));

    // Stepping threshold slabs & border tufts
    for (let i = -2; i <= 2; i++) {
      group.add(bevelBox(0.46, 0.05, 0.62, capMat, i * 0.5, GROUND_Y + 0.015, 0, 0.015, 1));
    }
    const tufts = Array.from({ length: 34 }, () => [(r() < 0.5 ? -1 : 1) * (1.72 + r() * 0.54), GROUND_Y, (r() * 2 - 1) * 1.56]);
    addGrassTufts(group, tufts, 3056);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 7. FARM ENTRANCE GATE ("GREENACRE FARM")
  // =========================================================================
  function buildFarmEntranceGate() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3061, strip: "#a08e73", vertical: true, halfFrac: 0.36 }), roughness: 0.94 });
    group.add(createTerrainPad(2.68, 1.95, { mat: padMat, seed: 3062 }));

    const logMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#724d2c", { seed: 3063, boards: 12 }), roughness: 0.87 });
    const trimMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#52361e", { seed: 3064, boards: 6 }), roughness: 0.89 });
    const railMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#946940", { seed: 3065, horizontal: true, boards: 4 }), roughness: 0.86 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#583f31", { seed: 3066, repX: 4, repY: 1 }), roughness: 0.83 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xb6b0a4, roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.42, metalness: 0.85 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe5a0, emissive: 0xffab33, emissiveIntensity: 2.2, roughness: 0.2 });

    const pxP = 1.66, archY = GROUND_Y + 3.05;
    const rocks = [];
    const r = mulberry32(3067);
    // Twin monumental fieldstone plinths rising into towering peeled-log archway pillars + low side wings
    for (const sx of [-1, 1]) {
      const cx = sx * pxP;
      group.add(rawBox(0.58, 0.92, 0.58, new THREE.MeshStandardMaterial({ color: 0x625d54, roughness: 0.95 }), cx, GROUND_Y + 0.44, 0));
      for (let c = 0; c < 4; c++) {
        const y = GROUND_Y + 0.12 + c * 0.21;
        for (let f = 0; f < 4; f++) {
          const a = f * Math.PI * 0.5;
          const nx = Math.cos(a), nz = Math.sin(a), tx = -nz, tz = nx;
          for (const k of [-0.18, 0, 0.18]) {
            rocks.push({ x: cx + nx * 0.31 + tx * k, y, z: nz * 0.31 + tz * k, ry: a, sx: 0.12, sy: 0.108, sz: 0.13 });
          }
        }
      }
      group.add(box(0.84, 0.11, 0.84, capMat, cx, GROUND_Y + 0.94, 0));
      // Main heavy vertical log + iron collar straps + diagonal corner knee braces
      group.add(cyl(0.165, 0.195, 2.28, 16, logMat, cx, GROUND_Y + 2.08, 0));
      for (const sy of [1.18, 2.86]) {
        const band = mesh(raw(() => new THREE.TorusGeometry(0.185, 0.018, 6, 18)), ironMat, cx, GROUND_Y + sy, 0);
        band.rotation.x = Math.PI * 0.5;
        group.add(band);
      }
      group.add(strut(new THREE.Vector3(cx, archY - 0.72, 0), new THREE.Vector3(cx - sx * 0.72, archY + 0.04, 0), 0.068, trimMat, 8));
      // Open low twin-rail side wing fences
      const ox = sx * 2.38;
      group.add(cyl(0.078, 0.088, 0.96, 12, logMat, ox, GROUND_Y + 0.46, 0));
      for (const ry of [0.38, 0.76]) group.add(box(0.76, 0.09, 0.055, railMat, sx * 2.02, GROUND_Y + ry, 0));
      // Hanging glowing corner lantern beneath beam overhang
      const lPivot = new THREE.Group();
      lPivot.position.set(cx + sx * 0.42, archY + 0.08, 0);
      addLantern(lPivot, ironMat, glowMat, 0, 0, 0, 1.0, true);
      group.add(lPivot);
      idleParts.push({ mesh: lPivot, axis: "z", base: 0, amp: 0.055, freq: 1.55, phase: sx > 0 ? 0.8 : 0 });
    }
    group.add(makeInstancedRocks(rocks, makeRockUnit(2, 3068, 0.07, 0.12), 0x8d867b, 3069));

    // Curved sculpted timber overhead truss sign beam
    const camPts = [];
    for (let i = 0; i <= 14; i++) {
      const f = i / 14;
      const x = THREE.MathUtils.lerp(-2.22, 2.22, f);
      const arch = Math.cos((x / 2.22) * Math.PI * 0.5) * 0.28;
      camPts.push(new THREE.Vector3(x, archY + arch, 0));
    }
    group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(camPts), 24, 0.115, 10, false), logMat));
    // Upper chord tie beam, king post & angled truss struts
    group.add(box(4.56, 0.14, 0.22, trimMat, 0, archY + 0.54, 0));
    group.add(box(0.14, 0.42, 0.14, trimMat, 0, archY + 0.38, 0));
    for (const sx of [-1, 1]) {
      group.add(strut(new THREE.Vector3(sx * 0.06, archY + 0.28, 0), new THREE.Vector3(sx * 0.88, archY + 0.54, 0), 0.048, trimMat, 6));
      group.add(strut(new THREE.Vector3(sx * 0.88, archY + 0.22, 0), new THREE.Vector3(sx * 1.62, archY + 0.54, 0), 0.048, trimMat, 6));
    }

    // Mini shingled cap roof crowning the truss beam
    const rLen = 4.78, rW = 0.88, rH = 0.46;
    const capRoof = new THREE.Group();
    capRoof.position.set(0, archY + 0.54, 0);
    capRoof.rotation.y = Math.PI * 0.5;
    const rShape = new THREE.Shape();
    rShape.moveTo(-rW * 0.5, 0);
    rShape.lineTo(0, rH);
    rShape.lineTo(rW * 0.5, 0);
    rShape.lineTo(rW * 0.5 - 0.06, -0.05);
    rShape.lineTo(0, rH - 0.07);
    rShape.lineTo(-rW * 0.5 + 0.06, -0.05);
    rShape.closePath();
    const rGeo = raw(() => new THREE.ExtrudeGeometry(rShape, { depth: rLen, bevelEnabled: false }));
    rGeo.translate(0, 0, -rLen * 0.5);
    capRoof.add(mesh(rGeo, roofMat));
    addShingledSlope(capRoof, -rW * 0.5, 0, 0, rH, rLen, roofMat, 3070, trimMat, true);
    addShingledSlope(capRoof, rW * 0.5, 0, 0, rH, rLen, roofMat, 3071, trimMat, true);
    addRidgeCapTiles(capRoof, rH + 0.01, rLen + 0.04, trimMat, 0.095);
    group.add(capRoof);

    // Suspended painted carved wooden "GREENACRE FARM" signboard hanging on iron chains
    const signTex = makeCanvasTex(512, 160, (ctx, w, h) => {
      ctx.fillStyle = "#5c391f";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,220,170,0.06)" : "rgba(0,0,0,0.09)";
        ctx.fillRect(0, i * 2.7, w, 2);
      }
      ctx.strokeStyle = "#e7cb8b";
      ctx.lineWidth = 7;
      ctx.beginPath();
      safeRoundRect(ctx, 12, 12, w - 24, h - 24, 16);
      ctx.stroke();
      ctx.fillStyle = "#fbf2d8";
      ctx.font = "bold 46px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("GREENACRE FARM", w * 0.5, h * 0.53);
    });
    const signFace = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.65 });
    const signMats = [trimMat, trimMat, trimMat, trimMat, signFace, signFace];
    const board = mesh(raw(() => new THREE.BoxGeometry(2.34, 0.62, 0.085)), signMats, 0, archY - 0.34, 0);
    group.add(board);
    for (const cx of [-0.94, 0.94]) {
      for (let l = 0; l < 5; l++) {
        const lk = mesh(raw(() => new THREE.TorusGeometry(0.024, 0.007, 5, 10)), ironMat, cx, archY + 0.21 - l * 0.056, 0);
        lk.rotation.y = (l % 2) * Math.PI * 0.5;
        group.add(lk);
      }
    }

    const tufts = Array.from({ length: 34 }, () => [(r() < 0.5 ? -1 : 1) * (1.76 + r() * 0.68), GROUND_Y, (r() * 2 - 1) * 1.55]);
    addGrassTufts(group, tufts, 3072);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 8. WOODEN BRIDGE (18 exact individual beveled kerfed deck planks!)
  // =========================================================================
  function buildWoodenBridge() {
    const group = new THREE.Group();
    const windClusters = [];
    const grassMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#4e7833", { seed: 3081, repX: 3, repY: 2 }), roughness: 0.94 });
    // Sculpted pad carved down center along Z for shallow pebble-lined teal brook
    const pad = makePadWithTrough(2.65, 2.02, GROUND_Y, (x) => {
      const t = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.32, 1.24);
      return -t * 0.32;
    }, grassMat, 56, 44, 3082);
    group.add(pad);

    const beamMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#68482c", { seed: 3083, boards: 5 }), roughness: 0.87 });
    const plankMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#9e7348", { seed: 3084, boards: 4 }), roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x31363c, roughness: 0.46, metalness: 0.82 });
    const waterMat = makeWaterMat("#248396", 3085, { map: makeFlowWaterTex("#248396", 3086), opacity: 0.84 });
    waterMat.map.rotation = Math.PI * 0.5;

    // Glossy shallow teal brook surface
    group.add(rawBox(2.08, 0.03, 3.84, waterMat, 0, GROUND_Y - 0.07, 0));

    // Wet riverbed pebbles & mossy stone abutments anchoring both bridge ends
    const r = mulberry32(3087);
    const rocks = [];
    for (let i = 0; i < 82; i++) {
      const x = (r() * 2 - 1) * 1.12;
      const depth = -(1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.32, 1.24)) * 0.32;
      rocks.push({
        x, y: GROUND_Y + depth + 0.025, z: (r() * 2 - 1) * 1.72,
        sx: 0.048 + r() * 0.056, sy: 0.026 + r() * 0.024, sz: 0.044 + r() * 0.052
      });
    }
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 16; i++) {
        rocks.push({
          x: sx * (1.72 + (r() - 0.5) * 0.24),
          y: GROUND_Y + (i % 2) * 0.11 + 0.04,
          z: -0.68 + (i / 15) * 1.36,
          sx: 0.14 + r() * 0.05, sy: 0.095 + r() * 0.03, sz: 0.13 + r() * 0.05
        });
      }
    }
    group.add(makeInstancedRocks(rocks, makeRockUnit(2, 3088, 0.05, 0.1), 0x7d8078, 3089, 0.72));

    const span = 3.44, rise = 0.62, deckW = 1.28;
    const archY = (x) => GROUND_Y + 0.08 + rise * Math.max(0, 1 - (x / (span * 0.5)) ** 2);
    const archSlope = (x) => -2 * rise * x / ((span * 0.5) ** 2);

    // Paired curved laminated side stringer beams + central sleeper
    for (const sz of [-0.52, 0, 0.52]) {
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const x = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, i / 16);
        pts.push(new THREE.Vector3(x, archY(x) - 0.055, sz));
      }
      group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, sz === 0 ? 0.055 : 0.072, 8, false), beamMat));
    }

    // 18 individual beveled kerfed deck planks with iron carriage bolt accents
    const plankCount = 18;
    const pStep = span / plankCount;
    const pGeo = HP && HP.createBeveledBox
      ? raw(() => HP.createBeveledBox(pStep * 0.86, 0.058, deckW, 0.012, 1))
      : raw(() => new THREE.BoxGeometry(pStep * 0.86, 0.058, deckW));
    const pInst = new THREE.InstancedMesh(pGeo, plankMat, plankCount);
    const boltGeo = raw(() => new THREE.CylinderGeometry(0.011, 0.011, 0.016, 6));
    const bInst = new THREE.InstancedMesh(boltGeo, ironMat, plankCount * 4);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let bi = 0;
    for (let i = 0; i < plankCount; i++) {
      const x = -span * 0.5 + (i + 0.5) * pStep;
      const y = archY(x) + 0.025;
      const ang = Math.atan(archSlope(x));
      dummy.position.set(x, y, 0);
      dummy.rotation.set(0, 0, ang);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
      const sh = 0.84 + r() * 0.26;
      col.setRGB(sh, sh * 0.96, sh * 0.91);
      pInst.setColorAt(i, col);
      for (const bz of [-0.54, -0.46, 0.46, 0.54]) {
        dummy.position.set(x, y + 0.032, bz);
        dummy.updateMatrix();
        bInst.setMatrixAt(bi++, dummy.matrix);
      }
    }
    pInst.instanceMatrix.needsUpdate = bInst.instanceMatrix.needsUpdate = true;
    if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
    group.add(pInst, bInst);

    // Turned upright timber balusters + curved handrails & mid guard rails
    for (const sz of [-deckW * 0.47, deckW * 0.47]) {
      const topPts = [], midPts = [];
      for (let i = 0; i < 7; i++) {
        const f = i / 6;
        const x = THREE.MathUtils.lerp(-span * 0.48, span * 0.48, f);
        const yb = archY(x);
        const h = (i === 0 || i === 6) ? 0.78 : 0.72;
        group.add(cyl(0.036, 0.044, h, 10, beamMat, x, yb + h * 0.5, sz));
        if (i === 0 || i === 3 || i === 6) {
          group.add(mesh(raw(() => new THREE.SphereGeometry(0.052, 10, 8)), beamMat, x, yb + h + 0.03, sz));
        }
        topPts.push(new THREE.Vector3(x, yb + 0.71, sz));
        midPts.push(new THREE.Vector3(x, yb + 0.39, sz));
      }
      group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 26, 0.04, 8, false), beamMat));
      group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 24, 0.024, 6, false), plankMat));
    }

    addReedGroup(group, windClusters, -0.96, GROUND_Y - 0.14, 1.38, 7, 3090);
    addReedGroup(group, windClusters, 0.98, GROUND_Y - 0.14, -1.32, 7, 3091);
    const tufts = Array.from({ length: 30 }, () => [(r() < 0.5 ? -1 : 1) * (1.45 + r() * 0.92), GROUND_Y, (r() * 2 - 1) * 1.65]);
    addGrassTufts(group, tufts, 3092);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 9. STONE BRIDGE
  // =========================================================================
  function buildStoneBridge() {
    const group = new THREE.Group();
    const windClusters = [];
    const grassMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#4a7432", { seed: 3101, repX: 3, repY: 2 }), roughness: 0.94 });
    const pad = makePadWithTrough(2.72, 2.04, GROUND_Y, (x) => {
      const t = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.36, 1.28);
      return -t * 0.34;
    }, grassMat, 56, 44, 3102);
    group.add(pad);

    const stoneWall = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#8a857c", { seed: 3103, repX: 3, repY: 2 }), roughness: 0.92 });
    const cutStone = new THREE.MeshStandardMaterial({ color: 0xa6a095, roughness: 0.84 });
    const keyStoneMat = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.8 });
    const waterMat = makeWaterMat("#207b90", 3104, { map: makeFlowWaterTex("#207b90", 3105), opacity: 0.85 });
    waterMat.map.rotation = Math.PI * 0.5;
    group.add(rawBox(2.22, 0.03, 3.86, waterMat, 0, GROUND_Y - 0.07, 0));

    const span = 3.92, bw = 1.56, archR = 1.06, rise = 0.78;
    const deckY = (x) => GROUND_Y + 0.14 + rise * Math.max(0, 1 - (x / (span * 0.5)) ** 2);

    // Solid extruded single-arch stone barrel vault body
    const vShape = new THREE.Shape();
    vShape.moveTo(-span * 0.5, GROUND_Y - 0.24);
    vShape.lineTo(-archR, GROUND_Y - 0.24);
    vShape.absarc(0, GROUND_Y - 0.24, archR, Math.PI, 0, true);
    vShape.lineTo(span * 0.5, GROUND_Y - 0.24);
    for (let i = 16; i >= 0; i--) {
      const x = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, i / 16);
      vShape.lineTo(x, deckY(x));
    }
    vShape.closePath();
    const vGeo = raw(() => new THREE.ExtrudeGeometry(vShape, { depth: bw, bevelEnabled: false }));
    vGeo.translate(0, 0, -bw * 0.5);
    group.add(mesh(vGeo, stoneWall));

    // Fanning beveled radial voussoir arch ring stones & projecting central keystone on both faces
    const vCount = 13;
    for (const sz of [-1, 1]) {
      for (let i = 0; i < vCount; i++) {
        const isKey = i === Math.floor(vCount / 2);
        const a = Math.PI * (0.08 + (i / (vCount - 1)) * 0.84);
        const rMid = archR + (isKey ? 0.14 : 0.115);
        const vs = bevelBox(
          isKey ? 0.21 : 0.175,
          isKey ? 0.30 : 0.23,
          isKey ? 0.21 : 0.14,
          isKey ? keyStoneMat : cutStone,
          Math.cos(a) * rMid,
          GROUND_Y - 0.24 + Math.sin(a) * rMid,
          sz * (bw * 0.5 + (isKey ? 0.035 : 0.01)),
          0.018, 1
        );
        vs.rotation.z = a - Math.PI * 0.5;
        group.add(vs);
      }
      // Solid low parapet wall cores along both sides
      const pShape = new THREE.Shape();
      for (let i = 0; i <= 14; i++) {
        const x = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, i / 14);
        const y = deckY(x) - 0.04;
        if (i === 0) pShape.moveTo(x, y); else pShape.lineTo(x, y);
      }
      for (let i = 14; i >= 0; i--) {
        const x = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, i / 14);
        pShape.lineTo(x, deckY(x) + 0.50);
      }
      pShape.closePath();
      const pGeo = raw(() => new THREE.ExtrudeGeometry(pShape, { depth: 0.22, bevelEnabled: false }));
      pGeo.translate(0, 0, -0.11);
      group.add(mesh(pGeo, stoneWall, 0, 0, sz * (bw * 0.5 - 0.11)));

      // Flat beveled stone coping slabs marching smoothly across parapet crest
      const cCount = 11;
      for (let i = 0; i < cCount; i++) {
        const x = THREE.MathUtils.lerp(-span * 0.46, span * 0.46, i / (cCount - 1));
        const slope = Math.atan(-2 * rise * x / ((span * 0.5) ** 2));
        const cp = bevelBox(span / cCount * 0.94, 0.095, 0.30, cutStone, x, deckY(x) + 0.535, sz * (bw * 0.5 - 0.11), 0.018, 1);
        cp.rotation.z = slope;
        group.add(cp);
      }
    }

    // Coursed 3D fieldstone dressing on spandrel parapets + mossy bank boulders
    const r = mulberry32(3106);
    const fRocks = [];
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 18; i++) {
        const x = THREE.MathUtils.lerp(-span * 0.47, span * 0.47, i / 17);
        for (let row = 0; row < 2; row++) {
          fRocks.push({
            x: x + (row % 2) * 0.08,
            y: deckY(x) + 0.12 + row * 0.22,
            z: sz * (bw * 0.5 + 0.01),
            sx: 0.12, sy: 0.082, sz: 0.055
          });
        }
      }
      // End buttress boulders
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 5; k++) {
          fRocks.push({
            x: sx * (1.28 + r() * 0.55),
            y: GROUND_Y + 0.04,
            z: sz * (0.96 + r() * 0.42),
            sx: 0.14 + r() * 0.08, sy: 0.09 + r() * 0.05, sz: 0.13 + r() * 0.07
          });
        }
      }
    }
    group.add(makeInstancedRocks(fRocks, makeRockUnit(2, 3107, 0.07, 0.12), 0x8f8a80, 3108));

    // Cobblestoned arched roadway deck hugging the arch profile between parapets
    const cobGeo = HP && HP.createBeveledBox
      ? raw(() => HP.createBeveledBox(0.15, 0.055, 0.115, 0.022, 1))
      : raw(() => new THREE.BoxGeometry(0.15, 0.055, 0.115));
    const cobMat = new THREE.MeshStandardMaterial({ color: 0x888b8f, roughness: 0.82 });
    const rowsX = 21, colsZ = 8;
    const cobInst = new THREE.InstancedMesh(cobGeo, cobMat, rowsX * colsZ);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let ci = 0;
    for (let ix = 0; ix < rowsX; ix++) {
      const x = THREE.MathUtils.lerp(-span * 0.47, span * 0.47, ix / (rowsX - 1));
      const y = deckY(x) + 0.012;
      const slope = Math.atan(-2 * rise * x / ((span * 0.5) ** 2));
      for (let iz = 0; iz < colsZ; iz++) {
        const z = -0.49 + (iz + (ix % 2) * 0.35) * 0.135;
        dummy.position.set(x, y + (r() - 0.5) * 0.006, THREE.MathUtils.clamp(z, -0.52, 0.52));
        dummy.rotation.set(0, (r() - 0.5) * 0.12, slope);
        dummy.updateMatrix();
        cobInst.setMatrixAt(ci, dummy.matrix);
        const sh = 0.72 + r() * 0.32;
        col.setRGB(sh * 0.98, sh * 0.98, sh);
        cobInst.setColorAt(ci, col);
        ci++;
      }
    }
    cobInst.instanceMatrix.needsUpdate = true;
    if (cobInst.instanceColor) cobInst.instanceColor.needsUpdate = true;
    group.add(cobInst);

    addReedGroup(group, windClusters, -1.04, GROUND_Y - 0.14, 1.48, 7, 3109);
    addReedGroup(group, windClusters, 1.06, GROUND_Y - 0.14, -1.42, 7, 3110);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. DIRT PATH
  // =========================================================================
  function buildDirtPath() {
    const group = new THREE.Group();
    const rx = 2.15, rz = 2.55;
    const centerX = (z) => Math.sin(z * 0.85) * 0.44;
    const r = mulberry32(3121);

    // Custom painted winding ochre-earth trail canvas map synced to geometry curve
    const tex = makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#4d7832";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3600; i++) {
        ctx.fillStyle = r() < 0.48 ? "rgba(132,178,72,0.23)" : "rgba(28,55,18,0.19)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2 + r() * 5, 1.2 + r() * 2.8, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineCap = "round";
      const drawTrail = (lw, stroke) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let py = -16; py <= h + 16; py += 8) {
          const z = (py / h - 0.5) * (rz * 2);
          const px = (centerX(z) / (rx * 2) + 0.5) * w;
          if (py === -16) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      drawTrail(194, "rgba(122,98,62,0.42)");
      drawTrail(158, "#a68556");
      drawTrail(118, "#b79563");
      // Darker compacted wheel ruts
      for (const off of [-34, 34]) {
        ctx.strokeStyle = "rgba(104,76,44,0.46)";
        ctx.lineWidth = 26;
        ctx.beginPath();
        for (let py = -16; py <= h + 16; py += 8) {
          const z = (py / h - 0.5) * (rz * 2);
          const px = (centerX(z) / (rx * 2) + 0.5) * w + off;
          if (py === -16) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      // Subtle grassy center strip tufts painted in middle of ruts
      drawTrail(22, "rgba(108,128,60,0.34)");
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(62,44,24,0.16)" : "rgba(232,206,162,0.16)";
        ctx.fillRect(r() * w, r() * h, 2.2, 2.2);
      }
    });
    const padMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    const pad = makePadWithTrough(rx, rz, GROUND_Y, (x, z) => {
      const dx = x - centerX(z);
      const ad = Math.abs(dx);
      const bed = -(1 - THREE.MathUtils.smoothstep(ad, 0.42, 0.78)) * 0.055;
      const rutL = -Math.exp(-Math.pow((dx + 0.28) / 0.13, 2)) * 0.036;
      const rutR = -Math.exp(-Math.pow((dx - 0.28) / 0.13, 2)) * 0.036;
      const shoulder = Math.exp(-Math.pow((ad - 0.74) / 0.14, 2)) * 0.03;
      return bed + rutL + rutR + shoulder;
    }, padMat, 72, 76, 3122);
    group.add(pad);

    // Richly scattered edge gravel pebbles & mossy border fieldstones
    const rocks = [];
    for (let i = 0; i < 165; i++) {
      const z = (r() * 2 - 1) * (rz - 0.34);
      const side = r() < 0.5 ? -1 : 1;
      const band = r() < 0.72 ? (0.52 + r() * 0.38) : (r() * 0.52);
      const isBoulder = r() < 0.11 && band > 0.62;
      rocks.push({
        x: centerX(z) + side * band,
        y: GROUND_Y + (isBoulder ? 0.05 : band > 0.55 ? 0.012 : -0.042),
        z,
        sx: isBoulder ? 0.11 + r() * 0.08 : 0.025 + r() * 0.034,
        sy: isBoulder ? 0.068 + r() * 0.04 : 0.014 + r() * 0.016,
        sz: isBoulder ? 0.10 + r() * 0.07 : 0.024 + r() * 0.032
      });
    }
    group.add(makeInstancedRocks(rocks, makeRockUnit(2, 3123, 0.05, 0.1), 0x998e7c, 3124));

    // Mossy turf tufts edging both shoulders + faint sparse median wisps
    const tufts = [];
    for (let i = 0; i < 82; i++) {
      const z = (r() * 2 - 1) * (rz - 0.34);
      const side = r() < 0.5 ? -1 : 1;
      const x = i < 10 ? centerX(z) + (r() - 0.5) * 0.12 : centerX(z) + side * (0.76 + r() * 0.92);
      if (Math.abs(x) < rx - 0.25) tufts.push([x, i < 10 ? GROUND_Y - 0.04 : GROUND_Y + 0.01, z]);
    }
    addGrassTufts(group, tufts, 3125, [0.09, 0.22]);

    // Low rustic wooden corner guide bollard for scenic farm scale
    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#7e5b3a", { seed: 3126 }), roughness: 0.89 });
    group.add(cyl(0.065, 0.078, 0.52, 12, woodMat, centerX(-1.05) + 0.92, GROUND_Y + 0.25, -1.05));
    group.add(cyl(0.062, 0.072, 0.44, 12, woodMat, centerX(1.1) - 0.94, GROUND_Y + 0.21, 1.1));

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. STONE PATH (16 exact organic polygonal thick beveled flagstones!)
  // =========================================================================
  function buildStonePath() {
    const group = new THREE.Group();
    const rx = 2.15, rz = 2.55;
    const padMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#477531", { seed: 3131, repX: 3, repY: 3 }), roughness: 0.94 });
    group.add(createTerrainPad(rx, rz, { mat: padMat, segsX: 58, segsZ: 62, seed: 3132 }));

    const r = mulberry32(3133);
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3b5827, roughness: 0.96 });
    const palette = [0x9f998c, 0x7f878d, 0xb2a189, 0x8a9186, 0x998f82, 0x7c8086];

    // 16 organic polygonal thick beveled multi-tone slate/sandstone stepping slabs
    const slabCount = 16;
    const edgeRocks = [];
    for (let i = 0; i < slabCount; i++) {
      const f = (i + 0.5) / slabCount;
      const z = THREE.MathUtils.lerp(-rz + 0.48, rz - 0.48, f);
      const curveX = Math.sin(z * 0.9) * 0.46;
      const staggerX = (i % 2 === 0 ? -1 : 1) * (0.20 + r() * 0.14);
      const cx = curveX + staggerX;
      const sides = 6 + (i % 3);
      const radX = 0.30 + r() * 0.14;
      const radZ = 0.22 + r() * 0.10;

      const s = new THREE.Shape();
      for (let v = 0; v < sides; v++) {
        const a = (v / sides) * Math.PI * 2 + (r() - 0.5) * 0.24;
        const jitter = 0.78 + r() * 0.32;
        const px = Math.cos(a) * radX * jitter;
        const py = Math.sin(a) * radZ * jitter;
        if (v === 0) s.moveTo(px, py); else s.lineTo(px, py);
      }
      s.closePath();

      // Mossy recessed seam bed peeking gently around flagstone skirt
      const bedGeo = raw(() => new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.045, bevelSegments: 1 }));
      bedGeo.rotateX(-Math.PI * 0.5);
      group.add(mesh(bedGeo, mossMat, cx, GROUND_Y - 0.005, z));

      const slabGeo = raw(() => new THREE.ExtrudeGeometry(s, { depth: 0.056, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 2 }));
      slabGeo.rotateX(-Math.PI * 0.5);
      const mat = new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.8 + r() * 0.12 });
      const slab = mesh(slabGeo, mat, cx, GROUND_Y + 0.006, z);
      slab.rotation.y = (r() - 0.5) * 0.6;
      group.add(slab);

      for (let p = 0; p < 12; p++) {
        const a = r() * Math.PI * 2;
        edgeRocks.push({
          x: cx + Math.cos(a) * (radX + 0.08 + r() * 0.12),
          y: GROUND_Y + 0.015,
          z: z + Math.sin(a) * (radZ + 0.08 + r() * 0.12),
          sx: 0.026 + r() * 0.028, sy: 0.016 + r() * 0.014, sz: 0.024 + r() * 0.026
        });
      }
    }
    group.add(makeInstancedRocks(edgeRocks, makeRockUnit(2, 3134, 0.04, 0.08), 0x8b8a82, 3135));

    const tufts = [];
    for (let i = 0; i < 68; i++) {
      const z = (r() * 2 - 1) * (rz - 0.34);
      const side = r() < 0.5 ? -1 : 1;
      const x = Math.sin(z * 0.9) * 0.46 + side * (0.68 + r() * 0.92);
      if (Math.abs(x) < rx - 0.24) tufts.push([x, GROUND_Y, z]);
    }
    addGrassTufts(group, tufts, 3136, [0.1, 0.22]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. COBBLESTONE ROAD (hundreds of instanced 3D beveled convex pavers!)
  // =========================================================================
  function buildCobblestoneRoad() {
    const group = new THREE.Group();
    const rx = 2.38, rz = 2.52;
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3141, strip: "#64635e", vertical: true, halfFrac: 0.56 }), roughness: 0.94 });
    group.add(createTerrainPad(rx, rz, { mat: padMat, seed: 3142 }));

    const roadW = 2.68, roadL = 4.42, crown = 0.095;
    const crownY = (x) => GROUND_Y + 0.02 + crown * Math.max(0, 1 - (x / (roadW * 0.5)) ** 2);
    const crownSlope = (x) => -2 * crown * x / ((roadW * 0.5) ** 2);

    // Dark recessed mortar roadbed underneath cobblestones
    const bedShape = new THREE.Shape();
    bedShape.moveTo(-roadW * 0.5, GROUND_Y - 0.02);
    for (let i = 0; i <= 16; i++) {
      const x = THREE.MathUtils.lerp(-roadW * 0.5, roadW * 0.5, i / 16);
      bedShape.lineTo(x, crownY(x));
    }
    bedShape.lineTo(roadW * 0.5, GROUND_Y - 0.02);
    bedShape.closePath();
    const bedGeo = raw(() => new THREE.ExtrudeGeometry(bedShape, { depth: roadL, steps: 18, bevelEnabled: false }));
    bedGeo.translate(0, 0, -roadL * 0.5);
    group.add(mesh(bedGeo, new THREE.MeshStandardMaterial({ color: 0x4f4e49, roughness: 0.95 })));

    // Hundreds of instanced 3D beveled convex granite/basalt cobblestone pavers in running-bond rows
    const rowsZ = 28, colsX = 16; // 448 individual 3D beveled pavers!
    const stepZ = roadL / rowsZ;
    const stepX = (roadW - 0.14) / colsX;
    const cobGeo = HP && HP.createBeveledBox
      ? raw(() => HP.createBeveledBox(stepX * 0.86, 0.068, stepZ * 0.84, 0.024, 1))
      : raw(() => new THREE.BoxGeometry(stepX * 0.86, 0.068, stepZ * 0.84));
    const cobMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.72, metalness: 0.06 });
    const inst = new THREE.InstancedMesh(cobGeo, cobMat, rowsZ * colsX);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const r = mulberry32(3143);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let idx = 0;
    for (let rzI = 0; rzI < rowsZ; rzI++) {
      const z = -roadL * 0.5 + (rzI + 0.5) * stepZ;
      const stag = (rzI % 2) * (stepX * 0.46);
      for (let cxI = 0; cxI < colsX; cxI++) {
        let x = -(roadW - 0.14) * 0.5 + (cxI + 0.5) * stepX + stag - stepX * 0.23;
        let sx = 1.0;
        const limit = (roadW - 0.14) * 0.5;
        if (x + stepX * 0.44 > limit) {
          const over = x + stepX * 0.44 - limit;
          sx = Math.max(0.35, 1 - over / stepX);
          x -= over * 0.5;
        } else if (x - stepX * 0.44 < -limit) {
          const over = -limit - (x - stepX * 0.44);
          sx = Math.max(0.35, 1 - over / stepX);
          x += over * 0.5;
        }
        dummy.position.set(x, crownY(x) + 0.028 + (r() - 0.5) * 0.008, z);
        dummy.rotation.set((r() - 0.5) * 0.06, (r() - 0.5) * 0.08, Math.atan(crownSlope(x)) + (r() - 0.5) * 0.05);
        dummy.scale.set(sx, 0.85 + r() * 0.3, 0.92 + r() * 0.14);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        const tone = r();
        if (tone < 0.35) { const v = 0.52 + r() * 0.16; col.setRGB(v * 0.94, v * 0.97, v * 1.05); } // blue-basalt
        else if (tone < 0.72) { const v = 0.68 + r() * 0.2; col.setRGB(v, v * 0.98, v * 0.94); } // warm granite
        else { const v = 0.44 + r() * 0.16; col.setRGB(v, v, v * 0.98); } // dark charcoal paver
        inst.setColorAt(idx, col);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);

    // Thick cut granite curbstone blocks flanking both sides
    const curbCount = 10;
    const curbLen = roadL / curbCount;
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xaca89f, roughness: 0.8 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < curbCount; i++) {
        const cz = -roadL * 0.5 + (i + 0.5) * curbLen;
        group.add(bevelBox(0.22, 0.17, curbLen * 0.94, curbMat, side * (roadW * 0.5 + 0.09), GROUND_Y + 0.065, cz, 0.022, 1));
      }
    }

    const tufts = Array.from({ length: 48 }, () => [(r() < 0.5 ? -1 : 1) * (roadW * 0.5 + 0.30 + r() * 0.48), GROUND_Y, (r() * 2 - 1) * (rz - 0.35)]);
    addGrassTufts(group, tufts, 3144, [0.1, 0.22]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. WOODEN ROAD SIGN (BARN / ORCHARD / MARKET / POND)
  // =========================================================================
  function buildWoodenRoadSign() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeCanvasTex(256, 256, (ctx, w, h) => {
        const r = mulberry32(3151);
        ctx.fillStyle = "#4f7833";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1200; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(128,174,70,0.22)" : "rgba(30,54,18,0.18)";
          ctx.fillRect(r() * w, r() * h, 3, 2);
        }
        const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 86);
        g.addColorStop(0, "#978264");
        g.addColorStop(1, "rgba(151,130,100,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(128, 128, 86, 0, Math.PI * 2);
        ctx.fill();
      }),
      roughness: 0.94
    });
    group.add(createTerrainPad(1.52, 1.52, { mat: padMat, seed: 3152 }));

    const postMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#755132", { seed: 3153, boards: 8 }), roughness: 0.87 });
    const edgeWood = new THREE.MeshStandardMaterial({ color: 0x624226, roughness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x31363c, roughness: 0.42, metalness: 0.84 });

    // Weathered turned cedar milepost with chamfered finial crown
    const postH = 2.68;
    group.add(cyl(0.088, 0.115, postH, 10, postMat, 0, GROUND_Y + postH * 0.5 - 0.02, 0));
    group.add(cyl(0.118, 0.102, 0.08, 10, edgeWood, 0, GROUND_Y + postH + 0.01, 0));
    group.add(cyl(0.015, 0.125, 0.18, 8, edgeWood, 0, GROUND_Y + postH + 0.13, 0));

    // Mossy cairn of stacked 3D fieldstones anchoring milepost base
    const r = mulberry32(3154);
    const cairn = [];
    const rings = [
      { cnt: 14, rad: 0.40, y: 0.06, s: 0.12 },
      { cnt: 11, rad: 0.30, y: 0.19, s: 0.11 },
      { cnt: 8, rad: 0.21, y: 0.31, s: 0.095 },
      { cnt: 6, rad: 0.15, y: 0.42, s: 0.075 }
    ];
    rings.forEach((rg, ri) => {
      for (let i = 0; i < rg.cnt; i++) {
        const a = (i / rg.cnt) * Math.PI * 2 + ri * 0.35 + (r() - 0.5) * 0.2;
        cairn.push({
          x: Math.cos(a) * rg.rad,
          y: GROUND_Y + rg.y + (r() - 0.5) * 0.02,
          z: Math.sin(a) * rg.rad,
          sx: rg.s * (0.95 + r() * 0.42),
          sy: rg.s * (0.62 + r() * 0.26),
          sz: rg.s * (0.9 + r() * 0.38)
        });
      }
    });
    for (let i = 0; i < 64; i++) {
      const a = r() * Math.PI * 2, d = 0.48 + r() * 0.72;
      cairn.push({ x: Math.cos(a) * d, y: GROUND_Y + 0.018, z: Math.sin(a) * d, sx: 0.032 + r() * 0.035, sy: 0.018 + r() * 0.016, sz: 0.03 + r() * 0.032 });
    }
    group.add(makeInstancedRocks(cairn, makeRockUnit(2, 3155, 0.07, 0.13), 0x8e897f, 3156));

    // 4 staggered pointing beveled directional arrow planks with crisp canvas labels
    const signs = [
      { label: "BARN", y: 2.38, yaw: 0.22, dir: 1, bg: "#b58957" },
      { label: "ORCHARD", y: 2.08, yaw: -0.34, dir: -1, bg: "#a47849" },
      { label: "MARKET", y: 1.78, yaw: 0.68, dir: 1, bg: "#be925e" },
      { label: "POND", y: 1.48, yaw: -0.82, dir: -1, bg: "#9a7046" }
    ];
    signs.forEach((sg, idx) => {
      const ag = new THREE.Group();
      ag.position.set(0, GROUND_Y + sg.y, 0);
      ag.rotation.y = sg.yaw;
      const len = 0.94, h = 0.22, tip = 0.20, d = sg.dir;
      const s = new THREE.Shape();
      s.moveTo(-d * 0.14, -h * 0.5);
      s.lineTo(d * (len - tip), -h * 0.5);
      s.lineTo(d * len, 0);
      s.lineTo(d * (len - tip), h * 0.5);
      s.lineTo(-d * 0.14, h * 0.5);
      s.closePath();
      const geo = raw(() => new THREE.ExtrudeGeometry(s, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 }));
      geo.translate(0, 0, -0.018);
      const plankM = new THREE.MeshStandardMaterial({ color: sg.bg, roughness: 0.84 });
      ag.add(mesh(geo, plankM, 0, 0, 0.105));
      // Crisp double-sided painted text decal strip mounted cleanly proud of plank faces
      const makeLabelMat = (flipDir) => {
        const tex = makeCanvasTex(320, 80, (ctx, w, hC) => {
          ctx.fillStyle = sg.bg;
          ctx.fillRect(0, 0, w, hC);
          ctx.strokeStyle = "#4d3219";
          ctx.lineWidth = 4;
          ctx.strokeRect(5, 5, w - 10, hC - 10);
          ctx.fillStyle = "#2b190b";
          ctx.font = "bold 40px Georgia, serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(flipDir > 0 ? `${sg.label} ›` : `‹ ${sg.label}`, w * 0.5, hC * 0.54);
        });
        return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
      };
      const stripLen = len - tip - 0.02;
      const midX = d * (stripLen * 0.5 - 0.04);
      const front = mesh(raw(() => new THREE.PlaneGeometry(stripLen, h * 0.78)), makeLabelMat(d), midX, 0, 0.133);
      const back = mesh(raw(() => new THREE.PlaneGeometry(stripLen, h * 0.78)), makeLabelMat(-d), midX, 0, 0.077);
      back.rotation.y = Math.PI;
      ag.add(front, back);
      // Tiny iron nail heads + collar bracket
      for (const ny of [-0.055, 0.055]) {
        const nail = mesh(raw(() => new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6)), ironMat, 0, ny, 0.135);
        nail.rotation.x = Math.PI * 0.5;
        ag.add(nail);
      }
      const strap = mesh(raw(() => new THREE.TorusGeometry(0.102, 0.012, 6, 14)), ironMat, 0, 0, 0);
      strap.rotation.x = Math.PI * 0.5;
      ag.add(strap);
      group.add(ag);
      void idx;
    });

    const gravel = Array.from({ length: 88 }, () => {
      const a = r() * Math.PI * 2, d = 0.46 + r() * 0.72;
      return {
        x: Math.cos(a) * d,
        y: GROUND_Y + 0.016,
        z: Math.sin(a) * d,
        sx: 0.028 + r() * 0.034,
        sy: 0.016 + r() * 0.016,
        sz: 0.026 + r() * 0.032
      };
    });
    group.add(makeInstancedRocks(gravel, makeRockUnit(2, 3159, 0.05, 0.1), 0x8e897f, 3160));
    const tufts = Array.from({ length: 42 }, () => {
      const a = r() * Math.PI * 2, d = 0.44 + r() * 0.82;
      return [Math.cos(a) * d, GROUND_Y, Math.sin(a) * d];
    });
    addGrassTufts(group, tufts, 3158, [0.1, 0.24]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. IRRIGATION CANAL
  // =========================================================================
  function buildIrrigationCanal() {
    const group = new THREE.Group();
    const windClusters = [];
    const grassMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#4e7834", { seed: 3161, repX: 3, repY: 2 }), roughness: 0.94 });
    // Sculpted trapezoidal aqueduct recess spanning full length along X
    const pad = makePadWithTrough(2.68, 1.92, GROUND_Y, (_x, z) => {
      const az = Math.abs(z);
      if (az < 0.58) return -0.34;
      const t = 1 - THREE.MathUtils.smoothstep(az, 0.58, 1.04);
      return -t * 0.34;
    }, grassMat, 56, 52, 3162);
    group.add(pad);

    const concMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#9e9b93", { seed: 3163, repX: 4, repY: 1 }), roughness: 0.88 });
    const copeMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.82 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x343c44, roughness: 0.42, metalness: 0.84 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc23028, roughness: 0.4, metalness: 0.42 });
    const waterMat = makeWaterMat("#1d839b", 3164, { map: makeFlowWaterTex("#1d839b", 3165), opacity: 0.88 });
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.68, roughness: 0.25 });

    const len = 4.68;
    // Trapezoidal battered concrete channel floor & sloped side liner walls
    group.add(rawBox(len, 0.08, 1.12, concMat, 0, GROUND_Y - 0.20, 0));
    for (const sz of [-1, 1]) {
      const wall = box(len, 0.56, 0.12, concMat, 0, GROUND_Y + 0.02, sz * 0.74);
      wall.rotation.x = sz * 0.58;
      group.add(wall);
      // Segmented thick beveled stone coping ledges lining both upper canal crests
      const segs = 10;
      const sl = len / segs;
      for (let i = 0; i < segs; i++) {
        group.add(bevelBox(sl * 0.94, 0.11, 0.30, copeMat, -len * 0.5 + (i + 0.5) * sl, GROUND_Y + 0.22, sz * 0.94, 0.018, 1));
      }
    }

    // Glistening blue-teal streaked flowing water + white surface ripple bars
    group.add(rawBox(len - 0.02, 0.05, 1.48, waterMat, 0, GROUND_Y + 0.06, 0));
    for (let i = 0; i < 8; i++) {
      const rx = -1.75 + i * 0.54;
      const rw = i > 3 ? 0.52 : 0.34;
      group.add(rawBox(rw, 0.012, 0.055, foamMat, rx, GROUND_Y + 0.09, ((i % 3) - 1) * 0.34));
    }

    // Raised steel drop-board check gate with twin grooved H-channel piers & top screw crank handle
    const gx = 0.0;
    for (const sz of [-0.88, 0.88]) {
      group.add(box(0.22, 1.34, 0.24, concMat, gx, GROUND_Y + 0.44, sz));
      group.add(box(0.11, 1.24, 0.09, steelMat, gx, GROUND_Y + 0.62, sz - Math.sign(sz) * 0.12));
    }
    group.add(box(0.14, 0.14, 1.88, steelMat, gx, GROUND_Y + 1.18, 0));
    // Raised ribbed steel check plate hovering just into flowing water
    group.add(box(0.065, 0.56, 1.56, steelMat, gx, GROUND_Y + 0.28, 0));
    for (const ry of [0.12, 0.3, 0.48]) group.add(rawBox(0.1, 0.036, 1.54, steelMat, gx, GROUND_Y + ry, 0));
    group.add(cyl(0.028, 0.028, 0.98, 10, steelMat, gx, GROUND_Y + 0.98, 0));
    addHandwheel(group, 0.19, redMat, gx, GROUND_Y + 1.48, 0, 0, 0, 0);
    // Turbulent foam bar right along downstream foot of check gate
    group.add(rawBox(0.16, 0.028, 1.38, foamMat, gx + 0.14, GROUND_Y + 0.095, 0));

    // Bank rocks & swaying cattail reeds
    const r = mulberry32(3166);
    const rocks = [];
    for (let i = 0; i < 148; i++) {
      const isEdge = i < 72;
      rocks.push({
        x: (r() * 2 - 1) * 2.22,
        y: GROUND_Y + (isEdge ? 0.038 : 0.022),
        z: (r() < 0.5 ? -1 : 1) * (isEdge ? 1.14 + r() * 0.24 : 1.32 + r() * 0.36),
        sx: (isEdge ? 0.072 : 0.036) + r() * 0.052,
        sy: (isEdge ? 0.044 : 0.022) + r() * 0.028,
        sz: (isEdge ? 0.064 : 0.034) + r() * 0.048
      });
    }
    group.add(makeInstancedRocks(rocks, makeRockUnit(2, 3167, 0.06, 0.11), 0x8a877e, 3168));
    addReedGroup(group, windClusters, -1.68, GROUND_Y, -1.26, 7, 3169);
    addReedGroup(group, windClusters, 1.62, GROUND_Y, 1.24, 7, 3170);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 15. WATER PIPES (manifold on 3 cradles, bolted flanges, gauge & 2 crimson valves)
  // =========================================================================
  function buildWaterPipes() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3171, strip: "#9e988e", halfFrac: 0.28 }), roughness: 0.94 });
    group.add(createTerrainPad(2.55, 1.65, { mat: padMat, seed: 3172 }));

    const galvMat = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#adb7c0", { seed: 3173, ribs: 8 }), roughness: 0.3, metalness: 0.86 });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x3b424a, roughness: 0.44, metalness: 0.82 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xb2b0a9, roughness: 0.9 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad44, roughness: 0.24, metalness: 0.9 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xcf2424, roughness: 0.34, metalness: 0.35 });

    const pipeY = GROUND_Y + 0.62, pipeR = 0.155;
    // 3 molded concrete saddle cradles anchoring main pipe run
    for (const cx of [-1.25, 0.02, 1.22]) {
      group.add(box(0.32, 0.12, 0.68, concMat, cx, GROUND_Y + 0.05, 0));
      const sShape = new THREE.Shape();
      sShape.moveTo(-0.26, 0);
      sShape.lineTo(0.26, 0);
      sShape.lineTo(0.22, 0.48);
      sShape.absarc(0, 0.52, pipeR + 0.018, -0.15, Math.PI + 0.15, true);
      sShape.lineTo(-0.22, 0.48);
      sShape.closePath();
      const sGeo = raw(() => new THREE.ExtrudeGeometry(sShape, { depth: 0.22, bevelEnabled: false }));
      sGeo.rotateY(Math.PI * 0.5);
      sGeo.translate(-0.11, 0, 0);
      group.add(mesh(sGeo, concMat, cx, GROUND_Y + 0.10, 0));
      // Steel U-bolt clamp strapping pipe onto saddle
      const clamp = mesh(raw(() => new THREE.TorusGeometry(pipeR + 0.018, 0.015, 6, 18, Math.PI)), darkIron, cx, pipeY, 0);
      clamp.rotation.y = Math.PI * 0.5;
      group.add(clamp);
    }

    // Main horizontal flanged pipe run
    const main = cyl(pipeR, pipeR, 3.36, 26, galvMat, 0.12, pipeY, 0);
    main.rotation.z = Math.PI * 0.5;
    group.add(main);
    // Bolted collar flange rings helper
    const boltGeo = raw(() => new THREE.CylinderGeometry(0.017, 0.017, 0.095, 6));
    const addFlange = (fx, fy, fz, rad, axis = "x") => {
      const fg = new THREE.Group();
      fg.position.set(fx, fy, fz);
      if (axis === "x") fg.rotation.z = Math.PI * 0.5;
      else if (axis === "z") fg.rotation.x = Math.PI * 0.5;
      fg.add(cyl(rad + 0.068, rad + 0.068, 0.068, 22, darkIron, 0, 0, 0));
      const bInst = new THREE.InstancedMesh(boltGeo, galvMat, 8);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * (rad + 0.038), 0, Math.sin(a) * (rad + 0.038));
        dummy.updateMatrix();
        bInst.setMatrixAt(i, dummy.matrix);
      }
      bInst.instanceMatrix.needsUpdate = true;
      fg.add(bInst);
      group.add(fg);
    };
    for (const fx of [-1.52, -0.78, -0.34, 0.56, 1.78]) addFlange(fx, pipeY, 0, pipeR, "x");
    // Blind end flange plate cap on right (+X)
    const cap = cyl(pipeR + 0.072, pipeR + 0.072, 0.04, 22, galvMat, 1.83, pipeY, 0);
    cap.rotation.z = Math.PI * 0.5;
    group.add(cap);

    // 90-degree curved elbow riser plunging into concrete ground thrust block on left (-X)
    const elbowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.52, pipeY, 0),
      new THREE.Vector3(-1.82, pipeY - 0.03, 0),
      new THREE.Vector3(-1.95, pipeY - 0.16, 0),
      new THREE.Vector3(-1.98, GROUND_Y + 0.06, 0)
    ]);
    group.add(mesh(new THREE.TubeGeometry(elbowCurve, 20, pipeR, 18, false), galvMat));
    group.add(box(0.58, 0.2, 0.58, concMat, -1.98, GROUND_Y + 0.06, 0));

    // Central T-junction feeder branch stepping forward (+Z) with second crimson valve & brass discharge stub
    const branch = cyl(0.105, 0.105, 0.92, 20, galvMat, 0.56, pipeY, 0.46);
    branch.rotation.x = Math.PI * 0.5;
    group.add(branch);
    addFlange(0.56, pipeY, 0.28, 0.105, "z");
    addFlange(0.56, pipeY, 0.9, 0.105, "z");
    const nozzle = cyl(0.068, 0.088, 0.18, 14, brassMat, 0.56, pipeY, 1.0);
    nozzle.rotation.x = Math.PI * 0.5;
    group.add(nozzle);

    // Two bright crimson spoked cast-iron handwheel shutoff valves (main line & feeder branch)
    const addValve = (vx, vy, vz, scale) => {
      group.add(cyl(0.13 * scale, 0.15 * scale, 0.18 * scale, 16, darkIron, vx, vy + 0.14 * scale, vz));
      group.add(cyl(0.065 * scale, 0.08 * scale, 0.1 * scale, 12, brassMat, vx, vy + 0.26 * scale, vz));
      group.add(cyl(0.024 * scale, 0.024 * scale, 0.22 * scale, 10, brassMat, vx, vy + 0.39 * scale, vz));
      addHandwheel(group, 0.22 * scale, redMat, vx, vy + 0.49 * scale, vz);
    };
    addValve(-0.56, pipeY, 0, 1.05);
    addValve(0.56, pipeY, 0.62, 0.82);

    // Upright gleaming brass pressure gauge dial with painted PSI face
    const gx = 0.02;
    group.add(cyl(0.026, 0.032, 0.24, 10, brassMat, gx, pipeY + pipeR + 0.1, 0));
    const bezel = cyl(0.145, 0.145, 0.075, 24, brassMat, gx, pipeY + pipeR + 0.34, 0);
    bezel.rotation.x = Math.PI * 0.5;
    group.add(bezel);
    const dialTex = makeCanvasTex(160, 160, (ctx, w, h) => {
      ctx.fillStyle = "#faf8f2";
      ctx.beginPath();
      ctx.arc(80, 80, 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 4;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
        ctx.beginPath();
        ctx.moveTo(80 + Math.cos(a) * 52, 80 + Math.sin(a) * 52);
        ctx.lineTo(80 + Math.cos(a) * 66, 80 + Math.sin(a) * 66);
        ctx.stroke();
      }
      ctx.strokeStyle = "#d02626";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(80, 80);
      ctx.lineTo(116, 48);
      ctx.stroke();
      ctx.fillStyle = "#222";
      ctx.font = "bold 18px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PSI", 80, 122);
    });
    const face = mesh(raw(() => new THREE.CircleGeometry(0.125, 22)), new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.16 }), gx, pipeY + pipeR + 0.34, 0.041);
    group.add(face);

    const r = mulberry32(3174);
    const pebs = Array.from({ length: 62 }, () => ({ x: (r() * 2 - 1) * 2.15, y: GROUND_Y + 0.015, z: (r() * 2 - 1) * 1.15, sx: 0.026 + r() * 0.032, sy: 0.015 + r() * 0.014, sz: 0.026 + r() * 0.03 }));
    group.add(makeInstancedRocks(pebs, makeRockUnit(2, 3175, 0.05, 0.09), 0x8e8a82, 3176));

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 16. WATER STORAGE TANK (horizontal-ribbed corrugated galvanized steel cistern)
  // =========================================================================
  function buildWaterStorageTank() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#507834", { seed: 3181, repX: 3, repY: 3 }), roughness: 0.94 });
    group.add(createTerrainPad(2.42, 2.42, { mat: padMat, seed: 3182 }));

    const concMat = new THREE.MeshStandardMaterial({ color: 0xb6b5ae, roughness: 0.88 });
    const hTex = makeMetalTexture("#bec8d2", { seed: 3183, ribs: 20, repX: 1, repY: 2 });
    hTex.rotation = Math.PI * 0.5;
    hTex.wrapS = hTex.wrapT = THREE.RepeatWrapping;
    const galvMat = new THREE.MeshStandardMaterial({ map: hTex, roughness: 0.28, metalness: 0.86 });
    const roofMetal = new THREE.MeshStandardMaterial({ color: 0xcbd4dc, roughness: 0.32, metalness: 0.84 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x3b434b, roughness: 0.42, metalness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd8aa42, roughness: 0.25, metalness: 0.9 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc92a24, roughness: 0.36, metalness: 0.38 });

    // Compacted thick circular beveled concrete pad
    const tankR = 1.48, tankH = 1.88;
    group.add(cyl(tankR + 0.30, tankR + 0.34, 0.22, 42, concMat, 0, GROUND_Y + 0.07, 0));
    const y0 = GROUND_Y + 0.18;

    // Lathe-profiled real sinusoidal corrugated horizontal-ribbed cylindrical steel wall
    const pts = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const wave = Math.sin(f * Math.PI * 24) * 0.028;
      pts.push(new THREE.Vector2(tankR + wave, f * tankH));
    }
    const wallGeo = raw(() => new THREE.LatheGeometry(pts, 48));
    group.add(mesh(wallGeo, galvMat, 0, y0, 0));
    // Rolled bottom & top structural steel angle rings
    for (const ry of [0.02, tankH]) {
      const ring = mesh(new THREE.TorusGeometry(tankR + 0.025, 0.032, 8, 42), steelDark, 0, y0 + ry, 0);
      ring.rotation.x = Math.PI * 0.5;
      group.add(ring);
    }

    // Domed gently ribbed conical-convex roof with standing seam ribs
    const dPts = [];
    for (let i = 0; i <= 14; i++) {
      const f = i / 14;
      const rad = tankR * 1.035 * (1 - f);
      const y = tankH + Math.sin(f * Math.PI * 0.5) * 0.48;
      dPts.push(new THREE.Vector2(Math.max(0.004, rad), y));
    }
    group.add(mesh(raw(() => new THREE.LatheGeometry(dPts, 44)), roofMetal, 0, y0, 0));
    group.add(cyl(0.14, 0.18, 0.14, 16, steelDark, 0, y0 + tankH + 0.52, 0));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      group.add(strut(
        new THREE.Vector3(Math.cos(a) * (tankR + 0.02), y0 + tankH + 0.01, Math.sin(a) * (tankR + 0.02)),
        new THREE.Vector3(Math.cos(a) * 0.14, y0 + tankH + 0.48, Math.sin(a) * 0.14),
        0.014, steelDark, 5
      ));
    }

    // Hinged inspection hatch + curved tubular steel safety rail near ladder landing
    const hatch = new THREE.Group();
    hatch.position.set(0.32, y0 + tankH + 0.34, 0.72);
    hatch.rotation.x = 0.24;
    hatch.rotation.z = -0.1;
    hatch.add(box(0.46, 0.12, 0.46, steelDark, 0, 0, 0));
    hatch.add(box(0.52, 0.05, 0.52, roofMetal, 0, 0.08, 0));
    hatch.add(rawBox(0.18, 0.03, 0.03, brassMat, 0, 0.12, 0.16));
    group.add(hatch);
    const railPts = [];
    for (let i = 0; i <= 10; i++) {
      const a = 0.38 + (i / 10) * 1.48;
      const rxP = Math.cos(a) * (tankR - 0.08), rzP = Math.sin(a) * (tankR - 0.08);
      railPts.push(new THREE.Vector3(rxP, y0 + tankH + 0.54, rzP));
      if (i % 2 === 0) group.add(cyl(0.018, 0.018, 0.54, 8, steelDark, rxP, y0 + tankH + 0.27, rzP));
    }
    group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 20, 0.02, 8, false), steelDark));

    // Bolted flanged brass outlet spigot & elbow discharge pipe (+Z front-left)
    const outG = new THREE.Group();
    outG.position.set(-0.62, y0 + 0.28, Math.sqrt(tankR * tankR - 0.62 * 0.62));
    outG.rotation.y = -0.42;
    const fl = cyl(0.16, 0.16, 0.06, 18, steelDark, 0, 0, 0.02);
    fl.rotation.x = Math.PI * 0.5;
    outG.add(fl);
    const stub = cyl(0.068, 0.072, 0.42, 14, brassMat, 0, 0, 0.22);
    stub.rotation.x = Math.PI * 0.5;
    outG.add(stub);
    const down = cyl(0.058, 0.064, 0.22, 14, brassMat, 0, -0.09, 0.40);
    outG.add(down);
    addHandwheel(outG, 0.13, redMat, 0, 0.19, 0.26);
    outG.add(cyl(0.018, 0.018, 0.14, 8, brassMat, 0, 0.1, 0.26));
    group.add(outG);

    // External vertical steel service ladder with standoff brackets & rungs (+X front-right)
    const lad = new THREE.Group();
    lad.rotation.y = 0.72;
    for (const sx of [-0.19, 0.19]) {
      lad.add(cyl(0.02, 0.02, tankH + 0.56, 8, steelDark, sx, y0 + (tankH + 0.56) * 0.5, tankR + 0.17));
      for (const by of [0.35, 1.05, 1.72]) lad.add(rawBox(0.03, 0.03, 0.22, steelDark, sx, y0 + by, tankR + 0.06));
    }
    const rGeo = raw(() => new THREE.CylinderGeometry(0.013, 0.013, 0.38, 6));
    for (let i = 0; i < 8; i++) {
      const rg = mesh(rGeo, steelDark, 0, y0 + 0.22 + i * 0.24, tankR + 0.17);
      rg.rotation.z = Math.PI * 0.5;
      lad.add(rg);
    }
    group.add(lad);

    const r = mulberry32(3184);
    const collar = Array.from({ length: 68 }, () => {
      const a = r() * Math.PI * 2, d = tankR + 0.20 + r() * 0.30;
      return {
        x: Math.cos(a) * d,
        y: GROUND_Y + 0.02,
        z: Math.sin(a) * d,
        sx: 0.036 + r() * 0.034,
        sy: 0.020 + r() * 0.016,
        sz: 0.034 + r() * 0.032
      };
    });
    group.add(makeInstancedRocks(collar, makeRockUnit(2, 3186, 0.05, 0.09), 0x8e8c86, 3187));
    const tufts = Array.from({ length: 48 }, () => {
      const a = r() * Math.PI * 2, d = tankR + 0.38 + r() * 0.42;
      return [Math.cos(a) * d, GROUND_Y, Math.sin(a) * d];
    });
    addGrassTufts(group, tufts, 3185, [0.1, 0.22]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 17. WATER TROUGH
  // =========================================================================
  function buildWaterTroughInfra() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3191, strip: "#7d776c", halfFrac: 0.38 }), roughness: 0.92 });
    group.add(createTerrainPad(2.18, 1.56, { mat: padMat, seed: 3192 }));

    const concMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#9e9b94", { seed: 3193, repX: 3, repY: 1 }), roughness: 0.88 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xbcb8af, roughness: 0.78 });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x4b7482, roughness: 0.65 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97646, roughness: 0.26, metalness: 0.9 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdcb24a, roughness: 0.24, metalness: 0.9 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x33383e, roughness: 0.46, metalness: 0.82 });
    const waterMat = makeWaterMat("#309fb8", 3194, { opacity: 0.84, roughness: 0.05 });
    const ripMat = new THREE.MeshStandardMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.65, roughness: 0.15 });

    // Heavy thick-walled cast-concrete & stone rectangular livestock watering basin
    const tw = 2.48, td = 1.06, th = 0.72, wt = 0.16, ox = 0.18;
    group.add(box(tw + 0.14, 0.14, td + 0.14, rimMat, ox, GROUND_Y + 0.06, 0));
    const y0 = GROUND_Y + 0.12;
    group.add(box(tw, th, wt, concMat, ox, y0 + th * 0.5, -td * 0.5 + wt * 0.5));
    group.add(box(tw, th, wt, concMat, ox, y0 + th * 0.5, td * 0.5 - wt * 0.5));
    group.add(box(wt, th, td, concMat, ox - tw * 0.5 + wt * 0.5, y0 + th * 0.5, 0));
    group.add(box(wt, th, td, concMat, ox + tw * 0.5 - wt * 0.5, y0 + th * 0.5, 0));
    group.add(rawBox(tw - wt * 2, 0.08, td - wt * 2, innerMat, ox, y0 + 0.08, 0));
    // Thick cast rolled top coping rim
    group.add(box(tw + 0.1, 0.09, wt + 0.08, rimMat, ox, y0 + th + 0.04, -td * 0.5 + wt * 0.5));
    group.add(box(tw + 0.1, 0.09, wt + 0.08, rimMat, ox, y0 + th + 0.04, td * 0.5 - wt * 0.5));
    group.add(box(wt + 0.08, 0.09, td + 0.08, rimMat, ox - tw * 0.5 + wt * 0.5, y0 + th + 0.04, 0));
    group.add(box(wt + 0.08, 0.09, td + 0.08, rimMat, ox + tw * 0.5 - wt * 0.5, y0 + th + 0.04, 0));
    // Forged iron reinforcement corner bands
    for (const sy of [0.22, 0.54]) {
      for (const sx of [-1, 1]) group.add(rawBox(0.026, 0.042, td + 0.04, ironMat, ox + sx * (tw * 0.5 + 0.005), y0 + sy, 0));
    }
    // Crystal-clear rippled blue water + concentric splash rings under fill spout
    const wy = y0 + th - 0.06;
    group.add(rawBox(tw - wt * 1.9, 0.04, td - wt * 1.9, waterMat, ox, wy, 0));
    for (const rad of [0.09, 0.17, 0.27]) {
      const rp = mesh(raw(() => new THREE.TorusGeometry(rad, 0.009, 6, 20)), ripMat, ox - 0.78, wy + 0.025, 0);
      rp.rotation.x = Math.PI * 0.5;
      group.add(rp);
    }

    // Gleaming copper standpipe & brass swan-neck fill valve with flowing water trickle
    const sx = ox - tw * 0.5 - 0.26;
    group.add(cyl(0.18, 0.22, 0.16, 14, rimMat, sx, GROUND_Y + 0.07, 0));
    const swan = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, GROUND_Y + 0.12, 0),
      new THREE.Vector3(sx, y0 + th + 0.36, 0),
      new THREE.Vector3(sx + 0.16, y0 + th + 0.52, 0),
      new THREE.Vector3(sx + 0.44, y0 + th + 0.48, 0),
      new THREE.Vector3(ox - 0.78, y0 + th + 0.30, 0)
    ]);
    group.add(mesh(new THREE.TubeGeometry(swan, 24, 0.036, 12, false), copperMat));
    group.add(cyl(0.052, 0.042, 0.08, 12, brassMat, ox - 0.78, y0 + th + 0.28, 0));
    addHandwheel(group, 0.095, brassMat, sx, y0 + th + 0.14, 0.14, Math.PI * 0.5, 0, 0);
    // Crisp clear trickle stream plunging into water
    group.add(cyl(0.016, 0.024, 0.34, 10, ripMat, ox - 0.78, wy + 0.16, 0));

    // Dark glossy wet splash cobbles encircling the base
    const r = mulberry32(3195);
    const cobbles = [];
    for (let i = 0; i < 120; i++) {
      const a = r() * Math.PI * 2;
      const dx = Math.cos(a) * (1.28 + r() * 0.68);
      const dz = Math.sin(a) * (0.58 + r() * 0.66);
      if (Math.abs(dx) < 1.24 && Math.abs(dz) < 0.54) continue;
      cobbles.push({ x: ox * 0.6 + dx, y: GROUND_Y + 0.022, z: dz, sx: 0.058 + r() * 0.048, sy: 0.028 + r() * 0.02, sz: 0.052 + r() * 0.044 });
    }
    const Ctor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const wetMat = new Ctor({ color: 0x5c5b57, roughness: 0.16, metalness: 0.06, ...(THREE.MeshPhysicalMaterial ? { clearcoat: 0.85, clearcoatRoughness: 0.12 } : {}) });
    const cInst = new THREE.InstancedMesh(makeRockUnit(2, 3196, 0.04, 0.08), wetMat, cobbles.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    cobbles.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(r() * 0.4, r() * Math.PI * 2, r() * 0.4);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
      const sh = 0.72 + r() * 0.42;
      col.setRGB(sh, sh * 0.99, sh * 0.96);
      cInst.setColorAt(i, col);
    });
    cInst.instanceMatrix.needsUpdate = true;
    if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
    group.add(cInst);

    const tufts = Array.from({ length: 34 }, () => {
      const a = r() * Math.PI * 2;
      return [Math.cos(a) * (1.76 + r() * 0.28), GROUND_Y, Math.sin(a) * (1.18 + r() * 0.24)];
    });
    addGrassTufts(group, tufts, 3197);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. DRAINAGE DITCH
  // =========================================================================
  function buildDrainageDitch() {
    const group = new THREE.Group();
    const windClusters = [];
    const rx = 2.32, rz = 2.48;
    const r = mulberry32(3201);
    const ditchX = (z) => Math.sin(z * 0.55) * 0.18;

    const tex = makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#4d7632";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2800; i++) {
        ctx.fillStyle = r() < 0.48 ? "rgba(126,172,70,0.22)" : "rgba(28,54,18,0.18)";
        ctx.fillRect(r() * w, r() * h, 4, 2.5);
      }
      ctx.lineCap = "round";
      const stroke = (lw, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let py = 0; py <= h; py += 8) {
          const z = (py / h - 0.5) * (rz * 2);
          const px = (ditchX(z) / (rx * 2) + 0.5) * w;
          if (py === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      stroke(230, "rgba(124,114,96,0.68)");
      stroke(150, "#6d6558");
      stroke(78, "#413d36");
    });
    const padMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const depthFn = (x, z) => {
      if (z < -1.58) return 0.24 * THREE.MathUtils.smoothstep(-z, 1.52, 1.92); // bank berm over culvert headwall
      const ad = Math.abs(x - ditchX(z));
      const v = Math.max(0, 1 - ad / 1.08);
      return -v * 0.42;
    };
    group.add(makePadWithTrough(rx, rz, GROUND_Y, depthFn, padMat, 60, 62, 3202));

    // Glistening shallow rainwater ribbon winding smoothly along lowest V-trough center
    const ribPts = [];
    for (let i = 0; i <= 14; i++) {
      const z = THREE.MathUtils.lerp(-1.46, rz - 0.24, i / 14);
      ribPts.push(new THREE.Vector3(ditchX(z), GROUND_Y - 0.22, z));
    }
    const waterMat = makeWaterMat("#287f94", 3203, { map: makeFlowWaterTex("#287f94", 3204), opacity: 0.86, roughness: 0.06 });
    const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 24, 0.24, 10, false);
    ribGeo.scale(1, 0.14, 1);
    group.add(mesh(ribGeo, waterMat, 0, GROUND_Y - 0.33, 0));

    // Corrugated concrete culvert headwall & hollow dark pipe discharging from north bank (-Z -> +Z)
    const concMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#9c9a92", { seed: 3205, repX: 2, repY: 1 }), roughness: 0.9 });
    const pipeMat = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#8c9298", { seed: 3206, ribs: 14 }), roughness: 0.48, metalness: 0.65, side: THREE.DoubleSide });
    const hz = -1.48, hx = ditchX(hz);
    const hwShape = new THREE.Shape();
    hwShape.moveTo(-1.05, -0.34);
    hwShape.lineTo(1.05, -0.34);
    hwShape.lineTo(0.84, 0.56);
    hwShape.lineTo(-0.84, 0.56);
    hwShape.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0.06, 0.34, 0, Math.PI * 2, true);
    hwShape.holes.push(hole);
    const hwGeo = raw(() => new THREE.ExtrudeGeometry(hwShape, { depth: 0.24, bevelEnabled: false }));
    group.add(mesh(hwGeo, concMat, hx, GROUND_Y, hz - 0.18));
    // Projecting corrugated culvert barrel + dark interior throat
    const barrel = mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.68, 24, 1, true), pipeMat, hx, GROUND_Y + 0.06, hz - 0.08);
    barrel.rotation.x = Math.PI * 0.5;
    group.add(barrel);
    for (let k = 0; k < 4; k++) {
      const rib = mesh(raw(() => new THREE.TorusGeometry(0.335, 0.018, 6, 22)), pipeMat, hx, GROUND_Y + 0.06, hz + 0.02 + k * 0.075);
      group.add(rib);
    }
    group.add(cyl(0.31, 0.31, 0.06, 18, new THREE.MeshStandardMaterial({ color: 0x161c20, roughness: 0.98 }), hx, GROUND_Y + 0.06, hz - 0.34));
    group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
    // Angled concrete side wing-walls
    for (const sx of [-1, 1]) {
      const wg = box(0.16, 0.62, 0.58, concMat, hx + sx * 0.92, GROUND_Y + 0.06, hz + 0.26);
      wg.rotation.y = -sx * 0.36;
      group.add(wg);
    }

    // Layered river gravel & rounded cobbles lining sloped V-trough walls & bed
    const stones = [];
    for (let i = 0; i < 168; i++) {
      const z = -1.25 + r() * (rz + 0.92);
      const side = r() < 0.5 ? -1 : 1;
      const dist = 0.16 + r() * 0.92;
      const x = ditchX(z) + side * dist;
      const y = GROUND_Y + depthFn(x, z) + 0.025;
      const big = dist > 0.72 && r() < 0.26;
      stones.push({
        x, y, z,
        sx: big ? 0.12 + r() * 0.08 : 0.042 + r() * 0.045,
        sy: big ? 0.075 + r() * 0.04 : 0.024 + r() * 0.024,
        sz: big ? 0.11 + r() * 0.07 : 0.038 + r() * 0.042
      });
    }
    group.add(makeInstancedRocks(stones, makeRockUnit(2, 3207, 0.05, 0.1), 0x84827b, 3208));

    // Coarse bank reeds & sedge clusters
    addReedGroup(group, windClusters, -1.04, GROUND_Y - 0.04, -0.58, 8, 3209, 0.48);
    addReedGroup(group, windClusters, 1.06, GROUND_Y - 0.04, 0.34, 8, 3210, 0.52);
    addReedGroup(group, windClusters, -0.96, GROUND_Y - 0.04, 1.28, 7, 3211, 0.46);
    const tufts = Array.from({ length: 48 }, () => [(r() < 0.5 ? -1 : 1) * (1.02 + r() * 0.96), GROUND_Y, (r() * 2 - 1) * 2.05]);
    addGrassTufts(group, tufts, 3212, [0.11, 0.25]);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. FARM BOUNDARY POSTS (3 white-tipped red-banded oak bollards + sagging catenary cables)
  // =========================================================================
  function buildBoundaryPosts() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3221, strip: "#968568", halfFrac: 0.2 }), roughness: 0.94 });
    group.add(createTerrainPad(2.45, 1.52, { mat: padMat, seed: 3222 }));

    const oakMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#7e5c3b", { seed: 3223, boards: 6 }), roughness: 0.87 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.55 });
    const redBand = new THREE.MeshStandardMaterial({ color: 0xcc2c26, roughness: 0.44 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x626b74, roughness: 0.34, metalness: 0.88 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.5, metalness: 0.7 });

    // Corner-line layout of 3 sturdy chamfered marker bollards (scenic slight bend)
    const pts = [
      new THREE.Vector3(-1.76, GROUND_Y, 0.32),
      new THREE.Vector3(0.0, GROUND_Y, -0.26),
      new THREE.Vector3(1.76, GROUND_Y, 0.32)
    ];
    const cairns = [];
    const r = mulberry32(3224);
    pts.forEach((p, idx) => {
      const ph = 1.24;
      group.add(box(0.185, ph - 0.34, 0.185, oakMat, p.x, p.y + (ph - 0.34) * 0.5, p.z));
      // Vivid crimson-red survey marker stripe band
      group.add(box(0.192, 0.15, 0.192, redBand, p.x, p.y + ph - 0.265, p.z));
      // Crisp bright white painted survey crown & beveled pyramid tip
      group.add(box(0.19, 0.19, 0.19, whiteMat, p.x, p.y + ph - 0.095, p.z));
      const tip = cyl(0.024, 0.155, 0.11, 4, whiteMat, p.x, p.y + ph + 0.055, p.z);
      tip.rotation.y = Math.PI * 0.25;
      group.add(tip);
      // Small numbered survey plate
      const numTex = makeCanvasTex(96, 64, (ctx, w, h) => {
        ctx.fillStyle = "#202428";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#f5efe0";
        ctx.font = "bold 36px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`0${idx + 1}`, w * 0.5, h * 0.54);
      });
      group.add(rawBox(0.12, 0.08, 0.02, new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.45 }), p.x, p.y + 0.72, p.z + 0.096));
      // Eye-bolt anchor rings
      for (const cy of [0.54, 0.90]) {
        group.add(mesh(raw(() => new THREE.TorusGeometry(0.036, 0.011, 6, 12)), plateMat, p.x, p.y + cy, p.z));
        group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
      }
      // Piled base stone cairn encircling each bollard (20 stones/post)
      for (let k = 0; k < 20; k++) {
        const tier = k < 12 ? 0 : 1;
        const a = (k / (tier === 0 ? 12 : 8)) * Math.PI * 2 + r() * 0.3;
        const rad = tier === 0 ? 0.24 + r() * 0.07 : 0.16 + r() * 0.04;
        cairns.push({
          x: p.x + Math.cos(a) * rad,
          y: p.y + (tier === 0 ? 0.055 : 0.155),
          z: p.z + Math.sin(a) * rad,
          sx: 0.095 + r() * 0.04, sy: 0.062 + r() * 0.028, sz: 0.088 + r() * 0.038
        });
      }
    });
    // Twin sagging twisted steel catenary tension cables linking posts
    for (let s = 0; s < 2; s++) {
      const p0 = pts[s], p1 = pts[s + 1];
      for (const [hy, sag] of [[0.54, 0.14], [0.90, 0.16]]) {
        const cPts = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const v = new THREE.Vector3().lerpVectors(p0, p1, t);
          v.y += hy - Math.sin(t * Math.PI) * sag;
          cPts.push(v);
        }
        group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cPts), 28, 0.013, 8, false), steelMat));
        // Mid-span turnbuckle sleeve
        const mid = new THREE.Vector3().lerpVectors(p0, p1, 0.5);
        mid.y += hy - sag;
        const dir = new THREE.Vector3().subVectors(p1, p0).normalize();
        const tb = cyl(0.022, 0.022, 0.14, 8, plateMat, mid.x, mid.y, mid.z);
        tb.quaternion.setFromUnitVectors(UP, dir);
        group.add(tb);
      }
    }
    for (let i = 0; i < 66; i++) {
      cairns.push({ x: (r() * 2 - 1) * 2.15, y: GROUND_Y + 0.016, z: (r() * 2 - 1) * 1.12, sx: 0.028 + r() * 0.034, sy: 0.016 + r() * 0.016, sz: 0.026 + r() * 0.03 });
    }
    group.add(makeInstancedRocks(cairns, makeRockUnit(2, 3225, 0.06, 0.12), 0x8b867d, 3226));
    const tufts = Array.from({ length: 48 }, () => [(r() * 2 - 1) * 2.15, GROUND_Y, (r() * 2 - 1) * 1.18]);
    addGrassTufts(group, tufts, 3227, [0.1, 0.23]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 20. FARM ROAD BARRIERS (A-frame sawhorse barricades, hazard stripes, beacons & cones)
  // =========================================================================
  function buildRoadBarriers() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({ map: makeStripPadTex({ seed: 3231, strip: "#9b9387", halfFrac: 0.58 }), roughness: 0.94 });
    group.add(createTerrainPad(2.48, 1.72, { mat: padMat, seed: 3232 }));

    const timberMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#8f6c47", { seed: 3233, boards: 5 }), roughness: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.42, metalness: 0.84 });
    const beaconGlow = new THREE.MeshStandardMaterial({ color: 0xffc633, emissive: 0xff9500, emissiveIntensity: 2.3, roughness: 0.18 });
    const coneOrange = new THREE.MeshStandardMaterial({ color: 0xeb5a1c, roughness: 0.42 });
    const coneWhite = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.28, metalness: 0.08 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.86 });

    // Crisp custom bold diagonal amber-and-charcoal reflective hazard stripe texture
    const hazTex = makeCanvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = "#f2b014";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#222529";
      const sw = 46;
      for (let x = -h; x < w + h; x += sw * 2) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + sw, h);
        ctx.lineTo(x + sw + h * 0.72, 0);
        ctx.lineTo(x + h * 0.72, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "#1c1f23";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    });
    const Ctor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const hazMat = new Ctor({ map: hazTex, roughness: 0.24, metalness: 0.1, ...(THREE.MeshPhysicalMaterial ? { clearcoat: 0.78, clearcoatRoughness: 0.15 } : {}) });

    const addBarricade = (bx, bz, yaw) => {
      const bg = new THREE.Group();
      bg.position.set(bx, GROUND_Y, bz);
      bg.rotation.y = yaw;
      const bw = 1.48, bh = 0.96, spread = 0.34;
      for (const sx of [-0.56, 0.56]) {
        // Flared angled A-frame timber legs
        bg.add(strut(new THREE.Vector3(sx, 0.02, -spread), new THREE.Vector3(sx, bh, -0.04), 0.044, timberMat, 6));
        bg.add(strut(new THREE.Vector3(sx, 0.02, spread), new THREE.Vector3(sx, bh, 0.04), 0.044, timberMat, 6));
        // Rubber foot pads, top steel apex hinge bracket & folding spreader tie bar
        for (const sz of [-spread, spread]) bg.add(box(0.11, 0.05, 0.12, steelMat, sx, 0.025, sz));
        bg.add(box(0.11, 0.11, 0.16, steelMat, sx, bh, 0));
        bg.add(rawBox(0.032, 0.028, spread * 1.4, steelMat, sx, 0.34, 0));
        // Top glowing amber warning beacon dome in dark battery housing
        bg.add(box(0.11, 0.11, 0.09, steelMat, sx, bh + 0.11, 0));
        bg.add(cyl(0.056, 0.062, 0.09, 16, beaconGlow, sx, bh + 0.20, 0));
        bg.add(mesh(new THREE.SphereGeometry(0.056, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), beaconGlow, sx, bh + 0.245, 0));
      }
      // Dual horizontal bold hazard-striped reflective rails mounted across front & rear
      for (const [ry, zOff, tilt] of [[0.76, 0.105, -0.28], [0.46, 0.205, -0.28]]) {
        const railF = bevelBox(bw, 0.185, 0.04, hazMat, 0, ry, zOff, 0.008, 1);
        railF.rotation.x = tilt;
        const railB = bevelBox(bw, 0.185, 0.04, hazMat, 0, ry, -zOff, 0.008, 1);
        railB.rotation.x = -tilt;
        bg.add(railF, railB);
        for (const sx of [-0.56, 0.56]) {
          for (const sz of [-1, 1]) {
            bg.add(rawBox(0.085, 0.14, 0.024, steelMat, sx, ry, sz * (zOff + 0.022)));
          }
        }
      }
      group.add(bg);
    };
    addBarricade(-0.76, 0.14, 0.18);
    addBarricade(0.76, -0.14, -0.16);

    // 3 flanking orange reflective-striped safety cones
    const addCone = (cx, cz) => {
      const cg = new THREE.Group();
      cg.position.set(cx, GROUND_Y, cz);
      cg.add(box(0.32, 0.048, 0.32, rubberMat, 0, 0.024, 0));
      cg.add(cyl(0.036, 0.125, 0.48, 18, coneOrange, 0, 0.28, 0));
      cg.add(cyl(0.056, 0.072, 0.082, 18, coneWhite, 0, 0.37, 0));
      cg.add(cyl(0.086, 0.102, 0.078, 18, coneWhite, 0, 0.21, 0));
      group.add(cg);
    };
    addCone(-1.78, 0.42);
    addCone(0.02, 0.56);
    addCone(1.78, 0.24);

    const r = mulberry32(3234);
    const pebs = Array.from({ length: 68 }, () => ({ x: (r() * 2 - 1) * 2.15, y: GROUND_Y + 0.015, z: (r() * 2 - 1) * 1.28, sx: 0.028 + r() * 0.032, sy: 0.015 + r() * 0.015, sz: 0.026 + r() * 0.03 }));
    group.add(makeInstancedRocks(pebs, makeRockUnit(2, 3235, 0.05, 0.09), 0x8f8a82, 3236));
    const tufts = Array.from({ length: 34 }, () => [(r() * 2 - 1) * 2.16, GROUND_Y, (r() < 0.5 ? -1 : 1) * (0.98 + r() * 0.44)]);
    addGrassTufts(group, tufts, 3237, [0.09, 0.2]);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // REGISTER ALL 20 INFRASTRUCTURE SPECIES ON window.INFRA_SPECIES
  // =========================================================================
  Object.assign(window.INFRA_SPECIES, {
    wooden_fence: {
      name: "Wooden Fence",
      latin: "Split-Rail Ranch Cedar",
      color: "#956a41",
      sub: "Fencing · 3-Rail Split Cedar & Stone Collars",
      camera: { theta: 0.36, phi: 1.22, radius: 5.0, target: [0, 0.68, 0] },
      build: buildWoodenFence
    },
    stone_fence: {
      name: "Stone Fence",
      latin: "Dry-Stacked Fieldstone Wall",
      color: "#8f897e",
      sub: "Fencing · 5-Course Fieldstone & Flagstones",
      camera: { theta: 0.38, phi: 1.20, radius: 5.0, target: [0, 0.62, 0] },
      build: buildStoneFence
    },
    metal_fence: {
      name: "Metal Fence",
      latin: "Estate Wrought-Iron Span",
      color: "#2c3138",
      sub: "Fencing · Spear-Point Iron & Stone Piers",
      camera: { theta: 0.36, phi: 1.22, radius: 5.2, target: [0, 0.88, 0] },
      build: buildMetalFence
    },
    white_picket_fence: {
      name: "White Picket Fence",
      latin: "Painted Cottage Dog-Ear",
      color: "#f4efe4",
      sub: "Fencing · 17 Dog-Ear Pickets & Cap-Ball Posts",
      camera: { theta: 0.36, phi: 1.22, radius: 5.0, target: [0, 0.72, 0] },
      build: buildWhitePicketFence
    },
    wooden_farm_gate: {
      name: "Wooden Farm Gate",
      latin: "Double X-Frame Ranch Gate",
      color: "#9e7247",
      sub: "Gates · Cross-Braced Swinging Ranch Leaves",
      camera: { theta: 0.38, phi: 1.20, radius: 5.8, target: [0, 0.82, 0.08] },
      build: buildWoodenFarmGate
    },
    stone_gate: {
      name: "Stone Gate",
      latin: "Lantern-Capped Iron Entry",
      color: "#8e8980",
      sub: "Gates · Fieldstone Pillars & Glowing Lanterns",
      camera: { theta: 0.40, phi: 1.22, radius: 6.3, target: [0, 1.18, 0.08] },
      build: buildStoneGate
    },
    farm_entrance_gate: {
      name: "Farm Entrance Gate",
      latin: "Timber Truss Overhead Arch",
      color: "#724d2c",
      sub: "Gates · Shingled Arch & Greenacre Signboard",
      camera: { theta: 0.36, phi: 1.24, radius: 8.2, target: [0, 1.98, 0] },
      build: buildFarmEntranceGate
    },
    wooden_bridge: {
      name: "Wooden Bridge",
      latin: "Arched Timber Brook Bridge",
      color: "#9e7348",
      sub: "Crossings · 18 Kerfed Planks Over Teal Brook",
      camera: { theta: 0.44, phi: 1.18, radius: 6.4, target: [0, 0.78, 0] },
      build: buildWoodenBridge
    },
    stone_bridge: {
      name: "Stone Bridge",
      latin: "Single-Arch Masonry Bridge",
      color: "#969086",
      sub: "Crossings · Radial Voussoirs & Cobble Deck",
      camera: { theta: 0.46, phi: 1.18, radius: 6.8, target: [0, 0.88, 0] },
      build: buildStoneBridge
    },
    dirt_path: {
      name: "Dirt Path",
      latin: "Rutted Ochre Country Trail",
      color: "#b2905e",
      sub: "Paths · Winding Turf-Edged Wheel-Rut Lane",
      camera: { theta: 0.42, phi: 1.06, radius: 5.8, target: [0, 0.22, 0] },
      build: buildDirtPath
    },
    stone_path: {
      name: "Stone Path",
      latin: "Garden Flagstone Stepping Trail",
      color: "#989388",
      sub: "Paths · 16 Beveled Slate & Sandstone Slabs",
      camera: { theta: 0.42, phi: 1.05, radius: 5.8, target: [0, 0.22, 0] },
      build: buildStonePath
    },
    cobblestone_road: {
      name: "Cobblestone Road",
      latin: "Crowned Granite Paver Lane",
      color: "#82888e",
      sub: "Paths · Running-Bond Basalt Cobbles & Curbs",
      camera: { theta: 0.44, phi: 1.08, radius: 6.0, target: [0, 0.28, 0] },
      build: buildCobblestoneRoad
    },
    wooden_road_sign: {
      name: "Wooden Road Sign",
      latin: "Four-Way Cedar Milepost",
      color: "#a87e4f",
      sub: "Signage · Cairn-Set Directional Arrow Post",
      camera: { theta: 0.34, phi: 1.24, radius: 5.2, target: [0, 1.48, 0] },
      build: buildWoodenRoadSign
    },
    irrigation_canal: {
      name: "Irrigation Canal",
      latin: "Lined Aqueduct & Check Gate",
      color: "#1d839b",
      sub: "Waterworks · Coping Channel & Crank Gate",
      camera: { theta: 0.46, phi: 1.15, radius: 6.5, target: [0, 0.62, 0] },
      build: buildIrrigationCanal
    },
    water_pipes: {
      name: "Water Pipes",
      latin: "Flanged Irrigation Manifold",
      color: "#adb7c0",
      sub: "Waterworks · Saddle Cradles, Gauge & Valves",
      camera: { theta: 0.38, phi: 1.20, radius: 5.6, target: [0, 0.68, 0.1] },
      build: buildWaterPipes
    },
    water_storage_tank: {
      name: "Water Storage Tank",
      latin: "Corrugated Galvanized Cistern",
      color: "#bec8d2",
      sub: "Waterworks · Ribbed Steel Tank & Service Ladder",
      camera: { theta: 0.42, phi: 1.21, radius: 6.6, target: [0, 1.32, 0] },
      build: buildWaterStorageTank
    },
    water_trough_infra: {
      name: "Water Trough",
      latin: "Cast-Concrete Roadside Basin",
      color: "#309fb8",
      sub: "Waterworks · Swan-Neck Fill Valve & Cobbles",
      camera: { theta: 0.38, phi: 1.18, radius: 5.2, target: [0.05, 0.66, 0] },
      build: buildWaterTroughInfra
    },
    drainage_ditch: {
      name: "Drainage Ditch",
      latin: "Cobble-Lined Culvert Runoff",
      color: "#6e736c",
      sub: "Waterworks · V-Trough Channel & Culvert Pipe",
      camera: { theta: 0.42, phi: 1.09, radius: 6.2, target: [0, 0.24, 0.05] },
      build: buildDrainageDitch
    },
    boundary_posts: {
      name: "Farm Boundary Posts",
      latin: "Catenary Survey Bollards",
      color: "#cc2c26",
      sub: "Markers · White-Tipped Oak & Tension Cables",
      camera: { theta: 0.36, phi: 1.20, radius: 5.4, target: [0, 0.78, 0.08] },
      build: buildBoundaryPosts
    },
    road_barriers: {
      name: "Farm Road Barriers",
      latin: "Hazard Sawhorse Barricades",
      color: "#f2b014",
      sub: "Safety · Striped A-Frames, Beacons & Cones",
      camera: { theta: 0.38, phi: 1.19, radius: 5.6, target: [0, 0.68, 0.1] },
      build: buildRoadBarriers
    }
  });
})();

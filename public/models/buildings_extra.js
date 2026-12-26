(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  if (!H) {
    throw new Error("PLACE_HELPERS must be loaded before buildings_extra.js");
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
    createGableRoof,
    createGambrelRoof,
    createFramedWindow,
    createFenceRun,
    addShingledSlope,
    addRidgeCapTiles,
    getShingleUnitGeo,
    enableShadows,
    GROUND_Y
  } = H;

  const HP = window.HP || null;
  const raw = (fn) => (HP && HP.raw ? HP.raw(fn) : fn());
  const UP = new THREE.Vector3(0, 1, 0);

  window.PLACE_SPECIES = window.PLACE_SPECIES || {};

  // =========================================================================
  // SHARED GEOMETRY, MATERIAL & TEXTURE HELPERS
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

  function cyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    return mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat, x, y, z);
  }

  function strut(pA, pB, radius, mat, radialSegs = 6) {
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

  function rawRockGeo(detail, seed, strataAmp = 0.06, ridgeAmp = 0.11) {
    if (HP && HP.createDisplacedRock) {
      return raw(() => HP.createDisplacedRock(1.0, detail, seed, strataAmp, ridgeAmp));
    }
    return raw(() => new THREE.DodecahedronGeometry(1.0, 1));
  }

  function makeBevelUnitGeo() {
    if (HP && HP.createBeveledBox) {
      return raw(() => HP.createBeveledBox(1, 1, 1, 0.12, 1));
    }
    return raw(() => new THREE.BoxGeometry(1, 1, 1));
  }

  function makeWaterMat(hex = "#2a7788", seed = 910, opts = {}) {
    const tex = makeWaterTexture(hex, { seed, repX: opts.repX || 2, repY: opts.repY || 2 });
    const Ctor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const cfg = {
      map: tex,
      color: opts.tint || 0xffffff,
      roughness: opts.roughness ?? 0.09,
      metalness: opts.metalness ?? 0.06,
      transparent: opts.transparent ?? true,
      opacity: opts.opacity ?? 0.88
    };
    if (THREE.MeshPhysicalMaterial) {
      cfg.clearcoat = 0.96;
      cfg.clearcoatRoughness = 0.05;
    }
    return new Ctor(cfg);
  }

  function makeGlassMat(hex = 0x9bd0e4, emissive = 0x000000, emissiveIntensity = 0) {
    const Ctor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const cfg = {
      color: hex,
      emissive,
      emissiveIntensity,
      roughness: 0.1,
      metalness: 0.08
    };
    if (THREE.MeshPhysicalMaterial) {
      cfg.clearcoat = 0.96;
      cfg.clearcoatRoughness = 0.05;
    }
    return new Ctor(cfg);
  }

  // Gable triangular infill tucked strictly below roof peak & slopes (zero clipping)
  function makeGableInfill(wallW, wallD, roofW, overhang, roofH, mat, yBase, tuck = 0.11) {
    const hwRoof = roofW * 0.5 + overhang;
    const hw = Math.min(wallW * 0.5 - 0.015, hwRoof - 0.13);
    const yEdge = Math.max(0.0, roofH * (1 - hw / hwRoof) - tuck);
    const yPeak = Math.max(yEdge + 0.04, roofH - tuck);
    const s = new THREE.Shape();
    s.moveTo(-hw, -0.025);
    s.lineTo(hw, -0.025);
    s.lineTo(hw, yEdge);
    s.lineTo(0, yPeak);
    s.lineTo(-hw, yEdge);
    s.closePath();
    const depth = Math.max(0.04, wallD - 0.008);
    const geo = raw(() => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }));
    geo.translate(0, 0, -depth * 0.5);
    return mesh(geo, mat, 0, yBase, 0);
  }

  // Gambrel polygonal infill tucked strictly below 4-slope gambrel roof
  function makeGambrelInfill(wallW, wallD, roofW, overhang, h1, h2, mat, yBase, tuck = 0.11) {
    const hwRoof = roofW * 0.5 + overhang;
    const midX = roofW * 0.30;
    const hw = Math.min(wallW * 0.5 - 0.015, hwRoof - 0.12);
    const yEdge = hw <= midX
      ? h1 + h2 * (1 - hw / Math.max(0.01, midX)) - tuck
      : h1 * ((hwRoof - hw) / Math.max(0.01, hwRoof - midX)) - tuck;
    const s = new THREE.Shape();
    s.moveTo(-hw, -0.025);
    s.lineTo(hw, -0.025);
    s.lineTo(hw, Math.max(0, yEdge));
    if (hw > midX) s.lineTo(midX - 0.02, Math.max(0.04, h1 - tuck));
    s.lineTo(0, Math.max(0.08, h1 + h2 - tuck));
    if (hw > midX) s.lineTo(-midX + 0.02, Math.max(0.04, h1 - tuck));
    s.lineTo(-hw, Math.max(0, yEdge));
    s.closePath();
    const depth = Math.max(0.04, wallD - 0.008);
    const geo = raw(() => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }));
    geo.translate(0, 0, -depth * 0.5);
    return mesh(geo, mat, 0, yBase, 0);
  }

  // Courtyarded grass + soil/gravel terrain texture
  function makeYardTex(opts = {}) {
    const r = mulberry32(opts.seed || 1401);
    const grass = opts.grass || "#4f7533";
    const dirt = opts.dirt || "#8e7554";
    const cx = opts.cx ?? 256;
    const cy = opts.cy ?? 300;
    const rx = opts.rx ?? 140;
    const ry = opts.ry ?? 135;
    return makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = grass;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = r() < 0.48 ? "rgba(130,174,72,0.22)" : "rgba(30,54,18,0.18)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2 + r() * 6, 1.2 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / Math.max(1, rx));
      const g = ctx.createRadialGradient(0, 0, rx * 0.28, 0, 0, rx);
      g.addColorStop(0, dirt);
      g.addColorStop(0.7, dirt);
      g.addColorStop(1, "rgba(142,117,84,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      for (let i = 0; i < 950; i++) {
        const px = r() * w;
        const py = r() * h;
        const dx = (px - cx) / Math.max(1, rx);
        const dy = (py - cy) / Math.max(1, ry);
        if (dx * dx + dy * dy < 0.85) {
          ctx.fillStyle = r() < 0.5 ? "rgba(42,32,22,0.18)" : "rgba(218,195,160,0.16)";
          ctx.beginPath();
          ctx.arc(px, py, 1 + r() * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }

  function makeBrickTex(baseHex = "#b86b42", mortarHex = "#d8cbb8", seed = 1410, repX = 2, repY = 2) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = mortarHex;
      ctx.fillRect(0, 0, w, h);
      const rows = 10, cols = 5;
      const rh = h / rows, cw = w / cols;
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * (cw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const x = col * cw + off + 2;
          const y = row * rh + 2;
          ctx.fillStyle = baseHex;
          ctx.fillRect(x, y, cw - 4, rh - 4);
          const d = (r() - 0.5) * 0.28;
          ctx.fillStyle = d > 0 ? `rgba(255,235,205,${d})` : `rgba(45,18,10,${-d})`;
          ctx.fillRect(x, y, cw - 4, rh - 4);
        }
      }
    }, repX, repY);
  }

  function makeStripeTex(colA, colB, stripes = 12, horizontal = false) {
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      const step = (horizontal ? h : w) / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? colA : colB;
        if (horizontal) ctx.fillRect(0, i * step, w, step + 0.5);
        else ctx.fillRect(i * step, 0, step + 0.5, h);
      }
      ctx.fillStyle = "rgba(0,0,0,0.06)";
      for (let i = 0; i < 180; i += 4) ctx.fillRect(0, i * 1.42, w, 1);
    });
  }

  function makeStrawTex(baseHex = "#d1a33f", seed = 1420) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 850; i++) {
        ctx.strokeStyle = r() < 0.5 ? "rgba(255,232,148,0.45)" : "rgba(116,80,22,0.38)";
        ctx.lineWidth = 1.2 + r() * 1.4;
        const x = r() * w, y = r() * h, ang = (r() - 0.5) * 0.9, len = 10 + r() * 24;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        ctx.stroke();
      }
    }, 2, 2);
  }

  function makeStuccoTex(baseHex = "#efe5d2", seed = 1430) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(120,102,78,0.06)" : "rgba(255,255,250,0.08)";
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, 1 + r() * 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 2);
  }

  function makeSignTex(bgHex, borderHex, textHex, lines, iconFn) {
    return makeCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = borderHex;
      ctx.lineWidth = 8;
      ctx.beginPath();
      safeRoundRect(ctx, 8, 8, w - 16, h - 16, 12);
      ctx.stroke();
      if (iconFn) iconFn(ctx, w, h);
      ctx.fillStyle = textHex;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (lines.length === 1) {
        ctx.font = "bold 36px Georgia, serif";
        ctx.fillText(lines[0], w * 0.5, h * 0.52);
      } else {
        ctx.font = "bold 28px Georgia, serif";
        ctx.fillText(lines[0], w * 0.5, h * 0.36);
        ctx.font = "bold 22px Georgia, serif";
        ctx.fillText(lines[1], w * 0.5, h * 0.70);
      }
    });
  }

  function addCornerTrims(grp, w, h, d, yCenter, t, mat) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        grp.add(box(t, h, t, mat, sx * (w * 0.5), yCenter, sz * (d * 0.5)));
      }
    }
  }

  function addArchedDoor(grp, w, h, frameMat, doorMat, ironMat, x, yBot, z, rotY = 0) {
    const dg = new THREE.Group();
    dg.position.set(x, yBot, z);
    dg.rotation.y = rotY;
    const archR = w * 0.44;
    const rectH = Math.max(0.18, h - archR);
    const frameS = new THREE.Shape();
    const fw = w * 0.52;
    frameS.moveTo(-fw, 0);
    frameS.lineTo(fw, 0);
    frameS.lineTo(fw, rectH);
    frameS.absarc(0, rectH, fw, 0, Math.PI, false);
    frameS.closePath();
    dg.add(mesh(raw(() => new THREE.ExtrudeGeometry(frameS, { depth: 0.08, bevelEnabled: false })), frameMat, 0, 0, -0.02));
    const leafS = new THREE.Shape();
    leafS.moveTo(-archR, 0.01);
    leafS.lineTo(archR, 0.01);
    leafS.lineTo(archR, rectH);
    leafS.absarc(0, rectH, archR, 0, Math.PI, false);
    leafS.closePath();
    dg.add(mesh(raw(() => new THREE.ExtrudeGeometry(leafS, { depth: 0.04, bevelEnabled: false })), doorMat, 0, 0, 0.03));
    dg.add(rawBox(0.022, h - 0.08, 0.02, frameMat, 0, (h - 0.04) * 0.5, 0.068));
    for (const sy of [0.26, 0.62]) {
      for (const sx of [-1, 1]) {
        dg.add(rawBox(w * 0.24, 0.026, 0.018, ironMat, sx * (w * 0.30), h * sy, 0.075));
      }
    }
    dg.add(mesh(raw(() => new THREE.TorusGeometry(0.028, 0.008, 6, 12)), ironMat, 0.08, h * 0.45, 0.082));
    dg.add(mesh(raw(() => new THREE.TorusGeometry(0.028, 0.008, 6, 12)), ironMat, -0.08, h * 0.45, 0.082));
    grp.add(dg);
  }

  function addStripedAwning(grp, w, depth, drop, texMat, trimMat, x, yTop, zBack) {
    const ag = new THREE.Group();
    ag.position.set(x, yTop, zBack);
    const slopeLen = Math.hypot(depth, drop);
    const angle = Math.atan2(drop, depth);
    const panel = mesh(raw(() => new THREE.BoxGeometry(w, 0.036, slopeLen)), texMat, 0, -drop * 0.5, depth * 0.5);
    panel.rotation.x = angle;
    ag.add(panel);
    // Scalloped front valence
    const scCount = Math.max(5, Math.round(w / 0.2));
    const scW = w / scCount;
    const scGeo = raw(() => new THREE.CylinderGeometry(scW * 0.49, scW * 0.49, 0.03, 10, 1, false, 0, Math.PI));
    scGeo.rotateZ(Math.PI / 2);
    scGeo.rotateY(Math.PI / 2);
    const scInst = new THREE.InstancedMesh(scGeo, texMat, scCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < scCount; i++) {
      dummy.position.set(-w * 0.5 + (i + 0.5) * scW, -drop - 0.015, depth);
      dummy.rotation.set(Math.PI, 0, 0);
      dummy.scale.set(1, 0.9, 1);
      dummy.updateMatrix();
      scInst.setMatrixAt(i, dummy.matrix);
    }
    scInst.instanceMatrix.needsUpdate = true;
    ag.add(scInst);
    // Side triangular side curtains + slim rod braces
    const tri = new THREE.Shape();
    tri.moveTo(0, 0);
    tri.lineTo(depth, -drop);
    tri.lineTo(0, -drop);
    tri.closePath();
    const triGeo = raw(() => new THREE.ExtrudeGeometry(tri, { depth: 0.02, bevelEnabled: false }));
    triGeo.rotateY(-Math.PI / 2);
    for (const sx of [-1, 1]) {
      ag.add(mesh(triGeo, texMat, sx * (w * 0.495), 0, 0));
      ag.add(strut(new THREE.Vector3(sx * (w * 0.47), -drop - 0.24, 0.01), new THREE.Vector3(sx * (w * 0.47), -drop, depth * 0.92), 0.014, trimMat, 6));
    }
    grp.add(ag);
  }

  function addHandwheel(grp, radius, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.set(rx, ry, rz);
    wg.add(mesh(raw(() => new THREE.TorusGeometry(radius, radius * 0.14, 8, 18)), mat));
    wg.add(mesh(raw(() => new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, radius * 0.28, 10)), mat));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sp = mesh(raw(() => new THREE.CylinderGeometry(radius * 0.08, radius * 0.09, radius * 1.85, 6)), mat);
      sp.rotation.z = a + Math.PI * 0.5;
      wg.add(sp);
    }
    wg.children[0].rotation.x = Math.PI * 0.5;
    wg.children.forEach((c, i) => {
      if (i >= 2) {
        const a = ((i - 2) / 5) * Math.PI * 2;
        c.rotation.set(0, a, Math.PI * 0.5);
      }
    });
    grp.add(wg);
    return wg;
  }

  function addSack(grp, mat, twineMat, x, y, z, sx = 0.22, sy = 0.28, sz = 0.16, rotY = 0) {
    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    sg.rotation.y = rotY;
    const body = mesh(raw(() => new THREE.SphereGeometry(1, 12, 9)), mat, 0, sy * 0.52, 0);
    body.scale.set(sx, sy * 0.62, sz);
    sg.add(body);
    const neck = mesh(raw(() => new THREE.TorusGeometry(sx * 0.34, 0.014, 6, 12)), twineMat, 0, sy * 1.05, 0);
    neck.rotation.x = Math.PI * 0.5;
    sg.add(neck);
    const flare = mesh(raw(() => new THREE.ConeGeometry(sx * 0.42, sy * 0.22, 10)), mat, 0, sy * 1.15, 0);
    flare.rotation.x = Math.PI;
    sg.add(flare);
    grp.add(sg);
  }

  function addCattailCluster(grp, windClusters, x, y, z, count, seed) {
    const r = mulberry32(seed);
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x3f6e2d, roughness: 0.78 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.9 });
    const bladeGeo = raw(() => new THREE.ConeGeometry(0.018, 1.0, 4));
    bladeGeo.translate(0, 0.5, 0);
    for (let i = 0; i < count; i++) {
      const ox = (r() - 0.5) * 0.26;
      const oz = (r() - 0.5) * 0.26;
      const h = 0.45 + r() * 0.42;
      const b = mesh(bladeGeo, stalkMat, ox, 0, oz);
      b.scale.set(1, h, 0.45);
      b.rotation.set((r() - 0.5) * 0.28, r() * Math.PI, (r() - 0.5) * 0.28);
      cg.add(b);
      if (i % 2 === 0) {
        const stem = mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.011, h * 1.05, 5)), stalkMat, ox, h * 0.5, oz);
        const tiltX = (r() - 0.5) * 0.14;
        const tiltZ = (r() - 0.5) * 0.14;
        stem.rotation.set(tiltX, 0, tiltZ);
        cg.add(stem);
        const head = mesh(raw(() => new THREE.CapsuleGeometry(0.022, 0.11, 4, 8)), headMat, ox + tiltZ * h * 0.42, h * 0.88, oz + tiltX * h * 0.42);
        head.rotation.set(tiltX, 0, tiltZ);
        cg.add(head);
      }
    }
    grp.add(cg);
    windClusters.push({ group: cg, baseQuat: cg.quaternion.clone(), phase: r() * Math.PI * 2, amp: 0.055 });
  }

  function addPerimeterGrass(grp, rx, rz, minDistX, minDistZ, count, seed, yBase = GROUND_Y) {
    const r = mulberry32(seed);
    const bladeGeo = raw(() => new THREE.ConeGeometry(0.02, 0.15, 4));
    bladeGeo.translate(0, 0.075, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5c8938, roughness: 0.86 });
    const inst = new THREE.InstancedMesh(bladeGeo, mat, count);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 8) {
      tries++;
      const x = (r() * 2 - 1) * (rx - 0.22);
      const z = (r() * 2 - 1) * (rz - 0.22);
      if (Math.abs(x) < minDistX && Math.abs(z) < minDistZ) continue;
      dummy.position.set(x, yBase - 0.01, z);
      dummy.rotation.set((r() - 0.5) * 0.4, r() * Math.PI, (r() - 0.5) * 0.4);
      const s = 0.65 + r() * 0.9;
      dummy.scale.set(s, s * (0.75 + r() * 0.7), s);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);
      col.setHSL(0.24 + (r() - 0.5) * 0.05, 0.42 + r() * 0.14, 0.34 + r() * 0.14);
      inst.setColorAt(placed, col);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    grp.add(inst);
  }

  function addScatteredPebbles(grp, cx, cz, rx, rz, count, seed, yBase = GROUND_Y, baseHex = 0x8a8478, sizeRange = [0.024, 0.058]) {
    const r = mulberry32(seed);
    const geo = rawRockGeo(2, seed + 7, 0.05, 0.09);
    const mat = new THREE.MeshStandardMaterial({ color: baseHex, roughness: 0.88 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r());
      const x = cx + Math.cos(a) * rx * d;
      const z = cz + Math.sin(a) * rz * d;
      const s = sizeRange[0] + r() * (sizeRange[1] - sizeRange[0]);
      dummy.position.set(x, yBase + s * 0.22, z);
      dummy.rotation.set(r() * 3, r() * 3, r() * 3);
      dummy.scale.set(s * (0.85 + r() * 0.5), s * (0.45 + r() * 0.3), s * (0.8 + r() * 0.5));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const sh = 0.76 + r() * 0.38;
      col.setRGB(sh, sh * (0.96 + r() * 0.06), sh * (0.9 + r() * 0.08));
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    grp.add(inst);
  }

  function addBarrelPlanter(grp, x, y, z, bloomColors, seed) {
    const r = mulberry32(seed);
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#7e5332", { seed, boards: 10 }), roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x35393d, roughness: 0.48, metalness: 0.72 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2a1b, roughness: 0.96 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e782e, roughness: 0.76 });
    bg.add(cyl(0.22, 0.18, 0.34, 14, woodMat, 0, 0.17, 0));
    for (const hy of [0.08, 0.27]) {
      const hoop = mesh(raw(() => new THREE.TorusGeometry(hy > 0.2 ? 0.214 : 0.192, 0.011, 6, 18)), ironMat, 0, hy, 0);
      hoop.rotation.x = Math.PI * 0.5;
      bg.add(hoop);
    }
    bg.add(cyl(0.2, 0.2, 0.04, 12, soilMat, 0, 0.32, 0));
    const leafGeo = raw(() => new THREE.SphereGeometry(0.065, 7, 5));
    const bloomGeo = raw(() => new THREE.SphereGeometry(0.036, 6, 5));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rad = 0.06 + r() * 0.11;
      const l = mesh(leafGeo, leafMat, Math.cos(a) * rad, 0.36 + r() * 0.05, Math.sin(a) * rad);
      l.scale.set(1.2, 0.65, 1.0);
      bg.add(l);
      const bm = new THREE.MeshStandardMaterial({ color: bloomColors[i % bloomColors.length], roughness: 0.62 });
      bg.add(mesh(bloomGeo, bm, Math.cos(a) * rad * 0.95, 0.42 + r() * 0.06, Math.sin(a) * rad * 0.95));
    }
    grp.add(bg);
  }

  function addSmokePlume(grp, idleParts, x, y, z, scale = 1, tint = 0xf2eee9) {
    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95, transparent: true, opacity: 0.64 });
    const puffs = [
      [0, 0.12, 0, 0.10],
      [0.06, 0.31, -0.04, 0.14],
      [-0.04, 0.52, 0.05, 0.18],
      [0.09, 0.76, 0.02, 0.21],
      [0.02, 1.02, -0.06, 0.16]
    ];
    const pGeo = raw(() => new THREE.SphereGeometry(1, 10, 8));
    puffs.forEach(([px, py, pz, pr]) => {
      const m = mesh(pGeo, mat, px * scale, py * scale, pz * scale);
      m.scale.setScalar(pr * scale);
      m.castShadow = false;
      sg.add(m);
    });
    grp.add(sg);
    idleParts.push({ mesh: sg, axis: "y", base: 0, spin: 0.38 });
  }

  function addWoodCrate(grp, woodMat, fruitColor, x, y, z, rotY = 0, seed = 1500) {
    const r = mulberry32(seed);
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    cg.rotation.y = rotY;
    const cw = 0.42, ch = 0.25, cd = 0.31;
    cg.add(rawBox(cw, 0.024, cd, woodMat, 0, 0.012, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cg.add(rawBox(0.032, ch, 0.032, woodMat, sx * (cw * 0.46), ch * 0.5, sz * (cd * 0.45)));
      }
    }
    for (const sy of [0.07, 0.145, 0.22]) {
      for (const sz of [-1, 1]) cg.add(rawBox(cw, 0.05, 0.018, woodMat, 0, sy, sz * (cd * 0.49)));
      for (const sx of [-1, 1]) cg.add(rawBox(0.018, 0.05, cd, woodMat, sx * (cw * 0.49), sy, 0));
    }
    if (fruitColor !== null) {
      const fGeo = raw(() => new THREE.SphereGeometry(0.038, 7, 6));
      const fMat = new THREE.MeshStandardMaterial({ color: fruitColor, roughness: 0.36 });
      const count = 14;
      const inst = new THREE.InstancedMesh(fGeo, fMat, count);
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const fx = -0.14 + (i % 5) * 0.07 + (r() - 0.5) * 0.018;
        const fz = -0.08 + Math.floor(i / 5) * 0.08 + (r() - 0.5) * 0.018;
        const fy = 0.21 + (i >= 10 ? 0.045 : 0) + (r() - 0.5) * 0.015;
        dummy.position.set(fx, fy, fz);
        dummy.scale.setScalar(0.85 + r() * 0.35);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        col.set(fruitColor).offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.08);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      cg.add(inst);
    }
    grp.add(cg);
  }

  function addPallet(grp, woodMat, x, y, z, rotY = 0) {
    const pg = new THREE.Group();
    pg.position.set(x, y, z);
    pg.rotation.y = rotY;
    for (const sz of [-0.36, 0, 0.36]) pg.add(rawBox(0.96, 0.075, 0.075, woodMat, 0, 0.0375, sz));
    for (let i = 0; i < 6; i++) {
      pg.add(rawBox(0.13, 0.024, 0.86, woodMat, -0.4 + i * 0.16, 0.088, 0));
    }
    grp.add(pg);
  }

  function addLouverVent(grp, w, h, frameMat, slatMat, x, y, z, rotY = 0) {
    const vg = new THREE.Group();
    vg.position.set(x, y, z);
    vg.rotation.y = rotY;
    vg.add(rawBox(w, h, 0.04, frameMat, 0, 0, 0));
    const n = Math.max(4, Math.round(h / 0.06));
    for (let i = 0; i < n; i++) {
      const sl = rawBox(w * 0.84, 0.024, 0.045, slatMat, 0, -h * 0.38 + (i / (n - 1)) * h * 0.76, 0.015);
      sl.rotation.x = 0.45;
      vg.add(sl);
    }
    grp.add(vg);
  }

  // =========================================================================
  // 1. PIGSTY
  // =========================================================================
  function buildPigsty() {
    const group = new THREE.Group();
    const windClusters = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2001, dirt: "#7f6244", cx: 256, cy: 332, rx: 168, ry: 145 }),
      roughness: 0.95
    });
    group.add(createTerrainPad(2.45, 2.55, { mat: padMat, seed: 2002 }));

    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#866444", { seed: 2003, horizontal: true, boards: 7, repX: 2 }), roughness: 0.88 });
    const darkWood = new THREE.MeshStandardMaterial({ map: makePlankTexture("#5c422a", { seed: 2004, boards: 6 }), roughness: 0.9 });
    const fenceMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#94714e", { seed: 2005, boards: 6 }), roughness: 0.87 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#6d4c3b", { seed: 2006, repX: 2, repY: 2 }), roughness: 0.84 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#888176", { seed: 2007, repX: 2, repY: 1 }), roughness: 0.92 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x35383c, roughness: 0.5, metalness: 0.72 });
    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTex("#d8ab44", 2008), roughness: 0.94 });

    // Low weathered timber shed (back half z = -0.82)
    const sw = 2.9, sd = 1.65, sh = 1.24, sz = -0.78;
    group.add(box(sw + 0.16, 0.22, sd + 0.16, stoneMat, 0, GROUND_Y + 0.05, sz));
    // Back, left, right walls & split front wall leaving cozy pig entryway
    group.add(box(sw, sh, 0.14, woodMat, 0, GROUND_Y + 0.16 + sh * 0.5, sz - sd * 0.5 + 0.07));
    group.add(box(0.14, sh, sd, woodMat, -sw * 0.5 + 0.07, GROUND_Y + 0.16 + sh * 0.5, sz));
    group.add(box(0.14, sh, sd, woodMat, sw * 0.5 - 0.07, GROUND_Y + 0.16 + sh * 0.5, sz));
    group.add(box(1.12, sh, 0.14, woodMat, -0.89, GROUND_Y + 0.16 + sh * 0.5, sz + sd * 0.5 - 0.07));
    group.add(box(0.72, sh, 0.14, woodMat, 1.09, GROUND_Y + 0.16 + sh * 0.5, sz + sd * 0.5 - 0.07));
    group.add(box(1.08, 0.34, 0.14, woodMat, 0.20, GROUND_Y + 0.16 + sh - 0.17, sz + sd * 0.5 - 0.07));
    // Door jamb trim & dark cozy shed interior bed
    group.add(box(sw - 0.22, 0.08, sd - 0.22, strawMat, 0, GROUND_Y + 0.18, sz));
    group.add(box(0.1, 0.94, 0.18, darkWood, -0.32, GROUND_Y + 0.62, sz + sd * 0.5 - 0.05));
    group.add(box(0.1, 0.94, 0.18, darkWood, 0.72, GROUND_Y + 0.62, sz + sd * 0.5 - 0.05));
    group.add(box(1.16, 0.1, 0.18, darkWood, 0.20, GROUND_Y + 1.07, sz + sd * 0.5 - 0.05));
    addCornerTrims(group, sw, sh, sd, GROUND_Y + 0.16 + sh * 0.5, 0.12, darkWood);
    group.children.slice(-4).forEach((c) => { c.position.z += sz; });
    // Small front shuttered window
    group.add(createFramedWindow(0.46, 0.42, darkWood, makeGlassMat(0x52646f)));
    group.children[group.children.length - 1].position.set(-0.89, GROUND_Y + 0.86, sz + sd * 0.5 + 0.02);

    // Gable roof rotated so ridge runs along X (front eave overhangs pen)
    const wallTop = GROUND_Y + 0.16 + sh;
    const roofGrp = new THREE.Group();
    roofGrp.position.set(0, wallTop, sz);
    roofGrp.rotation.y = Math.PI * 0.5;
    roofGrp.add(createGableRoof(sd, sw, 0.82, 0.34, roofMat, darkWood));
    roofGrp.add(makeGableInfill(sd, sw, sd, 0.34, 0.82, woodMat, 0, 0.11));
    group.add(roofGrp);
    // Horizontal belly bands on side gables
    for (const sx of [-1, 1]) group.add(box(0.06, 0.08, sd + 0.04, darkWood, sx * (sw * 0.5), wallTop, sz));
    // Front support posts under roof overhang
    for (const px of [-1.42, 1.42]) {
      group.add(box(0.11, sh, 0.11, darkWood, px, GROUND_Y + 0.16 + sh * 0.5, sz + sd * 0.5 + 0.2));
    }

    // Plank-fenced front pen (z from 0.05 to 1.88, x from -1.58 to 1.58)
    const penFront = 1.86, penX = 1.56;
    group.add(createFenceRun(-penX, 0.06, -penX, penFront, GROUND_Y, 3, fenceMat, { postH: 0.78, postR: 0.058, rails: 3 }));
    group.add(createFenceRun(penX, 0.06, penX, penFront, GROUND_Y, 3, fenceMat, { postH: 0.78, postR: 0.058, rails: 3 }));
    group.add(createFenceRun(-penX, penFront, -0.34, penFront, GROUND_Y, 2, fenceMat, { postH: 0.78, postR: 0.058, rails: 3 }));
    group.add(createFenceRun(0.58, penFront, penX, penFront, GROUND_Y, 2, fenceMat, { postH: 0.78, postR: 0.058, rails: 3 }));
    // Latched plank gate slightly ajar
    const gate = new THREE.Group();
    gate.position.set(-0.32, GROUND_Y, penFront);
    gate.rotation.y = 0.18;
    for (const gy of [0.24, 0.45, 0.66]) gate.add(box(0.86, 0.09, 0.036, fenceMat, 0.43, gy, 0));
    gate.add(box(0.075, 0.68, 0.05, darkWood, 0.06, 0.44, 0));
    gate.add(box(0.075, 0.68, 0.05, darkWood, 0.80, 0.44, 0));
    gate.add(strut(new THREE.Vector3(0.08, 0.24, 0.025), new THREE.Vector3(0.78, 0.66, 0.025), 0.028, darkWood, 6));
    for (const hy of [0.26, 0.64]) gate.add(rawBox(0.22, 0.036, 0.055, ironMat, 0.09, hy, 0.01));
    gate.add(rawBox(0.16, 0.032, 0.04, ironMat, 0.84, 0.56, 0.032));
    gate.add(mesh(raw(() => new THREE.CylinderGeometry(0.016, 0.016, 0.14, 8)), ironMat, 0.89, 0.52, 0.04));
    group.add(gate);

    // Glossy dark muddy wallow pool
    const mudBankMat = new THREE.MeshStandardMaterial({ map: makeSoilTexture("#553b25", { seed: 2009 }), roughness: 0.84 });
    const Ctor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const mudMat = new Ctor({
      color: 0x3b2616,
      roughness: 0.08,
      metalness: 0.05,
      ...(THREE.MeshPhysicalMaterial ? { clearcoat: 0.96, clearcoatRoughness: 0.06 } : {})
    });
    const bank = mesh(new THREE.TorusGeometry(0.66, 0.12, 10, 24), mudBankMat, -0.58, GROUND_Y + 0.015, 1.02);
    bank.rotation.x = Math.PI * 0.5;
    bank.scale.set(1.18, 0.84, 0.48);
    group.add(bank);
    const mudPool = mesh(new THREE.CylinderGeometry(0.65, 0.62, 0.04, 24), mudMat, -0.58, GROUND_Y + 0.025, 1.02);
    mudPool.scale.set(1.16, 1, 0.82);
    group.add(mudPool);
    for (let i = 0; i < 3; i++) {
      const rip = mesh(raw(() => new THREE.TorusGeometry(0.18 + i * 0.16, 0.009, 6, 18)), mudMat, -0.66 + i * 0.08, GROUND_Y + 0.046, 0.98);
      rip.rotation.x = Math.PI * 0.5;
      group.add(rip);
    }

    // Wooden V-shaped feed trough with oatmeal mash
    const tg = new THREE.Group();
    tg.position.set(0.84, GROUND_Y, 1.18);
    tg.rotation.y = -0.18;
    const sL = box(0.92, 0.24, 0.04, darkWood, 0, 0.14, -0.13);
    sL.rotation.x = 0.34;
    const sR = box(0.92, 0.24, 0.04, darkWood, 0, 0.14, 0.13);
    sR.rotation.x = -0.34;
    tg.add(sL, sR, box(0.9, 0.04, 0.22, darkWood, 0, 0.05, 0));
    for (const sx of [-0.45, 0.45]) tg.add(box(0.05, 0.28, 0.38, woodMat, sx, 0.14, 0));
    for (const sx of [-0.16, 0.16]) tg.add(rawBox(0.032, 0.032, 0.32, ironMat, sx, 0.25, 0));
    const mashMat = new THREE.MeshStandardMaterial({ color: 0xc8a46e, roughness: 0.52 });
    tg.add(rawBox(0.82, 0.06, 0.24, mashMat, 0, 0.17, 0));
    group.add(tg);

    // Cozy golden straw corner mound + instanced loose straws
    const mound = mesh(new THREE.SphereGeometry(0.56, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), strawMat, 1.0, GROUND_Y - 0.02, 0.44);
    mound.scale.set(0.95, 0.52, 0.82);
    group.add(mound);
    const r = mulberry32(2012);
    const stalkGeo = raw(() => new THREE.CylinderGeometry(0.008, 0.008, 0.26, 4));
    const strawInst = new THREE.InstancedMesh(stalkGeo, strawMat, 55);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 55; i++) {
      dummy.position.set(0.98 + (r() - 0.5) * 0.82, GROUND_Y + 0.06 + r() * 0.22, 0.44 + (r() - 0.5) * 0.68);
      dummy.rotation.set(Math.PI * 0.5 + (r() - 0.5) * 0.6, r() * Math.PI, (r() - 0.5) * 0.6);
      dummy.updateMatrix();
      strawInst.setMatrixAt(i, dummy.matrix);
    }
    strawInst.instanceMatrix.needsUpdate = true;
    group.add(strawInst);

    // Side water bucket
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.35, metalness: 0.78 });
    group.add(cyl(0.14, 0.1, 0.24, 14, metalMat, 1.24, GROUND_Y + 0.12, 1.56));
    addScatteredPebbles(group, 0, 1.1, 1.75, 0.95, 36, 2015, GROUND_Y, 0x766c5f, [0.025, 0.055]);
    addPerimeterGrass(group, 2.35, 2.45, 1.65, 1.92, 95, 2018);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. DAIRY BARN
  // =========================================================================
  function buildDairyBarn() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2021, dirt: "#96856c", cx: 265, cy: 318, rx: 165, ry: 150 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.75, 2.75, { mat: padMat, seed: 2022 }));

    const wallMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#486980", { seed: 2023, boards: 11, repX: 2 }), roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.66 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#3c434d", { seed: 2024, repX: 2, repY: 2 }), roughness: 0.8 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#8c8982", { seed: 2025, repX: 3, repY: 1 }), roughness: 0.92 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xb4b3ad, roughness: 0.88 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xdce4ea, roughness: 0.18, metalness: 0.92 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x333940, roughness: 0.45, metalness: 0.78 });
    const glassMat = makeGlassMat(0x8bc6dc, 0xffd28a, 0.25);

    const bw = 2.65, bd = 3.15, bh = 1.62, bx = -0.46;
    // Stone foundation
    group.add(box(bw + 0.18, 0.42, bd + 0.18, stoneMat, bx, GROUND_Y + 0.16, 0));
    group.add(box(bw + 0.24, 0.07, bd + 0.24, concMat, bx, GROUND_Y + 0.38, 0));
    // Main slate-blue timber walls
    const wallY0 = GROUND_Y + 0.4;
    group.add(box(bw, bh, bd, wallMat, bx, wallY0 + bh * 0.5, 0));
    addCornerTrims(group, bw, bh, bd, wallY0 + bh * 0.5, 0.13, trimMat);
    group.children.slice(-4).forEach((c) => { c.position.x += bx; });
    const wallTop = wallY0 + bh;
    group.add(box(bw + 0.1, 0.09, bd + 0.1, trimMat, bx, wallTop, 0));

    // Crisp Dutch gambrel roof + tucked gambrel infill
    const roofG = new THREE.Group();
    roofG.position.set(bx, wallTop, 0);
    roofG.add(createGambrelRoof(bw, bd, 0.92, 0.62, 0.26, roofMat, trimMat));
    roofG.add(makeGambrelInfill(bw, bd, bw, 0.26, 0.92, 0.62, wallMat, 0, 0.11));
    group.add(roofG);

    // Rooftop cupola with louvers, mini hip roof & brass vane
    const cupY = wallTop + 1.5;
    const cup = new THREE.Group();
    cup.position.set(bx, cupY, 0);
    cup.add(box(0.66, 0.18, 0.66, trimMat, 0, 0.09, 0));
    cup.add(box(0.56, 0.48, 0.56, wallMat, 0, 0.40, 0));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      addLouverVent(cup, 0.34, 0.30, trimMat, ironMat, Math.sin(a) * 0.28, 0.40, Math.cos(a) * 0.28, a);
    }
    const cupCap = cyl(0.03, 0.56, 0.42, 4, roofMat, 0, 0.83, 0);
    cupCap.rotation.y = Math.PI * 0.25;
    cup.add(cupCap);
    const vane = new THREE.Group();
    vane.position.set(0, 1.08, 0);
    vane.add(cyl(0.015, 0.018, 0.34, 8, ironMat, 0, 0.14, 0));
    vane.add(rawBox(0.38, 0.024, 0.018, ironMat, 0, 0.26, 0));
    vane.add(mesh(raw(() => new THREE.ConeGeometry(0.045, 0.1, 4)), ironMat, 0.2, 0.26, 0));
    vane.children[2].rotation.z = -Math.PI * 0.5;
    cup.add(vane);
    idleParts.push({ mesh: vane, axis: "y", base: 0.3, amp: 0.22, freq: 0.65, phase: 0.4 });
    group.add(cup);

    // Recessed arched milking parlor double doors on front (+Z) + hayloft door
    addArchedDoor(group, 1.18, 1.38, trimMat, new THREE.MeshStandardMaterial({ color: 0x3a566b, roughness: 0.72 }), ironMat, bx, wallY0, bd * 0.5 + 0.01, 0);
    group.add(box(1.38, 0.14, 0.42, concMat, bx, GROUND_Y + 0.07, bd * 0.5 + 0.25));
    // White loft door & decorative hood above front door
    group.add(box(0.68, 0.64, 0.07, trimMat, bx, wallTop + 0.58, bd * 0.5 + 0.01));
    group.add(box(0.56, 0.52, 0.05, wallMat, bx, wallTop + 0.58, bd * 0.5 + 0.035));
    group.add(strut(new THREE.Vector3(bx - 0.24, wallTop + 0.34, bd * 0.5 + 0.06), new THREE.Vector3(bx + 0.24, wallTop + 0.82, bd * 0.5 + 0.06), 0.022, trimMat, 4));
    group.add(strut(new THREE.Vector3(bx + 0.24, wallTop + 0.34, bd * 0.5 + 0.06), new THREE.Vector3(bx - 0.24, wallTop + 0.82, bd * 0.5 + 0.06), 0.022, trimMat, 4));

    // Clearcoat framed windows along both side walls & front cheeks
    for (const wz of [-0.95, 0, 0.95]) {
      const wL = createFramedWindow(0.48, 0.56, trimMat, glassMat);
      wL.position.set(bx - bw * 0.5 - 0.02, wallY0 + 0.96, wz);
      wL.rotation.y = -Math.PI * 0.5;
      group.add(wL);
      const wR = createFramedWindow(0.48, 0.56, trimMat, glassMat);
      wR.position.set(bx + bw * 0.5 + 0.02, wallY0 + 0.98, wz);
      wR.rotation.y = Math.PI * 0.5;
      group.add(wR);
    }
    for (const sx of [-1, 1]) {
      const wf = createFramedWindow(0.42, 0.5, trimMat, glassMat);
      wf.position.set(bx + sx * 0.94, wallY0 + 0.96, bd * 0.5 + 0.02);
      group.add(wf);
    }

    // Gleaming horizontal stainless steel cylindrical bulk milk tank on exterior concrete pad (+X)
    const tx = 1.54, tz = 0.08;
    group.add(box(1.18, 0.2, 2.05, concMat, tx, GROUND_Y + 0.08, tz));
    for (const sz of [-0.52, 0.52]) {
      group.add(box(0.86, 0.42, 0.16, ironMat, tx, GROUND_Y + 0.36, tz + sz));
    }
    const tankLen = 1.48, tankR = 0.48;
    const tankY = GROUND_Y + 0.94;
    const body = cyl(tankR, tankR, tankLen, 28, steelMat, tx, tankY, tz);
    body.rotation.x = Math.PI * 0.5;
    group.add(body);
    for (const sz of [-1, 1]) {
      const dome = mesh(new THREE.SphereGeometry(tankR, 24, 14), steelMat, tx, tankY, tz + sz * tankLen * 0.5);
      dome.scale.set(1, 1, 0.38);
      group.add(dome);
      const band = mesh(new THREE.TorusGeometry(tankR + 0.012, 0.016, 8, 28), ironMat, tx, tankY, tz + sz * 0.52);
      group.add(band);
    }
    // Top stainless manway hatch + digital thermometer gauge
    group.add(cyl(0.18, 0.19, 0.12, 16, steelMat, tx, tankY + tankR + 0.04, tz + 0.22));
    group.add(cyl(0.2, 0.2, 0.04, 16, ironMat, tx, tankY + tankR + 0.11, tz + 0.22));
    // Elbow stainless intake pipes spanning barn wall to bulk milk tank
    const pipeCurve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx + bw * 0.5 - 0.02, tankY + 0.62, tz - 0.32),
      new THREE.Vector3(tx - 0.18, tankY + 0.62, tz - 0.32),
      new THREE.Vector3(tx, tankY + 0.56, tz - 0.32),
      new THREE.Vector3(tx, tankY + tankR - 0.04, tz - 0.32)
    ]);
    group.add(mesh(new THREE.TubeGeometry(pipeCurve1, 18, 0.045, 10, false), steelMat));
    const pipeCurve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx + bw * 0.5 - 0.02, tankY + 0.24, tz - 0.68),
      new THREE.Vector3(tx - 0.05, tankY + 0.24, tz - 0.68),
      new THREE.Vector3(tx, tankY + 0.1, tz - 0.88),
      new THREE.Vector3(tx, tankY - 0.08, tz - 0.88)
    ]);
    group.add(mesh(new THREE.TubeGeometry(pipeCurve2, 16, 0.032, 8, false), steelMat));
    // Front discharge spigot & valve
    const spout = cyl(0.042, 0.042, 0.22, 12, steelMat, tx, tankY - 0.22, tz + tankLen * 0.5 + 0.22);
    spout.rotation.x = Math.PI * 0.5;
    group.add(spout);
    addHandwheel(group, 0.09, new THREE.MeshStandardMaterial({ color: 0xb83028, roughness: 0.42, metalness: 0.4 }), tx + 0.1, tankY - 0.22, tz + tankLen * 0.5 + 0.28, 0, 0, Math.PI * 0.5);

    // Classic milk churns beside stoop
    for (const [cx, cz] of [[0.48, 1.72], [0.78, 1.62]]) {
      group.add(cyl(0.11, 0.14, 0.38, 14, steelMat, cx, GROUND_Y + 0.19, cz));
      group.add(cyl(0.085, 0.11, 0.11, 14, steelMat, cx, GROUND_Y + 0.43, cz));
      group.add(cyl(0.105, 0.09, 0.05, 14, steelMat, cx, GROUND_Y + 0.50, cz));
    }
    addPerimeterGrass(group, 2.65, 2.65, 2.08, 1.85, 95, 2029);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. SHEEP SHED
  // =========================================================================
  function buildSheepShed() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2031, dirt: "#96805f", cx: 256, cy: 310, rx: 175, ry: 138 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.65, 2.35, { mat: padMat, seed: 2032 }));

    const postMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#6b4c30", { seed: 2033, boards: 6 }), roughness: 0.88 });
    const boardMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#8f6f4a", { seed: 2034, horizontal: true, boards: 8, repX: 2 }), roughness: 0.87 });
    const floorMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#7d6040", { seed: 2035, boards: 12, repX: 2 }), roughness: 0.9 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#59473a", { seed: 2036, repX: 3, repY: 2 }), roughness: 0.85 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x878177, roughness: 0.92 });
    const hayMat = new THREE.MeshStandardMaterial({ map: makeStrawTex("#d8ae42", 2037), roughness: 0.94 });
    const burlapMat = new THREE.MeshStandardMaterial({ color: 0xb99d73, roughness: 0.94 });
    const woolMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.95 });
    const twineMat = new THREE.MeshStandardMaterial({ color: 0x6f5132, roughness: 0.9 });

    const sw = 3.85, sd = 2.05, ph = 1.62, sz = -0.32;
    // Hay-lined timber floor deck
    group.add(box(sw + 0.14, 0.16, sd + 0.18, floorMat, 0, GROUND_Y + 0.06, sz));
    const hayCarpet = box(sw - 0.28, 0.07, sd - 0.26, hayMat, 0, GROUND_Y + 0.16, sz + 0.04);
    group.add(hayCarpet);

    // 4 front & 4 back sturdy timber pole posts with stone footings & diagonal knee braces
    const xs = [-1.84, -0.62, 0.62, 1.84];
    for (const px of xs) {
      for (const pz of [sz - sd * 0.5 + 0.08, sz + sd * 0.5 - 0.08]) {
        group.add(cyl(0.11, 0.13, 0.18, 8, stoneMat, px, GROUND_Y + 0.09, pz));
        group.add(box(0.13, ph, 0.13, postMat, px, GROUND_Y + 0.14 + ph * 0.5, pz));
      }
    }
    const topY = GROUND_Y + 0.14 + ph;
    // Header beams & side tie plates
    group.add(box(sw + 0.08, 0.14, 0.15, postMat, 0, topY, sz + sd * 0.5 - 0.08));
    group.add(box(sw + 0.08, 0.14, 0.15, postMat, 0, topY, sz - sd * 0.5 + 0.08));
    for (const px of xs) {
      group.add(box(0.12, 0.12, sd, postMat, px, topY, sz));
      group.add(strut(new THREE.Vector3(px, topY - 0.44, sz + sd * 0.5 - 0.08), new THREE.Vector3(px, topY - 0.02, sz + sd * 0.5 - 0.52), 0.042, postMat, 6));
    }
    // Front diagonal knee braces under main header
    for (const px of xs) {
      if (px < 1.8) group.add(strut(new THREE.Vector3(px, topY - 0.42, sz + sd * 0.5 - 0.08), new THREE.Vector3(px + 0.38, topY - 0.02, sz + sd * 0.5 - 0.08), 0.04, postMat, 6));
      if (px > -1.8) group.add(strut(new THREE.Vector3(px, topY - 0.42, sz + sd * 0.5 - 0.08), new THREE.Vector3(px - 0.38, topY - 0.02, sz + sd * 0.5 - 0.08), 0.04, postMat, 6));
    }

    // Back & two side plank shelter walls (front fully open pole barn!)
    group.add(box(sw, ph - 0.04, 0.09, boardMat, 0, GROUND_Y + 0.14 + ph * 0.5, sz - sd * 0.5 + 0.03));
    group.add(box(0.09, ph - 0.04, sd, boardMat, -sw * 0.5 + 0.03, GROUND_Y + 0.14 + ph * 0.5, sz));
    group.add(box(0.09, ph - 0.04, sd, boardMat, sw * 0.5 - 0.03, GROUND_Y + 0.14 + ph * 0.5, sz));

    // Deep shingled gable roof (ridge along X)
    const roofG = new THREE.Group();
    roofG.position.set(0, topY + 0.04, sz);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(sd, sw, 0.98, 0.38, roofMat, postMat));
    roofG.add(makeGableInfill(sd, sw, sd, 0.38, 0.98, boardMat, 0, 0.11));
    group.add(roofG);

    // Wall-mounted slatted hay rack along back interior wall, packed with golden hay
    for (const rx of [-0.95, 0.55]) {
      const rack = new THREE.Group();
      rack.position.set(rx, GROUND_Y + 0.88, sz - sd * 0.5 + 0.12);
      rack.add(box(1.18, 0.055, 0.06, postMat, 0, -0.22, 0.06));
      rack.add(box(1.18, 0.055, 0.06, postMat, 0, 0.28, 0.36));
      for (let i = 0; i < 11; i++) {
        const bx = -0.54 + i * 0.108;
        rack.add(mesh(raw(() => new THREE.CylinderGeometry(0.013, 0.013, 0.6, 5)), postMat, bx, 0.03, 0.21));
        rack.children[rack.children.length - 1].rotation.x = 0.54;
      }
      const wad = mesh(new THREE.SphereGeometry(0.46, 14, 10), hayMat, 0, 0.09, 0.14);
      wad.scale.set(1.22, 0.52, 0.42);
      rack.add(wad);
      group.add(rack);
    }

    // Rectangular stacked hay bales on left interior
    for (const [bx, by, bz, ry] of [[-1.34, GROUND_Y + 0.34, -0.18, 0.12], [-1.30, GROUND_Y + 0.68, -0.24, -0.05]]) {
      group.add(box(0.68, 0.34, 0.42, hayMat, bx, by, bz));
      group.children[group.children.length - 1].rotation.y = ry;
    }

    // Stacked woolly burlap fleece sacks (right interior & front apron) with puffy fleece spilling from open top
    const sackSpots = [
      [1.24, GROUND_Y + 0.18, -0.16, 0.25, 0.34, 0.21, 0.2],
      [1.56, GROUND_Y + 0.18, 0.16, 0.24, 0.32, 0.20, -0.35],
      [1.12, GROUND_Y + 0.18, 0.28, 0.26, 0.30, 0.22, 0.5],
      [1.36, GROUND_Y + 0.48, 0.06, 0.23, 0.28, 0.19, 0.1],
      [1.42, GROUND_Y + 0.01, 1.08, 0.26, 0.35, 0.22, -0.22]
    ];
    sackSpots.forEach(([x, y, z, sx, sy, szz, ry], idx) => {
      addSack(group, burlapMat, twineMat, x, y, z, sx, sy, szz, ry);
      if (idx % 2 === 0) {
        for (let p = 0; p < 3; p++) {
          group.add(mesh(raw(() => new THREE.SphereGeometry(0.085, 8, 6)), woolMat, x + (p - 1) * 0.06, y + sy * 1.18 + (p === 1 ? 0.03 : 0), z));
        }
      }
    });

    // Low short return fence wings
    group.add(createFenceRun(-1.92, 0.72, -1.92, 1.56, GROUND_Y, 2, boardMat, { postH: 0.74, rails: 2 }));
    group.add(createFenceRun(1.92, 0.72, 1.92, 1.56, GROUND_Y, 2, boardMat, { postH: 0.74, rails: 2 }));
    addScatteredPebbles(group, 0, 1.15, 1.8, 0.65, 32, 2038, GROUND_Y, 0x867e72);
    addPerimeterGrass(group, 2.55, 2.25, 1.98, 1.6, 95, 2039);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. GOAT SHELTER
  // =========================================================================
  function buildGoatShelter() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2041, dirt: "#9f9789", cx: 256, cy: 312, rx: 175, ry: 155 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.55, 2.55, { mat: padMat, seed: 2042 }));

    const cedarMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#9e7248", { seed: 2043, horizontal: true, boards: 7 }), roughness: 0.85 });
    const trimMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#624227", { seed: 2044, boards: 6 }), roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#58634d", { seed: 2045, repX: 2, repY: 2 }), roughness: 0.84 });
    const barkMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#5c4430", { seed: 2046, boards: 10 }), roughness: 0.94 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xd0b082, roughness: 0.86 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xaab4bd, roughness: 0.34, metalness: 0.82 });

    // Elevated timber cabin platform on 6 sturdy legs (back-left)
    const cx = -0.35, cz = -0.76, deckY = GROUND_Y + 0.56, dw = 2.05, dd = 1.95;
    group.add(box(dw, 0.12, dd, trimMat, cx, deckY, cz));
    for (const px of [-0.92, 0, 0.92]) {
      for (const pz of [-0.86, 0.86]) {
        group.add(box(0.11, 0.62, 0.11, trimMat, cx + px, GROUND_Y + 0.27, cz + pz));
      }
    }
    // Cabin enclosure leaving cozy front porch overhang
    const bw = 1.82, bd = 1.24, bh = 1.04, bz = cz - 0.28;
    group.add(box(bw, bh, bd, cedarMat, cx, deckY + 0.06 + bh * 0.5, bz));
    group.add(box(0.68, 0.82, 0.09, new THREE.MeshStandardMaterial({ color: 0x261a11, roughness: 0.98 }), cx, deckY + 0.47, bz + bd * 0.5 + 0.01));
    group.add(box(0.78, 0.08, 0.12, trimMat, cx, deckY + 0.9, bz + bd * 0.5 + 0.02));
    // Porch support posts under extended gable canopy
    const wallTop = deckY + 0.06 + bh;
    for (const sx of [-0.86, 0.86]) {
      group.add(box(0.1, bh, 0.1, trimMat, cx + sx, deckY + 0.06 + bh * 0.5, cz + dd * 0.5 - 0.1));
    }
    const roofG = new THREE.Group();
    roofG.position.set(cx, wallTop, cz);
    roofG.add(createGableRoof(bw, dd, 1.06, 0.28, roofMat, trimMat));
    roofG.add(makeGableInfill(bw, bd, bw, 0.28, 1.06, cedarMat, 0, 0.11));
    roofG.children[1].position.z = bz - cz;
    group.add(roofG);

    // Side plank climbing ramp with gripped cross cleats (+X side of deck)
    const ramp = new THREE.Group();
    const rLen = 1.32, rAng = Math.atan2(0.56, 1.18);
    ramp.position.set(cx + dw * 0.5 + 0.56, GROUND_Y + 0.29, cz + 0.28);
    ramp.rotation.z = -rAng;
    ramp.add(box(rLen, 0.06, 0.54, cedarMat, 0, 0, 0));
    for (let i = 0; i < 8; i++) {
      ramp.add(rawBox(0.036, 0.032, 0.50, trimMat, -rLen * 0.42 + i * (rLen * 0.12), 0.042, 0));
    }
    group.add(ramp);

    // Hanging metal feed pail under porch overhang
    const pailPivot = new THREE.Group();
    pailPivot.position.set(cx + 0.58, wallTop - 0.02, cz + dd * 0.5 - 0.16);
    pailPivot.add(mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5)), metalMat, 0, -0.21, 0));
    pailPivot.add(cyl(0.13, 0.095, 0.22, 14, metalMat, 0, -0.52, 0));
    const bail = mesh(raw(() => new THREE.TorusGeometry(0.13, 0.01, 6, 14, Math.PI)), metalMat, 0, -0.42, 0);
    pailPivot.add(bail);
    group.add(pailPivot);
    idleParts.push({ mesh: pailPivot, axis: "z", base: 0, amp: 0.07, freq: 1.5, phase: 0.2 });

    // Tiered wooden goat climbing platforms & play stumps in front gravel yard
    const stumps = [
      [-1.08, 0.34, 1.12, 0.22],
      [-0.48, 0.56, 1.24, 0.24],
      [0.98, 0.42, 1.26, 0.23]
    ];
    stumps.forEach(([sx, sh, szz, sr]) => {
      group.add(cyl(sr * 0.94, sr * 1.06, sh, 14, barkMat, sx, GROUND_Y + sh * 0.5, szz));
      group.add(cyl(sr * 0.9, sr * 0.9, 0.02, 14, ringMat, sx, GROUND_Y + sh + 0.005, szz));
    });
    // Central high wooden play platform + linked walk plank
    const p1x = 0.28, p1z = 1.06, p1h = 0.72;
    group.add(box(0.86, 0.08, 0.68, cedarMat, p1x, GROUND_Y + p1h, p1z));
    for (const dx of [-0.34, 0.34]) {
      for (const dz of [-0.25, 0.25]) {
        group.add(box(0.08, p1h, 0.08, trimMat, p1x + dx, GROUND_Y + p1h * 0.5, p1z + dz));
      }
    }
    const bridge = box(0.92, 0.05, 0.28, cedarMat, 0.88, GROUND_Y + 0.58, 1.16);
    bridge.rotation.z = -0.34;
    bridge.rotation.y = -0.28;
    group.add(bridge);

    // Fenced gravel yard
    const fx = 1.86, fz0 = -1.78, fz1 = 1.88;
    group.add(createFenceRun(-fx, fz0, -fx, fz1, GROUND_Y, 4, cedarMat, { postH: 0.92, rails: 3 }));
    group.add(createFenceRun(fx, fz0, fx, fz1, GROUND_Y, 4, cedarMat, { postH: 0.92, rails: 3 }));
    group.add(createFenceRun(-fx, fz1, fx, fz1, GROUND_Y, 4, cedarMat, { postH: 0.92, rails: 3 }));
    addScatteredPebbles(group, 0.1, 0.95, 1.72, 0.85, 58, 2048, GROUND_Y, 0x9b958a, [0.024, 0.056]);
    addPerimeterGrass(group, 2.45, 2.45, 1.94, 1.94, 88, 2049);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. PIG BREEDING PEN
  // =========================================================================
  function buildPigBreedingPen() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2051, dirt: "#a39a8c", cx: 256, cy: 318, rx: 185, ry: 145 }),
      roughness: 0.93
    });
    group.add(createTerrainPad(2.65, 2.55, { mat: padMat, seed: 2052 }));

    const whiteMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#ebe5d8", { seed: 2053, horizontal: true, boards: 8, repX: 2 }), roughness: 0.78 });
    const timberMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#7d5a3b", { seed: 2054, boards: 6 }), roughness: 0.86 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#61534a", { seed: 2055, repX: 3, repY: 2 }), roughness: 0.84 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xb7b4ac, roughness: 0.9 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x87929c, roughness: 0.34, metalness: 0.82 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.38, metalness: 0.75 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff7b1a, emissiveIntensity: 2.2, roughness: 0.25 });
    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTex("#dab045", 2056), roughness: 0.94 });
    const binMat = new THREE.MeshStandardMaterial({ color: 0x627a8b, roughness: 0.45, metalness: 0.58 });

    // Twin-bay whitewashed farrowing shed
    const sw = 3.55, sd = 1.65, sh = 1.38, sz = -0.86;
    group.add(box(sw + 0.16, 0.16, 3.62, concMat, 0, GROUND_Y + 0.06, 0.05));
    group.add(box(sw, sh, sd, whiteMat, 0, GROUND_Y + 0.14 + sh * 0.5, sz));
    // Twin dark farrowing bay pop openings + divider timber pilaster
    for (const bx of [-0.92, 0.92]) {
      group.add(box(0.84, 0.84, 0.1, new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.96 }), bx, GROUND_Y + 0.56, sz + sd * 0.5 + 0.01));
      group.add(box(0.96, 0.09, 0.14, timberMat, bx, GROUND_Y + 1.0, sz + sd * 0.5 + 0.02));
      for (const sx of [-0.46, 0.46]) group.add(box(0.09, 0.88, 0.13, timberMat, bx + sx, GROUND_Y + 0.56, sz + sd * 0.5 + 0.02));
      // Angled warm amber heat-lamp hood over each bay doorway
      const lamp = new THREE.Group();
      lamp.position.set(bx, GROUND_Y + 1.24, sz + sd * 0.5 + 0.24);
      lamp.rotation.x = 0.36;
      lamp.add(strut(new THREE.Vector3(0, 0.06, -0.24), new THREE.Vector3(0, 0.06, 0), 0.016, shadeMat, 6));
      lamp.add(cyl(0.045, 0.16, 0.14, 14, shadeMat, 0, 0, 0));
      lamp.add(mesh(raw(() => new THREE.SphereGeometry(0.062, 10, 8)), bulbMat, 0, -0.06, 0));
      group.add(lamp);
    }
    group.add(box(0.14, sh, 0.12, timberMat, 0, GROUND_Y + 0.14 + sh * 0.5, sz + sd * 0.5 + 0.02));
    addCornerTrims(group, sw, sh, sd, GROUND_Y + 0.14 + sh * 0.5, 0.13, timberMat);
    group.children.slice(-4).forEach((c) => { c.position.z += sz; });
    for (const sx of [-1, 1]) {
      const win = createFramedWindow(0.52, 0.42, timberMat, makeGlassMat(0x9bcbe0, 0xffbe68, 0.35));
      win.position.set(sx * (sw * 0.5 + 0.02), GROUND_Y + 0.96, sz);
      win.rotation.y = sx * Math.PI * 0.5;
      group.add(win);
    }

    const wallTop = GROUND_Y + 0.14 + sh;
    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, sz);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(sd, sw, 0.86, 0.32, roofMat, timberMat));
    roofG.add(makeGableInfill(sd, sw, sd, 0.32, 0.86, whiteMat, 0, 0.11));
    group.add(roofG);

    // 2 subdivided gated outdoor concrete & straw exercise runs with metal rails
    const runZ0 = sz + sd * 0.5, runZ1 = 1.78, runMid = (runZ0 + runZ1) * 0.5, runLen = runZ1 - runZ0;
    for (const wx of [-1.76, 0, 1.76]) {
      group.add(box(0.11, 0.42, runLen, concMat, wx, GROUND_Y + 0.35, runMid));
      for (let i = 0; i < 4; i++) {
        const pz = runZ0 + (i / 3) * runLen;
        group.add(cyl(0.026, 0.026, 0.44, 8, railMat, wx, GROUND_Y + 0.72, pz));
      }
      for (const ry of [0.64, 0.84]) {
        const bar = cyl(0.02, 0.02, runLen, 8, railMat, wx, GROUND_Y + ry, runMid);
        bar.rotation.x = Math.PI * 0.5;
        group.add(bar);
      }
    }
    // Straw bedding pads, interior farrowing bumper rails, hinged metal front gates & hopper feed bins
    for (const bayIdx of [0, 1]) {
      const bx = bayIdx === 0 ? -0.88 : 0.88;
      group.add(box(1.38, 0.05, 0.92, strawMat, bx, GROUND_Y + 0.165, runZ0 + 0.54));
      // Gated front panel (right gate swung slightly open)
      const gg = new THREE.Group();
      gg.position.set(bx - 0.82, GROUND_Y + 0.14, runZ1);
      gg.rotation.y = bayIdx === 1 ? -0.26 : 0.0;
      for (const ry of [0.16, 0.36, 0.56, 0.74]) {
        const rBar = cyl(0.019, 0.019, 1.62, 8, railMat, 0.81, ry, 0);
        rBar.rotation.z = Math.PI * 0.5;
        gg.add(rBar);
      }
      for (let k = 0; k < 5; k++) gg.add(cyl(0.016, 0.016, 0.64, 6, railMat, 0.04 + k * 0.385, 0.45, 0));
      group.add(gg);
      // Angled metal hopper feed bin inside corner
      const fx = bx + (bayIdx === 0 ? -0.54 : 0.54);
      group.add(box(0.42, 0.46, 0.34, binMat, fx, GROUND_Y + 0.37, 1.38));
      const lid = box(0.46, 0.04, 0.38, shadeMat, fx, GROUND_Y + 0.61, 1.38);
      lid.rotation.x = 0.14;
      group.add(lid);
      group.add(box(0.4, 0.12, 0.18, railMat, fx, GROUND_Y + 0.2, 1.16));
    }

    addPerimeterGrass(group, 2.55, 2.45, 1.92, 1.94, 88, 2059);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. DUCK HOUSE
  // =========================================================================
  function buildDuckHouse() {
    const group = new THREE.Group();
    const windClusters = [];
    const padMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#4c7634", { seed: 2061, repX: 3, repY: 3 }), roughness: 0.94 });
    // Sculpted pad with carved depression in front (+Z) for teal duck basin
    const pad = createTerrainPad(2.48, 2.48, { mat: padMat, seed: 2062, segsX: 54, segsZ: 54 });
    const pAttr = pad.geometry.attributes.position;
    for (let i = 0; i < pAttr.count; i++) {
      const x = pAttr.getX(i), z = pAttr.getZ(i);
      const d = Math.hypot(x / 1.56, (z - 0.64) / 1.18);
      if (d < 1.0) {
        const s = (1 - d * d);
        pAttr.setY(i, pAttr.getY(i) - s * s * 0.28);
      }
    }
    pad.geometry.computeVertexNormals();
    group.add(pad);

    const sageMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#88a88f", { seed: 2063, horizontal: true, boards: 7 }), roughness: 0.78 });
    const cedarMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#a4774c", { seed: 2064, boards: 8 }), roughness: 0.84 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#6d5542", { seed: 2065, repX: 2, repY: 2 }), roughness: 0.84 });
    const pileMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#5c4430", { seed: 2066, boards: 8 }), roughness: 0.92 });
    const basinMat = new THREE.MeshStandardMaterial({ color: 0x204d57, roughness: 0.95 });
    const waterMat = makeWaterMat("#28808f", 2067, { opacity: 0.86, repX: 2, repY: 2 });

    // Sculpted dark basin liner + glossy teal water disc + smooth shoreline rocks
    const bed = mesh(new THREE.CylinderGeometry(1.48, 1.12, 0.08, 32), basinMat, 0, GROUND_Y - 0.20, 0.64);
    bed.scale.set(1.06, 1, 0.8);
    group.add(bed);
    const water = mesh(new THREE.CylinderGeometry(1.50, 1.46, 0.03, 32), waterMat, 0, GROUND_Y - 0.02, 0.64);
    water.scale.set(1.04, 1, 0.78);
    group.add(water);
    // Shoreline stone rim (instanced displaced rocks)
    const r = mulberry32(2068);
    const rockGeo = rawRockGeo(2, 2069, 0.06, 0.11);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x87837a, roughness: 0.88 });
    const rimCnt = 34;
    const rimInst = new THREE.InstancedMesh(rockGeo, rockMat, rimCnt);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < rimCnt; i++) {
      const a = (i / rimCnt) * Math.PI * 2;
      const sx = 0.11 + r() * 0.12;
      dummy.position.set(Math.cos(a) * (1.52 + (r() - 0.5) * 0.1), GROUND_Y + 0.02, 0.64 + Math.sin(a) * (1.14 + (r() - 0.5) * 0.08));
      dummy.rotation.set(r() * 2, r() * 3, r() * 2);
      dummy.scale.set(sx * 1.25, sx * 0.62, sx);
      dummy.updateMatrix();
      rimInst.setMatrixAt(i, dummy.matrix);
      const sh = 0.74 + r() * 0.36;
      col.setRGB(sh * 0.96, sh, sh * 0.94);
      rimInst.setColorAt(i, col);
    }
    rimInst.instanceMatrix.needsUpdate = true;
    if (rimInst.instanceColor) rimInst.instanceColor.needsUpdate = true;
    group.add(rimInst);

    // Floating-style elevated pastel-sage cedar cabin on 6 short pilings
    const hz = -0.78, deckY = GROUND_Y + 0.42;
    for (const px of [-0.88, 0, 0.88]) {
      for (const pz of [hz - 0.64, hz + 0.82]) {
        group.add(cyl(0.085, 0.095, 0.68, 12, pileMat, px, GROUND_Y + 0.12, pz));
      }
    }
    group.add(box(2.08, 0.11, 1.78, cedarMat, 0, deckY, hz + 0.08));
    // Cabin body
    const bw = 1.72, bd = 1.28, bh = 0.96, bz = hz - 0.12;
    group.add(box(bw, bh, bd, sageMat, 0, deckY + 0.055 + bh * 0.5, bz));
    addCornerTrims(group, bw, bh, bd, deckY + 0.055 + bh * 0.5, 0.09, trimMat);
    group.children.slice(-4).forEach((c) => { c.position.z += bz; });
    // Arched recessed duck pop-door facing pond (+Z)
    const archS = new THREE.Shape();
    archS.moveTo(-0.24, 0);
    archS.lineTo(0.24, 0);
    archS.lineTo(0.24, 0.34);
    archS.absarc(0, 0.34, 0.24, 0, Math.PI, false);
    archS.closePath();
    group.add(mesh(raw(() => new THREE.ExtrudeGeometry(archS, { depth: 0.07, bevelEnabled: false })), new THREE.MeshStandardMaterial({ color: 0x241d17, roughness: 0.98 }), 0, deckY + 0.06, bz + bd * 0.5 - 0.01));
    const archRing = mesh(raw(() => new THREE.TorusGeometry(0.26, 0.036, 8, 18, Math.PI)), trimMat, 0, deckY + 0.40, bz + bd * 0.5 + 0.03);
    group.add(archRing);
    for (const sx of [-0.26, 0.26]) group.add(rawBox(0.068, 0.34, 0.07, trimMat, sx, deckY + 0.23, bz + bd * 0.5 + 0.03));
    // Cute round side porthole windows
    for (const sx of [-1, 1]) {
      const pg = new THREE.Group();
      pg.position.set(sx * (bw * 0.5 + 0.02), deckY + 0.56, bz);
      pg.rotation.y = sx * Math.PI * 0.5;
      pg.add(mesh(new THREE.TorusGeometry(0.18, 0.032, 8, 18), trimMat));
      pg.add(cyl(0.16, 0.16, 0.03, 16, makeGlassMat(0x9bd6e8, 0xffd996, 0.3), 0, 0, 0));
      pg.children[1].rotation.x = Math.PI * 0.5;
      group.add(pg);
    }
    // Overhanging shingled roof
    const wallTop = deckY + 0.055 + bh;
    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, bz + 0.12);
    roofG.add(createGableRoof(bw, bd + 0.28, 0.84, 0.26, roofMat, trimMat));
    roofG.add(makeGableInfill(bw, bd, bw, 0.26, 0.84, sageMat, 0, 0.11));
    roofG.children[1].position.z = -0.12;
    group.add(roofG);

    // Wide slatted ribbed non-slip boarding ramp plunging right into the teal water
    const ramp = new THREE.Group();
    const rLen = 1.28;
    const rAng = Math.atan2(0.54, 1.15);
    ramp.position.set(0, deckY - 0.24, hz + 0.94 + 0.52);
    ramp.rotation.x = rAng;
    ramp.add(box(0.68, 0.055, rLen, cedarMat, 0, 0, 0));
    for (let i = 0; i < 11; i++) {
      ramp.add(rawBox(0.62, 0.028, 0.032, pileMat, 0, 0.036, -rLen * 0.44 + i * (rLen * 0.088)));
    }
    group.add(ramp);
    // Tiny ripple rings where ramp enters water
    const ripMat = new THREE.MeshStandardMaterial({ color: 0xcff3f8, transparent: true, opacity: 0.55, roughness: 0.2 });
    for (const rad of [0.32, 0.48]) {
      const rp = mesh(raw(() => new THREE.TorusGeometry(rad, 0.011, 6, 20)), ripMat, 0, GROUND_Y + 0.002, 1.18);
      rp.rotation.x = Math.PI * 0.5;
      group.add(rp);
    }

    // Cattail reed clusters hugging pond edge
    addCattailCluster(group, windClusters, -1.42, GROUND_Y - 0.04, 0.95, 7, 2070);
    addCattailCluster(group, windClusters, 1.38, GROUND_Y - 0.04, 1.12, 8, 2071);
    addCattailCluster(group, windClusters, 1.44, GROUND_Y - 0.04, 0.18, 6, 2072);
    addPerimeterGrass(group, 2.38, 2.38, 1.68, 1.66, 90, 2073);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 7. RABBIT HUTCH
  // =========================================================================
  function buildRabbitHutch() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2075, grass: "#547e36", dirt: "#967e5d", cx: 256, cy: 278, rx: 145, ry: 120 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.05, 1.85, { mat: padMat, seed: 2076 }));

    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#b08152", { seed: 2077, horizontal: true, boards: 7 }), roughness: 0.82 });
    const trimMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#6d4929", { seed: 2078, boards: 6 }), roughness: 0.86 });
    const darkIn = new THREE.MeshStandardMaterial({ color: 0x2f2318, roughness: 0.96 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#6d4636", { seed: 2079, repX: 2, repY: 2 }), roughness: 0.84 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x6f777f, roughness: 0.36, metalness: 0.84 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a948, roughness: 0.28, metalness: 0.86 });
    const bottleMat = makeGlassMat(0xdcf2fa);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xc93b32, roughness: 0.48 });

    const hw = 2.48, hd = 0.98, legH = 0.62, deckH = 0.64;
    // 4 stout timber stand legs + cross shelf braces
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(box(0.11, legH + deckH * 2, 0.11, trimMat, sx * (hw * 0.48), GROUND_Y + (legH + deckH * 2) * 0.5, sz * (hd * 0.46)));
      }
      group.add(box(0.08, 0.08, hd * 0.9, trimMat, sx * (hw * 0.48), GROUND_Y + 0.24, 0));
    }
    // Lower storage shelf slab
    group.add(box(hw - 0.1, 0.055, hd - 0.16, woodMat, 0, GROUND_Y + 0.26, 0));

    // Twin-deck hutch compartments (4 total: 2 upper, 2 lower)
    const wireGeoV = raw(() => new THREE.CylinderGeometry(0.0045, 0.0045, 0.48, 4));
    const wireGeoH = raw(() => new THREE.CylinderGeometry(0.0045, 0.0045, 0.68, 4));
    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTex("#dab248", 2080), roughness: 0.95 });

    for (let deck = 0; deck < 2; deck++) {
      const y0 = GROUND_Y + legH + deck * deckH;
      group.add(box(hw, 0.06, hd, woodMat, 0, y0, 0));
      group.add(box(hw, deckH, 0.07, woodMat, 0, y0 + deckH * 0.5, -hd * 0.48));
      group.add(box(0.07, deckH, hd, woodMat, -hw * 0.49, y0 + deckH * 0.5, 0));
      group.add(box(0.07, deckH, hd, woodMat, hw * 0.49, y0 + deckH * 0.5, 0));
      group.add(box(0.07, deckH, hd * 0.92, trimMat, 0, y0 + deckH * 0.5, 0));
      // Recessed cozy interior floor & dark backing
      group.add(box(hw - 0.14, 0.035, hd - 0.16, strawMat, 0, y0 + 0.045, 0));
      group.add(box(hw - 0.16, deckH - 0.1, 0.04, darkIn, 0, y0 + deckH * 0.5, -hd * 0.34));
      for (const side of [-1, 1]) {
        const cx = side * 0.61;
        // Enclosed nest box door on outer side with brass hinges & latch tab
        const nx = side * 0.97;
        group.add(box(0.42, deckH - 0.1, 0.055, woodMat, nx, y0 + deckH * 0.5, hd * 0.46));
        group.add(rawBox(0.44, 0.04, 0.07, trimMat, nx, y0 + 0.08, hd * 0.47));
        group.add(rawBox(0.44, 0.04, 0.07, trimMat, nx, y0 + deckH - 0.08, hd * 0.47));
        group.add(rawBox(0.08, 0.028, 0.026, brassMat, nx - side * 0.14, y0 + deckH * 0.5, hd * 0.51));
        for (const hy of [0.18, 0.46]) group.add(rawBox(0.06, 0.024, 0.022, brassMat, nx + side * 0.17, y0 + hy, hd * 0.505));
        // Mesh-front viewing door frame + fine instanced wire bars
        const mx = side * 0.39;
        group.add(rawBox(0.72, 0.045, 0.05, trimMat, mx, y0 + 0.08, hd * 0.47));
        group.add(rawBox(0.72, 0.045, 0.05, trimMat, mx, y0 + deckH - 0.08, hd * 0.47));
        for (const ex of [-0.34, 0.34]) group.add(rawBox(0.042, deckH - 0.1, 0.05, trimMat, mx + ex, y0 + deckH * 0.5, hd * 0.47));
        const vInst = new THREE.InstancedMesh(wireGeoV, wireMat, 11);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < 11; i++) {
          dummy.position.set(mx - 0.30 + i * 0.06, y0 + deckH * 0.5, hd * 0.47);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          vInst.setMatrixAt(i, dummy.matrix);
        }
        vInst.instanceMatrix.needsUpdate = true;
        group.add(vInst);
        const hInst = new THREE.InstancedMesh(wireGeoH, wireMat, 6);
        for (let i = 0; i < 6; i++) {
          dummy.position.set(mx, y0 + 0.14 + i * 0.072, hd * 0.47);
          dummy.rotation.set(0, 0, Math.PI * 0.5);
          dummy.updateMatrix();
          hInst.setMatrixAt(i, dummy.matrix);
        }
        hInst.instanceMatrix.needsUpdate = true;
        group.add(hInst);
        // Exterior hanging water bottle with angled steel sipping nozzle
        const bx = mx - side * 0.24;
        group.add(cyl(0.036, 0.036, 0.18, 10, bottleMat, bx, y0 + 0.39, hd * 0.54));
        group.add(cyl(0.038, 0.032, 0.04, 10, capMat, bx, y0 + 0.29, hd * 0.54));
        const noz = mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6)), wireMat, bx, y0 + 0.24, hd * 0.51);
        noz.rotation.x = -0.65;
        group.add(noz);
        void cx;
      }
    }

    // Overhanging shingled gable canopy
    const roofY = GROUND_Y + legH + deckH * 2;
    group.add(box(hw + 0.06, 0.07, hd + 0.06, trimMat, 0, roofY, 0));
    const roofG = new THREE.Group();
    roofG.position.set(0, roofY + 0.02, 0.06);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(hd + 0.14, hw + 0.16, 0.68, 0.28, roofMat, trimMat));
    roofG.add(makeGableInfill(hd, hw, hd + 0.14, 0.28, 0.68, woodMat, 0, 0.10));
    roofG.children[1].position.x = 0.06;
    group.add(roofG);

    // Clover & fresh carrot tray tucked on lower shelf beneath
    const tray = new THREE.Group();
    tray.position.set(0, GROUND_Y + 0.31, 0.05);
    tray.add(box(0.86, 0.05, 0.52, trimMat, 0, 0, 0));
    const cloverMat = new THREE.MeshStandardMaterial({ color: 0x428430, roughness: 0.78 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xe66a1c, roughness: 0.58 });
    const r = mulberry32(2082);
    for (let i = 0; i < 16; i++) {
      const cl = mesh(raw(() => new THREE.SphereGeometry(0.048, 7, 5)), cloverMat, -0.3 + r() * 0.34, 0.045 + r() * 0.02, -0.16 + r() * 0.32);
      cl.scale.set(1.2, 0.45, 1.1);
      tray.add(cl);
    }
    for (let i = 0; i < 6; i++) {
      const cg = new THREE.Group();
      cg.position.set(0.14 + (i % 3) * 0.1, 0.052 + Math.floor(i / 3) * 0.03, -0.1 + Math.floor(i / 3) * 0.18);
      cg.rotation.set(Math.PI * 0.5, (r() - 0.5) * 0.5, 0.35 + (r() - 0.5) * 0.3);
      cg.add(mesh(raw(() => new THREE.ConeGeometry(0.028, 0.19, 8)), carrotMat, 0, 0, 0));
      cg.add(mesh(raw(() => new THREE.ConeGeometry(0.028, 0.08, 5)), cloverMat, 0, 0.12, 0));
      tray.add(cg);
    }
    group.add(tray);

    addScatteredPebbles(group, 0, 0.25, 1.65, 1.25, 34, 2084);
    addPerimeterGrass(group, 1.95, 1.75, 1.35, 0.72, 105, 2085);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 8. ANIMAL HOSPITAL
  // =========================================================================
  function buildAnimalHospital() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2091, dirt: "#b2a794", cx: 256, cy: 332, rx: 162, ry: 148 }),
      roughness: 0.93
    });
    group.add(createTerrainPad(2.65, 2.65, { mat: padMat, seed: 2092 }));

    const wallMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#f4f0e8", { seed: 2093, horizontal: true, boards: 12, repX: 2 }), roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
    const slateTrim = new THREE.MeshStandardMaterial({ color: 0x4f5a64, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#8e4c41", { seed: 2094, repX: 2, repY: 2 }), roughness: 0.82 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#928e86", { seed: 2095, repX: 3, repY: 1 }), roughness: 0.92 });
    const deckMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#8e6d50", { seed: 2096, boards: 10 }), roughness: 0.84 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x35646f, roughness: 0.58 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc92228, roughness: 0.36, metalness: 0.12 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9b04a, roughness: 0.28, metalness: 0.85 });
    const glassMat = makeGlassMat(0xcdeaf2, 0xffe0a3, 0.52);

    const bw = 2.95, bd = 2.38, bh = 1.72, bz = -0.38;
    group.add(box(bw + 0.16, 0.34, bd + 0.16, stoneMat, 0, GROUND_Y + 0.13, bz));
    const wallY0 = GROUND_Y + 0.3;
    group.add(box(bw, bh, bd, wallMat, 0, wallY0 + bh * 0.5, bz));
    addCornerTrims(group, bw, bh, bd, wallY0 + bh * 0.5, 0.13, trimMat);
    group.children.slice(-4).forEach((c) => { c.position.z += bz; });
    const wallTop = wallY0 + bh;
    group.add(box(bw + 0.12, 0.09, bd + 0.12, trimMat, 0, wallTop, bz));

    // Main terracotta-slate shingled gable roof
    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, bz);
    roofG.add(createGableRoof(bw, bd, 1.18, 0.28, roofMat, trimMat));
    roofG.add(makeGableInfill(bw, bd, bw, 0.28, 1.18, wallMat, 0, 0.11));
    group.add(roofG);

    // Prominent raised 3D crimson medical cross emblem medallion on front gable
    const med = new THREE.Group();
    med.position.set(0, wallTop + 0.52, bz + bd * 0.5 + 0.045);
    const rim = cyl(0.39, 0.4, 0.055, 28, redMat, 0, 0, 0);
    rim.rotation.x = Math.PI * 0.5;
    const disc = cyl(0.34, 0.34, 0.072, 28, trimMat, 0, 0, 0.008);
    disc.rotation.x = Math.PI * 0.5;
    med.add(rim, disc);
    med.add(box(0.145, 0.46, 0.068, redMat, 0, 0, 0.05));
    med.add(box(0.46, 0.145, 0.068, redMat, 0, 0, 0.05));
    group.add(med);

    // Inviting covered front step porch with turned columns, railings & steps
    const pz = bz + bd * 0.5 + 0.48;
    group.add(box(2.55, 0.28, 0.96, stoneMat, 0, GROUND_Y + 0.1, pz));
    group.add(box(2.64, 0.08, 1.04, deckMat, 0, GROUND_Y + 0.27, pz));
    group.add(box(1.06, 0.12, 0.34, deckMat, 0, GROUND_Y + 0.16, pz + 0.62));
    group.add(box(1.12, 0.10, 0.34, deckMat, 0, GROUND_Y + 0.05, pz + 0.88));
    const colH = 1.28;
    for (const px of [-1.18, -0.52, 0.52, 1.18]) {
      group.add(box(0.14, 0.1, 0.14, trimMat, px, GROUND_Y + 0.35, pz + 0.42));
      group.add(cyl(0.052, 0.062, colH, 14, trimMat, px, GROUND_Y + 0.36 + colH * 0.5, pz + 0.42));
      group.add(box(0.15, 0.08, 0.15, trimMat, px, GROUND_Y + 0.36 + colH, pz + 0.42));
    }
    for (const side of [-1, 1]) {
      const rx = side * 0.85;
      group.add(box(0.68, 0.05, 0.07, trimMat, rx, GROUND_Y + 0.78, pz + 0.42));
      for (let i = 0; i < 4; i++) group.add(rawBox(0.032, 0.44, 0.032, trimMat, rx - 0.24 + i * 0.16, GROUND_Y + 0.54, pz + 0.42));
    }
    // Porch header & lean-to shingled canopy
    const pRoofY = GROUND_Y + 0.38 + colH;
    group.add(box(2.62, 0.12, 0.14, trimMat, 0, pRoofY, pz + 0.42));
    const pSlope = new THREE.Group();
    pSlope.position.set(0, pRoofY, pz);
    pSlope.rotation.y = Math.PI * 0.5;
    addShingledSlope(pSlope, -0.58, 0.02, 0.50, 0.40, 2.74, roofMat, 2097, trimMat, true);
    const slab = rawBox(1.16, 0.06, 2.72, slateTrim, -0.04, 0.19, 0);
    slab.rotation.z = Math.atan2(0.38, 1.08);
    pSlope.add(slab);
    group.add(pSlope);

    // Clinic door with upper glowing pane & warm framed windows
    const dz = bz + bd * 0.5 + 0.02;
    group.add(box(0.84, 1.38, 0.08, trimMat, 0, wallY0 + 0.69, dz));
    group.add(box(0.70, 1.28, 0.05, doorMat, 0, wallY0 + 0.66, dz + 0.03));
    group.add(rawBox(0.46, 0.48, 0.025, glassMat, 0, wallY0 + 0.94, dz + 0.055));
    group.add(mesh(raw(() => new THREE.SphereGeometry(0.032, 8, 6)), brassMat, 0.24, wallY0 + 0.58, dz + 0.08));
    for (const sx of [-0.94, 0.94]) {
      const wf = createFramedWindow(0.54, 0.68, trimMat, glassMat);
      wf.position.set(sx, wallY0 + 0.94, dz);
      group.add(wf);
    }
    for (const side of [-1, 1]) {
      for (const wz of [bz - 0.58, bz + 0.58]) {
        const ws = createFramedWindow(0.56, 0.68, trimMat, glassMat);
        ws.position.set(side * (bw * 0.5 + 0.02), wallY0 + 0.94, wz);
        ws.rotation.y = side * Math.PI * 0.5;
        group.add(ws);
      }
    }

    // Timber hitching post beside a blooming planter box out front
    const hpMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#755438", { seed: 2098 }), roughness: 0.88 });
    group.add(cyl(0.055, 0.062, 0.86, 10, hpMat, -1.66, GROUND_Y + 0.42, 1.32));
    group.add(cyl(0.055, 0.062, 0.86, 10, hpMat, -0.82, GROUND_Y + 0.42, 1.32));
    const hBar = cyl(0.044, 0.044, 0.98, 10, hpMat, -1.24, GROUND_Y + 0.78, 1.32);
    hBar.rotation.z = Math.PI * 0.5;
    group.add(hBar);
    group.add(mesh(raw(() => new THREE.TorusGeometry(0.045, 0.011, 6, 12)), brassMat, -1.04, GROUND_Y + 0.72, 1.32));
    // Rectangular planter box
    const pb = new THREE.Group();
    pb.position.set(1.26, GROUND_Y, 1.48);
    pb.add(box(0.84, 0.34, 0.38, trimMat, 0, 0.17, 0));
    pb.add(rawBox(0.76, 0.05, 0.3, new THREE.MeshStandardMaterial({ color: 0x3f2b1c, roughness: 0.95 }), 0, 0.33, 0));
    const bCols = [0xe85a6a, 0xf6c445, 0xffffff, 0xdd4242];
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e7e30, roughness: 0.76 });
    for (let i = 0; i < 8; i++) {
      const fx = -0.3 + i * 0.086;
      pb.add(mesh(raw(() => new THREE.SphereGeometry(0.062, 7, 5)), leafMat, fx, 0.39, (i % 2 - 0.5) * 0.08));
      pb.add(mesh(raw(() => new THREE.SphereGeometry(0.036, 6, 5)), new THREE.MeshStandardMaterial({ color: bCols[i % 4], roughness: 0.6 }), fx, 0.45, (i % 2 - 0.5) * 0.07));
    }
    group.add(pb);
    addPerimeterGrass(group, 2.55, 2.55, 1.78, 1.66, 95, 2099);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 9. FEED STORAGE BUILDING
  // =========================================================================
  function buildFeedStorage() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2101, dirt: "#9b876a", cx: 256, cy: 315, rx: 180, ry: 145 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.75, 2.55, { mat: padMat, seed: 2102 }));

    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#8e6943", { seed: 2103, boards: 10, repX: 2 }), roughness: 0.85 });
    const darkWood = new THREE.MeshStandardMaterial({ map: makePlankTexture("#5a3f27", { seed: 2104, boards: 6 }), roughness: 0.88 });
    const ironSheet = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#8e98a2", { seed: 2105, ribs: 18, repX: 2 }), roughness: 0.42, metalness: 0.74 });
    const binSteel = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#b9c3cc", { seed: 2106, ribs: 14, repX: 3 }), roughness: 0.32, metalness: 0.84 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#494f56", { seed: 2107, repX: 2, repY: 2 }), roughness: 0.82 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#858077", { seed: 2108, repX: 3, repY: 1 }), roughness: 0.92 });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x34393f, roughness: 0.46, metalness: 0.8 });
    const burlap = new THREE.MeshStandardMaterial({ color: 0xc2a77b, roughness: 0.94 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x6f5132, roughness: 0.9 });

    const bw = 2.48, bd = 2.65, bh = 2.08, bx = -0.58;
    group.add(box(bw + 0.18, 0.38, bd + 0.18, stoneMat, bx, GROUND_Y + 0.14, -0.08));
    const wallY0 = GROUND_Y + 0.33;
    // Lower timber story + upper corrugated iron cladding
    group.add(box(bw, 1.18, bd, woodMat, bx, wallY0 + 0.59, -0.08));
    group.add(box(bw + 0.03, 0.9, bd + 0.03, ironSheet, bx, wallY0 + 1.18 + 0.45, -0.08));
    addCornerTrims(group, bw + 0.03, bh, bd + 0.03, wallY0 + bh * 0.5, 0.13, darkWood);
    group.children.slice(-4).forEach((c) => { c.position.x += bx; c.position.z -= 0.08; });
    const wallTop = wallY0 + bh;
    group.add(box(bw + 0.12, 0.08, bd + 0.12, darkWood, bx, wallY0 + 1.18, -0.08));

    // Gable roof
    const roofG = new THREE.Group();
    roofG.position.set(bx, wallTop, -0.08);
    roofG.add(createGableRoof(bw, bd, 1.08, 0.26, roofMat, darkWood));
    roofG.add(makeGableInfill(bw, bd, bw, 0.26, 1.08, ironSheet, 0, 0.11));
    group.add(roofG);

    // Ground double doors & elevated loft double doors + overhanging hoist beam & pulley block
    const fz = -0.08 + bd * 0.5 + 0.02;
    group.add(box(1.18, 1.12, 0.08, darkWood, bx, wallY0 + 0.56, fz));
    for (const sx of [-0.27, 0.27]) group.add(box(0.5, 1.02, 0.05, woodMat, bx + sx, wallY0 + 0.56, fz + 0.035));
    // Loft doors slightly parted
    group.add(box(0.86, 0.76, 0.08, darkWood, bx, wallY0 + 1.62, fz));
    group.add(box(0.72, 0.64, 0.05, new THREE.MeshStandardMaterial({ color: 0x261e16, roughness: 0.96 }), bx, wallY0 + 1.62, fz + 0.02));
    for (const sx of [-1, 1]) {
      const ld = box(0.36, 0.64, 0.045, woodMat, bx + sx * 0.42, wallY0 + 1.62, fz + 0.12);
      ld.rotation.y = sx * 0.65;
      group.add(ld);
    }
    // Hoist beam projecting out from gable peak + pulley wheel + hanging rope
    const hoistY = wallTop + 0.66;
    group.add(box(0.14, 0.14, 0.92, darkWood, bx, hoistY, fz + 0.34));
    group.add(strut(new THREE.Vector3(bx, hoistY - 0.38, fz), new THREE.Vector3(bx, hoistY - 0.02, fz + 0.42), 0.038, darkWood, 6));
    const pul = mesh(new THREE.TorusGeometry(0.1, 0.024, 8, 16), darkIron, bx, hoistY - 0.16, fz + 0.66);
    pul.rotation.y = Math.PI * 0.5;
    group.add(pul, cyl(0.012, 0.012, 0.96, 6, twine, bx, hoistY - 0.64, fz + 0.66));
    group.add(mesh(raw(() => new THREE.TorusGeometry(0.04, 0.011, 6, 12, Math.PI * 1.4)), darkIron, bx, hoistY - 1.14, fz + 0.66));

    // Twin compact ribbed steel side hopper grain bins funneling via angled auger tubes into wall (+X)
    for (const bz of [-0.72, 0.56]) {
      const hx = 1.44, hr = 0.54;
      group.add(cyl(0.64, 0.66, 0.14, 18, stoneMat, hx, GROUND_Y + 0.06, bz));
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI * 0.5 + Math.PI * 0.25;
        group.add(strut(
          new THREE.Vector3(hx + Math.cos(a) * 0.48, GROUND_Y + 0.12, bz + Math.sin(a) * 0.48),
          new THREE.Vector3(hx + Math.cos(a) * 0.5, GROUND_Y + 1.08, bz + Math.sin(a) * 0.5),
          0.032, darkIron, 6
        ));
      }
      // Conical bottom hopper
      const hop = cyl(hr, 0.11, 0.66, 22, binSteel, hx, GROUND_Y + 0.72, bz);
      group.add(hop);
      // Cylindrical barrel with physical horizontal band ribs
      group.add(cyl(hr, hr, 1.34, 24, binSteel, hx, GROUND_Y + 1.72, bz));
      for (const ry of [1.18, 1.54, 1.9, 2.26]) {
        const rib = mesh(raw(() => new THREE.TorusGeometry(hr + 0.014, 0.014, 6, 24)), darkIron, hx, GROUND_Y + ry, bz);
        rib.rotation.x = Math.PI * 0.5;
        group.add(rib);
      }
      // Conical peaked bin cap
      group.add(cyl(0.08, hr + 0.05, 0.48, 22, binSteel, hx, GROUND_Y + 2.62, bz));
      group.add(cyl(0.11, 0.11, 0.09, 12, darkIron, hx, GROUND_Y + 2.88, bz));
      // Angled galvanized auger tube funneling from hopper boot into granary wall
      group.add(strut(
        new THREE.Vector3(hx - 0.08, GROUND_Y + 0.39, bz),
        new THREE.Vector3(bx + bw * 0.5 - 0.02, wallY0 + 1.48, bz),
        0.056, ironSheet, 10
      ));
    }

    // Neatly stacked grain sack pallets out front
    for (const [px, pz, ry] of [[-1.18, 1.72, 0.08], [0.22, 1.76, -0.14]]) {
      addPallet(group, woodMat, px, GROUND_Y, pz, ry);
      for (let i = 0; i < 3; i++) addSack(group, burlap, twine, px - 0.28 + i * 0.28, GROUND_Y + 0.09, pz - 0.12, 0.18, 0.21, 0.15, ry);
      for (let i = 0; i < 2; i++) addSack(group, burlap, twine, px - 0.16 + i * 0.32, GROUND_Y + 0.09, pz + 0.18, 0.18, 0.21, 0.15, ry + 0.2);
      addSack(group, burlap, twine, px, GROUND_Y + 0.30, pz, 0.19, 0.22, 0.15, ry - 0.1);
    }
    addPerimeterGrass(group, 2.65, 2.45, 2.08, 1.98, 86, 2109);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. GRAIN PROCESSING MILL
  // =========================================================================
  function buildGrainMill() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2111, dirt: "#9e8e75", cx: 256, cy: 325, rx: 168, ry: 150 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.65, 2.65, { mat: padMat, seed: 2112 }));

    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#928b7f", { seed: 2113, repX: 3, repY: 2 }), roughness: 0.92 });
    const timberMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#684a30", { seed: 2114, boards: 8 }), roughness: 0.86 });
    const upperWall = new THREE.MeshStandardMaterial({ map: makePlankTexture("#dfd4bf", { seed: 2115, boards: 9, repX: 2 }), roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#4d4843", { seed: 2116, repX: 2, repY: 2 }), roughness: 0.83 });
    const ductMat = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#adb7c0", { seed: 2117, ribs: 10 }), roughness: 0.32, metalness: 0.85 });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x343a40, roughness: 0.45, metalness: 0.8 });
    const flourMat = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.93 });
    const glassMat = makeGlassMat(0x98c9dc, 0xffd282, 0.36);

    const bw = 2.48, bd = 2.48, bx = -0.36, bz = -0.08;
    // Lower 1.5 stories fieldstone base
    const stoneH = 2.15;
    group.add(box(bw, stoneH, bd, stoneMat, bx, GROUND_Y + stoneH * 0.5 - 0.04, bz));
    group.add(box(bw + 0.14, 0.11, bd + 0.14, timberMat, bx, GROUND_Y + stoneH - 0.04, bz));
    // Upper timber-framed story (2.5-story tall millhouse profile)
    const upY0 = GROUND_Y + stoneH + 0.01;
    const upH = 1.06;
    group.add(box(bw + 0.04, upH, bd + 0.04, upperWall, bx, upY0 + upH * 0.5, bz));
    addCornerTrims(group, bw + 0.06, upH, bd + 0.06, upY0 + upH * 0.5, 0.13, timberMat);
    group.children.slice(-4).forEach((c) => { c.position.x += bx; c.position.z += bz; });
    for (const mx of [-0.55, 0.55]) {
      for (const sz of [-1, 1]) group.add(rawBox(0.08, upH, 0.07, timberMat, bx + mx, upY0 + upH * 0.5, bz + sz * (bd * 0.5 + 0.02)));
    }

    const wallTop = upY0 + upH;
    const roofH = 1.18;
    const roofG = new THREE.Group();
    roofG.position.set(bx, wallTop, bz);
    roofG.add(createGableRoof(bw + 0.04, bd + 0.04, roofH, 0.18, roofMat, timberMat));
    roofG.add(makeGableInfill(bw, bd, bw + 0.04, 0.18, roofH, upperWall, 0, 0.11));
    group.add(roofG);

    // Classic stepped-gable masonry parapet tabs framing front & back gable edges
    const steps = 4;
    for (const sz of [-1, 1]) {
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const sx = (1 - t) * (bw * 0.5 - 0.14);
        const sy = wallTop + t * roofH + 0.06;
        group.add(box(0.32, 0.24, 0.16, stoneMat, bx - sx, sy, bz + sz * (bd * 0.5 + 0.12)));
        group.add(box(0.32, 0.24, 0.16, stoneMat, bx + sx, sy, bz + sz * (bd * 0.5 + 0.12)));
      }
      group.add(box(0.38, 0.26, 0.18, stoneMat, bx, wallTop + roofH + 0.08, bz + sz * (bd * 0.5 + 0.12)));
    }

    // Rooftop dormer elevator cupola
    const cup = new THREE.Group();
    cup.position.set(bx, wallTop + roofH - 0.12, bz);
    cup.add(box(0.76, 0.72, 0.82, upperWall, 0, 0.36, 0));
    addLouverVent(cup, 0.42, 0.36, timberMat, darkIron, 0, 0.38, 0.41, 0);
    const cRoof = createGableRoof(0.8, 0.86, 0.44, 0.12, roofMat, timberMat);
    cRoof.position.y = 0.72;
    cup.add(cRoof);
    cup.add(makeGableInfill(0.76, 0.82, 0.8, 0.12, 0.44, upperWall, 0.72, 0.09));
    group.add(cup);

    // Arched cart loading bay on front ground floor (+Z)
    const fz = bz + bd * 0.5;
    addArchedDoor(group, 1.24, 1.38, stoneMat, new THREE.MeshStandardMaterial({ color: 0x2a221b, roughness: 0.96 }), darkIron, bx, GROUND_Y, fz, 0);
    for (const sx of [-0.66, 0.66]) group.add(cyl(0.08, 0.1, 0.36, 10, stoneMat, bx + sx, GROUND_Y + 0.18, fz + 0.18));

    // Windows across stories
    for (const [wx, wy] of [[bx - 0.72, GROUND_Y + 1.56], [bx + 0.72, GROUND_Y + 1.56], [bx, GROUND_Y + 1.62], [bx - 0.85, upY0 + 0.54], [bx, upY0 + 0.54], [bx + 0.85, upY0 + 0.54]]) {
      const wf = createFramedWindow(0.38, 0.46, timberMat, glassMat);
      wf.position.set(wx, wy, fz + 0.03);
      group.add(wf);
    }
    for (const wz of [bz - 0.62, bz + 0.62]) {
      const wl = createFramedWindow(0.42, 0.48, timberMat, glassMat);
      wl.position.set(bx - bw * 0.5 - 0.02, GROUND_Y + 1.36, wz);
      wl.rotation.y = -Math.PI * 0.5;
      group.add(wl);
    }

    // Twin exterior cylindrical cyclone dust collectors with angled duct pipes (+X)
    for (const cz of [-0.62, 0.42]) {
      const cx = 1.44;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        group.add(strut(
          new THREE.Vector3(cx + Math.cos(a) * 0.36, GROUND_Y, cz + Math.sin(a) * 0.36),
          new THREE.Vector3(cx + Math.cos(a) * 0.36, GROUND_Y + 1.82, cz + Math.sin(a) * 0.36),
          0.026, darkIron, 6
        ));
      }
      group.add(cyl(0.36, 0.09, 0.96, 20, ductMat, cx, GROUND_Y + 1.24, cz));
      group.add(cyl(0.36, 0.36, 0.92, 20, ductMat, cx, GROUND_Y + 2.18, cz));
      group.add(cyl(0.16, 0.16, 0.66, 14, ductMat, cx, GROUND_Y + 2.94, cz));
      group.add(cyl(0.24, 0.24, 0.05, 14, darkIron, cx, GROUND_Y + 3.3, cz));
      // Collection bin under cyclone valve
      group.add(cyl(0.24, 0.22, 0.42, 14, darkIron, cx, GROUND_Y + 0.21, cz));
      // Angled intake duct from upper millhouse into cyclone drum
      group.add(strut(
        new THREE.Vector3(bx + bw * 0.5 - 0.02, upY0 + 0.68, cz),
        new THREE.Vector3(cx - 0.24, GROUND_Y + 2.42, cz),
        0.082, ductMat, 12
      ));
      group.add(strut(
        new THREE.Vector3(bx + bw * 0.5 - 0.02, GROUND_Y + 1.56, cz),
        new THREE.Vector3(cx - 0.28, GROUND_Y + 1.98, cz),
        0.048, ductMat, 8
      ));
    }

    // Stacked cream flour sacks beside loading bay
    const twine = new THREE.MeshStandardMaterial({ color: 0x8b6a44, roughness: 0.9 });
    [[0.68, GROUND_Y, 1.48], [0.98, GROUND_Y, 1.54], [0.82, GROUND_Y, 1.78], [0.84, GROUND_Y + 0.24, 1.58], [-1.32, GROUND_Y, 1.52]].forEach(([x, y, z], i) => {
      addSack(group, flourMat, twine, x, y, z, 0.2, 0.25, 0.16, i * 0.45);
    });
    addPerimeterGrass(group, 2.55, 2.55, 1.98, 1.92, 86, 2119);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 11. BAKERY
  // =========================================================================
  function buildBakery() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2121, dirt: "#b39d82", cx: 256, cy: 330, rx: 160, ry: 145 }),
      roughness: 0.93
    });
    group.add(createTerrainPad(2.55, 2.55, { mat: padMat, seed: 2122 }));

    const brickMat = new THREE.MeshStandardMaterial({ map: makeBrickTex("#ba7347", "#dfd3be", 2123, 3, 2), roughness: 0.88 });
    const redBrick = new THREE.MeshStandardMaterial({ map: makeBrickTex("#9b4333", "#d4c6b2", 2124, 2, 4), roughness: 0.9 });
    const stuccoMat = new THREE.MeshStandardMaterial({ map: makeStuccoTex("#f2e6cf", 2125), roughness: 0.84 });
    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#6d492d", { seed: 2126, boards: 7 }), roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#6d3f31", { seed: 2127, repX: 2, repY: 2 }), roughness: 0.83 });
    const awningMat = new THREE.MeshStandardMaterial({ map: makeStripeTex("#c5322e", "#f7efe0", 14), roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2f3338, roughness: 0.46, metalness: 0.78 });
    const crustMat = new THREE.MeshStandardMaterial({ color: 0xd48e37, roughness: 0.64 });
    const warmBack = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: 0.92, roughness: 0.5 });

    const bw = 2.85, bd = 2.28, bh = 1.66, bz = -0.22;
    // Lower honey-brick wainscot + upper warm cream stucco walls
    group.add(box(bw, 0.78, bd, brickMat, 0, GROUND_Y + 0.36, bz));
    group.add(box(bw + 0.06, 0.06, bd + 0.06, woodMat, 0, GROUND_Y + 0.76, bz));
    group.add(box(bw - 0.02, 0.92, bd - 0.02, stuccoMat, 0, GROUND_Y + 0.78 + 0.46, bz));
    addCornerTrims(group, bw, bh, bd, GROUND_Y + 0.79, 0.12, woodMat);
    group.children.slice(-4).forEach((c) => { c.position.z += bz; });

    // Steep cozy shingled cottage roof
    const wallTop = GROUND_Y + 1.7;
    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, bz);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(bd, bw, 1.38, 0.3, roofMat, woodMat));
    roofG.add(makeGableInfill(bd, bw, bd, 0.3, 1.38, stuccoMat, 0, 0.11));
    group.add(roofG);

    // Tall smoking red-brick hearth chimney stack on right side (+X)
    const chX = bw * 0.5 + 0.18, chZ = bz - 0.18;
    group.add(box(0.68, 1.25, 0.84, redBrick, chX, GROUND_Y + 0.58, chZ));
    group.add(box(0.54, 2.25, 0.62, redBrick, chX - 0.04, GROUND_Y + 2.26, chZ));
    group.add(box(0.66, 0.14, 0.74, redBrick, chX - 0.04, GROUND_Y + 3.42, chZ));
    group.add(cyl(0.14, 0.17, 0.34, 12, new THREE.MeshStandardMaterial({ color: 0xb5593b, roughness: 0.78 }), chX - 0.04, GROUND_Y + 3.64, chZ));
    addSmokePlume(group, idleParts, chX - 0.04, GROUND_Y + 3.84, chZ, 0.95);

    // Recessed glowing bay display window with golden loaf boules on interior shelf
    const fz = bz + bd * 0.5;
    const bay = new THREE.Group();
    bay.position.set(-0.46, GROUND_Y + 0.96, fz + 0.14);
    bay.add(box(1.38, 0.1, 0.42, woodMat, 0, -0.44, 0));
    bay.add(box(1.38, 0.09, 0.42, woodMat, 0, 0.42, 0));
    bay.add(rawBox(1.24, 0.78, 0.04, warmBack, 0, 0, -0.14));
    bay.add(rawBox(1.22, 0.04, 0.28, woodMat, 0, -0.22, 0));
    bay.add(rawBox(1.22, 0.04, 0.26, woodMat, 0, 0.08, -0.02));
    // Golden loaf boules arranged across both display shelves
    const bouleGeo = raw(() => new THREE.SphereGeometry(0.11, 10, 7));
    for (const sy of [-0.15, 0.15]) {
      for (let i = 0; i < 4; i++) {
        const lf = mesh(bouleGeo, crustMat, -0.42 + i * 0.28, sy, 0.01);
        lf.scale.set(1.12, 0.62, 0.84);
        bay.add(lf);
      }
    }
    const paneMat = makeWaterMat("#e8f6ff", 2128, { opacity: 0.26, roughness: 0.06 });
    bay.add(rawBox(1.26, 0.78, 0.02, paneMat, 0, 0, 0.18));
    for (const sx of [-0.64, -0.21, 0.21, 0.64]) bay.add(rawBox(0.048, 0.82, 0.06, woodMat, sx, 0, 0.18));
    group.add(bay);

    // Scalloped red-and-cream striped fabric storefront awning above display window
    addStripedAwning(group, 1.56, 0.68, 0.34, awningMat, ironMat, -0.46, GROUND_Y + 1.58, fz + 0.01);

    // Arched shop door on front right
    addArchedDoor(group, 0.82, 1.32, woodMat, new THREE.MeshStandardMaterial({ color: 0x8b522c, roughness: 0.74 }), ironMat, 0.84, GROUND_Y + 0.06, fz, 0);
    group.add(box(0.98, 0.1, 0.38, redBrick, 0.84, GROUND_Y + 0.03, fz + 0.22));

    // Hanging painted bread signboard on scrolled iron bracket
    const signTex = makeSignTex("#f7ead0", "#6d4224", "#5c2f16", ["BAKERY"], (ctx) => {
      ctx.fillStyle = "#d48a34";
      ctx.beginPath();
      ctx.ellipse(128, 34, 34, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.68 });
    group.add(rawBox(0.035, 0.035, 0.56, ironMat, 1.34, GROUND_Y + 1.58, fz + 0.28));
    group.add(box(0.045, 0.28, 0.52, signMat, 1.34, GROUND_Y + 1.38, fz + 0.32));

    // Side window + charming barrel flower pots
    const ws = createFramedWindow(0.56, 0.62, woodMat, makeGlassMat(0xcdeaf2, 0xffd584, 0.48));
    ws.position.set(-bw * 0.5 - 0.02, GROUND_Y + 1.12, bz);
    ws.rotation.y = -Math.PI * 0.5;
    group.add(ws);
    addBarrelPlanter(group, -1.28, GROUND_Y, fz + 0.42, [0xe04848, 0xf8d04a, 0xfff7e8], 2129);
    addBarrelPlanter(group, 1.38, GROUND_Y, fz + 0.38, [0xf28b3c, 0xee5566, 0xfff2cc], 2130);
    addPerimeterGrass(group, 2.45, 2.45, 1.75, 1.62, 92, 2131);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 12. CHEESE FACTORY
  // =========================================================================
  function buildCheeseFactory() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2135, dirt: "#a6957b", cx: 266, cy: 318, rx: 170, ry: 145 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.65, 2.55, { mat: padMat, seed: 2136 }));

    const wallMat = new THREE.MeshStandardMaterial({ map: makeStuccoTex("#e9cf9c", 2137), roughness: 0.84 });
    const timberMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#5e3f27", { seed: 2138, boards: 7 }), roughness: 0.84 });
    const rackWood = new THREE.MeshStandardMaterial({ map: makePlankTexture("#9e7447", { seed: 2139, boards: 8 }), roughness: 0.84 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#3f3a36", { seed: 2140, repX: 2, repY: 2 }), roughness: 0.82 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#8a857c", { seed: 2141, repX: 3, repY: 1 }), roughness: 0.92 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd8ab46, roughness: 0.26, metalness: 0.88 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd2dbe2, roughness: 0.24, metalness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x33373c, roughness: 0.48, metalness: 0.76 });
    const cheeseGold = new THREE.MeshStandardMaterial({ color: 0xebb134, roughness: 0.42 });
    const cheeseAmber = new THREE.MeshStandardMaterial({ color: 0xd88e22, roughness: 0.38 });
    const cheeseRed = new THREE.MeshStandardMaterial({ color: 0xb8362a, roughness: 0.36 });

    const bw = 2.55, bd = 2.38, bh = 1.68, bx = -0.46, bz = -0.18;
    group.add(box(bw + 0.16, 0.34, bd + 0.16, stoneMat, bx, GROUND_Y + 0.12, bz));
    const wallY0 = GROUND_Y + 0.29;
    group.add(box(bw, bh, bd, wallMat, bx, wallY0 + bh * 0.5, bz));
    addCornerTrims(group, bw, bh, bd, wallY0 + bh * 0.5, 0.13, timberMat);
    group.children.slice(-4).forEach((c) => { c.position.x += bx; c.position.z += bz; });
    const wallTop = wallY0 + bh;
    group.add(box(bw + 0.1, 0.08, bd + 0.1, timberMat, bx, wallTop, bz));

    // Dark shingled Alpine gable roof with generous overhang
    const roofG = new THREE.Group();
    roofG.position.set(bx, wallTop, bz);
    roofG.add(createGableRoof(bw, bd, 1.16, 0.34, roofMat, timberMat));
    roofG.add(makeGableInfill(bw, bd, bw, 0.34, 1.16, wallMat, 0, 0.11));
    group.add(roofG);

    // Brass rooftop turbine/vent cowl (gently oscillating)
    const vent = new THREE.Group();
    vent.position.set(bx, wallTop + 1.14, bz);
    vent.add(cyl(0.16, 0.2, 0.36, 16, brassMat, 0, 0.16, 0));
    const cowl = new THREE.Group();
    cowl.position.set(0, 0.38, 0);
    const hood = mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.38, 16), brassMat, 0.06, 0.1, 0);
    hood.rotation.z = Math.PI * 0.5;
    cowl.add(hood);
    cowl.add(rawBox(0.28, 0.18, 0.02, brassMat, -0.18, 0.22, 0));
    vent.add(cowl);
    idleParts.push({ mesh: cowl, axis: "y", base: 0.2, amp: 0.32, freq: 0.72, phase: 1.1 });
    group.add(vent);

    // Arched timber doorway + stoop + decorative wheel crest sign on front gable
    const fz = bz + bd * 0.5;
    addArchedDoor(group, 0.92, 1.34, timberMat, rackWood, ironMat, bx, wallY0, fz, 0);
    group.add(box(1.16, 0.16, 0.44, stoneMat, bx, GROUND_Y + 0.08, fz + 0.24));
    group.add(box(1.04, 0.14, 0.32, stoneMat, bx, GROUND_Y + 0.22, fz + 0.16));

    // Cheese wheel crest medallion on gable
    const crest = new THREE.Group();
    crest.position.set(bx, wallTop + 0.52, fz + 0.045);
    const cRim = cyl(0.35, 0.36, 0.05, 22, timberMat, 0, 0, 0);
    cRim.rotation.x = Math.PI * 0.5;
    const cWheel = mesh(raw(() => new THREE.CylinderGeometry(0.27, 0.27, 0.08, 18, 1, false, 0.2, Math.PI * 1.72)), cheeseGold, 0, 0, 0.025);
    cWheel.rotation.x = Math.PI * 0.5;
    crest.add(cRim, cWheel);
    group.add(crest);

    const glassMat = makeGlassMat(0xaad6e4, 0xffd78c, 0.38);
    for (const sx of [-0.84, 0.84]) {
      const wf = createFramedWindow(0.46, 0.56, timberMat, glassMat);
      wf.position.set(bx + sx, wallY0 + 0.94, fz + 0.02);
      group.add(wf);
    }
    const wl = createFramedWindow(0.56, 0.62, timberMat, glassMat);
    wl.position.set(bx - bw * 0.5 - 0.02, wallY0 + 0.96, bz);
    wl.rotation.y = -Math.PI * 0.5;
    group.add(wl);

    // Outdoor shaded aging rack laden with plump waxed golden-amber cheese wheels (+X side)
    const rk = new THREE.Group();
    rk.position.set(1.36, GROUND_Y, 0.02);
    rk.add(box(1.02, 0.1, 1.98, stoneMat, 0, 0.04, 0));
    for (const px of [-0.38, 0.38]) {
      for (const pz of [-0.84, 0.84]) {
        const h = px < 0 ? 1.54 : 1.24;
        rk.add(box(0.085, h, 0.085, timberMat, px, h * 0.5 + 0.08, pz));
      }
    }
    const rRoof = rawBox(1.18, 0.06, 2.12, roofMat, 0, 1.48, 0);
    rRoof.rotation.z = -0.34;
    rk.add(rRoof);
    addShingledSlope(rk, 0.56, 1.28, -0.56, 1.66, 2.12, roofMat, 2142, timberMat, false);
    const wheelGeo = raw(() => new THREE.CylinderGeometry(0.165, 0.165, 0.11, 16));
    const wMats = [cheeseGold, cheeseAmber, cheeseGold, cheeseRed];
    for (let tier = 0; tier < 3; tier++) {
      const sy = 0.38 + tier * 0.32;
      rk.add(rawBox(0.76, 0.042, 1.72, rackWood, 0, sy, 0));
      for (let i = 0; i < 4; i++) {
        for (const ox of [-0.18, 0.18]) {
          const wz = -0.62 + i * 0.41;
          rk.add(mesh(wheelGeo, wMats[(tier + i + (ox > 0 ? 1 : 0)) % 4], ox, sy + 0.076, wz));
        }
      }
    }
    group.add(rk);

    // Milk churns beside the stoop
    for (const [cx, cz] of [[bx + 0.72, fz + 0.46], [bx + 0.98, fz + 0.32], [bx - 0.76, fz + 0.42]]) {
      group.add(cyl(0.105, 0.13, 0.34, 14, steelMat, cx, GROUND_Y + 0.17, cz));
      group.add(cyl(0.08, 0.105, 0.09, 14, steelMat, cx, GROUND_Y + 0.38, cz));
      group.add(cyl(0.095, 0.085, 0.045, 14, brassMat, cx, GROUND_Y + 0.44, cz));
    }
    addPerimeterGrass(group, 2.55, 2.45, 1.92, 1.68, 90, 2144);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 13. JAM FACTORY
  // =========================================================================
  function buildJamFactory() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2151, dirt: "#ab947a", cx: 256, cy: 325, rx: 165, ry: 145 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.55, 2.55, { mat: padMat, seed: 2152 }));

    const roseMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#b56272", { seed: 2153, horizontal: true, boards: 9, repX: 2 }), roughness: 0.78 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf6eee0, roughness: 0.7 });
    const woodMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#865c3b", { seed: 2154, boards: 8 }), roughness: 0.84 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#523d46", { seed: 2155, repX: 2, repY: 2 }), roughness: 0.82 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#8f8984", { seed: 2156, repX: 3, repY: 1 }), roughness: 0.92 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd07645, roughness: 0.24, metalness: 0.9 });
    const awnMat = new THREE.MeshStandardMaterial({ map: makeStripeTex("#9e2b47", "#faf2e4", 12), roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x353238, roughness: 0.46, metalness: 0.76 });
    const glassMat = makeGlassMat(0xc5e7f2, 0xffd494, 0.44);

    const bw = 2.86, bd = 2.24, bh = 1.66, bz = -0.34;
    group.add(box(bw + 0.16, 0.3, bd + 0.16, stoneMat, 0, GROUND_Y + 0.11, bz));
    const wallY0 = GROUND_Y + 0.26;
    group.add(box(bw, bh, bd, roseMat, 0, wallY0 + bh * 0.5, bz));
    addCornerTrims(group, bw, bh, bd, wallY0 + bh * 0.5, 0.12, creamMat);
    group.children.slice(-4).forEach((c) => { c.position.z += bz; });
    const wallTop = wallY0 + bh;
    group.add(box(bw + 0.1, 0.08, bd + 0.1, creamMat, 0, wallTop, bz));

    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, bz);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(bd, bw, 1.12, 0.28, roofMat, creamMat));
    roofG.add(makeGableInfill(bd, bw, bd, 0.28, 1.12, creamMat, 0, 0.11));
    group.add(roofG);

    // Twin gleaming copper roof exhaust steam stacks
    for (const sx of [-0.62, 0.42]) {
      const sz = bz - 0.24;
      group.add(cyl(0.24, 0.28, 0.14, 16, copperMat, sx, wallTop + 0.86, sz));
      group.add(cyl(0.16, 0.19, 1.05, 20, copperMat, sx, wallTop + 1.42, sz));
      group.add(mesh(raw(() => new THREE.TorusGeometry(0.175, 0.02, 6, 18)), ironMat, sx, wallTop + 1.56, sz));
      group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
      group.add(cyl(0.06, 0.28, 0.16, 18, copperMat, sx, wallTop + 2.08, sz));
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        group.add(rawBox(0.02, 0.14, 0.02, ironMat, sx + Math.cos(a) * 0.14, wallTop + 1.98, sz + Math.sin(a) * 0.14));
      }
      addSmokePlume(group, idleParts, sx, wallTop + 2.18, sz, 0.65, 0xfaf6f4);
    }

    // Front arched doorway, striped awning, warm windows
    const fz = bz + bd * 0.5;
    addArchedDoor(group, 0.82, 1.28, creamMat, new THREE.MeshStandardMaterial({ color: 0x7b2b3e, roughness: 0.68 }), ironMat, 0, wallY0, fz, 0);
    addStripedAwning(group, 2.52, 0.72, 0.34, awnMat, ironMat, 0, wallY0 + 1.44, fz + 0.01);
    for (const sx of [-0.94, 0.94]) {
      const wf = createFramedWindow(0.52, 0.62, creamMat, glassMat);
      wf.position.set(sx, wallY0 + 0.88, fz + 0.02);
      group.add(wf);
    }
    for (const side of [-1, 1]) {
      const ws = createFramedWindow(0.56, 0.62, creamMat, glassMat);
      ws.position.set(side * (bw * 0.5 + 0.02), wallY0 + 0.9, bz);
      ws.rotation.y = side * Math.PI * 0.5;
      group.add(ws);
    }

    // Timber porch display table holding tiny glistening crimson & amber glass jam jars
    const tbl = new THREE.Group();
    tbl.position.set(-0.88, GROUND_Y, fz + 0.62);
    tbl.add(box(1.06, 0.06, 0.52, woodMat, 0, 0.58, 0));
    for (const lx of [-0.46, 0.46]) for (const lz of [-0.2, 0.2]) tbl.add(box(0.055, 0.58, 0.055, woodMat, lx, 0.29, lz));
    const jarGeo = raw(() => new THREE.CylinderGeometry(0.038, 0.04, 0.095, 10));
    const lidGeo = raw(() => new THREE.CylinderGeometry(0.043, 0.044, 0.024, 10));
    const jamColors = [0xc41c38, 0xe88d1c, 0x6c1d52, 0xd93628];
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xfaf0dc, roughness: 0.65 });
    for (let i = 0; i < 10; i++) {
      const jx = -0.38 + (i % 5) * 0.19;
      const jz = i < 5 ? -0.11 : 0.11;
      const jm = makeGlassMat(jamColors[i % 4]);
      tbl.add(mesh(jarGeo, jm, jx, 0.655, jz));
      tbl.add(mesh(lidGeo, lidMat, jx, 0.71, jz));
    }
    group.add(tbl);

    // Fruit crates brimming with glossy apples & berries
    addWoodCrate(group, woodMat, 0xcf2626, 0.86, GROUND_Y, fz + 0.58, -0.16, 2157);
    addWoodCrate(group, woodMat, 0x4b2468, 1.32, GROUND_Y, fz + 0.66, 0.22, 2158);
    addWoodCrate(group, woodMat, 0xd84c28, 1.04, GROUND_Y + 0.25, fz + 0.60, 0.08, 2159);
    addPerimeterGrass(group, 2.45, 2.45, 1.72, 1.62, 92, 2160);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 14. FISH HATCHERY
  // =========================================================================
  function buildFishHatchery() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2161, dirt: "#9ea2a0", cx: 256, cy: 268, rx: 190, ry: 175 }),
      roughness: 0.92
    });
    group.add(createTerrainPad(2.75, 2.55, { mat: padMat, seed: 2162 }));

    const timberMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#7d5b3b", { seed: 2163, boards: 7 }), roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#44555e", { seed: 2164, repX: 3, repY: 2 }), roughness: 0.82 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xb6bbb9, roughness: 0.86 });
    const blueCoat = new THREE.MeshStandardMaterial({ color: 0x3b7fa1, roughness: 0.54 });
    const pvcMat = new THREE.MeshStandardMaterial({ color: 0x2675b8, roughness: 0.34, metalness: 0.12 });
    const waterMat = makeWaterMat("#268e9f", 2165, { opacity: 0.88, repX: 2, repY: 1 });
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xe6fbff, roughness: 0.35, transparent: true, opacity: 0.78 });

    const sw = 4.2, sd = 3.15, ph = 2.02;
    group.add(box(sw + 0.16, 0.16, sd + 0.16, concMat, 0, GROUND_Y + 0.06, 0));

    // Open-sided timber post-and-truss shingled canopy
    const pxs = [-1.96, 0, 1.96];
    const pzs = [-1.42, 1.42];
    for (const px of pxs) {
      for (const pz of pzs) {
        group.add(box(0.14, ph, 0.14, timberMat, px, GROUND_Y + 0.14 + ph * 0.5, pz));
      }
      // Tie beam + exposed king-post triangular truss & knee braces
      const ty = GROUND_Y + 0.14 + ph;
      group.add(box(0.12, 0.13, sd - 0.18, timberMat, px, ty, 0));
      group.add(box(0.10, 0.92, 0.10, timberMat, px, ty + 0.46, 0));
      group.add(strut(new THREE.Vector3(px, ty + 0.05, 0), new THREE.Vector3(px, ty + 0.52, -0.78), 0.042, timberMat, 6));
      group.add(strut(new THREE.Vector3(px, ty + 0.05, 0), new THREE.Vector3(px, ty + 0.52, 0.78), 0.042, timberMat, 6));
      for (const sz of [-1, 1]) {
        group.add(strut(new THREE.Vector3(px, ty - 0.42, sz * 1.42), new THREE.Vector3(px, ty - 0.02, sz * 0.98), 0.04, timberMat, 6));
      }
    }
    const topY = GROUND_Y + 0.14 + ph;
    for (const pz of pzs) group.add(box(sw, 0.14, 0.14, timberMat, 0, topY, pz));

    const roofG = new THREE.Group();
    roofG.position.set(0, topY + 0.06, 0);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(sd, sw, 1.08, 0.28, roofMat, timberMat));
    group.add(roofG);

    // 3 tiered concrete/blue aquaculture raceway tanks (left/center)
    for (let i = 0; i < 3; i++) {
      const rx = -0.58;
      const rz = -0.76 + i * 0.78;
      const th = 0.66 - i * 0.13;
      const rw = 2.28, rd = 0.62, wt = 0.07;
      group.add(box(rw, th, wt, concMat, rx, GROUND_Y + 0.14 + th * 0.5, rz - rd * 0.5 + wt * 0.5));
      group.add(box(rw, th, wt, concMat, rx, GROUND_Y + 0.14 + th * 0.5, rz + rd * 0.5 - wt * 0.5));
      group.add(box(wt, th, rd, concMat, rx - rw * 0.5 + wt * 0.5, GROUND_Y + 0.14 + th * 0.5, rz));
      group.add(box(wt, th, rd, concMat, rx + rw * 0.5 - wt * 0.5, GROUND_Y + 0.14 + th * 0.5, rz));
      group.add(rawBox(rw - wt * 2, 0.06, rd - wt * 2, blueCoat, rx, GROUND_Y + 0.18, rz));
      const wy = GROUND_Y + 0.14 + th - 0.07;
      group.add(rawBox(rw - wt * 2, 0.04, rd - wt * 2, waterMat, rx, wy, rz));
      // Overhead blue PVC spray bar + frothy bubble rings
      const bar = cyl(0.022, 0.022, rw - 0.18, 8, pvcMat, rx, wy + 0.44, rz);
      bar.rotation.z = Math.PI * 0.5;
      group.add(bar);
      for (const sx of [-0.66, 0, 0.66]) {
        group.add(mesh(raw(() => new THREE.CylinderGeometry(0.01, 0.016, 0.42, 6)), foamMat, rx + sx, wy + 0.22, rz));
        const br = mesh(raw(() => new THREE.TorusGeometry(0.11, 0.016, 6, 14)), foamMat, rx + sx, wy + 0.024, rz);
        br.rotation.x = Math.PI * 0.5;
        group.add(br);
      }
      if (i < 2) {
        group.add(rawBox(0.28, 0.04, 0.22, blueCoat, rx + 0.42, wy - 0.01, rz + rd * 0.5 + 0.06));
      }
    }
    // Cross supply PVC riser header
    const hdr = cyl(0.032, 0.032, 2.2, 10, pvcMat, -1.66, GROUND_Y + 1.18, 0);
    hdr.rotation.x = Math.PI * 0.5;
    group.add(hdr, cyl(0.035, 0.038, 1.08, 10, pvcMat, -1.66, GROUND_Y + 0.66, -1.04));

    // 1 circular fry tank (right side)
    const fx = 1.24, fz = 0.06, fr = 0.58, fh = 0.58;
    group.add(cyl(fr, fr, fh, 26, concMat, fx, GROUND_Y + 0.14 + fh * 0.5, fz));
    group.add(mesh(new THREE.TorusGeometry(fr - 0.03, 0.045, 8, 26), blueCoat, fx, GROUND_Y + 0.14 + fh, fz));
    group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
    group.add(cyl(fr - 0.07, fr - 0.07, 0.04, 24, waterMat, fx, GROUND_Y + 0.14 + fh - 0.05, fz));
    const fryBub = mesh(raw(() => new THREE.TorusGeometry(0.18, 0.02, 6, 18)), foamMat, fx, GROUND_Y + 0.14 + fh - 0.02, fz);
    fryBub.rotation.x = Math.PI * 0.5;
    group.add(fryBub);

    // Side dip-net rack
    const nr = new THREE.Group();
    nr.position.set(1.32, GROUND_Y + 0.14, -1.16);
    nr.add(rawBox(0.84, 0.05, 0.08, timberMat, 0, 0.96, 0));
    for (const nx of [-0.24, 0.24]) {
      const hdl = mesh(raw(() => new THREE.CylinderGeometry(0.015, 0.015, 1.22, 6)), timberMat, nx, 0.62, 0.08);
      hdl.rotation.x = -0.14;
      nr.add(hdl);
      const hoop = mesh(raw(() => new THREE.TorusGeometry(0.14, 0.012, 6, 14)), pvcMat, nx, 1.26, -0.02);
      nr.add(hoop);
      const bag = mesh(raw(() => new THREE.ConeGeometry(0.135, 0.22, 10)), foamMat, nx, 1.26, -0.13);
      bag.rotation.x = -Math.PI * 0.5;
      nr.add(bag);
    }
    group.add(nr);
    addPerimeterGrass(group, 2.65, 2.45, 2.18, 1.66, 80, 2169);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 15. COMPOSTING STATION
  // =========================================================================
  function buildCompostingStation() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2171, dirt: "#7f684c", cx: 256, cy: 306, rx: 178, ry: 140 }),
      roughness: 0.95
    });
    group.add(createTerrainPad(2.55, 2.25, { mat: padMat, seed: 2172 }));

    const cedarMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#9e6e44", { seed: 2173, horizontal: true, boards: 7 }), roughness: 0.87 });
    const postMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#644328", { seed: 2174, boards: 6 }), roughness: 0.9 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#58493c", { seed: 2175, repX: 3, repY: 2 }), roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.48, metalness: 0.78 });

    const totalW = 3.45, bayW = totalW / 3, bd = 1.28, sz = -0.34;
    // 4 upright cedar corner/divider posts (taller at back for lean-to roof)
    for (let i = 0; i <= 3; i++) {
      const px = -totalW * 0.5 + i * bayW;
      group.add(box(0.11, 1.88, 0.11, postMat, px, GROUND_Y + 0.92, sz - bd * 0.5));
      group.add(box(0.11, 1.48, 0.11, postMat, px, GROUND_Y + 0.72, sz + bd * 0.5));
      // Slatted partition walls
      for (let s = 0; s < 6; s++) {
        group.add(rawBox(0.036, 0.13, bd - 0.08, cedarMat, px, GROUND_Y + 0.12 + s * 0.165, sz));
      }
    }
    // Slatted back wall
    for (let s = 0; s < 6; s++) {
      group.add(rawBox(totalW, 0.13, 0.038, cedarMat, 0, GROUND_Y + 0.12 + s * 0.165, sz - bd * 0.5));
    }
    // Stepped removable front slatted retainer boards + 3 distinct compost stage mounds
    const stageCfg = [
      { slats: 5, h: 0.78, color: "#557d32", seed: 2176, bits: 0xd9b143 }, // Bay 1: fresh green trimmings & straw
      { slats: 4, h: 0.62, color: "#563b24", seed: 2177, bits: 0x7a5738 }, // Bay 2: active mid-brown compost
      { slats: 2, h: 0.44, color: "#261d16", seed: 2178, bits: 0x3a2d23 }  // Bay 3: fine sifted black humus
    ];
    const r = mulberry32(2179);
    const bitGeo = raw(() => new THREE.DodecahedronGeometry(0.045, 0));
    stageCfg.forEach((st, i) => {
      const bx = -bayW + i * bayW;
      for (let s = 0; s < st.slats; s++) {
        group.add(rawBox(bayW - 0.1, 0.125, 0.035, cedarMat, bx, GROUND_Y + 0.11 + s * 0.155, sz + bd * 0.5));
      }
      const mMat = new THREE.MeshStandardMaterial({ map: makeSoilTexture(st.color, { seed: st.seed }), roughness: 0.96 });
      const mound = mesh(new THREE.SphereGeometry(0.56, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), mMat, bx, GROUND_Y + 0.02, sz - 0.04);
      mound.scale.set(0.92, st.h / 0.52, 0.96);
      group.add(mound);
      // Surface trimmings / straw / clumps
      const bMat = new THREE.MeshStandardMaterial({ color: st.bits, roughness: 0.9 });
      const inst = new THREE.InstancedMesh(bitGeo, bMat, 22);
      const dummy = new THREE.Object3D();
      for (let k = 0; k < 22; k++) {
        const a = r() * Math.PI * 2, d = r() * 0.38;
        dummy.position.set(bx + Math.cos(a) * d, GROUND_Y + st.h * (0.62 + (1 - d / 0.4) * 0.34), sz - 0.04 + Math.sin(a) * d);
        dummy.rotation.set(r() * 3, r() * 3, r() * 3);
        dummy.scale.set(i === 0 ? 1.9 : 0.9, 0.45, 0.75);
        dummy.updateMatrix();
        inst.setMatrixAt(k, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    });

    // Overhanging lean-to shingled shelter roof
    group.add(box(totalW + 0.22, 0.1, 0.11, postMat, 0, GROUND_Y + 1.88, sz - bd * 0.5));
    group.add(box(totalW + 0.22, 0.1, 0.11, postMat, 0, GROUND_Y + 1.48, sz + bd * 0.5));
    const roofG = new THREE.Group();
    roofG.position.set(0, GROUND_Y, sz);
    roofG.rotation.y = Math.PI * 0.5;
    const deck = rawBox(bd + 0.76, 0.065, totalW + 0.52, postMat, -0.04, 1.67, 0);
    deck.rotation.z = Math.atan2(0.4, bd);
    roofG.add(deck);
    addShingledSlope(roofG, -(bd * 0.5 + 0.42), 1.37, bd * 0.5 + 0.34, 1.98, totalW + 0.52, roofMat, 2180, postMat, true);
    group.add(roofG);

    // Tilted wire-mesh wooden soil sifter frame over a sifted humus mound in front of Bay 3
    const humusMat = new THREE.MeshStandardMaterial({ map: makeSoilTexture("#221913", { seed: 2181 }), roughness: 0.97 });
    const sPile = mesh(new THREE.ConeGeometry(0.42, 0.24, 16), humusMat, 1.08, GROUND_Y + 0.10, 0.98);
    group.add(sPile);
    const sifter = new THREE.Group();
    sifter.position.set(1.06, GROUND_Y + 0.42, 0.92);
    sifter.rotation.set(0.58, -0.35, 0);
    for (const sx of [-0.34, 0.34]) sifter.add(rawBox(0.055, 0.88, 0.055, cedarMat, sx, 0, 0));
    for (const sy of [-0.41, 0.41]) sifter.add(rawBox(0.72, 0.055, 0.055, cedarMat, 0, sy, 0));
    const meshGeo = raw(() => new THREE.CylinderGeometry(0.004, 0.004, 0.78, 4));
    for (let i = -5; i <= 5; i++) sifter.add(mesh(meshGeo, ironMat, i * 0.055, 0, 0));
    const strutS = raw(() => new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6));
    for (const sx of [-0.32, 0.32]) {
      const leg = mesh(strutS, postMat, sx, -0.1, -0.34);
      leg.rotation.x = -0.82;
      sifter.add(leg);
    }
    group.add(sifter);

    // Detailed propped pitchfork leaning against front-left post
    const pf = new THREE.Group();
    pf.position.set(-1.58, GROUND_Y + 0.68, sz + bd * 0.5 + 0.28);
    pf.rotation.set(-0.28, 0.22, 0.1);
    pf.add(cyl(0.02, 0.022, 1.38, 8, cedarMat, 0, 0.12, 0));
    pf.add(rawBox(0.28, 0.028, 0.026, ironMat, 0, -0.54, 0));
    for (let i = 0; i < 4; i++) {
      pf.add(mesh(raw(() => new THREE.CylinderGeometry(0.007, 0.003, 0.28, 5)), ironMat, -0.11 + i * 0.073, -0.68, 0.015));
    }
    group.add(pf);
    addScatteredPebbles(group, -0.2, 0.88, 1.6, 0.55, 28, 2182);
    addPerimeterGrass(group, 2.45, 2.15, 1.85, 1.42, 95, 2183);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 16. FARM WORKSHOP
  // =========================================================================
  function buildFarmWorkshop() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2191, dirt: "#8c7b66", cx: 256, cy: 325, rx: 178, ry: 148 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.7, 2.55, { mat: padMat, seed: 2192 }));

    const oakRed = new THREE.MeshStandardMaterial({ map: makePlankTexture("#8b3b2c", { seed: 2193, boards: 10, repX: 2 }), roughness: 0.84 });
    const steelDark = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#424950", { seed: 2194, ribs: 16, repX: 2 }), roughness: 0.44, metalness: 0.74 });
    const trimMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#4b3523", { seed: 2195, boards: 6 }), roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#3a3f46", { seed: 2196, repX: 3, repY: 2 }), roughness: 0.82 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xa4a39d, roughness: 0.92 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.38, metalness: 0.88 });
    const benchWood = new THREE.MeshStandardMaterial({ map: makePlankTexture("#b08252", { seed: 2197, horizontal: true, boards: 5 }), roughness: 0.8 });
    const drumRed = new THREE.MeshStandardMaterial({ color: 0xc22c26, roughness: 0.36, metalness: 0.55 });
    const darkIn = new THREE.MeshStandardMaterial({ color: 0x231e19, roughness: 0.96 });

    const bw = 3.35, bd = 2.15, bh = 1.82, bz = -0.34;
    group.add(box(bw + 0.18, 0.18, bd + 0.18, concMat, 0, GROUND_Y + 0.06, bz));
    const y0 = GROUND_Y + 0.15;
    // Hollow front bay showing detailed interior workbench outline
    group.add(box(bw, bh, 0.14, oakRed, 0, y0 + bh * 0.5, bz - bd * 0.5 + 0.07));
    group.add(box(0.14, bh, bd, steelDark, -bw * 0.5 + 0.07, y0 + bh * 0.5, bz));
    group.add(box(0.14, bh, bd, steelDark, bw * 0.5 - 0.07, y0 + bh * 0.5, bz));
    group.add(box(bw - 0.28, bh - 0.12, 0.06, darkIn, 0, y0 + bh * 0.5, bz - bd * 0.5 + 0.16));
    // Front wall cheeks framing wide open sliding shop bay
    const fz = bz + bd * 0.5;
    group.add(box(0.86, bh, 0.14, oakRed, -1.24, y0 + bh * 0.5, fz - 0.07));
    group.add(box(0.86, bh, 0.14, oakRed, 1.24, y0 + bh * 0.5, fz - 0.07));
    group.add(box(1.66, 0.36, 0.14, oakRed, 0, y0 + bh - 0.18, fz - 0.07));
    addCornerTrims(group, bw, bh, bd, y0 + bh * 0.5, 0.13, trimMat);
    group.children.slice(-4).forEach((c) => { c.position.z += bz; });

    // Twin open sliding barn shop doors mounted on black steel roller rail
    group.add(rawBox(3.22, 0.055, 0.06, ironMat, 0, y0 + 1.5, fz + 0.07));
    for (const sx of [-1, 1]) {
      const dx = sx * 1.16;
      group.add(box(0.82, 1.44, 0.06, oakRed, dx, y0 + 0.72, fz + 0.06));
      group.add(box(0.86, 0.07, 0.075, trimMat, dx, y0 + 1.41, fz + 0.06));
      group.add(box(0.86, 0.07, 0.075, trimMat, dx, y0 + 0.04, fz + 0.06));
      group.add(strut(new THREE.Vector3(dx - 0.36, y0 + 0.08, fz + 0.095), new THREE.Vector3(dx + 0.36, y0 + 1.38, fz + 0.095), 0.025, trimMat, 4));
      for (const rx of [-0.26, 0.26]) {
        const wh = cyl(0.048, 0.048, 0.028, 12, ironMat, dx + rx, y0 + 1.51, fz + 0.07);
        wh.rotation.x = Math.PI * 0.5;
        group.add(wh);
      }
    }

    // Interior workbench outline + glowing overhead shop lamp
    const wb = new THREE.Group();
    wb.position.set(0, y0, bz - 0.28);
    wb.add(box(1.52, 0.08, 0.62, benchWood, 0, 0.76, 0));
    wb.add(box(1.44, 0.05, 0.5, benchWood, 0, 0.24, 0));
    for (const lx of [-0.66, 0.66]) for (const lz of [-0.24, 0.24]) wb.add(box(0.08, 0.76, 0.08, trimMat, lx, 0.38, lz));
    wb.add(rawBox(0.18, 0.14, 0.2, ironMat, -0.52, 0.82, 0.3));
    group.add(wb);
    group.add(cyl(0.04, 0.18, 0.12, 12, ironMat, 0, y0 + 1.52, bz));
    group.add(mesh(raw(() => new THREE.SphereGeometry(0.06, 8, 6)), new THREE.MeshStandardMaterial({ color: 0xffe4a0, emissive: 0xffbf55, emissiveIntensity: 2.0 }), 0, y0 + 1.44, bz));

    // Wall tool board mounted beside door
    const tbTex = makeCanvasTex(128, 96, (ctx, w, h) => {
      ctx.fillStyle = "#c8a978";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#4b3523";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = "#2f353b";
      ctx.fillRect(18, 18, 10, 56);
      ctx.fillRect(42, 22, 16, 48);
      ctx.fillRect(72, 16, 8, 60);
      ctx.fillRect(62, 16, 28, 12);
      ctx.fillRect(98, 24, 12, 50);
    });
    group.add(box(0.56, 0.42, 0.04, new THREE.MeshStandardMaterial({ map: tbTex, roughness: 0.78 }), -1.24, y0 + 1.12, fz + 0.11));

    // Heavy wooden overhang canopy & main shingled gable roof
    const wallTop = y0 + bh;
    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, bz + 0.18);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(bd + 0.42, bw, 1.06, 0.3, roofMat, trimMat));
    roofG.add(makeGableInfill(bd, bw, bd + 0.42, 0.3, 1.06, steelDark, 0, 0.11));
    roofG.children[1].position.x = 0.18;
    group.add(roofG);
    for (const sx of [-1.52, 1.52]) {
      group.add(strut(new THREE.Vector3(sx, wallTop - 0.5, fz), new THREE.Vector3(sx, wallTop - 0.02, fz + 0.54), 0.048, trimMat, 6));
    }
    // Charcoal steel chimney flue with rain cap
    group.add(cyl(0.11, 0.12, 1.24, 14, ironMat, 1.12, wallTop + 0.88, bz - 0.35));
    group.add(cyl(0.03, 0.22, 0.12, 14, ironMat, 1.12, wallTop + 1.58, bz - 0.35));

    // Forged iron anvil on ringed oak stump out front
    const stX = -0.98, stZ = 1.48;
    group.add(cyl(0.24, 0.29, 0.52, 16, trimMat, stX, GROUND_Y + 0.26, stZ));
    group.add(cyl(0.22, 0.22, 0.02, 14, benchWood, stX, GROUND_Y + 0.525, stZ));
    const anv = new THREE.Group();
    anv.position.set(stX, GROUND_Y + 0.53, stZ);
    anv.rotation.y = 0.38;
    anv.add(box(0.38, 0.07, 0.22, ironMat, 0, 0.035, 0));
    anv.add(box(0.22, 0.11, 0.13, ironMat, 0, 0.12, 0));
    anv.add(box(0.42, 0.11, 0.17, ironMat, 0.02, 0.22, 0));
    const horn = mesh(new THREE.ConeGeometry(0.078, 0.26, 12), ironMat, 0.34, 0.225, 0);
    horn.rotation.z = -Math.PI * 0.5;
    anv.add(horn);
    anv.add(rawBox(0.14, 0.08, 0.15, ironMat, -0.24, 0.23, 0));
    group.add(anv);

    // Ribbed red steel gasoline drum on right front apron
    const dx = 1.46, dz = 1.38;
    group.add(cyl(0.22, 0.22, 0.66, 20, drumRed, dx, GROUND_Y + 0.33, dz));
    for (const ry of [0.12, 0.33, 0.54]) {
      const rb = mesh(raw(() => new THREE.TorusGeometry(0.226, 0.012, 6, 20)), drumRed, dx, GROUND_Y + ry, dz);
      rb.rotation.x = Math.PI * 0.5;
      group.add(rb);
    }
    group.add(cyl(0.03, 0.03, 0.04, 8, ironMat, dx + 0.08, GROUND_Y + 0.67, dz));
    addPerimeterGrass(group, 2.6, 2.45, 1.98, 1.72, 92, 2199);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 17. WATER TOWER
  // =========================================================================
  function buildWaterTower() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2201, dirt: "#96856c", cx: 256, cy: 256, rx: 145, ry: 145 }),
      roughness: 0.94
    });
    group.add(createTerrainPad(2.2, 2.2, { mat: padMat, seed: 2202 }));

    const staveMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#8f6f50", { seed: 2203, boards: 22, repX: 3 }), roughness: 0.86 });
    const timberMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#6b4e34", { seed: 2204, boards: 6 }), roughness: 0.89 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#584539", { seed: 2205, repX: 3, repY: 2 }), roughness: 0.83 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#8a857c", { seed: 2206 }), roughness: 0.92 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.42, metalness: 0.86 });
    const galvMat = new THREE.MeshStandardMaterial({ color: 0xaab4be, roughness: 0.34, metalness: 0.84 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd07c48, roughness: 0.25, metalness: 0.9 });

    const deckY = GROUND_Y + 2.55;
    const botR = 1.06, topR = 0.78;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    // 4 sturdy splayed cross-braced X-frame timber trestle legs on tapered stone pier footings
    corners.forEach(([sx, sz]) => {
      group.add(cyl(0.18, 0.27, 0.36, 4, stoneMat, sx * botR, GROUND_Y + 0.14, sz * botR));
      group.children[group.children.length - 1].rotation.y = Math.PI * 0.25;
      group.add(strut(
        new THREE.Vector3(sx * botR, GROUND_Y + 0.26, sz * botR),
        new THREE.Vector3(sx * topR, deckY, sz * topR),
        0.088, timberMat, 6
      ));
    });
    // 2 tiers of horizontal girts + diagonal X-bracing across all 4 faces
    const levels = [0.06, 0.5, 0.94];
    const legPt = (ci, t) => new THREE.Vector3(
      corners[ci][0] * THREE.MathUtils.lerp(botR, topR, t),
      THREE.MathUtils.lerp(GROUND_Y + 0.26, deckY, t),
      corners[ci][1] * THREE.MathUtils.lerp(botR, topR, t)
    );
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      for (const lv of levels) group.add(strut(legPt(i, lv), legPt(j, lv), 0.056, timberMat, 6));
      for (let tier = 0; tier < 2; tier++) {
        const t0 = levels[tier], t1 = levels[tier + 1];
        group.add(strut(legPt(i, t0), legPt(j, t1), 0.036, timberMat, 6));
        group.add(strut(legPt(j, t0), legPt(i, t1), 0.036, timberMat, 6));
      }
    }

    // Center frost-box timber riser pipe rising through stone collar into tank underside
    group.add(cyl(0.32, 0.38, 0.24, 12, stoneMat, 0, GROUND_Y + 0.1, 0));
    group.add(box(0.38, deckY - GROUND_Y, 0.38, timberMat, 0, (GROUND_Y + deckY) * 0.5, 0));

    // Support joists & octagonal/circular plank catwalk deck + timber safety railing
    for (let i = -2; i <= 2; i++) group.add(rawBox(2.24, 0.11, 0.09, timberMat, 0, deckY - 0.02, i * 0.4));
    group.add(cyl(1.38, 1.38, 0.11, 24, timberMat, 0, deckY + 0.08, 0));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      group.add(rawBox(0.05, 0.54, 0.05, timberMat, Math.cos(a) * 1.32, deckY + 0.4, Math.sin(a) * 1.32));
    }
    const rail = mesh(new THREE.TorusGeometry(1.32, 0.026, 6, 24), timberMat, 0, deckY + 0.66, 0);
    rail.rotation.x = Math.PI * 0.5;
    group.add(rail);

    // Towering weathered cedar-stave cylindrical tank + 7 tensioned dark iron band hoops
    const tankR = 1.04, tankH = 1.72, tankY = deckY + 0.14 + tankH * 0.5;
    group.add(cyl(tankR * 0.97, tankR, tankH, 32, staveMat, 0, tankY, 0));
    const hoopFracs = [0.06, 0.17, 0.30, 0.44, 0.60, 0.77, 0.93];
    hoopFracs.forEach((f) => {
      const hy = deckY + 0.14 + f * tankH;
      const hr = THREE.MathUtils.lerp(tankR, tankR * 0.97, f) + 0.015;
      const hoop = mesh(raw(() => new THREE.TorusGeometry(hr, 0.018, 6, 32)), ironMat, 0, hy, 0);
      hoop.rotation.x = Math.PI * 0.5;
      group.add(hoop);
      // Tension lug turnbuckle block on front-left seam
      group.add(rawBox(0.07, 0.048, 0.08, ironMat, -hr * 0.72, hy, hr * 0.72));
    });

    // Crisp overhanging conical shingled roof (solid cone clad in concentric 3D beveled shingles!)
    const roofBaseY = deckY + 0.14 + tankH - 0.02;
    const coneR = 1.36, coneH = 1.02;
    group.add(cyl(0.04, coneR, coneH, 28, roofMat, 0, roofBaseY + coneH * 0.5, 0));
    const shingleGeo = getShingleUnitGeo();
    const sMat = roofMat.clone();
    const r = mulberry32(2207);
    const mats = [];
    const ringCount = 8;
    const slopeAng = Math.atan2(coneH, coneR);
    for (let ri = 0; ri < ringCount; ri++) {
      const f = (ri + 0.45) / ringCount;
      const rad = coneR * (1 - f) + 0.03;
      const y = roofBaseY + f * coneH + 0.015;
      const cnt = Math.max(8, Math.round((2 * Math.PI * rad) / 0.165));
      for (let ci = 0; ci < cnt; ci++) {
        const a = ((ci + (ri % 2) * 0.5) / cnt) * Math.PI * 2;
        mats.push({ x: Math.cos(a) * rad, y, z: Math.sin(a) * rad, a, w: (2 * Math.PI * rad / cnt) * 0.94, l: (Math.hypot(coneR, coneH) / ringCount) * 1.24 });
      }
    }
    const sInst = new THREE.InstancedMesh(shingleGeo, sMat, mats.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    mats.forEach((it, idx) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, -it.a, slopeAng - 0.06);
      dummy.scale.set(it.l, 0.02, it.w);
      dummy.updateMatrix();
      sInst.setMatrixAt(idx, dummy.matrix);
      const sh = 0.86 + r() * 0.24 - (idx / mats.length) * 0.06;
      col.setRGB(sh, sh * 0.98, sh * 0.95);
      sInst.setColorAt(idx, col);
    });
    sInst.instanceMatrix.needsUpdate = true;
    if (sInst.instanceColor) sInst.instanceColor.needsUpdate = true;
    group.add(sInst);
    // Copper cap collar & tall lightning rod finial with orb
    const apexY = roofBaseY + coneH;
    group.add(cyl(0.06, 0.2, 0.18, 16, copperMat, 0, apexY + 0.05, 0));
    group.add(cyl(0.014, 0.024, 0.62, 10, copperMat, 0, apexY + 0.42, 0));
    group.add(mesh(new THREE.SphereGeometry(0.072, 14, 10), copperMat, 0, apexY + 0.36, 0));

    // Exterior rung access ladder climbing from ground up to catwalk rim (+Z front-left)
    const lx0 = -0.36;
    const pBotL = new THREE.Vector3(lx0 - 0.16, GROUND_Y, 1.46);
    const pTopL = new THREE.Vector3(lx0 - 0.16, deckY + 0.72, 1.32);
    const pBotR = new THREE.Vector3(lx0 + 0.16, GROUND_Y, 1.46);
    const pTopR = new THREE.Vector3(lx0 + 0.16, deckY + 0.72, 1.32);
    group.add(strut(pBotL, pTopL, 0.024, ironMat, 6), strut(pBotR, pTopR, 0.024, ironMat, 6));
    const rungGeo = raw(() => new THREE.CylinderGeometry(0.013, 0.013, 0.34, 6));
    for (let i = 0; i < 12; i++) {
      const f = (i + 0.5) / 12;
      const rg = mesh(rungGeo, ironMat, lx0, THREE.MathUtils.lerp(GROUND_Y, deckY + 0.68, f), THREE.MathUtils.lerp(1.46, 1.32, f));
      rg.rotation.z = Math.PI * 0.5;
      group.add(rg);
    }

    // Angled galvanized counterweight refill spout on right side (+X)
    const spPivotY = deckY + 0.58;
    group.add(box(0.24, 0.28, 0.28, ironMat, tankR + 0.04, spPivotY, 0));
    const spout = mesh(new THREE.CylinderGeometry(0.085, 0.13, 1.18, 16), galvMat, tankR + 0.48, spPivotY + 0.34, 0);
    spout.rotation.z = -0.92;
    group.add(spout);
    // Pulley arm, diagonal chain & suspended counterweight cylinder
    group.add(rawBox(0.32, 0.05, 0.05, ironMat, tankR + 0.14, roofBaseY - 0.12, 0));
    group.add(strut(new THREE.Vector3(tankR + 0.88, spPivotY + 0.64, 0), new THREE.Vector3(tankR + 0.26, roofBaseY - 0.12, 0), 0.011, ironMat, 4));
    group.add(cyl(0.01, 0.01, 1.15, 4, ironMat, tankR + 0.22, roofBaseY - 0.7, -0.14));
    group.add(cyl(0.095, 0.095, 0.34, 12, ironMat, tankR + 0.22, roofBaseY - 1.3, -0.14));

    addScatteredPebbles(group, 0, 0, 1.65, 1.65, 36, 2208);
    addPerimeterGrass(group, 2.1, 2.1, 1.35, 1.35, 92, 2209);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. IRRIGATION RESERVOIR
  // =========================================================================
  function buildIrrigationReservoir() {
    const group = new THREE.Group();
    const windClusters = [];
    const grassMat = new THREE.MeshStandardMaterial({ map: makeGrassPadTexture("#4c7532", { seed: 2211, repX: 3, repY: 3 }), roughness: 0.94 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#88847c", { seed: 2212, repX: 3, repY: 1 }), roughness: 0.9 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xb1b0aa, roughness: 0.86 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x353c43, roughness: 0.44, metalness: 0.82 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc82a24, roughness: 0.36, metalness: 0.45 });
    const bedMat = new THREE.MeshStandardMaterial({ color: 0x174454, roughness: 0.94 });
    const waterMat = makeWaterMat("#1e7994", 2213, { opacity: 0.90, repX: 3, repY: 2 });

    // Sculpted beveled trapezoidal grass-and-stone embankment enclosing deep recessed rectangular basin
    const rx = 2.75, rz = 2.55;
    const pad = createTerrainPad(rx, rz, { mat: grassMat, topY: GROUND_Y + 0.42, skirtY: -0.14, bevel: 0.78, roundness: 0.16, segsX: 60, segsZ: 56, seed: 2214 });
    const pos = pad.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const ax = Math.abs(x), az = Math.abs(z + 0.12);
      const inner = Math.max(ax / 1.56, az / 1.24);
      const crest = Math.max(ax / 1.92, az / 1.58);
      if (crest < 1.0) {
        const t = THREE.MathUtils.clamp((crest - inner) / Math.max(0.01, crest - inner), 0, 1);
        const dropT = THREE.MathUtils.smoothstep(1.0 - inner, 0, 0.28);
        const y = THREE.MathUtils.lerp(GROUND_Y + 0.44, GROUND_Y - 0.12, dropT);
        pos.setY(i, y);
        void t;
      }
      // Subtle cutout notch for front outflow canal lip
      if (Math.abs(x) < 0.56 && z > 1.26) {
        const s = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.34, 0.56);
        pos.setY(i, THREE.MathUtils.lerp(pos.getY(i), GROUND_Y + 0.04, s));
      }
    }
    pad.geometry.computeVertexNormals();
    group.add(pad);

    // Deep rectangular basin floor + gleaming blue-teal rectangular water impoundment
    const bz = -0.12;
    group.add(rawBox(3.16, 0.08, 2.52, bedMat, 0, GROUND_Y - 0.04, bz));
    group.add(rawBox(3.32, 0.06, 2.68, waterMat, 0, GROUND_Y + 0.30, bz));

    // Coursed stone inner riprap wall edges (instanced 3D displaced fieldstones!)
    const rockGeo = rawRockGeo(2, 2215, 0.06, 0.12);
    const ripMat = new THREE.MeshStandardMaterial({ color: 0x86837b, roughness: 0.88 });
    const r = mulberry32(2216);
    const stones = [];
    for (const tier of [0, 1, 2]) {
      const y = GROUND_Y + 0.18 + tier * 0.125;
      const hx = 1.56 + tier * 0.115;
      const hz = 1.24 + tier * 0.105;
      for (let x = -hx; x <= hx; x += 0.21) {
        stones.push([x, y, bz - hz]);
        if (Math.abs(x) > 0.64) stones.push([x, y, bz + hz]);
      }
      for (let z = -hz + 0.21; z <= hz - 0.21; z += 0.21) {
        stones.push([-hx, y, bz + z]);
        stones.push([hx, y, bz + z]);
      }
    }
    const inst = new THREE.InstancedMesh(rockGeo, ripMat, stones.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    stones.forEach(([sx, sy, sz], i) => {
      dummy.position.set(sx + (r() - 0.5) * 0.04, sy + (r() - 0.5) * 0.025, sz + (r() - 0.5) * 0.04);
      dummy.rotation.set(r() * 2, r() * 3, r() * 2);
      dummy.scale.set(0.11 + r() * 0.045, 0.075 + r() * 0.03, 0.10 + r() * 0.04);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const sh = 0.72 + r() * 0.36;
      col.setRGB(sh * 0.97, sh, sh * 0.94);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);

    // Concrete intake headwall on front bank (+Z) with dual steel sluice gate stems & red spoked cast-iron handwheels
    const hzF = bz + 1.48;
    group.add(box(1.56, 0.72, 0.38, concMat, 0, GROUND_Y + 0.26, hzF));
    group.add(box(1.66, 0.09, 0.46, stoneMat, 0, GROUND_Y + 0.64, hzF));
    // Wing walls framing outflow canal lip
    for (const sx of [-0.58, 0.58]) {
      group.add(box(0.22, 0.54, 0.98, concMat, sx, GROUND_Y + 0.22, hzF + 0.56));
    }
    // Concrete outflow canal trough & glistening runoff strip
    group.add(box(1.06, 0.1, 1.02, concMat, 0, GROUND_Y + 0.02, hzF + 0.58));
    group.add(rawBox(0.94, 0.05, 0.96, waterMat, 0, GROUND_Y + 0.10, hzF + 0.58));
    // Dual sluice gates, threaded screw stems, yoke frame, grates & bright red spoked handwheels
    for (const gx of [-0.28, 0.28]) {
      group.add(rawBox(0.38, 0.46, 0.05, ironMat, gx, GROUND_Y + 0.26, hzF + 0.19));
      group.add(cyl(0.024, 0.024, 0.92, 10, ironMat, gx, GROUND_Y + 0.74, hzF + 0.14));
      addHandwheel(group, 0.145, redMat, gx, GROUND_Y + 1.22, hzF + 0.14, 0, 0, 0);
      // Spillway trash-rack vertical grate bars on reservoir side
      for (let b = -2; b <= 2; b++) {
        group.add(rawBox(0.016, 0.38, 0.016, ironMat, gx + b * 0.072, GROUND_Y + 0.32, hzF - 0.21));
      }
    }
    group.add(box(1.16, 0.09, 0.14, ironMat, 0, GROUND_Y + 1.02, hzF + 0.14));
    for (const sx of [-0.54, 0.54]) group.add(box(0.09, 0.42, 0.12, ironMat, sx, GROUND_Y + 0.82, hzF + 0.14));
    // Waterline subtle shimmer bars
    const shimmerMat = new THREE.MeshStandardMaterial({ color: 0xd0f3fa, transparent: true, opacity: 0.48, roughness: 0.2 });
    for (let i = 0; i < 4; i++) {
      group.add(rawBox(0.65 - i * 0.08, 0.01, 0.032, shimmerMat, -0.5 + i * 0.36, GROUND_Y + 0.335, bz - 0.45 + i * 0.32));
    }

    addCattailCluster(group, windClusters, -1.52, GROUND_Y + 0.22, bz - 1.15, 7, 2217);
    addCattailCluster(group, windClusters, 1.50, GROUND_Y + 0.22, bz + 0.98, 7, 2218);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. PACKING HOUSE
  // =========================================================================
  function buildPackingHouse() {
    const group = new THREE.Group();
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2221, dirt: "#9e988c", cx: 256, cy: 342, rx: 192, ry: 140 }),
      roughness: 0.92
    });
    group.add(createTerrainPad(2.8, 2.55, { mat: padMat, seed: 2222 }));

    const wallMat = new THREE.MeshStandardMaterial({ map: makePlankTexture("#c2965e", { seed: 2223, horizontal: true, boards: 10, repX: 3 }), roughness: 0.82 });
    const greenTrim = new THREE.MeshStandardMaterial({ color: 0x2f5a3c, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture("#444a4e", { seed: 2224, repX: 3, repY: 2 }), roughness: 0.82 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0xb6b5ae, roughness: 0.88 });
    const rollDoor = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#d4d8dc", { seed: 2225, ribs: 12 }), roughness: 0.42, metalness: 0.62 });
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.84 });
    const crateWood = new THREE.MeshStandardMaterial({ map: makePlankTexture("#b48956", { seed: 2226, boards: 6 }), roughness: 0.85 });

    const bw = 4.05, bd = 2.15, bh = 1.88, bz = -0.52;
    const dockH = 0.56;
    // Raised concrete warehouse base + front truck loading dock platform
    group.add(box(bw + 0.14, dockH, bd + 1.08, concMat, 0, GROUND_Y + dockH * 0.5 - 0.04, bz + 0.48));
    // Side concrete stair leading up onto dock (+X end)
    for (let s = 0; s < 4; s++) {
      group.add(box(0.24, (s + 1) * 0.125, 0.72, concMat, bw * 0.5 + 0.56 - s * 0.16, GROUND_Y + (s + 1) * 0.06, 0.66));
    }
    const deckY = GROUND_Y + dockH - 0.04;
    // Main sorting warehouse body
    group.add(box(bw, bh, bd, wallMat, 0, deckY + bh * 0.5, bz));
    addCornerTrims(group, bw, bh, bd, deckY + bh * 0.5, 0.14, greenTrim);
    group.children.slice(-4).forEach((c) => { c.position.z += bz; });
    const wallTop = deckY + bh;

    // Main gable roof (ridge along X) + louvered gable vents on both peak ends
    const roofG = new THREE.Group();
    roofG.position.set(0, wallTop, bz);
    roofG.rotation.y = Math.PI * 0.5;
    roofG.add(createGableRoof(bd, bw, 1.12, 0.28, roofMat, greenTrim));
    roofG.add(makeGableInfill(bd, bw, bd, 0.28, 1.12, wallMat, 0, 0.11));
    group.add(roofG);
    for (const sx of [-1, 1]) {
      addLouverVent(group, 0.58, 0.42, greenTrim, bumperMat, sx * (bw * 0.5 + 0.02), wallTop + 0.46, bz, sx * Math.PI * 0.5);
    }

    // Dual recessed industrial bay doors with timber/rubber dock bumpers
    const fz = bz + bd * 0.5;
    for (const dx of [-1.02, 1.02]) {
      group.add(box(1.26, 1.38, 0.09, greenTrim, dx, deckY + 0.69, fz + 0.02));
      const panel = box(1.12, 1.26, 0.05, rollDoor, dx, deckY + 0.66, fz + 0.04);
      panel.rotation.z = 0;
      group.add(panel);
      // Horizontal sectional roll-up seam grooves
      for (let g = 1; g < 5; g++) group.add(rawBox(1.12, 0.018, 0.06, bumperMat, dx, deckY + g * 0.26, fz + 0.045));
      for (const bx of [-0.52, 0.52]) {
        group.add(box(0.14, 0.28, 0.14, bumperMat, dx + bx, deckY - 0.14, fz + 1.05));
      }
    }
    // Painted fascia orchard sign centered between bay doors
    const sTex = makeSignTex("#2f5a3c", "#e8d6a8", "#faf3e0", ["PACKING", "HOUSE"]);
    group.add(box(1.18, 0.42, 0.05, new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.72 }), 0, deckY + 1.56, fz + 0.04));

    // Cantilevered shingled canopy over loading dock braced by heavy diagonal knee struts
    const canY = deckY + 1.66;
    const canG = new THREE.Group();
    canG.position.set(0, canY, fz + 0.58);
    canG.rotation.y = Math.PI * 0.5;
    const cSlab = rawBox(1.24, 0.065, bw + 0.24, greenTrim, 0, -0.02, 0);
    cSlab.rotation.z = Math.atan2(0.32, 1.18);
    canG.add(cSlab);
    addShingledSlope(canG, -0.60, -0.18, 0.58, 0.14, bw + 0.24, roofMat, 2227, greenTrim, true);
    group.add(canG);
    for (const sx of [-1.86, 0, 1.86]) {
      group.add(strut(new THREE.Vector3(sx, canY - 0.66, fz + 0.02), new THREE.Vector3(sx, canY - 0.16, fz + 1.02), 0.046, greenTrim, 6));
    }

    // Stacked wooden shipping pallets bursting with red apple & bright orange citrus produce crates
    addPallet(group, crateWood, -1.24, GROUND_Y, 1.66, 0.06);
    addWoodCrate(group, crateWood, 0xd42b26, -1.46, GROUND_Y + 0.09, 1.56, 0.08, 2228);
    addWoodCrate(group, crateWood, 0xf0821c, -1.0, GROUND_Y + 0.09, 1.62, -0.06, 2229);
    addWoodCrate(group, crateWood, 0xd42b26, -1.44, GROUND_Y + 0.34, 1.56, 0.02, 2230);
    addWoodCrate(group, crateWood, 0x6ca82f, -0.98, GROUND_Y + 0.34, 1.62, 0.12, 2231);

    addPallet(group, crateWood, 0.08, deckY, 0.86, 0.02);
    addWoodCrate(group, crateWood, 0xf28c1f, -0.14, deckY + 0.09, 0.86, 0, 2232);
    addWoodCrate(group, crateWood, 0xd42b26, 0.32, deckY + 0.09, 0.86, 0.04, 2233);
    addWoodCrate(group, crateWood, 0xf28c1f, 0.08, deckY + 0.34, 0.86, -0.05, 2234);

    addPallet(group, crateWood, 1.24, GROUND_Y, 1.68, -0.1);
    addWoodCrate(group, crateWood, 0xf0821c, 1.04, GROUND_Y + 0.09, 1.66, -0.12, 2235);
    addWoodCrate(group, crateWood, 0xd42b26, 1.48, GROUND_Y + 0.09, 1.7, -0.04, 2236);

    addPerimeterGrass(group, 2.7, 2.45, 2.18, 2.02, 78, 2237);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 20. FRUIT COLD STORAGE
  // =========================================================================
  function buildColdStorage() {
    const group = new THREE.Group();
    const idleParts = [];
    const padMat = new THREE.MeshStandardMaterial({
      map: makeYardTex({ seed: 2241, dirt: "#a4a8ab", cx: 256, cy: 300, rx: 195, ry: 175 }),
      roughness: 0.9
    });
    group.add(createTerrainPad(2.75, 2.55, { mat: padMat, seed: 2242 }));

    const panelMat = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#dfe6ec", { seed: 2243, ribs: 22, repX: 3 }), roughness: 0.32, metalness: 0.56 });
    const vaultMat = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#cbd5de", { seed: 2244, ribs: 12 }), roughness: 0.28, metalness: 0.68 });
    const roofDeck = new THREE.MeshStandardMaterial({ map: makeMetalTexture("#bcc6cf", { seed: 2245, ribs: 24, repX: 4 }), roughness: 0.38, metalness: 0.68 });
    const blueStripe = new THREE.MeshStandardMaterial({ color: 0x1e6eb4, roughness: 0.35, metalness: 0.28 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xeaf1f7, roughness: 0.14, metalness: 0.95 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x353c44, roughness: 0.44, metalness: 0.82 });
    const copperPipe = new THREE.MeshStandardMaterial({ color: 0xc97b4c, roughness: 0.28, metalness: 0.88 });
    const concMat = new THREE.MeshStandardMaterial({ map: makeStoneTexture("#9c9fa1", { seed: 2246, repX: 4, repY: 1 }), roughness: 0.9 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf4bd18, roughness: 0.38, metalness: 0.2 });

    const bw = 3.55, bd = 2.65, bh = 2.12, bx = -0.18, bz = -0.08;
    // Heavy stone/concrete plinth
    group.add(box(bw + 0.24, 0.28, bd + 0.24, concMat, bx, GROUND_Y + 0.1, bz));
    const y0 = GROUND_Y + 0.24;
    // Crisp insulated silver-white ribbed-panel main facility
    group.add(box(bw, bh, bd, panelMat, bx, y0 + bh * 0.5, bz));
    // Vivid cobalt-blue accent fascia stripe wrapping perimeter
    group.add(box(bw + 0.05, 0.24, bd + 0.05, blueStripe, bx, y0 + bh - 0.28, bz));
    // Raised parapet edge flashing & ribbed standing-seam metal roof
    const roofY = y0 + bh;
    group.add(box(bw + 0.12, 0.14, bd + 0.12, roofDeck, bx, roofY + 0.06, bz));
    group.add(box(bw + 0.18, 0.08, 0.1, darkMetal, bx, roofY + 0.15, bz - bd * 0.5 - 0.03));
    group.add(box(bw + 0.18, 0.08, 0.1, darkMetal, bx, roofY + 0.15, bz + bd * 0.5 + 0.03));
    group.add(box(0.1, 0.08, bd + 0.16, darkMetal, bx - bw * 0.5 - 0.03, roofY + 0.15, bz));
    group.add(box(0.1, 0.08, bd + 0.16, darkMetal, bx + bw * 0.5 + 0.03, roofY + 0.15, bz));
    for (let i = -5; i <= 5; i++) {
      group.add(rawBox(0.03, 0.04, bd - 0.04, chromeMat, bx + i * 0.3, roofY + 0.14, bz));
    }

    // Thick insulated vault sliding doors on heavy stainless overhead rail + chrome lever latches
    const fz = bz + bd * 0.5;
    group.add(box(2.58, 0.09, 0.12, chromeMat, bx, y0 + 1.56, fz + 0.09));
    group.add(box(1.98, 1.52, 0.08, darkMetal, bx, y0 + 0.76, fz + 0.02));
    for (const sx of [-1, 1]) {
      const dx = bx + sx * 0.48;
      // Thick chamfered insulated vault slab
      group.add(box(0.92, 1.44, 0.14, vaultMat, dx, y0 + 0.72, fz + 0.09));
      // Rubber black gasket trim perimeter
      group.add(rawBox(0.95, 0.04, 0.15, darkMetal, dx, y0 + 1.42, fz + 0.085));
      group.add(rawBox(0.95, 0.04, 0.15, darkMetal, dx, y0 + 0.02, fz + 0.085));
      // Top roller carriage hangers
      for (const rx of [-0.26, 0.26]) {
        group.add(rawBox(0.055, 0.16, 0.06, darkMetal, dx + rx, y0 + 1.49, fz + 0.13));
      }
      // Heavy chrome freezer cam-lever latch assembly
      const lx = dx - sx * 0.34;
      group.add(rawBox(0.09, 0.22, 0.045, darkMetal, lx, y0 + 0.74, fz + 0.17));
      group.add(cyl(0.022, 0.022, 0.34, 10, chromeMat, lx, y0 + 0.72, fz + 0.22));
      group.add(rawBox(0.11, 0.036, 0.04, chromeMat, lx + sx * 0.04, y0 + 0.86, fz + 0.21));
      // Small frosted porthole viewport
      group.add(rawBox(0.24, 0.32, 0.04, darkMetal, dx + sx * 0.08, y0 + 1.08, fz + 0.15));
      group.add(rawBox(0.18, 0.26, 0.045, makeGlassMat(0xcdeeff, 0xa8e0ff, 0.35), dx + sx * 0.08, y0 + 1.08, fz + 0.155));
    }
    // Digital temperature display panel (+2°C)
    const tmpTex = makeCanvasTex(128, 64, (ctx, w, h) => {
      ctx.fillStyle = "#141d24";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#48b6ff";
      ctx.lineWidth = 4;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = "#5ee0ff";
      ctx.font = "bold 34px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+2°C", w * 0.5, h * 0.54);
    });
    group.add(rawBox(0.42, 0.21, 0.04, new THREE.MeshStandardMaterial({ map: tmpTex, roughness: 0.3 }), bx + 1.32, y0 + 1.24, fz + 0.03));

    // Entry concrete ramp apron + 4 bright safety yellow steel bollards
    const ramp = box(2.18, 0.18, 0.56, concMat, bx, GROUND_Y + 0.06, fz + 0.38);
    ramp.rotation.x = 0.22;
    group.add(ramp);
    for (const [px, pz] of [[bx - 1.34, fz + 0.42], [bx - 1.34, fz + 0.88], [bx + 1.34, fz + 0.42], [bx + 1.34, fz + 0.88]]) {
      group.add(cyl(0.105, 0.105, 0.04, 12, darkMetal, px, GROUND_Y + 0.02, pz));
      group.add(cyl(0.062, 0.062, 0.68, 14, yellowMat, px, GROUND_Y + 0.36, pz));
      group.add(mesh(new THREE.SphereGeometry(0.062, 12, 8), yellowMat, px, GROUND_Y + 0.7, pz));
      group.add(cyl(0.065, 0.065, 0.09, 14, darkMetal, px, GROUND_Y + 0.54, pz));
    }

    // Angled metal condenser piping & side compressor chiller unit (+X side)
    const sx = bx + bw * 0.5;
    group.add(box(0.54, 0.82, 1.32, darkMetal, sx + 0.32, GROUND_Y + 0.52, bz));
    group.add(box(0.68, 0.14, 1.48, concMat, sx + 0.32, GROUND_Y + 0.06, bz));
    for (const pz of [-0.36, 0, 0.36]) {
      const mat = pz === 0 ? copperPipe : chromeMat;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx + 0.32, GROUND_Y + 0.92, bz + pz),
        new THREE.Vector3(sx + 0.32, roofY + 0.34, bz + pz),
        new THREE.Vector3(sx - 0.18, roofY + 0.34, bz + pz)
      ]);
      group.add(mesh(new THREE.TubeGeometry(curve, 16, 0.038, 10, false), mat));
    }

    // Twin heavy rooftop evaporator fan units with spinning blades (idleParts) inside protective shrouds!
    for (let u = 0; u < 2; u++) {
      const ux = bx - 0.78 + u * 1.56;
      const uy = roofY + 0.12;
      const ug = new THREE.Group();
      ug.position.set(ux, uy, bz);
      // Heavy housing plinth & louvered side cabinet
      ug.add(box(1.18, 0.42, 1.18, vaultMat, 0, 0.21, 0));
      ug.add(box(1.22, 0.06, 1.22, blueStripe, 0, 0.42, 0));
      // Protective open cylindrical steel shroud ring
      ug.add(mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.26, 26, 1, true), new THREE.MeshStandardMaterial({ color: 0x3b434c, roughness: 0.4, metalness: 0.82, side: THREE.DoubleSide }), 0, 0.56, 0));
      const lip = mesh(new THREE.TorusGeometry(0.46, 0.022, 8, 26), chromeMat, 0, 0.69, 0);
      lip.rotation.x = Math.PI * 0.5;
      ug.add(lip);
      // Dark interior recessed plenum floor
      ug.add(cyl(0.44, 0.44, 0.04, 22, new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.92 }), 0, 0.44, 0));
      // Spinning multi-blade evaporator fan rotor
      const rotor = new THREE.Group();
      rotor.position.set(0, 0.54, 0);
      rotor.add(cyl(0.095, 0.095, 0.11, 14, chromeMat, 0, 0, 0));
      const bladeGeo = raw(() => new THREE.BoxGeometry(0.36, 0.018, 0.12));
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2;
        const holder = new THREE.Group();
        holder.rotation.y = a;
        const bl = mesh(bladeGeo, blueStripe, 0.23, 0, 0);
        bl.rotation.x = 0.34;
        holder.add(bl);
        rotor.add(holder);
      }
      ug.add(rotor);
      idleParts.push({ mesh: rotor, axis: "y", base: u * 0.6, spin: u === 0 ? 4.6 : -5.0 });
      // Protective top wire grill rings & crossbars
      for (const gr of [0.16, 0.31]) {
        const gRing = mesh(raw(() => new THREE.TorusGeometry(gr, 0.008, 5, 22)), chromeMat, 0, 0.68, 0);
        gRing.rotation.x = Math.PI * 0.5;
        ug.add(gRing);
      }
      ug.add(rawBox(0.9, 0.014, 0.014, chromeMat, 0, 0.68, 0));
      ug.add(rawBox(0.014, 0.014, 0.9, chromeMat, 0, 0.68, 0));
      group.add(ug);
    }

    addScatteredPebbles(group, 0, 0.85, 2.35, 1.4, 38, 2248, GROUND_Y, 0x8d9296);
    addPerimeterGrass(group, 2.65, 2.45, 2.15, 1.88, 76, 2249);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // APPEND ALL 20 NEW ARCHITECTURAL SPECIES TO window.PLACE_SPECIES
  // =========================================================================
  Object.assign(window.PLACE_SPECIES, {
    pigsty: {
      name: "Pigsty",
      latin: "Timber Pen & Wallow",
      color: "#866444",
      sub: "Livestock · Weathered Shed & Muddy Wallow",
      camera: { theta: 0.42, phi: 1.20, radius: 6.4, target: [0, 0.92, 0.15] },
      build: buildPigsty
    },
    dairy_barn: {
      name: "Dairy Barn",
      latin: "Dutch Gambrel Creamery Barn",
      color: "#486980",
      sub: "Livestock · Slate-Blue Barn & Bulk Milk Tank",
      camera: { theta: 0.46, phi: 1.23, radius: 7.9, target: [0.1, 1.55, 0] },
      build: buildDairyBarn
    },
    sheep_shed: {
      name: "Sheep Shed",
      latin: "Open-Front Pole Shelter",
      color: "#8f6f4a",
      sub: "Livestock · Timber Pole Barn & Hay Rack",
      camera: { theta: 0.38, phi: 1.22, radius: 6.9, target: [0, 1.12, 0] },
      build: buildSheepShed
    },
    goat_shelter: {
      name: "Goat Shelter",
      latin: "Elevated Ramp & Play Yard",
      color: "#9e7248",
      sub: "Livestock · Raised Cabin & Climbing Stumps",
      camera: { theta: 0.44, phi: 1.19, radius: 6.8, target: [0, 1.15, 0.15] },
      build: buildGoatShelter
    },
    pig_breeding_pen: {
      name: "Pig Breeding Pen",
      latin: "Twin-Bay Farrowing Shed",
      color: "#dfd7c7",
      sub: "Livestock · Dual Gated Runs & Heat Lamps",
      camera: { theta: 0.40, phi: 1.20, radius: 6.9, target: [0, 0.98, 0.1] },
      build: buildPigBreedingPen
    },
    duck_house: {
      name: "Duck House",
      latin: "Elevated Pondside Cabin",
      color: "#88a88f",
      sub: "Poultry · Sage Cedar Cabin & Teal Basin",
      camera: { theta: 0.42, phi: 1.18, radius: 6.4, target: [0, 0.92, 0.1] },
      build: buildDuckHouse
    },
    rabbit_hutch: {
      name: "Rabbit Hutch",
      latin: "Twin-Deck Timber Rabbitry",
      color: "#b08152",
      sub: "Small Stock · Double-Tier Wire & Nest Hutch",
      camera: { theta: 0.36, phi: 1.22, radius: 5.2, target: [0, 1.18, 0] },
      build: buildRabbitHutch
    },
    animal_hospital: {
      name: "Animal Hospital",
      latin: "Farm Veterinary Clinic",
      color: "#c92228",
      sub: "Services · Clapboard Clinic & Front Porch",
      camera: { theta: 0.40, phi: 1.22, radius: 7.1, target: [0, 1.32, 0.05] },
      build: buildAnimalHospital
    },
    feed_storage: {
      name: "Feed Storage Building",
      latin: "Granary Depot & Hopper Bins",
      color: "#8e98a2",
      sub: "Storage · Timber Granary & Dual Auger Bins",
      camera: { theta: 0.46, phi: 1.23, radius: 7.6, target: [0.1, 1.48, 0.05] },
      build: buildFeedStorage
    },
    grain_mill: {
      name: "Grain Processing Mill",
      latin: "Stepped-Gable Stone Millhouse",
      color: "#928b7f",
      sub: "Processing · 2.5-Story Mill & Cyclone Collectors",
      camera: { theta: 0.48, phi: 1.24, radius: 8.8, target: [0.1, 2.05, 0] },
      build: buildGrainMill
    },
    bakery: {
      name: "Bakery",
      latin: "Hearth Brick Cottage Bakery",
      color: "#c5322e",
      sub: "Artisan · Brick & Stucco Loaf Shop",
      camera: { theta: 0.40, phi: 1.22, radius: 7.2, target: [0.1, 1.48, 0] },
      build: buildBakery
    },
    cheese_factory: {
      name: "Cheese Factory",
      latin: "Alpine Creamery & Aging Rack",
      color: "#ebb134",
      sub: "Artisan · Ochre Creamery & Waxed Wheels",
      camera: { theta: 0.46, phi: 1.22, radius: 7.2, target: [0.12, 1.32, 0] },
      build: buildCheeseFactory
    },
    jam_factory: {
      name: "Jam Factory",
      latin: "Berry Preserve Copper House",
      color: "#b56272",
      sub: "Artisan · Preserve Cottage & Copper Stacks",
      camera: { theta: 0.40, phi: 1.22, radius: 7.2, target: [0, 1.45, 0] },
      build: buildJamFactory
    },
    fish_hatchery: {
      name: "Fish Hatchery",
      latin: "Open-Truss Aquaculture Canopy",
      color: "#268e9f",
      sub: "Aquaculture · Tiered Raceways & Fry Tank",
      camera: { theta: 0.44, phi: 1.18, radius: 7.5, target: [0, 1.22, 0] },
      build: buildFishHatchery
    },
    composting_station: {
      name: "Composting Station",
      latin: "Three-Bay Turning Bin Shed",
      color: "#6b5034",
      sub: "Soil Care · Stepped Cedar Compost Bays",
      camera: { theta: 0.40, phi: 1.18, radius: 6.4, target: [0, 0.98, 0.05] },
      build: buildCompostingStation
    },
    farm_workshop: {
      name: "Farm Workshop",
      latin: "Oak & Steel Repair Barn",
      color: "#8b3b2c",
      sub: "Maintenance · Sliding-Door Shop & Anvil",
      camera: { theta: 0.40, phi: 1.21, radius: 7.2, target: [0, 1.28, 0] },
      build: buildFarmWorkshop
    },
    water_tower: {
      name: "Water Tower",
      latin: "Cedar-Stave Trestle Cistern",
      color: "#8f6f50",
      sub: "Utilities · X-Braced Tower & Shingled Cone",
      camera: { theta: 0.48, phi: 1.25, radius: 9.6, target: [0, 2.75, 0] },
      build: buildWaterTower
    },
    irrigation_reservoir: {
      name: "Irrigation Reservoir",
      latin: "Riprap Basin & Sluice Headwall",
      color: "#1e7994",
      sub: "Utilities · Embanked Impoundment & Gates",
      camera: { theta: 0.42, phi: 1.12, radius: 7.2, target: [0, 0.56, 0.15] },
      build: buildIrrigationReservoir
    },
    packing_house: {
      name: "Packing House",
      latin: "Orchard Dock & Sorting Depot",
      color: "#c2965e",
      sub: "Logistics · Raised Loading Dock & Crates",
      camera: { theta: 0.42, phi: 1.21, radius: 7.7, target: [0, 1.42, 0.1] },
      build: buildPackingHouse
    },
    cold_storage: {
      name: "Fruit Cold Storage",
      latin: "Insulated Evaporator Facility",
      color: "#1e6eb4",
      sub: "Logistics · Vault Doors & Rooftop Chillers",
      camera: { theta: 0.44, phi: 1.20, radius: 7.4, target: [0, 1.38, 0] },
      build: buildColdStorage
    }
  });
})();

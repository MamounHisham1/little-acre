(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  if (!H) {
    throw new Error("PLACE_HELPERS must be loaded before places_lands.js");
  }

  const {
    mulberry32,
    makeCanvasTex,
    makePlankTexture,
    makeStoneTexture,
    makeMetalTexture,
    makeSoilTexture,
    makeGrassPadTexture,
    makeWaterTexture,
    createTerrainPad,
    createFenceRun,
    enableShadows,
    GROUND_Y
  } = H;

  function addWind(windClusters, group, phase, amp = 0.025) {
    windClusters.push({
      group,
      baseQuat: group.quaternion.clone(),
      phase,
      amp
    });
  }

  function makeBoulder(rx, ry, rz, seed, mat) {
    const r = mulberry32(seed);
    const geo = new THREE.DodecahedronGeometry(1, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const jitter = 0.84 + 0.28 * (0.5 + 0.5 * Math.sin(vx * 3.1 + seed) * Math.cos(vz * 2.7 - seed)) + (r() - 0.5) * 0.08;
      pos.setXYZ(i, vx * rx * jitter, vy * ry * jitter, vz * rz * jitter);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function makeFlannelTexture(baseHex = "#a8362a", stripeHex = "#2a3540", seed = 901) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = stripeHex;
      for (let i = 0; i < 8; i++) {
        const p = (i + 0.2) * (w / 8);
        ctx.globalAlpha = 0.55;
        ctx.fillRect(p, 0, 8, h);
        ctx.fillRect(0, p, w, 8);
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = "#e6c98e";
        ctx.fillRect(p + 12, 0, 3, h);
        ctx.fillRect(0, p + 12, w, 3);
        ctx.fillStyle = stripeHex;
      }
      ctx.globalAlpha = 0.14;
      for (let i = 0; i < 700; i++) {
        ctx.fillStyle = r() < 0.5 ? "#000000" : "#ffffff";
        ctx.fillRect(r() * w, r() * h, 2, 2);
      }
      ctx.globalAlpha = 1.0;
    });
  }

  function makeBurlapTexture(baseHex = "#b89b6e", seed = 902) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) {
        ctx.fillStyle = y % 12 === 0 ? "rgba(65,45,24,0.16)" : "rgba(245,228,195,0.12)";
        ctx.fillRect(0, y, w, 3);
      }
      for (let x = 0; x < w; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? "rgba(65,45,24,0.15)" : "rgba(245,228,195,0.10)";
        ctx.fillRect(x, 0, 3, h);
      }
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = "rgba(50,35,18,0.10)";
        ctx.fillRect(r() * w, r() * h, 4, 2);
      }
    });
  }

  function makeStrawTexture(baseHex = "#d8b44c", seed = 903) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(130, 88, 22, 0.20)" : "rgba(255, 240, 175, 0.22)";
        ctx.fillRect(r() * w, r() * h, 14 + r() * 28, 2);
      }
    });
  }

  // Merge an array of BufferGeometries (non-indexed safe) for InstancedMesh use
  function mergeSimpleGeos(geos) {
    const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    let totalVerts = 0;
    for (const g of nonIdx) totalVerts += g.attributes.position.count;
    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    let offset = 0;
    for (const g of nonIdx) {
      if (!g.attributes.normal) g.computeVertexNormals();
      const p = g.attributes.position.array;
      const n = g.attributes.normal.array;
      posArr.set(p, offset);
      normArr.set(n, offset);
      offset += p.length;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normArr, 3));
    return merged;
  }

  // =========================================================================
  // 1. WHEAT FIELD (wheatfield) — Golden cereal crop plot with scarecrow
  // =========================================================================
  function buildWheatField() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const r = mulberry32(1041);

    const grassMat = new THREE.MeshStandardMaterial({
      map: makeGrassPadTexture("#587e34", { repX: 2.4, repY: 2.4, seed: 801 }),
      roughness: 0.93,
      metalness: 0.0
    });
    const basePad = createTerrainPad(2.8, 2.7, {
      topY: 0.17,
      skirtY: -0.14,
      bevel: 0.36,
      roundness: 0.32,
      seed: 801,
      mat: grassMat
    });
    group.add(basePad);

    const soilMat = new THREE.MeshStandardMaterial({
      map: makeSoilTexture("#6b4d2e", { furrows: 16, repX: 1.5, repY: 1.5, seed: 802 }),
      roughness: 0.94,
      metalness: 0.0
    });
    const soilBed = createTerrainPad(2.12, 2.02, {
      topY: 0.23,
      skirtY: 0.14,
      bevel: 0.18,
      roundness: 0.16,
      segsX: 24,
      segsZ: 24,
      seed: 802,
      mat: soilMat
    });
    group.add(soilBed);

    // Split-rail wooden fence framing back & left + partial corners without blocking front camera
    const fenceMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#876643", { boards: 5, seed: 803 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const fenceBaseY = 0.165;
    group.add(createFenceRun(-2.36, -2.26, 2.36, -2.26, fenceBaseY, 6, fenceMat, { postH: 0.62, rails: 2 }));
    group.add(createFenceRun(-2.36, -2.26, -2.36, 2.18, fenceBaseY, 6, fenceMat, { postH: 0.62, rails: 2 }));
    group.add(createFenceRun(2.36, -2.26, 2.36, -0.55, fenceBaseY, 2, fenceMat, { postH: 0.62, rails: 2 }));
    group.add(createFenceRun(-2.36, 2.18, -0.82, 2.18, fenceBaseY, 2, fenceMat, { postH: 0.62, rails: 2 }));

    // Wheat stalk geometries (stem + 2 small flag leaves merged, and plump bearded spike head merged)
    const stemBase = new THREE.CylinderGeometry(0.007, 0.012, 1.0, 5);
    stemBase.translate(0, 0.5, 0);
    const leaf1 = new THREE.BoxGeometry(0.016, 0.24, 0.004);
    leaf1.rotateZ(0.38);
    leaf1.translate(0.045, 0.34, 0);
    const leaf2 = new THREE.BoxGeometry(0.015, 0.20, 0.004);
    leaf2.rotateZ(-0.42);
    leaf2.rotateY(1.2);
    leaf2.translate(-0.036, 0.54, 0.02);
    const stemGeo = mergeSimpleGeos([stemBase, leaf1, leaf2]);

    const spikeBody = new THREE.CylinderGeometry(0.023, 0.015, 0.19, 6);
    spikeBody.translate(0, 0.095, 0);
    const spikeTip = new THREE.ConeGeometry(0.016, 0.075, 5);
    spikeTip.translate(0, 0.225, 0);
    const awn1 = new THREE.CylinderGeometry(0.002, 0.003, 0.11, 4);
    awn1.rotateZ(0.14);
    awn1.translate(0.014, 0.21, 0);
    const awn2 = new THREE.CylinderGeometry(0.002, 0.003, 0.11, 4);
    awn2.rotateZ(-0.14);
    awn2.translate(-0.014, 0.21, 0.005);
    const headGeo = mergeSimpleGeos([spikeBody, spikeTip, awn1, awn2]);

    const stemMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.87,
      metalness: 0.0
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.0
    });

    // Partition field into 3x3 patch groups so windClusters creates rolling wind waves
    const cols = 3;
    const rows = 3;
    const patches = [];
    for (let gz = 0; gz < rows; gz++) {
      for (let gx = 0; gx < cols; gx++) {
        const cx = -1.25 + gx * 1.25;
        const cz = -1.20 + gz * 1.20;
        const pGroup = new THREE.Group();
        pGroup.position.set(cx, 0.22, cz);
        group.add(pGroup);
        addWind(windClusters, pGroup, gx * 0.75 + gz * 0.9, 0.028);
        patches.push({ cx, cz, group: pGroup, items: [] });
      }
    }

    const scareX = -0.32;
    const scareZ = -0.10;
    const sheafX = -1.68;
    const sheafZ = 1.66;

    // Generate ~540 golden wheat stalks along 14 neat crop rows
    const rowCount = 14;
    const stalksPerRow = 40;
    for (let rw = 0; rw < rowCount; rw++) {
      const rx = -1.86 + (rw / (rowCount - 1)) * 3.72;
      for (let st = 0; st < stalksPerRow; st++) {
        const rz = -1.78 + (st / (stalksPerRow - 1)) * 3.56 + (r() - 0.5) * 0.06;
        const wx = rx + (r() - 0.5) * 0.07;
        const wz = rz + (r() - 0.5) * 0.06;

        // Leave tidy small clearings around scarecrow post & corner sheaf
        if (Math.hypot(wx - scareX, wz - scareZ) < 0.34) continue;
        if (Math.hypot(wx - sheafX, wz - sheafZ) < 0.42) continue;

        const gx = Math.min(cols - 1, Math.max(0, Math.floor((wx + 1.92) / (3.84 / cols))));
        const gz = Math.min(rows - 1, Math.max(0, Math.floor((wz + 1.84) / (3.68 / rows))));
        const patch = patches[gz * cols + gx];

        patch.items.push({
          lx: wx - patch.cx,
          lz: wz - patch.cz,
          h: 0.62 + r() * 0.26,
          tiltX: (r() - 0.5) * 0.16,
          tiltZ: (r() - 0.5) * 0.16,
          yaw: r() * Math.PI * 2,
          tone: r()
        });
      }
    }

    const dummy = new THREE.Object3D();
    const tmpTop = new THREE.Vector3();
    const stemCol = new THREE.Color();
    const headCol = new THREE.Color();
    const stemPalette = [0xcfa642, 0xd8b34e, 0xc39638, 0xdfb956];
    const headPalette = [0xe8c453, 0xdcb240, 0xf0cc62, 0xd4a436];

    for (const patch of patches) {
      const count = patch.items.length;
      if (count === 0) continue;
      const stemInst = new THREE.InstancedMesh(stemGeo, stemMat, count);
      const headInst = new THREE.InstancedMesh(headGeo, headMat, count);

      for (let i = 0; i < count; i++) {
        const it = patch.items[i];
        dummy.position.set(it.lx, -0.025, it.lz);
        dummy.rotation.set(it.tiltX, it.yaw, it.tiltZ);
        dummy.scale.set(1, it.h, 1);
        dummy.updateMatrix();
        stemInst.setMatrixAt(i, dummy.matrix);

        // Position spike head cleanly at exact top of rotated stem
        tmpTop.set(0, it.h * 0.96, 0).applyEuler(dummy.rotation);
        dummy.position.set(it.lx + tmpTop.x, -0.025 + tmpTop.y, it.lz + tmpTop.z);
        dummy.rotation.set(it.tiltX + 0.14, it.yaw, it.tiltZ + 0.08);
        dummy.scale.set(0.95 + it.tone * 0.25, 0.9 + it.tone * 0.25, 0.95 + it.tone * 0.25);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);

        const pIdx = Math.floor(it.tone * stemPalette.length) % stemPalette.length;
        stemCol.setHex(stemPalette[pIdx]);
        headCol.setHex(headPalette[pIdx]);
        stemInst.setColorAt(i, stemCol);
        headInst.setColorAt(i, headCol);
      }
      stemInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      if (stemInst.instanceColor) stemInst.instanceColor.needsUpdate = true;
      if (headInst.instanceColor) headInst.instanceColor.needsUpdate = true;
      patch.group.add(stemInst, headInst);
    }

    // Classic Wooden Cross-Post Scarecrow
    const scarecrow = new THREE.Group();
    scarecrow.position.set(scareX, 0.22, scareZ);
    scarecrow.rotation.y = 0.24;

    const postMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#6d5237", { boards: 4, seed: 804 }),
      roughness: 0.91,
      metalness: 0.0
    });
    const vPost = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 1.56, 8), postMat);
    vPost.position.y = 0.72;
    scarecrow.add(vPost);

    const crossArm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.18, 8), postMat);
    crossArm.rotation.z = Math.PI * 0.5;
    crossArm.position.y = 1.16;
    scarecrow.add(crossArm);

    // Flannel shirt torso & sleeves
    const flannelMat = new THREE.MeshStandardMaterial({
      map: makeFlannelTexture("#a8362a", "#26313d", 805),
      roughness: 0.90,
      metalness: 0.0
    });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 0.56, 12), flannelMat);
    torso.scale.set(1.05, 1.0, 0.68);
    torso.position.y = 0.98;
    scarecrow.add(torso);

    const sleeveGeo = new THREE.CylinderGeometry(0.075, 0.088, 0.92, 10);
    sleeveGeo.rotateZ(Math.PI * 0.5);
    const sleeves = new THREE.Mesh(sleeveGeo, flannelMat);
    sleeves.position.y = 1.16;
    scarecrow.add(sleeves);

    // Rope belt & patch
    const burlapMat = new THREE.MeshStandardMaterial({
      map: makeBurlapTexture("#b7986a", 806),
      roughness: 0.92,
      metalness: 0.0
    });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc8a462, roughness: 0.90 });
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 6, 16), ropeMat);
    belt.rotation.x = Math.PI * 0.5;
    belt.scale.set(1.02, 0.68, 1);
    belt.position.y = 0.80;
    scarecrow.add(belt);

    const patchPocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.025), burlapMat);
    patchPocket.position.set(0.07, 0.96, 0.125);
    patchPocket.rotation.z = 0.08;
    scarecrow.add(patchPocket);

    // Stuffed straw cuffs bursting from sleeves & shirt bottom
    const strawMat = new THREE.MeshStandardMaterial({
      map: makeStrawTexture("#dfc05a", 807),
      roughness: 0.88,
      metalness: 0.0
    });
    const tuftGeo = new THREE.ConeGeometry(0.016, 0.14, 5);
    tuftGeo.translate(0, 0.07, 0);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tuft = new THREE.Mesh(tuftGeo, strawMat);
        tuft.position.set(side * 0.45, 1.16 + Math.sin(a) * 0.03, Math.cos(a) * 0.03);
        tuft.rotation.z = -side * (Math.PI * 0.5 + 0.18 * Math.sin(a * 2));
        tuft.rotation.y = Math.cos(a) * 0.25;
        scarecrow.add(tuft);
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tuft = new THREE.Mesh(tuftGeo, strawMat);
      tuft.position.set(Math.cos(a) * 0.14, 0.72, Math.sin(a) * 0.09);
      tuft.rotation.z = Math.PI + Math.cos(a) * 0.25;
      tuft.rotation.x = Math.sin(a) * 0.25;
      scarecrow.add(tuft);
    }

    // Stitched burlap sack head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), burlapMat);
    head.scale.set(0.95, 1.08, 0.95);
    head.position.y = 1.40;
    scarecrow.add(head);

    const neckTie = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 14), ropeMat);
    neckTie.rotation.x = Math.PI * 0.5;
    neckTie.position.y = 1.27;
    scarecrow.add(neckTie);

    const stitchMat = new THREE.MeshStandardMaterial({ color: 0x241b14, roughness: 0.86 });
    for (const ex of [-0.048, 0.048]) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.015, 8), stitchMat);
      btn.rotation.x = Math.PI * 0.5;
      btn.position.set(ex, 1.42, 0.13);
      scarecrow.add(btn);
    }
    for (let m = -2; m <= 2; m++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.008, 0.012), stitchMat);
      st.position.set(m * 0.025, 1.35 + Math.abs(m) * 0.008, 0.135);
      st.rotation.z = m * 0.16;
      scarecrow.add(st);
    }

    // Tattered woven straw conical hat
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 1.50, 0);
    hatGroup.rotation.set(-0.08, 0.12, 0.14);
    const hatBrim = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.08, 16), strawMat);
    hatBrim.position.y = 0.01;
    const hatCrown = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.26, 14), strawMat);
    hatCrown.position.y = 0.14;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.156, 0.045, 14), flannelMat);
    hatBand.position.y = 0.055;
    hatGroup.add(hatBrim, hatCrown, hatBand);
    scarecrow.add(hatGroup);

    // Subtle scarecrow head/torso sway in wind
    addWind(windClusters, scarecrow, 0.4, 0.016);
    group.add(scarecrow);

    // Bundled golden wheat sheaf resting by front-left fence corner
    const sheaf = new THREE.Group();
    sheaf.position.set(sheafX, 0.22, sheafZ);
    sheaf.rotation.set(0.12, 0.55, -0.14);
    const sheafBot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.34, 12), strawMat);
    sheafBot.position.y = 0.17;
    const sheafTop = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.08, 0.32, 12), strawMat);
    sheafTop.position.y = 0.48;
    const sheafTie = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 6, 14), ropeMat);
    sheafTie.rotation.x = Math.PI * 0.5;
    sheafTie.position.y = 0.33;
    sheaf.add(sheafBot, sheafTop, sheafTie);
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2;
      const sp = new THREE.Mesh(headGeo, new THREE.MeshStandardMaterial({ color: 0xe6be4c, roughness: 0.85 }));
      sp.position.set(Math.cos(ang) * 0.09, 0.56, Math.sin(ang) * 0.09);
      sp.rotation.set(Math.sin(ang) * 0.28, ang, -Math.cos(ang) * 0.28);
      sp.scale.setScalar(0.95);
      sheaf.add(sp);
    }
    group.add(sheaf);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. GRAZING PASTURE (pasture) — Fenced meadow paddock & trough
  // =========================================================================
  function buildPasture() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const r = mulberry32(2042);

    const meadowMat = new THREE.MeshStandardMaterial({
      map: makeGrassPadTexture("#537b35", { repX: 2.6, repY: 2.6, seed: 810 }),
      roughness: 0.93,
      metalness: 0.0
    });
    const pad = createTerrainPad(2.9, 2.8, {
      topY: 0.18,
      skirtY: -0.14,
      bevel: 0.36,
      bumpAmp: 0.04,
      roundness: 0.30,
      seed: 810,
      mat: meadowMat
    });
    group.add(pad);

    // Subtle packed-earth wear patch near gate entrance & trough
    const wearMat = new THREE.MeshStandardMaterial({
      map: makeSoilTexture("#7a6242", { seed: 811 }),
      roughness: 0.94,
      metalness: 0.0
    });
    const gateWear = createTerrainPad(0.75, 0.58, {
      topY: 0.195,
      skirtY: 0.13,
      bevel: 0.22,
      roundness: 0.65,
      segsX: 12,
      segsZ: 12,
      seed: 811,
      mat: wearMat
    });
    gateWear.position.set(0.92, 0, 2.15);
    group.add(gateWear);

    // Classic weathered whitewashed timber 3-rail paddock fence circling pasture
    const railMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#dfd9cc", { boards: 4, seed: 812 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const postMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#cec6b6", { boards: 4, seed: 813 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const fY = 0.155;
    // Back, left, right sides
    group.add(createFenceRun(-2.42, -2.32, 2.42, -2.32, fY, 6, railMat, { postH: 0.68, rails: 3 }));
    group.add(createFenceRun(-2.42, -2.32, -2.42, 2.32, fY, 6, railMat, { postH: 0.68, rails: 3 }));
    group.add(createFenceRun(2.42, -2.32, 2.42, 2.32, fY, 6, railMat, { postH: 0.68, rails: 3 }));
    // Front sides flanking gate opening (x = 0.30 to x = 1.56)
    group.add(createFenceRun(-2.42, 2.32, 0.30, 2.32, fY, 4, railMat, { postH: 0.68, rails: 3 }));
    group.add(createFenceRun(1.56, 2.32, 2.42, 2.32, fY, 1, railMat, { postH: 0.68, rails: 3 }));

    // Inviting hinged front wooden gate swung half-open (~44 degrees)
    const gatePivot = new THREE.Group();
    gatePivot.position.set(0.30, fY, 2.32);
    gatePivot.rotation.y = 0.76;
    const gateW = 1.22;
    const gatePostStile = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.60, 0.06), postMat);
    gatePostStile.position.set(0.03, 0.34, 0);
    const gateEndStile = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.60, 0.055), postMat);
    gateEndStile.position.set(gateW - 0.02, 0.34, 0);
    gatePivot.add(gatePostStile, gateEndStile);
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.055, 0.038), railMat);
      bar.position.set(gateW * 0.5, 0.22 + rIdx * 0.17, 0);
      gatePivot.add(bar);
    }
    const diagLen = Math.hypot(gateW - 0.08, 0.36);
    const diagBrace = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.048, 0.032), railMat);
    diagBrace.position.set(gateW * 0.5, 0.39, 0.015);
    diagBrace.rotation.z = Math.atan2(0.36, gateW - 0.08);
    gatePivot.add(diagBrace);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x32363b, roughness: 0.55, metalness: 0.5 });
    for (const hy of [0.22, 0.56]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.05), ironMat);
      hinge.position.set(0.06, hy, 0);
      gatePivot.add(hinge);
    }
    group.add(gatePivot);

    // Shady multi-stemmed pasture oak/hawthorn corner tree
    const treeGroup = new THREE.Group();
    treeGroup.position.set(-1.62, 0.15, -1.42);
    const barkMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#5c4430", { boards: 7, seed: 814 }),
      roughness: 0.92,
      metalness: 0.0
    });
    const trunkSpecs = [
      { pts: [[0, 0, 0], [-0.08, 0.45, -0.04], [-0.18, 0.95, 0.05]], r0: 0.14, r1: 0.07 },
      { pts: [[0.03, 0.05, 0.02], [0.16, 0.48, 0.10], [0.28, 0.92, 0.18]], r0: 0.11, r1: 0.06 },
      { pts: [[-0.02, 0.20, 0.02], [0.02, 0.62, -0.18], [0.06, 1.05, -0.28]], r0: 0.09, r1: 0.05 }
    ];
    for (const ts of trunkSpecs) {
      const curve = new THREE.CatmullRomCurve3(ts.pts.map((p) => new THREE.Vector3(...p)));
      const geo = new THREE.TubeGeometry(curve, 12, ts.r0, 8, false);
      const pos = geo.attributes.position;
      // Taper along curve roughly by height
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        const factor = Math.max(0.45, 1.0 - py * 0.42);
        const cx = curve.getPoint(Math.min(1, Math.max(0, py / 1.05))).x;
        const cz = curve.getPoint(Math.min(1, Math.max(0, py / 1.05))).z;
        pos.setX(i, cx + (pos.getX(i) - cx) * factor);
        pos.setZ(i, cz + (pos.getZ(i) - cz) * factor);
      }
      geo.computeVertexNormals();
      treeGroup.add(new THREE.Mesh(geo, barkMat));
    }

    const canopyPivot = new THREE.Group();
    canopyPivot.position.set(0.05, 1.05, 0);
    const leafColors = [0x4c772f, 0x5c8937, 0x3e6627, 0x69953f];
    const lobes = [
      [0, 0.18, 0, 0.56, 0.42, 0.54],
      [-0.38, 0.02, 0.16, 0.42, 0.34, 0.40],
      [0.36, 0.04, 0.22, 0.40, 0.32, 0.38],
      [0.10, 0.08, -0.34, 0.44, 0.34, 0.42],
      [-0.22, 0.28, -0.18, 0.36, 0.28, 0.34],
      [0.24, 0.26, 0.05, 0.34, 0.28, 0.32]
    ];
    lobes.forEach((lb, idx) => {
      const lMat = new THREE.MeshStandardMaterial({
        color: leafColors[idx % leafColors.length],
        roughness: 0.88,
        metalness: 0.0
      });
      const puff = makeBoulder(lb[3], lb[4], lb[5], 820 + idx * 7, lMat);
      puff.position.set(lb[0], lb[1], lb[2]);
      canopyPivot.add(puff);
    });
    addWind(windClusters, canopyPivot, 0.2, 0.020);
    treeGroup.add(canopyPivot);
    group.add(treeGroup);

    // Mossy corner boulder near tree roots
    const stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#85827a", { seed: 815 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4d742e, roughness: 0.92 });
    const boulder = makeBoulder(0.34, 0.22, 0.28, 816, stoneMat);
    boulder.position.set(-1.10, 0.23, -1.72);
    group.add(boulder);
    const mossCap = makeBoulder(0.22, 0.08, 0.18, 817, mossMat);
    mossCap.position.set(-1.08, 0.38, -1.70);
    group.add(mossCap);

    // Heavy timber & galvanized steel water drinking trough
    const trough = new THREE.Group();
    trough.position.set(1.18, 0.16, -0.92);
    trough.rotation.y = -0.35;
    const timberMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#6e4f33", { boards: 5, seed: 818 }),
      roughness: 0.89,
      metalness: 0.0
    });
    const galvMat = new THREE.MeshStandardMaterial({
      map: makeMetalTexture("#9ea7b0", { ribs: 14, seed: 819 }),
      roughness: 0.45,
      metalness: 0.45
    });
    for (const lx of [-0.46, 0.46]) {
      for (const lz of [-0.21, 0.21]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.22, 0.065), timberMat);
        leg.position.set(lx, 0.11, lz);
        trough.add(leg);
      }
    }
    const basin = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.26, 0.50), galvMat);
    basin.position.y = 0.24;
    trough.add(basin);
    // Timber rim rails
    const rimF = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.06), timberMat);
    rimF.position.set(0, 0.37, 0.24);
    const rimB = rimF.clone();
    rimB.position.z = -0.24;
    const rimL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.54), timberMat);
    rimL.position.set(-0.53, 0.37, 0);
    const rimR = rimL.clone();
    rimR.position.x = 0.53;
    trough.add(rimF, rimB, rimL, rimR);
    // Clear blue drinking water surface
    const troughWaterMat = new THREE.MeshStandardMaterial({
      map: makeWaterTexture("#3c8da6", { seed: 820 }),
      roughness: 0.16,
      metalness: 0.12,
      transparent: true,
      opacity: 0.88
    });
    const troughWater = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.42), troughWaterMat);
    troughWater.rotation.x = -Math.PI * 0.5;
    troughWater.position.y = 0.355;
    trough.add(troughWater);
    group.add(trough);

    // Circular steel/wood hay feeder ring stuffed with golden hay
    const feeder = new THREE.Group();
    feeder.position.set(-0.82, 0.16, 0.92);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.52, metalness: 0.42 });
    const botRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.022, 8, 24), ringMat);
    botRing.rotation.x = Math.PI * 0.5;
    botRing.position.y = 0.08;
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.022, 8, 24), ringMat);
    topRing.rotation.x = Math.PI * 0.5;
    topRing.position.y = 0.42;
    const feederSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.465, 0.465, 0.16, 20, 1, true), ringMat);
    feederSkirt.position.y = 0.08;
    feederSkirt.material.side = THREE.DoubleSide;
    feeder.add(botRing, topRing, feederSkirt);
    for (let b = 0; b < 12; b++) {
      const ang = (b / 12) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), ringMat);
      bar.position.set(Math.cos(ang) * 0.455, 0.25, Math.sin(ang) * 0.455);
      bar.rotation.y = -ang;
      bar.rotation.x = 0.18;
      feeder.add(bar);
    }
    const hayMat = new THREE.MeshStandardMaterial({
      map: makeStrawTexture("#d6ae44", 821),
      roughness: 0.91,
      metalness: 0.0
    });
    const hayMound = makeBoulder(0.40, 0.26, 0.40, 822, hayMat);
    hayMound.position.y = 0.24;
    feeder.add(hayMound);
    group.add(feeder);

    // Salt-lick wooden post with small shelter cap & mineral block
    const saltPost = new THREE.Group();
    saltPost.position.set(0.55, 0.15, 0.32);
    const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 0.58, 8), timberMat);
    sPost.position.y = 0.29;
    const saltMat = new THREE.MeshStandardMaterial({ color: 0xe8cfc8, roughness: 0.84, metalness: 0.0 });
    const saltBlock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.16), saltMat);
    saltBlock.position.y = 0.56;
    const saltRoof = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.26), timberMat);
    saltRoof.position.y = 0.68;
    saltRoof.rotation.z = 0.08;
    saltPost.add(sPost, saltBlock, saltRoof);
    group.add(saltPost);

    // Clover & wildflower tufts (InstancedMesh)
    const blade1 = new THREE.ConeGeometry(0.022, 0.14, 4);
    blade1.translate(0, 0.07, 0);
    const blade2 = new THREE.ConeGeometry(0.020, 0.12, 4);
    blade2.rotateZ(0.32);
    blade2.translate(0.03, 0.06, 0.02);
    const blade3 = new THREE.ConeGeometry(0.020, 0.12, 4);
    blade3.rotateZ(-0.32);
    blade3.translate(-0.03, 0.06, -0.02);
    const tuftGeo = mergeSimpleGeos([blade1, blade2, blade3]);
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.89, metalness: 0.0 });
    const tuftCount = 190;
    const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);

    const flowerGeo = new THREE.DodecahedronGeometry(0.024, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.0 });
    const flowerCount = 48;
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);

    const dummy = new THREE.Object3D();
    const tCol = new THREE.Color();
    const fCol = new THREE.Color();
    const tuftPalette = [0x4c792f, 0x5f8f38, 0x6e9c42, 0x436d29];
    const flowerPalette = [0xf4f0dc, 0xf2d156, 0xe8c4d8];

    let placedTufts = 0;
    let tries = 0;
    while (placedTufts < tuftCount && tries < 600) {
      tries++;
      const x = (r() - 0.5) * 4.4;
      const z = (r() - 0.5) * 4.2;
      if (Math.hypot(x - (-0.82), z - 0.92) < 0.60) continue;
      if (Math.hypot(x - 1.18, z - (-0.92)) < 0.72) continue;
      if (Math.hypot(x - (-1.62), z - (-1.42)) < 0.35) continue;
      dummy.position.set(x, 0.155, z);
      dummy.rotation.set((r() - 0.5) * 0.15, r() * Math.PI * 2, (r() - 0.5) * 0.15);
      const sc = 0.75 + r() * 0.65;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(placedTufts, dummy.matrix);
      tCol.setHex(tuftPalette[placedTufts % tuftPalette.length]);
      tuftInst.setColorAt(placedTufts, tCol);
      placedTufts++;
    }
    tuftInst.count = placedTufts;
    tuftInst.instanceMatrix.needsUpdate = true;
    if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;

    for (let f = 0; f < flowerCount; f++) {
      const x = (r() - 0.5) * 4.2;
      const z = (r() - 0.5) * 4.0;
      if (Math.hypot(x - (-0.82), z - 0.92) < 0.62) {
        dummy.position.set(-1.5 + r() * 0.6, 0.24, 0.3 + r() * 0.6);
      } else {
        dummy.position.set(x, 0.24 + r() * 0.04, z);
      }
      dummy.rotation.set(r(), r(), r());
      dummy.scale.setScalar(0.8 + r() * 0.5);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(f, dummy.matrix);
      fCol.setHex(flowerPalette[f % flowerPalette.length]);
      flowerInst.setColorAt(f, fCol);
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    group.add(tuftInst, flowerInst);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. RICE TERRACE (rice_paddy) — Flooded stepped paddy field
  // =========================================================================
  function buildRicePaddy() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const r = mulberry32(3043);

    const bankMat = new THREE.MeshStandardMaterial({
      map: makeGrassPadTexture("#4e7332", { repX: 2.2, repY: 2.2, seed: 820 }),
      roughness: 0.93,
      metalness: 0.0
    });
    const basePad = createTerrainPad(2.8, 2.7, {
      topY: 0.21,
      skirtY: -0.14,
      bevel: 0.36,
      roundness: 0.34,
      seed: 820,
      mat: bankMat
    });
    group.add(basePad);

    const mudMat = new THREE.MeshStandardMaterial({
      map: makeSoilTexture("#4e3e29", { repX: 1.8, repY: 1.8, seed: 821 }),
      roughness: 0.92,
      metalness: 0.0
    });
    const bundMat = new THREE.MeshStandardMaterial({
      map: makeGrassPadTexture("#5a7c38", { repX: 4, repY: 1, seed: 822 }),
      roughness: 0.92,
      metalness: 0.0
    });
    const waterMat = new THREE.MeshStandardMaterial({
      map: makeWaterTexture("#3f7d76", { repX: 1.6, repY: 1.6, seed: 823 }),
      roughness: 0.16,
      metalness: 0.14,
      transparent: true,
      opacity: 0.86
    });

    // Contour curve helper for organic stepped terraces rising from +Z (front) to -Z (back)
    function contourZ(zBase, x) {
      return zBase + 0.18 * Math.sin(x * 0.88 + 0.3) + 0.06 * Math.cos(x * 1.65);
    }

    const tiers = [
      { zBack: 0.68, zFront: 2.08, bedY: 0.205, waterY: 0.275, bundY: 0.355 },
      { zBack: -0.68, zFront: 0.72, bedY: 0.405, waterY: 0.480, bundY: 0.565 },
      { zBack: -2.08, zFront: -0.64, bedY: 0.615, waterY: 0.690, bundY: 0.780 }
    ];

    const halfW = 2.15;
    const segs = 26;

    tiers.forEach((tier, tIdx) => {
      // Build 2D shape in (x, -z) for ShapeGeometry/ExtrudeGeometry (after rotateX(-PI/2), shape Y maps to -Z)
      const shape = new THREE.Shape();
      for (let i = 0; i <= segs; i++) {
        const x = -halfW + (i / segs) * (halfW * 2);
        const z = contourZ(tier.zFront, x);
        if (i === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      }
      for (let i = segs; i >= 0; i--) {
        const x = -halfW + (i / segs) * (halfW * 2);
        const z = tIdx === 2 ? -2.08 : contourZ(tier.zBack, x);
        shape.lineTo(x, -z);
      }
      shape.closePath();

      // Solid mud bed & earthen riser base down to y = 0.12 so terraces stack cleanly without gaps
      const slabH = tier.bedY - 0.12;
      const bedGeo = new THREE.ExtrudeGeometry(shape, { depth: slabH, bevelEnabled: false });
      bedGeo.rotateX(-Math.PI * 0.5);
      const bedMesh = new THREE.Mesh(bedGeo, mudMat);
      bedMesh.position.y = 0.12;
      group.add(bedMesh);

      // Flooded mirror water surface snugly inside bund walls
      const waterGeo = new THREE.ShapeGeometry(shape);
      waterGeo.rotateX(-Math.PI * 0.5);
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.y = tier.waterY;
      group.add(waterMesh);

      // Curved front earthen-grass bund wall along contour
      const bundPts = [];
      for (let i = 0; i <= segs; i++) {
        const x = -halfW - 0.04 + (i / segs) * (halfW * 2 + 0.08);
        const z = contourZ(tier.zFront, x);
        bundPts.push(new THREE.Vector3(x, tier.bundY - 0.04, z));
      }
      const bundCurve = new THREE.CatmullRomCurve3(bundPts);
      const bundGeo = new THREE.TubeGeometry(bundCurve, 32, 0.12, 8, false);
      bundGeo.scale(1, 0.85, 1);
      // Adjust Y after scaling so crest stays at tier.bundY
      const bundMesh = new THREE.Mesh(bundGeo, bundMat);
      bundMesh.position.y = (tier.bundY - 0.04) * 0.15;
      group.add(bundMesh);

      // Side berm walls enclosing left & right edges of each terrace
      for (const sx of [-halfW - 0.02, halfW + 0.02]) {
        const z0 = contourZ(tier.zFront, sx);
        const z1 = tIdx === 2 ? -2.08 : contourZ(tier.zBack, sx);
        const sideCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx, tier.bundY - 0.02, z0),
          new THREE.Vector3(sx, tier.bundY - 0.02, (z0 + z1) * 0.5),
          new THREE.Vector3(sx, tier.bundY - 0.02, z1)
        ]);
        const sideBund = new THREE.Mesh(new THREE.TubeGeometry(sideCurve, 12, 0.11, 8, false), bundMat);
        group.add(sideBund);
      }

      // Back rim berm for top terrace
      if (tIdx === 2) {
        const backCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-halfW - 0.04, tier.bundY - 0.01, -2.08),
          new THREE.Vector3(0, tier.bundY - 0.01, -2.10),
          new THREE.Vector3(halfW + 0.04, tier.bundY - 0.01, -2.08)
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(backCurve, 16, 0.12, 8, false), bundMat));
      }
    });

    // Rice seedling clump geometry (5 splayed bright-emerald blades merged)
    const bladePieces = [];
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + 0.2;
      const bl = new THREE.ConeGeometry(0.014, 0.25, 3);
      bl.translate(0, 0.125, 0);
      bl.rotateZ(0.20 + (b % 2) * 0.08);
      bl.rotateY(ang);
      bladePieces.push(bl);
    }
    const clumpGeo = mergeSimpleGeos(bladePieces);
    const clumpMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.0
    });

    const riceColors = [0x58a836, 0x67b840, 0x4c992d, 0x76c449];
    const dummy = new THREE.Object3D();
    const rCol = new THREE.Color();

    // Plant ~320 rice seedling clumps in neat flooded grid rows grouped into localized wind patches
    tiers.forEach((tier, tIdx) => {
      const patchCols = 3;
      const tierPatches = [];
      for (let px = 0; px < patchCols; px++) {
        const cx = -1.35 + px * 1.35;
        const cz = (tier.zBack + tier.zFront) * 0.5;
        const pg = new THREE.Group();
        pg.position.set(cx, tier.bedY, cz);
        group.add(pg);
        addWind(windClusters, pg, tIdx * 0.9 + px * 0.65, 0.022);
        tierPatches.push({ cx, cz, group: pg, items: [] });
      }

      const xCols = 18;
      const zRows = 6;
      for (let ix = 0; ix < xCols; ix++) {
        const wx = -1.92 + (ix / (xCols - 1)) * 3.84;
        const zMin = (tIdx === 2 ? -1.92 : contourZ(tier.zBack, wx) + 0.18);
        const zMax = contourZ(tier.zFront, wx) - 0.18;
        for (let iz = 0; iz < zRows; iz++) {
          const wz = zMin + (iz / (zRows - 1)) * Math.max(0.2, zMax - zMin);
          // Leave narrow space at bamboo spillways and under timber footbridge
          if (tIdx === 1 && Math.hypot(wx - (-0.65), wz - 0.48) < 0.20) continue;
          if (tIdx === 0 && Math.hypot(wx - 0.52, wz - 0.92) < 0.20) continue;
          if (Math.abs(wx - 0.78) < 0.22 && Math.abs(wz - 0.72) < 0.34) continue;

          const pIdx = Math.min(patchCols - 1, Math.max(0, Math.floor((wx + 2.0) / (4.0 / patchCols))));
          tierPatches[pIdx].items.push({
            lx: wx - tierPatches[pIdx].cx,
            lz: wz - tierPatches[pIdx].cz,
            yaw: r() * Math.PI * 2,
            scaleH: 0.85 + r() * 0.36,
            tone: r()
          });
        }
      }

      for (const tp of tierPatches) {
        if (tp.items.length === 0) continue;
        const inst = new THREE.InstancedMesh(clumpGeo, clumpMat, tp.items.length);
        for (let i = 0; i < tp.items.length; i++) {
          const it = tp.items[i];
          dummy.position.set(it.lx, -0.01, it.lz);
          dummy.rotation.set((r() - 0.5) * 0.08, it.yaw, (r() - 0.5) * 0.08);
          dummy.scale.set(0.95, it.scaleH, 0.95);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          rCol.setHex(riceColors[Math.floor(it.tone * riceColors.length) % riceColors.length]);
          inst.setColorAt(i, rCol);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        tp.group.add(inst);
      }
    });

    // Bamboo irrigation chutes spilling water between terraces
    const bambooMat = new THREE.MeshStandardMaterial({
      color: 0x8da44a,
      roughness: 0.76,
      metalness: 0.0
    });
    const streamMat = new THREE.MeshStandardMaterial({
      color: 0xaee3e8,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.72
    });

    function addBambooChute(x, zTop, yTop, zBot, yBot, ripplePhase) {
      const chuteGrp = new THREE.Group();
      const dz = zBot - zTop;
      const dy = yBot - yTop;
      const len = Math.hypot(dz, dy);
      const ang = Math.atan2(-dy, dz);
      // Split half-cylinder bamboo trough oriented open-side up along Z
      const troughGeo = new THREE.CylinderGeometry(0.048, 0.048, len, 10, 1, true, 0, Math.PI);
      troughGeo.rotateZ(-Math.PI * 0.5);
      troughGeo.rotateY(Math.PI * 0.5);
      const troughMesh = new THREE.Mesh(troughGeo, bambooMat);
      troughMesh.material.side = THREE.DoubleSide;
      troughMesh.position.set(x, (yTop + yBot) * 0.5, (zTop + zBot) * 0.5);
      troughMesh.rotation.x = ang;
      chuteGrp.add(troughMesh);

      // Crossed bamboo support sticks
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.34, 6), bambooMat);
        leg.position.set(x + side * 0.06, yBot + 0.05, (zTop + zBot) * 0.5 + 0.06);
        leg.rotation.z = side * 0.32;
        chuteGrp.add(leg);
      }

      // Pouring water ribbon & gentle ripple ring
      const spillCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, yTop - 0.02, zTop + 0.05),
        new THREE.Vector3(x, (yTop + yBot) * 0.5 + 0.01, (zTop + zBot) * 0.5),
        new THREE.Vector3(x, yBot + 0.06, zBot - 0.02),
        new THREE.Vector3(x, yBot - 0.01, zBot + 0.06)
      ]);
      const spillMesh = new THREE.Mesh(new THREE.TubeGeometry(spillCurve, 12, 0.020, 6, false), streamMat);
      chuteGrp.add(spillMesh);

      const rippleRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 6, 18), streamMat);
      rippleRing.rotation.x = Math.PI * 0.5;
      rippleRing.position.set(x, yBot + 0.006, zBot + 0.07);
      chuteGrp.add(rippleRing);
      idleParts.push({
        mesh: rippleRing,
        axis: "z",
        base: rippleRing.rotation.z,
        freq: 2.2,
        amp: 0.06,
        phase: ripplePhase
      });

      group.add(chuteGrp);
    }

    const zTopMid = contourZ(-0.64, -0.65);
    addBambooChute(-0.65, zTopMid - 0.12, 0.685, zTopMid + 0.28, 0.482, 0.0);
    const zMidBot = contourZ(0.72, 0.52);
    addBambooChute(0.52, zMidBot - 0.12, 0.478, zMidBot + 0.28, 0.278, 1.3);

    // Timber plank footbridge resting across front-middle bund
    const bridge = new THREE.Group();
    const bz = contourZ(0.72, 0.78);
    bridge.position.set(0.78, 0.585, bz);
    bridge.rotation.y = -0.10;
    const bridgeMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#7d5e40", { boards: 4, seed: 824 }),
      roughness: 0.90,
      metalness: 0.0
    });
    for (const px of [-0.11, 0.11]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.86), bridgeMat);
      plank.position.x = px;
      bridge.add(plank);
    }
    for (const pz of [-0.28, 0.28]) {
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.032, 0.06), bridgeMat);
      cleat.position.set(0, -0.025, pz);
      bridge.add(cleat);
    }
    group.add(bridge);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 4. VINEYARD SLOPE (vineyard) — Trellised grapevine rows on sunny loam
  // =========================================================================
  function buildVineyard() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const r = mulberry32(4044);

    // Exact slope function used both for vertex sculpting and prop placement
    function slopeY(x, z) {
      const clampedZ = THREE.MathUtils.clamp(z, -2.2, 2.2);
      return 0.22 + (2.2 - clampedZ) * 0.115;
    }

    const loamMat = new THREE.MeshStandardMaterial({
      map: makeSoilTexture("#8d6b47", { furrows: 12, repX: 1.5, repY: 1.5, seed: 830 }),
      roughness: 0.94,
      metalness: 0.0
    });

    const rx = 2.8;
    const rz = 2.7;
    const pad = createTerrainPad(rx, rz, {
      topY: 0.22,
      skirtY: -0.14,
      bevel: 0.36,
      roundness: 0.28,
      segsX: 32,
      segsZ: 32,
      seed: 830,
      mat: loamMat
    });

    // Apply gentle sunny slope across the inner plateau while keeping outer skirt anchored at -0.14
    const pos = pad.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = pos.getY(i);
      const s = slopeY(vx, vz) - 0.22;
      const t = THREE.MathUtils.clamp((vy - (-0.14)) / (0.22 - (-0.14)), 0, 1);
      pos.setY(i, vy + s * t);
    }
    pad.geometry.computeVertexNormals();
    group.add(pad);

    // Rustic dry-stone retaining edge along the lower front (+Z) side
    const stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#968a7a", { seed: 831 }),
      roughness: 0.90,
      metalness: 0.0
    });
    for (let b = 0; b < 16; b++) {
      const bx = -2.25 + (b / 15) * 4.50 + (r() - 0.5) * 0.05;
      const bz = 2.26 + (r() - 0.5) * 0.06;
      const stone = makeBoulder(0.18 + r() * 0.05, 0.11 + r() * 0.03, 0.15 + r() * 0.04, 840 + b, stoneMat);
      stone.position.set(bx, 0.15, bz);
      group.add(stone);
    }

    // Cedar trellis posts, angled end-anchors, and 3 tiers of steel trellis wires
    const cedarMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#7b593c", { boards: 4, seed: 832 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0x7c858c,
      roughness: 0.42,
      metalness: 0.65
    });

    const rowXs = [-1.26, 0.0, 1.26];
    const postZs = [-1.72, -0.62, 0.48, 1.56];
    const postH = 1.06;

    for (const rxPos of rowXs) {
      for (let pi = 0; pi < postZs.length; pi++) {
        const pz = postZs[pi];
        const gy = slopeY(rxPos, pz);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, postH, 8), cedarMat);
        post.position.set(rxPos, gy + postH * 0.45, pz);
        group.add(post);

        // Angled end-brace anchors on front & back ends
        if (pi === 0 || pi === postZs.length - 1) {
          const dir = pi === 0 ? -1 : 1;
          const anchorZ = pz + dir * 0.28;
          const anchorY = slopeY(rxPos, anchorZ);
          const pTop = new THREE.Vector3(rxPos, gy + 0.68, pz);
          const pBot = new THREE.Vector3(rxPos, anchorY - 0.02, anchorZ);
          const mid = pTop.clone().add(pBot).multiplyScalar(0.5);
          const braceLen = pTop.distanceTo(pBot);
          const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, braceLen, 7), cedarMat);
          brace.position.copy(mid);
          brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pTop.clone().sub(pBot).normalize());
          group.add(brace);
        }
      }

      // 3 taut steel trellis wires sloping along row grade
      const zStart = postZs[0];
      const zEnd = postZs[postZs.length - 1];
      const yStartBase = slopeY(rxPos, zStart);
      const yEndBase = slopeY(rxPos, zEnd);
      for (const hOff of [0.42, 0.68, 0.92]) {
        const p0 = new THREE.Vector3(rxPos, yStartBase + hOff, zStart);
        const p1 = new THREE.Vector3(rxPos, yEndBase + hOff, zEnd);
        const wireLen = p0.distanceTo(p1);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, wireLen, 5), wireMat);
        wire.position.copy(p0).add(p1).multiplyScalar(0.5);
        wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
        group.add(wire);
      }
    }

    // Gnarled woody grapevine trunks, foliage canopies & hanging conical grape clusters
    const vineBarkMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#5c422c", { boards: 6, seed: 833 }),
      roughness: 0.93,
      metalness: 0.0
    });
    const vineLeafPalette = [0x588834, 0x67983c, 0x4b772b, 0x72a246];
    const grapeMatA = new THREE.MeshStandardMaterial({ color: 0x5c246b, roughness: 0.64, metalness: 0.0 });
    const grapeMatB = new THREE.MeshStandardMaterial({ color: 0x702c7e, roughness: 0.62, metalness: 0.0 });

    // Pre-build a conical grape cluster geometry (merged mini-berries)
    const berryPieces = [];
    const berryLayers = [
      { y: -0.015, rad: 0.022, cnt: 5, br: 0.014 },
      { y: -0.042, rad: 0.018, cnt: 5, br: 0.013 },
      { y: -0.068, rad: 0.012, cnt: 4, br: 0.012 },
      { y: -0.090, rad: 0.004, cnt: 2, br: 0.011 }
    ];
    for (const bl of berryLayers) {
      for (let k = 0; k < bl.cnt; k++) {
        const a = (k / bl.cnt) * Math.PI * 2 + bl.y * 12;
        const sg = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(bl.br, 10, 8)) : new THREE.SphereGeometry(bl.br, 10, 8);
        sg.translate(Math.cos(a) * bl.rad, bl.y, Math.sin(a) * bl.rad);
        berryPieces.push(sg);
      }
    }
    const grapeClusterGeo = mergeSimpleGeos(berryPieces);

    const vineZs = [-1.36, -0.44, 0.48, 1.24];
    for (let rIdx = 0; rIdx < rowXs.length; rIdx++) {
      const rxPos = rowXs[rIdx];
      for (let vIdx = 0; vIdx < vineZs.length; vIdx++) {
        const vz = vineZs[vIdx];
        const gy = slopeY(rxPos, vz);

        // Gnarled trunk climbing to cordon wire
        const trunkCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(rxPos, gy - 0.04, vz),
          new THREE.Vector3(rxPos + (r() - 0.5) * 0.08, gy + 0.22, vz + (r() - 0.5) * 0.06),
          new THREE.Vector3(rxPos + (r() - 0.5) * 0.06, gy + 0.44, vz)
        ]);
        const trunkMesh = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 10, 0.032, 7, false), vineBarkMat);
        group.add(trunkMesh);

        // Horizontal cordon arms stretching along wire
        for (const dirZ of [-1, 1]) {
          const zTip = vz + dirZ * 0.34;
          const yTip = slopeY(rxPos, zTip) + 0.46;
          const armCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(rxPos, gy + 0.44, vz),
            new THREE.Vector3(rxPos + dirZ * 0.03, (gy + yTip) * 0.5 + 0.03, (vz + zTip) * 0.5),
            new THREE.Vector3(rxPos, yTip, zTip)
          ]);
          group.add(new THREE.Mesh(new THREE.TubeGeometry(armCurve, 8, 0.018, 6, false), vineBarkMat));
        }

        // Lush grapevine foliage cluster + hanging grape bunches attached inside wind cluster
        const vCanopy = new THREE.Group();
        vCanopy.position.set(rxPos, gy + 0.64, vz);
        for (let c = 0; c < 4; c++) {
          const cMat = new THREE.MeshStandardMaterial({
            color: vineLeafPalette[(rIdx + vIdx + c) % vineLeafPalette.length],
            roughness: 0.88,
            metalness: 0.0
          });
          const puff = makeBoulder(0.18 + r() * 0.06, 0.16 + r() * 0.05, 0.24 + r() * 0.06, 850 + rIdx * 20 + vIdx * 5 + c, cMat);
          puff.position.set((r() - 0.5) * 0.10, (c - 1.5) * 0.06 + (r() - 0.5) * 0.05, (c - 1.5) * 0.18);
          vCanopy.add(puff);
        }

        // 2-3 hanging purple/ruby grape clusters beneath canopy
        for (let g = 0; g < 3; g++) {
          const gMesh = new THREE.Mesh(grapeClusterGeo, (g + vIdx) % 2 === 0 ? grapeMatA : grapeMatB);
          gMesh.position.set((g % 2 === 0 ? 1 : -1) * (0.07 + r() * 0.04), -0.14 + (r() - 0.5) * 0.04, (g - 1) * 0.24);
          gMesh.scale.setScalar(0.95 + r() * 0.25);
          vCanopy.add(gMesh);
        }

        addWind(windClusters, vCanopy, rIdx * 0.9 + vIdx * 0.6, 0.022);
        group.add(vCanopy);
      }
    }

    // Oak wine barrel & harvest crate at the sunny front-right row head
    const headX = 1.88;
    const headZ = 1.55;
    const headY = slopeY(headX, headZ);

    const barrelGroup = new THREE.Group();
    barrelGroup.position.set(headX, headY - 0.02, headZ);
    const oakMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#865836", { boards: 10, seed: 834 }),
      roughness: 0.86,
      metalness: 0.0
    });
    const hoopMat = new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.50, metalness: 0.55 });
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.145, 0.0),
      new THREE.Vector2(0.175, 0.12),
      new THREE.Vector2(0.185, 0.22),
      new THREE.Vector2(0.175, 0.32),
      new THREE.Vector2(0.145, 0.44),
      new THREE.Vector2(0.0, 0.44)
    ];
    const barrelMesh = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 16), oakMat);
    barrelGroup.add(barrelMesh);
    for (const hy of [0.07, 0.16, 0.28, 0.37]) {
      const hr = hy === 0.16 || hy === 0.28 ? 0.181 : 0.158;
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(hr, hr, 0.022, 16, 1, true), hoopMat);
      hoop.position.y = hy;
      hoop.material.side = THREE.DoubleSide;
      barrelGroup.add(hoop);
    }
    group.add(barrelGroup);

    // Wooden harvest crate filled with picked purple grape clusters
    const crate = new THREE.Group();
    crate.position.set(headX - 0.16, headY - 0.02, headZ + 0.42);
    crate.rotation.y = 0.38;
    const crateMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#a47e52", { boards: 5, seed: 835 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.24), crateMat);
    cBase.position.y = 0.015;
    crate.add(cBase);
    for (const sz of [-0.11, 0.11]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.02), crateMat);
      sideWall.position.set(0, 0.09, sz);
      crate.add(sideWall);
    }
    for (const sx of [-0.15, 0.15]) {
      const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.15, 0.24), crateMat);
      endWall.position.set(sx, 0.09, 0);
      crate.add(endWall);
    }
    for (let k = 0; k < 5; k++) {
      const cg = new THREE.Mesh(grapeClusterGeo, k % 2 === 0 ? grapeMatA : grapeMatB);
      cg.position.set((k - 2) * 0.05, 0.16, ((k % 2) - 0.5) * 0.06);
      cg.rotation.set(1.2, k * 0.8, 0.3);
      crate.add(cg);
    }
    group.add(crate);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. FARM POND & DOCK (pond) — Spring-fed irrigation pond & pier
  // =========================================================================
  function buildPond() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const r = mulberry32(5045);

    // Crucial elevation safety: main index.html groundMesh peaks at y = 0.16 at (0,0).
    // Raise pond bank topY = 0.36 and keep sunken pond bed bottom >= 0.175 so groundMesh NEVER pokes through!
    const bankTopY = 0.36;
    const waterY = 0.27;
    const bedBottomY = 0.175;

    const pondTex = makeGrassPadTexture("#d9e6cc", { repX: 2.5, repY: 2.5, seed: 840 });
    const pondTerrainMat = new THREE.MeshStandardMaterial({
      map: pondTex,
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.0
    });

    const pad = createTerrainPad(2.8, 2.7, {
      topY: bankTopY,
      skirtY: -0.14,
      bevel: 0.40,
      roundness: 0.36,
      segsX: 38,
      segsZ: 38,
      seed: 840,
      mat: pondTerrainMat
    });

    function basinNorm(x, z) {
      const dx = x + 0.06;
      const dz = z + 0.06;
      const ang = Math.atan2(dz, dx);
      const lobe = 1.0 + 0.12 * Math.sin(ang * 2 + 0.6) + 0.06 * Math.cos(ang * 3 - 0.5);
      return Math.hypot(dx / (1.68 * lobe), dz / (1.48 * lobe));
    }

    const pos = pad.geometry.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const colGrass = new THREE.Color(0x568236);
    const colShore = new THREE.Color(0x7c6848);
    const colBed = new THREE.Color(0x3a3524);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      let vy = pos.getY(i);
      const bR = basinNorm(vx, vz);

      if (bR < 1.0 && vy > 0.20) {
        const t = THREE.MathUtils.clamp((bR - 0.42) / 0.58, 0, 1);
        const smooth = t * t * (3 - 2 * t);
        vy = THREE.MathUtils.lerp(bedBottomY, bankTopY, smooth);
        pos.setY(i, vy);
      }

      if (vy >= 0.305) {
        tmpCol.copy(colGrass);
      } else if (vy >= 0.24) {
        const k = (vy - 0.24) / 0.065;
        tmpCol.copy(colShore).lerp(colGrass, k);
      } else {
        const k = THREE.MathUtils.clamp((vy - bedBottomY) / (0.24 - bedBottomY), 0, 1);
        tmpCol.copy(colBed).lerp(colShore, k);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    pad.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    pad.geometry.computeVertexNormals();
    group.add(pad);

    // Glossy translucent spring-fed pond water plane tucked cleanly into bank contour
    const waterShape = new THREE.Shape();
    const wSegs = 40;
    for (let i = 0; i <= wSegs; i++) {
      const ang = (i / wSegs) * Math.PI * 2;
      const lobe = 1.0 + 0.12 * Math.sin(ang * 2 + 0.6) + 0.06 * Math.cos(ang * 3 - 0.5);
      const rx = 1.48 * lobe;
      const rz = 1.30 * lobe;
      const wx = -0.06 + Math.cos(ang) * rx;
      const wz = -0.06 + Math.sin(ang) * rz;
      if (i === 0) waterShape.moveTo(wx, -wz);
      else waterShape.lineTo(wx, -wz);
    }
    const waterGeo = new THREE.ShapeGeometry(waterShape);
    waterGeo.rotateX(-Math.PI * 0.5);
    const pondWaterMat = new THREE.MeshStandardMaterial({
      map: makeWaterTexture("#2e6e7c", { repX: 1.5, repY: 1.5, seed: 841 }),
      roughness: 0.16,
      metalness: 0.14,
      transparent: true,
      opacity: 0.85
    });
    const waterMesh = new THREE.Mesh(waterGeo, pondWaterMat);
    waterMesh.position.y = waterY;
    group.add(waterMesh);

    // Smooth grey-mossy shoreline boulders along water's edge
    const rockMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#888a86", { seed: 842 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const mossRockMat = new THREE.MeshStandardMaterial({
      color: 0x567c35,
      roughness: 0.91,
      metalness: 0.0
    });
    const boulderAngles = [2.2, 2.5, 2.8, 3.2, 3.7, 4.1, 4.6, 5.1, 0.7, 1.1];
    boulderAngles.forEach((ang, idx) => {
      const lobe = 1.0 + 0.12 * Math.sin(ang * 2 + 0.6) + 0.06 * Math.cos(ang * 3 - 0.5);
      const dist = 0.84 + (idx % 3) * 0.06;
      const bx = -0.06 + Math.cos(ang) * 1.65 * lobe * dist;
      const bz = -0.06 + Math.sin(ang) * 1.45 * lobe * dist;
      const sz = 0.14 + (idx % 3) * 0.055;
      const bMesh = makeBoulder(sz * 1.2, sz * 0.78, sz, 860 + idx, rockMat);
      bMesh.position.set(bx, 0.29 + (idx % 2) * 0.04, bz);
      group.add(bMesh);
      if (idx % 2 === 0) {
        const mCap = makeBoulder(sz * 0.72, sz * 0.25, sz * 0.62, 880 + idx, mossRockMat);
        mCap.position.set(bx, bMesh.position.y + sz * 0.58, bz);
        group.add(mCap);
      }
    });

    // Clusters of brown cylindrical cattail reeds (Typha) + tall sword-leaf blades
    const reedStemMat = new THREE.MeshStandardMaterial({ color: 0x548336, roughness: 0.86 });
    const cattailHeadMat = new THREE.MeshStandardMaterial({ color: 0x54321c, roughness: 0.92 });
    const swordMat = new THREE.MeshStandardMaterial({ color: 0x64963f, roughness: 0.87, side: THREE.DoubleSide });

    const reedClusters = [
      { x: -1.32, z: -0.68, count: 6, phase: 0.1 },
      { x: -1.16, z: 0.86, count: 5, phase: 1.1 },
      { x: 0.68, z: -1.22, count: 5, phase: 2.2 }
    ];
    reedClusters.forEach((rc) => {
      const rGrp = new THREE.Group();
      rGrp.position.set(rc.x, 0.22, rc.z);
      for (let i = 0; i < rc.count; i++) {
        const ox = (r() - 0.5) * 0.28;
        const oz = (r() - 0.5) * 0.26;
        const h = 0.55 + r() * 0.25;
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, h, 6), reedStemMat);
        stalk.position.set(ox, h * 0.5, oz);
        stalk.rotation.set((r() - 0.5) * 0.14, 0, (r() - 0.5) * 0.14);
        rGrp.add(stalk);
        if (i < rc.count - 1) {
          const head = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 8), cattailHeadMat);
          head.position.set(ox + Math.sin(-stalk.rotation.z) * h * 0.34, h * 0.84, oz + Math.sin(stalk.rotation.x) * h * 0.34);
          head.rotation.copy(stalk.rotation);
          rGrp.add(head);
        }
        // Sword-leaf blades
        for (let lb = 0; lb < 2; lb++) {
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.42 + r() * 0.16, 3), swordMat);
          blade.position.set(ox + (r() - 0.5) * 0.06, 0.20, oz + (r() - 0.5) * 0.06);
          blade.rotation.set((r() - 0.5) * 0.36, r() * Math.PI, (r() - 0.5) * 0.36);
          rGrp.add(blade);
        }
      }
      addWind(windClusters, rGrp, rc.phase, 0.028);
      group.add(rGrp);
    });

    // Floating notched green lily pads + pink/white water-lily blossoms
    const padMat = new THREE.MeshStandardMaterial({ color: 0x457d32, roughness: 0.78, metalness: 0.0 });
    const lilyShape = new THREE.Shape();
    const padRad = 0.13;
    lilyShape.moveTo(0, 0);
    lilyShape.absarc(0, 0, padRad, 0.32, Math.PI * 2 - 0.32, false);
    lilyShape.lineTo(0, 0);
    const lilyPadGeo = new THREE.ExtrudeGeometry(lilyShape, { depth: 0.008, bevelEnabled: false });
    lilyPadGeo.rotateX(-Math.PI * 0.5);

    const lilyPositions = [
      { x: -0.58, z: -0.44, sc: 1.05, rot: 0.4, flower: 0xf4a8c4 },
      { x: -0.34, z: -0.62, sc: 0.85, rot: 2.1, flower: 0 },
      { x: -0.72, z: -0.22, sc: 0.90, rot: 4.0, flower: 0 },
      { x: -0.45, z: 0.55, sc: 1.0, rot: 1.2, flower: 0xf8f4ec },
      { x: -0.68, z: 0.38, sc: 0.78, rot: 3.5, flower: 0 },
      { x: 0.28, z: -0.78, sc: 0.96, rot: 5.0, flower: 0xf4a8c4 }
    ];
    lilyPositions.forEach((lp, idx) => {
      const lGrp = new THREE.Group();
      lGrp.position.set(lp.x, waterY + 0.004, lp.z);
      lGrp.rotation.y = lp.rot;
      const pMesh = new THREE.Mesh(lilyPadGeo, padMat);
      pMesh.scale.setScalar(lp.sc);
      lGrp.add(pMesh);
      if (lp.flower) {
        const petalMat = new THREE.MeshStandardMaterial({ color: lp.flower, roughness: 0.76 });
        const centerMat = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.82 });
        for (let p = 0; p < 7; p++) {
          const pa = (p / 7) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.052, 4), petalMat);
          petal.position.set(Math.cos(pa) * 0.022, 0.022, Math.sin(pa) * 0.022);
          petal.rotation.set(Math.sin(pa) * 0.72, 0, -Math.cos(pa) * 0.72);
          lGrp.add(petal);
        }
        const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), centerMat);
        stamen.position.y = 0.024;
        lGrp.add(stamen);
      }
      idleParts.push({
        mesh: lGrp,
        axis: "y",
        base: lp.rot,
        freq: 0.45,
        amp: 0.06,
        phase: idx * 0.9
      });
      group.add(lGrp);
    });

    // Weathered timber plank pier/dock jutting out from right bank over water
    const dock = new THREE.Group();
    dock.position.set(1.36, 0, 0.30);
    dock.rotation.y = 0.16;
    const dockPlankMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#7c5d3f", { boards: 6, seed: 843 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const pilingMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#5c442e", { boards: 4, seed: 844 }),
      roughness: 0.92,
      metalness: 0.0
    });
    // 4 pilings seated solidly into pond bed
    for (const px of [-0.62, 0.36]) {
      for (const pz of [-0.30, 0.30]) {
        const topH = px < 0 ? 0.54 : 0.42;
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.050, topH - 0.14, 8), pilingMat);
        piling.position.set(px, 0.14 + (topH - 0.14) * 0.5, pz);
        dock.add(piling);
      }
    }
    // Side stringers & deck planks at y = 0.40
    for (const pz of [-0.26, 0.26]) {
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.045, 0.05), pilingMat);
      stringer.position.set(-0.12, 0.37, pz);
      dock.add(stringer);
    }
    for (let i = 0; i < 9; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.032, 0.68), dockPlankMat);
      plank.position.set(-0.68 + i * 0.135, 0.405, 0);
      dock.add(plank);
    }
    // Coiled rope & galvanized water bucket on pier
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc29e61, roughness: 0.90 });
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.068 - rIdx * 0.008, 0.013, 6, 16), ropeMat);
      coil.rotation.x = Math.PI * 0.5;
      coil.position.set(-0.48, 0.43 + rIdx * 0.018, 0.18);
      dock.add(coil);
    }
    const bucketMat = new THREE.MeshStandardMaterial({
      map: makeMetalTexture("#9fa8b0", { ribs: 10, seed: 845 }),
      roughness: 0.44,
      metalness: 0.48
    });
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.064, 0.15, 12), bucketMat);
    bucket.position.set(0.12, 0.495, -0.16);
    dock.add(bucket);
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.006, 6, 14, Math.PI), bucketMat);
    bail.position.set(0.12, 0.57, -0.16);
    dock.add(bail);
    group.add(dock);

    // Rustic wooden rowboat tethered gently alongside the pier
    const boat = new THREE.Group();
    boat.position.set(0.32, waterY - 0.01, 0.68);
    boat.rotation.y = -0.32;
    const boatMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#8e5b38", { boards: 6, seed: 846 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-0.42, 0);
    hullShape.quadraticCurveTo(-0.18, 0.19, 0.36, 0.14);
    hullShape.lineTo(0.36, -0.14);
    hullShape.quadraticCurveTo(-0.18, -0.19, -0.42, 0);
    const hullFloor = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape, { depth: 0.03, bevelEnabled: false }), boatMat);
    hullFloor.rotation.x = -Math.PI * 0.5;
    hullFloor.position.y = -0.02;
    boat.add(hullFloor);
    // Boat gunwale rim
    const gunPts = hullShape.getPoints(18).map((p) => new THREE.Vector3(p.x, 0.11, -p.y));
    const gunCurve = new THREE.CatmullRomCurve3(gunPts, true);
    boat.add(new THREE.Mesh(new THREE.TubeGeometry(gunCurve, 28, 0.024, 6, true), boatMat));
    // Hollow wooden hull side walls using outer shape minus inner hole
    const wallShape = hullShape.clone();
    const innerHole = new THREE.Path();
    innerHole.moveTo(-0.34, 0);
    innerHole.quadraticCurveTo(-0.15, 0.15, 0.31, 0.105);
    innerHole.lineTo(0.31, -0.105);
    innerHole.quadraticCurveTo(-0.15, -0.15, -0.34, 0);
    wallShape.holes.push(innerHole);
    const sideWallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.12, bevelEnabled: false });
    sideWallGeo.rotateX(-Math.PI * 0.5);
    const sideShell = new THREE.Mesh(sideWallGeo, boatMat);
    sideShell.position.y = -0.01;
    boat.add(sideShell);
    // Thwart bench & wooden oar resting across boat
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.28), dockPlankMat);
    bench.position.set(0.02, 0.095, 0);
    boat.add(bench);
    const oarShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.62, 6), dockPlankMat);
    oarShaft.rotation.z = Math.PI * 0.5;
    oarShaft.rotation.y = 0.18;
    oarShaft.position.set(-0.04, 0.125, 0.04);
    boat.add(oarShaft);
    const oarBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.010, 0.055), dockPlankMat);
    oarBlade.rotation.y = 0.18;
    oarBlade.position.set(0.24, 0.125, -0.01);
    boat.add(oarBlade);

    idleParts.push({
      mesh: boat,
      axis: "x",
      base: boat.rotation.x,
      freq: 1.15,
      amp: 0.032,
      phase: 0.4
    });
    group.add(boat);

    enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  Object.assign(window.PLACE_SPECIES, {
    wheatfield: {
      name: "Wheat Field",
      latin: "Golden Cereal Crop Plot",
      color: "#d8a836",
      camera: { theta: 0.42, phi: 1.18, radius: 6.2, target: [0, 0.85, 0] },
      build: buildWheatField
    },
    pasture: {
      name: "Pasture",
      latin: "Fenced Meadow Paddock",
      color: "#5c8c38",
      camera: { theta: 0.44, phi: 1.20, radius: 6.8, target: [0, 0.80, 0] },
      build: buildPasture
    },
    rice_paddy: {
      name: "Rice Terrace",
      latin: "Flooded Stepped Paddy Field",
      color: "#4c8a72",
      camera: { theta: 0.42, phi: 1.16, radius: 6.4, target: [0, 0.72, 0] },
      build: buildRicePaddy
    },
    vineyard: {
      name: "Vineyard",
      latin: "Trellised Grapevine Slope",
      color: "#683c7a",
      camera: { theta: 0.45, phi: 1.20, radius: 6.4, target: [0, 0.82, 0] },
      build: buildVineyard
    },
    pond: {
      name: "Farm Pond",
      latin: "Spring-Fed Irrigation Pond",
      color: "#2e6e7c",
      camera: { theta: 0.42, phi: 1.18, radius: 6.2, target: [0, 0.72, 0] },
      build: buildPond
    }
  });
})();

(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const GROUND_Y = H.GROUND_Y;
  window.DECOR_SPECIES = window.DECOR_SPECIES || {};

  function makeBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    return m;
  }

  // =========================================================================
  // 9. BUTTERFLY GARDEN (Coneflower Pollinator Patch & Fluttering Butterflies)
  // =========================================================================
  function buildButterflyGarden() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const r = H.mulberry32(1201);

    const pad = H.createTerrainPad(1.35, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.68
    });
    group.add(pad);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.90 });
    const mulchMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#523a24", { seed: 1202 }), roughness: 0.95 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x457428, roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6c26, roughness: 0.88 });
    const purpleMat = new THREE.MeshStandardMaterial({ color: 0xc254b8, roughness: 0.78 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xef7e1c, roughness: 0.78 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x622f10, roughness: 0.90 });

    group.add(makeCyl(0.84, 0.90, 0.10, 18, mulchMat, 0, GROUND_Y + 0.05, 0));
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
      st.scale.set(1.2, 0.65, 1.0);
      st.position.set(Math.cos(ang) * 0.88, GROUND_Y + 0.05, Math.sin(ang) * 0.88);
      group.add(st);
    }

    // Lush coneflowers (purple) + milkweed clusters (orange)
    for (let i = 0; i < 18; i++) {
      const ang = r() * Math.PI * 2;
      const rad = 0.14 + Math.sqrt(r()) * 0.58;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      const h = 0.42 + r() * 0.42;

      const sway = new THREE.Group();
      sway.position.set(fx, GROUND_Y + 0.08, fz);
      group.add(sway);
      windClusters.push({ group: sway, baseQuat: sway.quaternion.clone(), amp: 0.045, phase: i * 0.55 });

      sway.add(makeCyl(0.010, 0.014, h, 6, stemMat, 0, h * 0.5, 0));
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), leafMat);
      lf.scale.set(1.3, 0.35, 0.9);
      lf.position.set(0, 0.14, 0);
      sway.add(lf);

      const head = new THREE.Group();
      head.position.set(0, h, 0);
      head.rotation.x = (r() - 0.5) * 0.3;
      const cDom = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), coneMat);
      head.add(cDom);
      const petMat = i % 3 === 0 ? orangeMat : purpleMat;
      for (let p = 0; p < 10; p++) {
        const pa = (p / 10) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), petMat);
        pet.scale.set(0.55, 0.28, 1.65);
        pet.position.set(Math.sin(pa) * 0.068, -0.012, Math.cos(pa) * 0.068);
        pet.rotation.set(0.28, pa, 0);
        head.add(pet);
      }
      sway.add(head);
    }

    // 4 Colorful Animated Butterflies orbiting gently above blooms
    const bColors = [0xf4841c, 0x3b96e0, 0xf2d032, 0xd84c96];
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.80 });
    for (let i = 0; i < 4; i++) {
      const orbitG = new THREE.Group();
      orbitG.position.set(0, GROUND_Y + 0.85 + i * 0.11, 0);
      const bfly = new THREE.Group();
      bfly.position.set(Math.cos(i * 1.6) * (0.28 + i * 0.08), 0, Math.sin(i * 1.6) * (0.28 + i * 0.08));
      bfly.rotation.y = i * 1.6;
      const wMat = new THREE.MeshStandardMaterial({ color: bColors[i], roughness: 0.55, side: THREE.DoubleSide });
      bfly.add(makeCyl(0.008, 0.008, 0.075, 6, bodyMat).rotateX(Math.PI * 0.5));
      for (const sx of [-1, 1]) {
        const wingPiv = new THREE.Group();
        const wingGeo = new THREE.CircleGeometry(0.062, 10);
        wingGeo.scale(1.15, 0.85, 1);
        const w = new THREE.Mesh(wingGeo, wMat);
        w.rotation.x = Math.PI * 0.5;
        w.position.set(sx * 0.056, 0, 0);
        wingPiv.add(w);
        bfly.add(wingPiv);
        idleParts.push({ mesh: wingPiv, axis: "z", base: sx * 0.22, freq: 11.0, amp: 0.42, phase: i * 1.1 });
      }
      orbitG.add(bfly);
      group.add(orbitG);
      idleParts.push({ mesh: orbitG, axis: "y", base: i * 1.5, spin: (i % 2 === 0 ? 0.65 : -0.55) });
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 10. HANGING STRING LANTERNS (Timber Posts & Warm Festoon Lights)
  // =========================================================================
  function buildFairyLanterns() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.65, 1.15, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.58
    });
    group.add(pad);

    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#724e2f", { seed: 1203 }), roughness: 0.88 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.65 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff0b2, emissive: 0xffaa38, emissiveIntensity: 0.95, roughness: 0.22 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29238, roughness: 0.36, metalness: 0.70 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0x528230, roughness: 0.88 });
    const bloomMat = new THREE.MeshStandardMaterial({ color: 0xe64862, roughness: 0.78 });

    // Twin tall rustic cedar posts with base flower planters
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.12, 1.92, 0.12, cedarMat, sx * 1.06, GROUND_Y + 0.96, 0));
      group.add(makeBox(0.16, 0.06, 0.16, brassMat, sx * 1.06, GROUND_Y + 1.94, 0));
      // Small flower mound at each post base
      const fBase = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), flowerMat);
      fBase.scale.set(1.2, 0.55, 1.2);
      fBase.position.set(sx * 1.06, GROUND_Y + 0.04, 0.14);
      group.add(fBase);
      for (let b = 0; b < 3; b++) {
        group.add(new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), bloomMat).translateX(sx * 1.06 + (b - 1) * 0.08).translateY(GROUND_Y + 0.12).translateZ(0.16));
      }
    }

    // Dual festoon swag cables & hanging glowing amber glass lanterns
    const rows = [
      { yBase: 1.82, sag: 0.34, z: 0.04, count: 5 },
      { yBase: 1.48, sag: 0.28, z: -0.04, count: 4 }
    ];
    rows.forEach((row, rIdx) => {
      const wirePts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const x = THREE.MathUtils.lerp(-1.04, 1.04, t);
        const sagY = Math.sin(t * Math.PI) * row.sag;
        wirePts.push(new THREE.Vector3(x, GROUND_Y + row.yBase - sagY, row.z));
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 20, 0.011, 6, false), wireMat));

      for (let k = 1; k <= row.count; k++) {
        const t = k / (row.count + 1);
        const x = THREE.MathUtils.lerp(-1.04, 1.04, t);
        const y = GROUND_Y + row.yBase - Math.sin(t * Math.PI) * row.sag;
        const lanPiv = new THREE.Group();
        lanPiv.position.set(x, y, row.z);
        lanPiv.add(makeCyl(0.008, 0.008, 0.10, 6, wireMat, 0, -0.05, 0));
        lanPiv.add(makeCyl(0.042, 0.048, 0.03, 10, brassMat, 0, -0.10, 0));
        lanPiv.add(makeCyl(0.048, 0.044, 0.12, 12, glowMat, 0, -0.17, 0));
        group.add(lanPiv);
        idleParts.push({ mesh: lanPiv, axis: "z", base: 0, freq: 1.7 + rIdx * 0.3, amp: 0.075, phase: k * 0.9 });
      }
    });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 11. MOSSY ROCKERY & FERNS (Boulders, Ornamental Grass & Hostas)
  // =========================================================================
  function buildRockGarden() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(1204);

    const pad = H.createTerrainPad(1.45, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.24,
      roundness: 0.70,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#5c4a38", { seed: 1205 }), roughness: 0.94 })
    });
    group.add(pad);

    const rockMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#88867e", { seed: 1206, rows: 4, cols: 4 }), roughness: 0.90 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x527d32, roughness: 0.92 });
    const fernMat = new THREE.MeshStandardMaterial({ color: 0x3b7628, roughness: 0.84, side: THREE.DoubleSide });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x6ea03c, roughness: 0.86, side: THREE.DoubleSide });
    const sageMat = new THREE.MeshStandardMaterial({ color: 0x8652ba, roughness: 0.82 });

    // Layered sculptural garden granite boulders + moss cushions
    const rocks = [
      { x: -0.15, z: -0.22, r: 0.42, sx: 1.3, sy: 0.9, sz: 1.0 },
      { x: 0.36, z: -0.08, r: 0.30, sx: 1.2, sy: 0.78, sz: 1.1 },
      { x: -0.45, z: 0.22, r: 0.24, sx: 1.2, sy: 0.65, sz: 1.0 },
      { x: 0.08, z: 0.34, r: 0.22, sx: 1.4, sy: 0.60, sz: 0.95 }
    ];
    rocks.forEach((rk, i) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rk.r, 1), rockMat);
      m.scale.set(rk.sx, rk.sy, rk.sz);
      m.position.set(rk.x, GROUND_Y + rk.r * rk.sy * 0.55, rk.z);
      m.rotation.set(r() * 0.4, r() * Math.PI, r() * 0.3);
      group.add(m);
      const moss = new THREE.Mesh(new THREE.SphereGeometry(rk.r * 0.65, 8, 6), mossMat);
      moss.scale.set(rk.sx * 0.95, 0.28, rk.sz * 0.95);
      moss.position.set(rk.x, GROUND_Y + rk.r * rk.sy * 1.15, rk.z);
      group.add(moss);
    });

    // Arching emerald sword fern rosettes
    const fernSpots = [[-0.68, -0.10], [0.64, 0.28], [-0.18, 0.62], [0.48, -0.48]];
    fernSpots.forEach(([fx, fz], idx) => {
      const fg = new THREE.Group();
      fg.position.set(fx, GROUND_Y + 0.05, fz);
      group.add(fg);
      windClusters.push({ group: fg, baseQuat: fg.quaternion.clone(), amp: 0.04, phase: idx * 0.7 });
      const pinnaGeo = window.HP ? window.HP.createSculptedPetalGeo(0.068, 0.024, 0.005, 0.008, 4, 2) : new THREE.PlaneGeometry(0.024, 0.068);
      const pinnaMat = new THREE.MeshStandardMaterial({ color: 0x3b7d2b, roughness: 0.64, side: THREE.DoubleSide });
      const pDum = new THREE.Object3D();
      const frondCnt = 11, pairs = 9;
      const pInst = new THREE.InstancedMesh(pinnaGeo, pinnaMat, frondCnt * pairs * 2);
      let pi = 0;
      for (let k = 0; k < frondCnt; k++) {
        const ang = (k / frondCnt) * Math.PI * 2 + (idx % 2) * 0.25;
        const fLen = 0.38 + (k % 2) * 0.08;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(Math.sin(ang) * fLen * 0.38, 0.22, Math.cos(ang) * fLen * 0.38),
          new THREE.Vector3(Math.sin(ang) * fLen * 0.78, 0.24, Math.cos(ang) * fLen * 0.78),
          new THREE.Vector3(Math.sin(ang) * fLen, 0.11, Math.cos(ang) * fLen)
        ]);
        fg.add(new THREE.Mesh(window.HP ? window.HP.raw(() => new THREE.TubeGeometry(curve, 10, 0.0045, 5, false)) : new THREE.TubeGeometry(curve, 8, 0.0045, 4, false), fernMat));
        for (let p = 0; p < pairs; p++) {
          const t = 0.16 + (p / (pairs - 1)) * 0.80;
          const pt = curve.getPoint(t);
          const sc = Math.sin(t * Math.PI * 0.94) * 1.15 + 0.18;
          for (const side of [-1, 1]) {
            pDum.position.copy(pt);
            pDum.rotation.order = "YXZ";
            pDum.rotation.y = ang + side * 1.18;
            pDum.rotation.x = Math.PI * 0.44 + t * 0.35;
            pDum.scale.setScalar(sc);
            pDum.updateMatrix();
            pInst.setMatrixAt(pi++, pDum.matrix);
          }
        }
      }
      pInst.instanceMatrix.needsUpdate = true;
      pInst.castShadow = true;
      fg.add(pInst);
    });

    // Concentric raked Zen garden gravel contour ripples
    const gravelMat = new THREE.MeshStandardMaterial({ color: 0x9b8f7c, roughness: 0.96 });
    for (let ri = 0; ri < 5; ri++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46 + ri * 0.19, 0.017, 7, 56), gravelMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.scale.set(1.08, 0.94, 0.36);
      ring.position.y = GROUND_Y + 0.004;
      group.add(ring);
    }

    // Gracefully arching tapered fountain grass blades
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2 + r() * 0.15;
      const reach = 0.24 + r() * 0.18;
      const bh = 0.36 + r() * 0.18;
      const gc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.30 + Math.sin(ang) * 0.04, GROUND_Y, 0.04 + Math.cos(ang) * 0.04),
        new THREE.Vector3(-0.30 + Math.sin(ang) * (0.04 + reach * 0.45), GROUND_Y + bh, 0.04 + Math.cos(ang) * (0.04 + reach * 0.45)),
        new THREE.Vector3(-0.30 + Math.sin(ang) * (0.04 + reach), GROUND_Y + bh * 0.42, 0.04 + Math.cos(ang) * (0.04 + reach))
      ]);
      group.add(new THREE.Mesh(window.HP ? window.HP.raw(() => new THREE.TubeGeometry(gc, 9, 0.0055, 4, false)) : new THREE.TubeGeometry(gc, 7, 0.0055, 4, false), grassMat));
    }
    for (let s = 0; s < 5; s++) {
      const sx = 0.24 + (s - 2) * 0.09;
      const sz = 0.28 + (s % 2) * 0.10;
      group.add(makeCyl(0.008, 0.010, 0.34, 6, fernMat, sx, GROUND_Y + 0.17, sz));
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 6), sageMat);
      sp.scale.set(0.75, 2.2, 0.75);
      sp.position.set(sx, GROUND_Y + 0.36, sz);
      group.add(sp);
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. WOODEN GARDEN BRIDGE (Arched Creek Bridge over Pebble Brook)
  // =========================================================================
  function buildWishingBridge() {
    const group = new THREE.Group();

    // Bank elevated cleanly above central y=0.16 mound so brook bed (y=0.175) & water (y=0.225) never clip
    const bankY = GROUND_Y + 0.18;
    const w = 3.2;
    const d = 2.8;
    const geo = new THREE.PlaneGeometry(w, d, 30, 26);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Creek channel runs along Z at x ~ 0 (width ~0.68)
      const streamT = Math.max(0, 1 - Math.abs(x) / 0.62);
      const streamDep = streamT * streamT * 0.165;
      const nx = Math.abs(x) / 1.32;
      const nz = Math.abs(z) / 1.12;
      const edge = Math.max(nx, nz);
      let y = bankY - streamDep;
      if (edge > 1.0) {
        const drop = Math.min(1, (edge - 1.0) / 0.22);
        y = THREE.MathUtils.lerp(y, -0.11, drop * drop * (3 - 2 * drop));
      }
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#527b35", { seed: 1207 }), roughness: 0.94 });
    group.add(new THREE.Mesh(geo, terrainMat));

    const waterMat = new THREE.MeshStandardMaterial({ map: H.makeWaterTexture("#327e90", { seed: 1208 }), roughness: 0.15, metalness: 0.14, transparent: true, opacity: 0.86 });
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f6038", { horizontal: true, seed: 1209 }), roughness: 0.88 });
    const railMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#754d2b", { seed: 1210 }), roughness: 0.88 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8e8b82, roughness: 0.90 });

    // Calm pebble brooklet kept neatly inside the sculpted bank channel
    const stream = makeBox(0.92, 0.03, 2.16, waterMat, 0, bankY - 0.10, 0);
    group.add(stream);

    // Smooth river rocks lining creek banks
    for (let z = -0.95; z <= 0.95; z += 0.34) {
      for (const sx of [-1, 1]) {
        if (Math.abs(z) < 0.45) continue; // keep bridge approaches clear
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
        rk.scale.set(1.2, 0.65, 1.0);
        rk.position.set(sx * 0.54, bankY - 0.04, z);
        group.add(rk);
      }
    }

    // Arched cedar footbridge spanning X (-0.98 to +0.98) over the brook
    const span = 1.96;
    const archRise = 0.32;
    const plankCount = 13;
    for (let i = 0; i < plankCount; i++) {
      const t = i / (plankCount - 1);
      const px = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, t);
      const py = bankY + 0.02 + Math.sin(t * Math.PI) * archRise;
      const slope = Math.atan2(Math.cos(t * Math.PI) * Math.PI * archRise, span);
      const plank = makeBox(0.125, 0.04, 0.84, cedarMat, px, py, 0);
      plank.rotation.z = slope;
      group.add(plank);
    }

    // Curved arched stringers + handrail posts + top wooden rails on both sides
    for (const sz of [-0.40, 0.40]) {
      const stringPts = [];
      const railPts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const px = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, t);
        const py = bankY + Math.sin(t * Math.PI) * archRise;
        stringPts.push(new THREE.Vector3(px, py - 0.01, sz));
        railPts.push(new THREE.Vector3(px, py + 0.46, sz));
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stringPts), 14, 0.036, 6, false), railMat));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 14, 0.030, 8, false), railMat));

      for (let p = 0; p < 5; p++) {
        const t = p / 4;
        const px = THREE.MathUtils.lerp(-span * 0.48, span * 0.48, t);
        const py = bankY + Math.sin(t * Math.PI) * archRise;
        group.add(makeBox(0.055, 0.52, 0.055, railMat, px, py + 0.24, sz));
      }
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. MULTI-TIER BIRDHOUSE (Painted White Cottage Dovecote on Post)
  // =========================================================================
  function buildBirdhousePost() {
    const group = new THREE.Group();

    const pad = H.createTerrainPad(1.15, 1.15, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.20,
      roundness: 0.68
    });
    group.add(pad);

    const whiteMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#f4f0e8", { seed: 1211 }), roughness: 0.80 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b7e5c, roughness: 0.78 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xb8663a, roughness: 0.38, metalness: 0.58 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1c1a, roughness: 0.90 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x3b6e24, roughness: 0.86 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0x6880ec, roughness: 0.74 });

    // Tall turned post + ornamental scroll braces
    group.add(makeCyl(0.058, 0.072, 1.56, 12, whiteMat, 0, GROUND_Y + 0.78, 0));
    group.add(makeBox(0.56, 0.06, 0.56, whiteMat, 0, GROUND_Y + 1.54, 0));

    // Painted country cottage dovecote body + pitched green/copper roofs
    const houseY = GROUND_Y + 1.57;
    group.add(makeBox(0.46, 0.44, 0.46, whiteMat, 0, houseY + 0.22, 0));
    const roof = H.createGableRoof(0.48, 0.48, 0.26, 0.06, trimMat, copperMat);
    roof.position.y = houseY + 0.44;
    group.add(roof);

    // Upper hexagonal miniature turret / cupola on main roof
    group.add(makeCyl(0.11, 0.11, 0.16, 6, whiteMat, 0, houseY + 0.72, 0));
    group.add(makeCyl(0.01, 0.14, 0.14, 6, copperMat, 0, houseY + 0.87, 0));

    // 4 tiny dark nesting holes & wooden dowel perches on all faces
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const hole = makeCyl(0.042, 0.042, 0.02, 12, darkMat, Math.sin(ang) * 0.23, houseY + 0.26, Math.cos(ang) * 0.23);
      hole.rotation.x = Math.PI * 0.5;
      hole.rotation.z = -ang;
      group.add(hole);
      const perch = makeCyl(0.010, 0.010, 0.09, 6, copperMat, Math.sin(ang) * 0.27, houseY + 0.16, Math.cos(ang) * 0.27);
      perch.rotation.x = Math.PI * 0.5;
      perch.rotation.z = -ang;
      group.add(perch);
    }

    // Spiraling morning-glory vine with blue blossoms up the post
    const vinePts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const a = t * 8.0;
      vinePts.push(new THREE.Vector3(Math.cos(a) * 0.085, GROUND_Y + 0.06 + t * 1.44, Math.sin(a) * 0.085));
    }
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vinePts), 20, 0.014, 6, false), vineMat));
    const leafG = window.HP ? window.HP.createSculptedPetalGeo(0.075, 0.062, 0.012, 0.014, 5, 3) : new THREE.PlaneGeometry(0.06, 0.07);
    const leafM = new THREE.MeshStandardMaterial({ color: 0x3f7a28, roughness: 0.70, side: THREE.DoubleSide });
    const trumpG = new THREE.LatheGeometry([
      new THREE.Vector2(0.004, 0.0),
      new THREE.Vector2(0.012, 0.022),
      new THREE.Vector2(0.032, 0.046),
      new THREE.Vector2(0.048, 0.056)
    ], 14);
    const trumpM = new THREE.MeshStandardMaterial({ color: 0x627cf0, roughness: 0.62, side: THREE.DoubleSide });
    for (let k = 1; k < 14; k++) {
      const pt = vinePts[k];
      const outA = Math.atan2(pt.x, pt.z);
      const lf = new THREE.Mesh(leafG, leafM);
      lf.position.set(pt.x * 1.08, pt.y, pt.z * 1.08);
      lf.rotation.order = "YXZ";
      lf.rotation.y = outA + (k % 2 === 0 ? 0.55 : -0.55);
      lf.rotation.x = 0.95;
      group.add(lf);
      if (k % 2 === 0) {
        const tr = new THREE.Mesh(trumpG, trumpM);
        tr.position.set(pt.x * 1.15, pt.y + 0.01, pt.z * 1.15);
        tr.rotation.order = "YXZ";
        tr.rotation.y = outA;
        tr.rotation.x = 1.05;
        group.add(tr);
      }
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. CLIPPED HEDGE & TOPIARY URNS (Stone Planters & Spiral Shrubs)
  // =========================================================================
  function buildHedgeTopiary() {
    const group = new THREE.Group();

    const pad = H.createTerrainPad(1.55, 1.15, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.58,
      mat: new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#9c978d", { seed: 1212, rows: 5, cols: 6 }), roughness: 0.90 })
    });
    group.add(pad);

    const boxwood = new THREE.MeshStandardMaterial({ color: 0x356b24, roughness: 0.88 });
    const lightLeaf = new THREE.MeshStandardMaterial({ color: 0x4b8a32, roughness: 0.86 });
    const urnMat = new THREE.MeshStandardMaterial({ color: 0xd4cec0, roughness: 0.84 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.90 });
    const bloomMat = new THREE.MeshStandardMaterial({ color: 0xe65288, roughness: 0.78 });

    // Low neatly manicured central boxwood parterre hedge
    group.add(makeBox(1.18, 0.44, 0.46, boxwood, 0, GROUND_Y + 0.22, 0));
    group.add(makeBox(1.10, 0.04, 0.38, lightLeaf, 0, GROUND_Y + 0.45, 0));

    // Twin classical fluted stone urn planters flanking hedge with sculpted tiered ball-and-spiral topiaries
    for (const sx of [-1, 1]) {
      const ux = sx * 0.88;
      const urnPts = [
        new THREE.Vector2(0.01, 0.0),
        new THREE.Vector2(0.20, 0.0),
        new THREE.Vector2(0.12, 0.08),
        new THREE.Vector2(0.10, 0.16),
        new THREE.Vector2(0.24, 0.28),
        new THREE.Vector2(0.28, 0.44),
        new THREE.Vector2(0.31, 0.48),
        new THREE.Vector2(0.25, 0.49),
        new THREE.Vector2(0.01, 0.46)
      ];
      const urn = new THREE.Mesh(new THREE.LatheGeometry(urnPts, 20), urnMat);
      urn.position.set(ux, GROUND_Y, 0);
      group.add(urn);

      // Woody trunk & stacked trimmed boxwood topiary globes
      group.add(makeCyl(0.028, 0.036, 0.92, 8, stemMat, ux, GROUND_Y + 0.82, 0));
      const tBase = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), boxwood);
      tBase.position.set(ux, GROUND_Y + 0.72, 0);
      const tMid = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), lightLeaf);
      tMid.position.set(ux, GROUND_Y + 1.06, 0);
      const tTop = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 12), boxwood);
      tTop.position.set(ux, GROUND_Y + 1.32, 0);
      group.add(tBase, tMid, tTop);

      // Fluted classical vertical relief ribs around urn belly
      for (let fl = 0; fl < 14; fl++) {
        const fa = (fl / 14) * Math.PI * 2;
        const rib = makeCyl(0.016, 0.012, 0.20, 6, urnMat, ux + Math.cos(fa) * 0.258, GROUND_Y + 0.36, Math.sin(fa) * 0.258);
        rib.rotation.z = -Math.cos(fa) * 0.16;
        rib.rotation.x = Math.sin(fa) * 0.16;
        group.add(rib);
      }
      // Small trailing pink sculpted rosette blooms around urn lip
      const bpGeo = window.HP ? window.HP.createSculptedPetalGeo(0.036, 0.026, 0.006, 0.006, 4, 2) : new THREE.SphereGeometry(0.02, 5, 5);
      const bpMat = new THREE.MeshStandardMaterial({ color: 0xe8558c, roughness: 0.68, side: THREE.DoubleSide });
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * Math.PI * 2;
        const bx = ux + Math.cos(a) * 0.245;
        const bz = Math.sin(a) * 0.245;
        for (let k = 0; k < 5; k++) {
          const pet = new THREE.Mesh(bpGeo, bpMat);
          pet.position.set(bx, GROUND_Y + 0.495, bz);
          pet.rotation.order = "YXZ";
          pet.rotation.y = (k / 5) * Math.PI * 2 + a;
          pet.rotation.x = 0.95;
          group.add(pet);
        }
      }
    }

    // Lush instanced 3D cupped boxwood leaves clothing parterre hedge & twin sculpted topiaries
    const tr = H.mulberry32(1214);
    const bxGeo = window.HP ? window.HP.createSculptedPetalGeo(0.056, 0.038, 0.010, 0.008, 4, 2) : new THREE.PlaneGeometry(0.038, 0.056);
    const bxMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, side: THREE.DoubleSide });
    const leafSpots = [];
    // Parterre rectangular hedge exterior faces (480 leaves)
    for (let i = 0; i < 1100; i++) {
      const face = i % 5;
      let lx, ly, lz, nx = 0, ny = 0, nz = 0;
      if (face === 0) { lx = (tr() - 0.5) * 1.18; ly = GROUND_Y + 0.445; lz = (tr() - 0.5) * 0.46; ny = 1; }
      else if (face === 1 || face === 2) { lx = (tr() - 0.5) * 1.18; ly = GROUND_Y + 0.04 + tr() * 0.40; nz = face === 1 ? 1 : -1; lz = nz * 0.232; }
      else { nx = face === 3 ? 1 : -1; lx = nx * 0.592; ly = GROUND_Y + 0.04 + tr() * 0.40; lz = (tr() - 0.5) * 0.46; }
      leafSpots.push([lx, ly, lz, nx, ny, nz, 0.98 + tr() * 0.52]);
    }
    // Twin topiary globes & cone finials (380 leaves each)
    for (const sx of [-1, 1]) {
      const ux = sx * 0.88;
      for (const [cy, rad, cnt] of [[0.72, 0.238, 175], [1.06, 0.178, 125]]) {
        for (let i = 0; i < cnt; i++) {
          const z = 1 - 2 * ((i + 0.5) / cnt);
          const rr = Math.sqrt(Math.max(0, 1 - z * z));
          const th = i * 2.39996 + sx;
          const nx = rr * Math.cos(th), ny = z, nz = rr * Math.sin(th);
          leafSpots.push([ux + nx * rad, GROUND_Y + cy + ny * rad, nz * rad, nx, ny, nz, 0.72 + tr() * 0.42]);
        }
      }
      for (let i = 0; i < 80; i++) {
        const h = (i + 0.5) / 80;
        const rad = 0.128 * (1 - h);
        const th = i * 2.39996 - sx;
        const nx = Math.cos(th), nz = Math.sin(th);
        leafSpots.push([ux + nx * rad, GROUND_Y + 1.20 + h * 0.24, nz * rad, nx, 0.45, nz, 0.62 + (1 - h) * 0.35]);
      }
    }
    const bxInst = new THREE.InstancedMesh(bxGeo, bxMat, leafSpots.length);
    bxInst.castShadow = true;
    bxInst.receiveShadow = true;
    const bd = new THREE.Object3D();
    const bc = new THREE.Color();
    const upY = new THREE.Vector3(0, 1, 0);
    const nv = new THREE.Vector3();
    leafSpots.forEach((lp, idx) => {
      bd.position.set(lp[0], lp[1], lp[2]);
      nv.set(lp[3], lp[4], lp[5]).normalize();
      bd.quaternion.setFromUnitVectors(upY, nv);
      bd.rotateY(tr() * Math.PI * 2);
      bd.rotateX(0.88 + tr() * 0.46);
      bd.scale.setScalar(lp[6]);
      bd.updateMatrix();
      bxInst.setMatrixAt(idx, bd.matrix);
      bc.setHex(idx % 3 === 0 ? 0x2f6320 : (idx % 3 === 1 ? 0x3e7b2a : 0x529436));
      bxInst.setColorAt(idx, bc);
    });
    bxInst.instanceMatrix.needsUpdate = true;
    bxInst.instanceColor.needsUpdate = true;
    group.add(bxInst);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 15. COPPER WIND SPINNER & CHIMES (Kinetic Garden Wind Sculpture)
  // =========================================================================
  function buildWindSpinner() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.15, 1.15, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.20,
      roundness: 0.68
    });
    group.add(pad);

    const ironMat = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.50, metalness: 0.65 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc86d3b, roughness: 0.28, metalness: 0.82 });
    const tealPatina = new THREE.MeshStandardMaterial({ color: 0x489a8c, roughness: 0.42, metalness: 0.48 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdcb044, roughness: 0.30, metalness: 0.78 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8e897f, roughness: 0.90 });

    // Decorative river stone ring around wrought-iron base
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
      rk.scale.set(1.2, 0.62, 1.0);
      rk.position.set(Math.cos(a) * 0.28, GROUND_Y + 0.04, Math.sin(a) * 0.28);
      group.add(rk);
    }

    // Fluted wrought-iron vertical pole + curved decorative scroll arms
    group.add(makeCyl(0.028, 0.042, 1.65, 10, ironMat, 0, GROUND_Y + 0.82, 0));
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), copperMat).translateY(GROUND_Y + 1.64));

    function makeSpinnerWheel(petalCount, rad, mat, zOff) {
      const wg = new THREE.Group();
      wg.position.set(0, GROUND_Y + 1.64, zOff);
      wg.add(makeCyl(0.055, 0.055, 0.04, 12, brassMat).rotateX(Math.PI * 0.5));
      for (let i = 0; i < petalCount; i++) {
        const ang = (i / petalCount) * Math.PI * 2;
        const spoon = new THREE.Group();
        spoon.rotation.z = ang;
        const cup = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), mat);
        cup.scale.set(0.55, 1.85, 0.35);
        cup.rotation.y = 0.55;
        cup.position.y = rad * 0.65;
        const stem = makeCyl(0.008, 0.008, rad * 0.65, 6, ironMat, 0, rad * 0.32, 0);
        spoon.add(stem, cup);
        wg.add(spoon);
      }
      return wg;
    }

    // Counter-rotating front copper rotor & rear verdigris patina rotor
    const frontWheel = makeSpinnerWheel(12, 0.44, copperMat, 0.08);
    const backWheel = makeSpinnerWheel(12, 0.48, tealPatina, -0.08);
    group.add(frontWheel, backWheel);
    idleParts.push({ mesh: frontWheel, axis: "z", base: 0, spin: 1.45 });
    idleParts.push({ mesh: backWheel, axis: "z", base: 0.25, spin: -1.15 });

    // Hanging brass wind-chime tubes suspended from side arm
    const chimeArm = makeBox(0.44, 0.025, 0.025, ironMat, 0.20, GROUND_Y + 1.18, 0);
    group.add(chimeArm);
    const chimeGroup = new THREE.Group();
    chimeGroup.position.set(0.36, GROUND_Y + 1.16, 0);
    for (let c = 0; c < 4; c++) {
      const len = 0.22 + c * 0.055;
      const tube = makeCyl(0.012, 0.012, len, 8, brassMat, (c - 1.5) * 0.042, -len * 0.5 - 0.06, 0);
      chimeGroup.add(tube);
    }
    group.add(chimeGroup);
    idleParts.push({ mesh: chimeGroup, axis: "z", base: 0, freq: 2.3, amp: 0.09, phase: 0.4 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  Object.assign(window.DECOR_SPECIES, {
    butterfly_garden: {
      name: "Butterfly Patch",
      latin: "Coneflowers & Pollinators",
      color: "#c254b8",
      sub: "Pollinators · Echinacea Blooms & Butterflies",
      camera: { theta: 0.44, phi: 1.18, radius: 3.4, target: [0, 0.56, 0] },
      build: buildButterflyGarden
    },
    fairy_lanterns: {
      name: "String Lanterns",
      latin: "Cedar Posts & Festoon Bulbs",
      color: "#ffaa38",
      sub: "Evening Charm · Warm Glowing Amber Lanterns",
      camera: { theta: 0.28, phi: 1.24, radius: 4.5, target: [0, 1.05, 0] },
      build: buildFairyLanterns
    },
    rock_garden: {
      name: "Rock Garden",
      latin: "Mossy Boulders, Ferns & Sage",
      color: "#527d32",
      sub: "Landscape · Granite Rockery & Sword Ferns",
      camera: { theta: 0.48, phi: 1.18, radius: 3.6, target: [0, 0.44, 0] },
      build: buildRockGarden
    },
    wishing_bridge: {
      name: "Garden Bridge",
      latin: "Arched Cedar Brook Footbridge",
      color: "#8f6038",
      sub: "Landscape · Arched Bridge over Creek",
      camera: { theta: 0.46, phi: 1.18, radius: 4.6, target: [0, 0.62, 0] },
      build: buildWishingBridge
    },
    birdhouse_post: {
      name: "Dovecote",
      latin: "Painted Country Birdhouse",
      color: "#4b7e5c",
      sub: "Courtyard · Multi-Gabled Dovecote & Vines",
      camera: { theta: 0.44, phi: 1.24, radius: 4.5, target: [0, 1.25, 0] },
      build: buildBirdhousePost
    },
    hedge_topiary: {
      name: "Topiary Urns",
      latin: "Boxwood Hedge & Stone Urns",
      color: "#4b8a32",
      sub: "Formal Garden · Clipped Shrubs & Urns",
      camera: { theta: 0.36, phi: 1.22, radius: 4.0, target: [0, 0.78, 0] },
      build: buildHedgeTopiary
    },
    wind_spinner: {
      name: "Wind Spinner",
      latin: "Kinetic Copper & Patina Chimes",
      color: "#c86d3b",
      sub: "Garden Art · Counter-Rotating Wind Sculpture",
      camera: { theta: 0.32, phi: 1.24, radius: 4.4, target: [0.05, 1.18, 0] },
      build: buildWindSpinner
    }
  });
})();

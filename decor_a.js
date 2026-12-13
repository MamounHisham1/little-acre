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

  function makeBloomCluster(petalHex, centerHex, r = 0.06, petalCount = 8, scaleY = 0.45) {
    const grp = new THREE.Group();
    const pMat = new THREE.MeshStandardMaterial({ color: petalHex, roughness: 0.78 });
    const cMat = new THREE.MeshStandardMaterial({ color: centerHex, roughness: 0.88 });
    const center = new THREE.Mesh(new THREE.SphereGeometry(r * 0.48, 8, 6), cMat);
    center.scale.y = 0.65;
    grp.add(center);
    const pMat2 = new THREE.MeshStandardMaterial({ color: petalHex, roughness: 0.72, side: THREE.DoubleSide });
    const pGeo = window.HP
      ? window.HP.createSculptedPetalGeo(r * 1.18, r * 0.66, r * 0.16, r * 0.18, 5, 3)
      : new THREE.SphereGeometry(r * 0.42, 6, 6);
    for (let i = 0; i < petalCount; i++) {
      const ang = (i / petalCount) * Math.PI * 2;
      const pet = new THREE.Mesh(pGeo, pMat2);
      pet.rotation.order = "YXZ";
      pet.rotation.y = ang;
      pet.rotation.x = Math.PI * 0.44 - scaleY * 0.18;
      pet.position.set(Math.sin(ang) * r * 0.26, 0, Math.cos(ang) * r * 0.26);
      grp.add(pet);
    }
    return grp;
  }

  // =========================================================================
  // 1. SUNFLOWER CLUSTER (Golden Ornamental Helianthus Clump)
  // =========================================================================
  function buildSunflowerPatch() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(1101);

    const pad = H.createTerrainPad(1.25, 1.25, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.68,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#553e27", { seed: 1102 }), roughness: 0.94 })
    });
    group.add(pad);

    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x4b7d2c, roughness: 0.86 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6e26, roughness: 0.84, side: THREE.DoubleSide });
    const seedMat = new THREE.MeshStandardMaterial({ color: 0x3b2211, roughness: 0.92 });
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xf4be1e, roughness: 0.76 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d887e, roughness: 0.90 });

    // Border cobble ring around mulch bed
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + r() * 0.04, 0), stoneMat);
      st.scale.set(1.2, 0.65, 1.0);
      st.position.set(Math.cos(ang) * 0.72, GROUND_Y + 0.04, Math.sin(ang) * 0.72);
      st.rotation.y = r() * Math.PI;
      group.add(st);
    }

    const stalks = [
      { x: 0.0, z: -0.05, h: 1.52, rx: 0.28, ry: 0.1 },
      { x: -0.26, z: 0.14, h: 1.28, rx: 0.34, ry: -0.35 },
      { x: 0.26, z: 0.12, h: 1.36, rx: 0.30, ry: 0.42 },
      { x: -0.18, z: -0.26, h: 1.44, rx: 0.24, ry: -0.18 },
      { x: 0.24, z: -0.24, h: 1.18, rx: 0.36, ry: 0.52 },
      { x: 0.04, z: 0.32, h: 1.06, rx: 0.38, ry: 0.05 },
      { x: -0.38, z: -0.08, h: 0.96, rx: 0.32, ry: -0.58 }
    ];

    stalks.forEach((s, idx) => {
      const sway = new THREE.Group();
      sway.position.set(s.x, GROUND_Y, s.z);
      group.add(sway);
      windClusters.push({ group: sway, baseQuat: sway.quaternion.clone(), amp: 0.032, phase: idx * 0.85 });

      const stem = makeCyl(0.020, 0.032, s.h, 8, stalkMat, 0, s.h * 0.5, 0);
      sway.add(stem);

      // Heart-shaped broad sunflower leaves alternating up stem
      for (let l = 0; l < 4; l++) {
        const ly = 0.28 + (l / 4) * (s.h - 0.45);
        const ang = l * 2.1 + idx;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), leafMat);
        leaf.scale.set(0.85, 0.18, 1.35);
        leaf.position.set(Math.cos(ang) * 0.10, ly, Math.sin(ang) * 0.10);
        leaf.rotation.set(0.28, ang, 0);
        sway.add(leaf);
      }

      // Blooming sunflower disc head + golden outer petals
      const head = new THREE.Group();
      head.position.set(0, s.h, 0);
      head.rotation.set(s.rx, s.ry, 0);
      const calx = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.10, 12), stalkMat);
      calx.rotation.x = -Math.PI * 0.5;
      calx.position.z = -0.04;
      head.add(calx);

      const disc = makeCyl(0.135, 0.135, 0.042, 16, seedMat);
      disc.rotation.x = Math.PI * 0.5;
      head.add(disc);

      for (let p = 0; p < 16; p++) {
        const ang = (p / 16) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.SphereGeometry(0.048, 6, 6), petalMat);
        pet.scale.set(0.58, 1.85, 0.28);
        pet.position.set(Math.cos(ang) * 0.165, Math.sin(ang) * 0.165, -0.005);
        pet.rotation.z = ang - Math.PI * 0.5;
        head.add(pet);
      }
      sway.add(head);
    });

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. WILDFLOWER MEADOW BED (Cottage Edged Poppies, Daisies & Lavender)
  // =========================================================================
  function buildWildflowerBed() {
    const group = new THREE.Group();
    const windClusters = [];
    const r = H.mulberry32(1103);

    const pad = H.createTerrainPad(1.45, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const mulchMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#4e3822", { seed: 1104 }), roughness: 0.95 });
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7b5332", { seed: 1105 }), roughness: 0.90 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x457428, roughness: 0.88 });
    const lavMat = new THREE.MeshStandardMaterial({ color: 0x7b52ab, roughness: 0.84 });

    // Raised octagonal cedar flower bed rim + mulch earth
    const rim = makeCyl(0.96, 1.02, 0.16, 8, cedarMat, 0, GROUND_Y + 0.08, 0);
    group.add(rim);
    group.add(makeCyl(0.88, 0.88, 0.17, 8, mulchMat, 0, GROUND_Y + 0.08, 0));

    // Clustered poppies (crimson), daisies (white), buttercups (gold), and lavender spikes
    const palettes = [
      { p: 0xd92822, c: 0x1c1816, h: 0.42 },
      { p: 0xf7f5ee, c: 0xebb022, h: 0.36 },
      { p: 0xf4c428, c: 0x9c6010, h: 0.32 }
    ];

    for (let i = 0; i < 28; i++) {
      const ang = r() * Math.PI * 2;
      const rad = 0.12 + Math.sqrt(r()) * 0.66;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;

      const sway = new THREE.Group();
      sway.position.set(fx, GROUND_Y + 0.15, fz);
      group.add(sway);
      windClusters.push({ group: sway, baseQuat: sway.quaternion.clone(), amp: 0.055, phase: i * 0.45 });

      if (i % 4 === 0) {
        // Lavender spike
        const lh = 0.34 + r() * 0.16;
        sway.add(makeCyl(0.008, 0.011, lh, 6, stemMat, 0, lh * 0.5, 0));
        const spike = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), lavMat);
        spike.scale.set(0.8, 2.2, 0.8);
        spike.position.set(0, lh, 0);
        sway.add(spike);
      } else {
        const spec = palettes[i % 3];
        const fh = spec.h * (0.8 + r() * 0.45);
        sway.add(makeCyl(0.009, 0.012, fh, 6, stemMat, 0, fh * 0.5, 0));
        const bloom = makeBloomCluster(spec.p, spec.c, 0.068 + r() * 0.02, 7, 0.42);
        bloom.position.set(0, fh, 0);
        bloom.rotation.set((r() - 0.5) * 0.35, r() * Math.PI, (r() - 0.5) * 0.35);
        sway.add(bloom);
      }
    }

    H.enableShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. ORNAMENTAL FLOWER CART (Vintage Painted Planter Cart)
  // =========================================================================
  function buildFlowerWagon() {
    const group = new THREE.Group();
    const r = H.mulberry32(1106);

    const pad = H.createTerrainPad(1.35, 1.45, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const creamWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#e4dccb", { horizontal: true, seed: 1107 }), roughness: 0.84 });
    const tealTrim = new THREE.MeshStandardMaterial({ color: 0x3b7874, roughness: 0.72 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.52, metalness: 0.55 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x47321e, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e7429, roughness: 0.86 });

    // Cart wheels & rear push legs
    function makeDecorWheel(rad) {
      const wg = new THREE.Group();
      wg.add(new THREE.Mesh(new THREE.TorusGeometry(rad, 0.026, 8, 22), tealTrim).rotateY(Math.PI * 0.5));
      for (let i = 0; i < 8; i++) {
        wg.add(makeCyl(0.011, 0.011, rad * 1.9, 6, creamWood).rotateX((i / 8) * Math.PI));
      }
      wg.add(makeCyl(0.045, 0.045, 0.08, 10, ironMat).rotateZ(Math.PI * 0.5));
      return wg;
    }

    for (const sx of [-1, 1]) {
      const w = makeDecorWheel(0.24);
      w.position.set(sx * 0.42, GROUND_Y + 0.26, 0.24);
      group.add(w);
      // Rear stand legs & curved push handles
      group.add(makeBox(0.045, 0.34, 0.045, tealTrim, sx * 0.30, GROUND_Y + 0.17, -0.44));
      const handle = makeCyl(0.020, 0.022, 0.58, 8, creamWood, sx * 0.30, GROUND_Y + 0.58, -0.72);
      handle.rotation.x = 0.85;
      group.add(handle);
    }
    group.add(makeBox(0.86, 0.04, 0.04, ironMat, 0, GROUND_Y + 0.26, 0.24));

    // Painted slatted flower bed box
    const boxY = GROUND_Y + 0.44;
    group.add(makeBox(0.72, 0.28, 1.06, creamWood, 0, boxY, -0.02));
    group.add(makeBox(0.76, 0.05, 1.12, tealTrim, 0, boxY + 0.15, -0.02));
    group.add(makeBox(0.66, 0.06, 0.98, soilMat, 0, boxY + 0.12, -0.02));

    // Abundant blooms spilling over box edges (pink geraniums, marigolds, lavender)
    const bloomColors = [
      [0xe84878, 0xf6e466],
      [0xf28c1c, 0x70340a],
      [0xb65cd4, 0xf8eb88]
    ];
    for (let i = 0; i < 24; i++) {
      const bx = (r() - 0.5) * 0.62;
      const bz = -0.02 + (r() - 0.5) * 0.92;
      const by = boxY + 0.18 + r() * 0.12;
      const mound = new THREE.Mesh(new THREE.SphereGeometry(0.10 + r() * 0.05, 8, 6), leafMat);
      mound.position.set(bx, by - 0.02, bz);
      group.add(mound);
      const pal = bloomColors[i % 3];
      const bl = makeBloomCluster(pal[0], pal[1], 0.072, 7, 0.55);
      bl.position.set(bx, by + 0.06, bz);
      bl.rotation.set((r() - 0.5) * 0.5, r() * Math.PI, (r() - 0.5) * 0.5);
      group.add(bl);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. STONE BIRDBATH (Carved Limestone Basin & Songbirds)
  // =========================================================================
  function buildBirdbath() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.15, 1.15, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.20,
      roundness: 0.70
    });
    group.add(pad);

    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#c9c4b8", { seed: 1108, rows: 5, cols: 6, mortar: "#aba69a" }), roughness: 0.88 });
    const trimStone = new THREE.MeshStandardMaterial({ color: 0xd3cec0, roughness: 0.86 });
    const waterMat = new THREE.MeshStandardMaterial({ map: H.makeWaterTexture("#3b8a9c", { seed: 1109 }), roughness: 0.14, metalness: 0.12, transparent: true, opacity: 0.88 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x567d36, roughness: 0.92 });
    const blueBirdMat = new THREE.MeshStandardMaterial({ color: 0x3b78b8, roughness: 0.72 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xe69820, roughness: 0.55 });

    // Sculpted solid octagonal base + fluted baluster pedestal + closed scalloped bowl
    group.add(makeCyl(0.36, 0.42, 0.10, 8, trimStone, 0, GROUND_Y + 0.05, 0));
    const pedPts = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.14, 0.14),
      new THREE.Vector2(0.11, 0.36),
      new THREE.Vector2(0.16, 0.52),
      new THREE.Vector2(0.10, 0.68),
      new THREE.Vector2(0.20, 0.78),
      new THREE.Vector2(0.48, 0.86),
      new THREE.Vector2(0.52, 0.94),
      new THREE.Vector2(0.46, 0.95),
      new THREE.Vector2(0.38, 0.88),
      new THREE.Vector2(0.01, 0.86)
    ];
    const bath = new THREE.Mesh(new THREE.LatheGeometry(pedPts, 24), stoneMat);
    bath.position.y = GROUND_Y + 0.08;
    group.add(bath);

    // Sparkling blue water pool inside bowl
    group.add(makeCyl(0.43, 0.43, 0.03, 22, waterMat, 0, GROUND_Y + 0.99, 0));

    // Mossy tufts at base plinth
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.1;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mossMat);
      m.scale.set(1.2, 0.45, 1.0);
      m.position.set(Math.cos(ang) * 0.34, GROUND_Y + 0.04, Math.sin(ang) * 0.34);
      group.add(m);
    }

    // Two little songbirds perched on bowl rim
    function makeSongbird(x, z, rotY) {
      const bg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), blueBirdMat);
      body.scale.set(0.85, 0.88, 1.3);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), blueBirdMat);
      head.position.set(0, 0.048, 0.045);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.032, 6), beakMat);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, 0.046, 0.082);
      const tail = makeBox(0.028, 0.010, 0.065, blueBirdMat, 0, 0.025, -0.075);
      tail.rotation.x = 0.42;
      bg.add(body, head, beak, tail);
      bg.position.set(x, GROUND_Y + 1.05, z);
      bg.rotation.y = rotY;
      group.add(bg);
      return bg;
    }
    const b1 = makeSongbird(0.46, 0.14, -1.9);
    makeSongbird(-0.36, 0.32, 0.8);
    idleParts.push({ mesh: b1, axis: "y", base: -1.9, freq: 2.0, amp: 0.25, phase: 0 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. ROSE TRELLIS ARCH (Cedar Garden Arbor & Climbing Roses)
  // =========================================================================
  function buildGardenArch() {
    const group = new THREE.Group();
    const r = H.mulberry32(1110);

    const pad = H.createTerrainPad(1.55, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.58
    });
    group.add(pad);

    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8a5832", { seed: 1111 }), roughness: 0.86 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9b958b, roughness: 0.90 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x356823, roughness: 0.88 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x4b3b24, roughness: 0.90 });
    const roseRed = new THREE.MeshStandardMaterial({ color: 0xd4223a, roughness: 0.72 });
    const rosePink = new THREE.MeshStandardMaterial({ color: 0xf07898, roughness: 0.72 });

    // Stepping stone garden walk under archway
    for (let z = -0.85; z <= 0.85; z += 0.42) {
      const paver = makeCyl(0.24, 0.26, 0.04, 7, stoneMat, (r() - 0.5) * 0.08, GROUND_Y + 0.02, z);
      group.add(paver);
    }

    // 4 upright cedar arbor posts + side lattice bars
    const spanX = 0.72;
    const spanZ = 0.34;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.085, 1.55, 0.085, cedarMat, sx * spanX, GROUND_Y + 0.77, sz * spanZ));
      }
      // Side lattice rungs
      for (let h = 0.30; h <= 1.45; h += 0.28) {
        group.add(makeBox(0.04, 0.04, spanZ * 2, cedarMat, sx * spanX, GROUND_Y + h, 0));
      }
      // Curved arched overhead rafters spanning from -X to +X
    }
    for (const sz of [-spanZ, 0, spanZ]) {
      const archPts = [];
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * Math.PI;
        archPts.push(new THREE.Vector3(-Math.cos(a) * spanX, GROUND_Y + 1.52 + Math.sin(a) * 0.56, sz));
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 16, 0.042, 8, false), cedarMat));
    }
    // Cross purlins on top of arch
    for (let i = 1; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      group.add(makeBox(0.045, 0.045, spanZ * 2.4, cedarMat, -Math.cos(a) * spanX, GROUND_Y + 1.54 + Math.sin(a) * 0.56, 0));
    }

    // Climbing rose vines, lush foliage & blooming red/pink roses along sides and arch crest
    for (const sx of [-1, 1]) {
      const vinePts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        if (t < 0.6) {
          const u = t / 0.6;
          vinePts.push(new THREE.Vector3(sx * spanX * (0.94 + 0.08 * Math.sin(u * 8)), GROUND_Y + 0.1 + u * 1.44, Math.sin(u * 9) * 0.26));
        } else {
          const a = ((t - 0.6) / 0.4) * Math.PI * 0.5;
          vinePts.push(new THREE.Vector3(sx * Math.cos(a) * spanX, GROUND_Y + 1.54 + Math.sin(a) * 0.58, Math.cos(a * 3) * 0.22));
        }
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vinePts), 18, 0.022, 6, false), vineMat));

      for (let k = 0; k < 22; k++) {
        const pt = vinePts[Math.min(vinePts.length - 1, Math.floor((k / 22) * vinePts.length))];
        const lf = new THREE.Mesh(new THREE.SphereGeometry(0.11 + r() * 0.05, 7, 6), leafMat);
        lf.position.set(pt.x + (r() - 0.5) * 0.14, pt.y + (r() - 0.5) * 0.12, pt.z + (r() - 0.5) * 0.20);
        group.add(lf);
        if (k % 2 === 0) {
          const rose = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.072 + r() * 0.025, 1),
            k % 4 === 0 ? roseRed : rosePink
          );
          rose.position.set(
            lf.position.x + sx * 0.095 + (r() - 0.5) * 0.08,
            lf.position.y + 0.06,
            lf.position.z + (r() < 0.5 ? 0.095 : -0.095)
          );
          group.add(rose);
        }
      }
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. GARDEN GAZEBO (Octagonal Country Pergola Pavilion)
  // =========================================================================
  function buildWhiteGazebo() {
    const group = new THREE.Group();

    const pad = H.createTerrainPad(2.0, 2.0, {
      topY: GROUND_Y,
      skirtY: -0.11,
      bevel: 0.28,
      roundness: 0.72
    });
    group.add(pad);

    const whitePaint = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#f3efe6", { seed: 1112 }), roughness: 0.80 });
    const woodDeck = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f6740", { horizontal: true, seed: 1113 }), roughness: 0.88 });
    const shingleMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#3a444d", { seed: 1114 }), roughness: 0.86 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd6a63e, roughness: 0.34, metalness: 0.74 });

    // Raised octagonal deck + stone step entrance
    const deck = makeCyl(1.48, 1.54, 0.20, 8, woodDeck, 0, GROUND_Y + 0.10, 0);
    group.add(deck);
    group.add(makeBox(0.95, 0.10, 0.32, woodDeck, 0, GROUND_Y + 0.05, 1.52));

    const floorY = GROUND_Y + 0.20;
    const postR = 1.32;
    const wallH = 1.62;

    // 8 white corner columns + open front entry spanning 7 closed balustrade sides
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.sin(ang) * postR;
      const pz = Math.cos(ang) * postR;
      group.add(makeBox(0.10, wallH, 0.10, whitePaint, px, floorY + wallH * 0.5, pz));

      // Balustrade rails on 7 sides (leave front +Z opening i=0 clear!)
      if (i !== 0) {
        const nextAng = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
        const nx = Math.sin(nextAng) * postR;
        const nz = Math.cos(nextAng) * postR;
        const mx = (px + nx) * 0.5;
        const mz = (pz + nz) * 0.5;
        const sideLen = Math.hypot(nx - px, nz - pz);
        const sideAng = Math.atan2(nx - px, nz - pz);

        const railTop = makeBox(0.06, 0.06, sideLen, whitePaint, mx, floorY + 0.56, mz);
        railTop.rotation.y = sideAng;
        const railBot = makeBox(0.06, 0.06, sideLen, whitePaint, mx, floorY + 0.12, mz);
        railBot.rotation.y = sideAng;
        group.add(railTop, railBot);

        // Column plinth base & capital collar moldings
        for (const [my, mh, mw] of [[0.06, 0.12, 0.155], [wallH - 0.09, 0.09, 0.155]]) {
          group.add(makeBox(mw, mh, mw, whitePaint, px, floorY + my, pz));
        }
        for (let b = 1; b <= 5; b++) {
          const t = b / 6;
          group.add(makeCyl(0.017, 0.020, 0.42, 10, whitePaint, THREE.MathUtils.lerp(px, nx, t), floorY + 0.34, THREE.MathUtils.lerp(pz, nz, t)));
        }
      }
    }

    // Upper octagonal fascia ring + pitched 8-sided shingle roof + cupola finial
    group.add(makeCyl(1.42, 1.42, 0.14, 8, whitePaint, 0, floorY + wallH, 0));
    const roofBotY = floorY + wallH + 0.06;
    const roofTopY = floorY + wallH + 0.98;
    const rBot = 1.68, rTop = 0.32;
    const mainRoof = new THREE.Mesh(window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(rTop - 0.012, rBot - 0.015, roofTopY - roofBotY, 8)) : new THREE.CylinderGeometry(rTop - 0.012, rBot - 0.015, roofTopY - roofBotY, 8), shingleMat);
    mainRoof.position.y = (roofBotY + roofTopY) * 0.5;
    group.add(mainRoof);

    // Real overlapping 3D beveled slate shingles cladding all 8 octagonal roof facets + hip ridge moldings
    const gr = H.mulberry32(1115);
    const sGeo = H.getShingleUnitGeo ? H.getShingleUnitGeo() : new THREE.BoxGeometry(1, 1, 1);
    const sMat = shingleMat.clone();
    const sRows = 9;
    const sList = [];
    const cosHalf = Math.cos(Math.PI / 8);
    const sinHalf = Math.sin(Math.PI / 8);
    for (let f = 0; f < 8; f++) {
      const midA = (f / 8) * Math.PI * 2 + Math.PI / 8;
      // Apothem vector (horizontally outward from center of octagonal facet)
      const ox = Math.sin(midA);
      const oz = Math.cos(midA);
      const tx = Math.cos(midA);
      const tz = -Math.sin(midA);
      const aBot = rBot * cosHalf;
      const aTop = rTop * cosHalf;
      const dy = roofTopY - roofBotY;
      const da = aTop - aBot;
      const sLen = Math.hypot(da, dy);
      const rowStep = sLen / sRows;
      const upSlope = new THREE.Vector3(ox * (da / sLen), dy / sLen, oz * (da / sLen)).normalize();
      const tangent = new THREE.Vector3(tx, 0, tz).normalize();
      const normal = new THREE.Vector3().crossVectors(tangent, upSlope).normalize();
      if (normal.y < 0) normal.negate();
      const bMat = new THREE.Matrix4().makeBasis(upSlope, normal, tangent);
      const bQuat = new THREE.Quaternion().setFromRotationMatrix(bMat);
      for (let rIdx = 0; rIdx < sRows; rIdx++) {
        const frac = (rIdx + 0.5) / sRows;
        const ap = THREE.MathUtils.lerp(aBot, aTop, frac);
        const yy = THREE.MathUtils.lerp(roofBotY, roofTopY, frac);
        const faceW = THREE.MathUtils.lerp(rBot, rTop, frac) * 2 * sinHalf;
        const cols = Math.max(2, Math.round(faceW / 0.145));
        const colW = faceW / cols;
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const u = -faceW * 0.5 + (cIdx + 0.5) * colW;
          sList.push({
            pos: [ox * ap + tx * u + normal.x * 0.028, yy + normal.y * 0.028, oz * ap + tz * u + normal.z * 0.028],
            quat: bQuat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((gr() - 0.5) * 0.03, 0, -0.07 + (gr() - 0.5) * 0.03))),
            scale: [rowStep * 1.26, 0.022, colW * 0.96],
            shade: 0.84 + gr() * 0.28
          });
        }
      }
      // Crisp white hip ridge rib along each corner vertex of the octagon
      const hipA = (f / 8) * Math.PI * 2;
      const p0 = new THREE.Vector3(Math.sin(hipA) * (rBot + 0.02), roofBotY + 0.01, Math.cos(hipA) * (rBot + 0.02));
      const p1 = new THREE.Vector3(Math.sin(hipA) * (rTop + 0.015), roofTopY + 0.015, Math.cos(hipA) * (rTop + 0.015));
      const hipLen = p0.distanceTo(p1);
      const hip = new THREE.Mesh(sGeo, whitePaint);
      hip.position.copy(p0).add(p1).multiplyScalar(0.5);
      hip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      hip.scale.set(0.052, hipLen, 0.052);
      hip.castShadow = true;
      group.add(hip);
    }
    const sInst = new THREE.InstancedMesh(sGeo, sMat, sList.length);
    sInst.castShadow = true;
    sInst.receiveShadow = true;
    const gd = new THREE.Object3D();
    const gc = new THREE.Color();
    sList.forEach((it, idx) => {
      gd.position.set(it.pos[0], it.pos[1], it.pos[2]);
      gd.quaternion.copy(it.quat);
      gd.scale.set(it.scale[0], it.scale[1], it.scale[2]);
      gd.updateMatrix();
      sInst.setMatrixAt(idx, gd.matrix);
      gc.setRGB(it.shade, it.shade, it.shade * 1.02);
      sInst.setColorAt(idx, gc);
    });
    sInst.instanceMatrix.needsUpdate = true;
    sInst.instanceColor.needsUpdate = true;
    group.add(sInst);
    group.add(makeCyl(0.28, 0.30, 0.24, 8, whitePaint, 0, floorY + wallH + 1.06, 0));
    group.add(makeCyl(0.02, 0.36, 0.26, 8, shingleMat, 0, floorY + wallH + 1.30, 0));
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), brassMat).translateY(floorY + wallH + 1.46));

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 7. GARDEN BENCH & LAMPPOST (Cast-Iron Wood Bench & Coach Lantern)
  // =========================================================================
  function buildPicketArbor() {
    const group = new THREE.Group();

    const pad = H.createTerrainPad(1.5, 1.25, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.60,
      mat: new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#8d887e", { seed: 1115, rows: 5, cols: 6 }), roughness: 0.92 })
    });
    group.add(pad);

    const teakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e683b", { horizontal: true, seed: 1116 }), roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.52, metalness: 0.58 });
    const glowGlass = new THREE.MeshStandardMaterial({ color: 0xffeba8, emissive: 0xffb84d, emissiveIntensity: 0.85, roughness: 0.20 });
    const terracotta = new THREE.MeshStandardMaterial({ color: 0xb65232, roughness: 0.86 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6e28, roughness: 0.86 });

    // Classic park/garden teak bench (-X side)
    const bx = -0.18;
    const bz = 0.05;
    for (const sx of [-0.52, 0.52]) {
      group.add(makeBox(0.05, 0.42, 0.46, ironMat, bx + sx, GROUND_Y + 0.21, bz));
      const backPost = makeBox(0.045, 0.48, 0.05, ironMat, bx + sx, GROUND_Y + 0.62, bz - 0.22);
      backPost.rotation.x = -0.18;
      group.add(backPost);
      // Curved armrests
      group.add(makeBox(0.055, 0.045, 0.44, ironMat, bx + sx, GROUND_Y + 0.58, bz));
      group.add(makeBox(0.04, 0.18, 0.04, ironMat, bx + sx, GROUND_Y + 0.48, bz + 0.18));
    }
    // Bench seat & backrest slats
    for (let s = 0; s < 3; s++) {
      group.add(makeBox(1.16, 0.036, 0.11, teakMat, bx, GROUND_Y + 0.42, bz - 0.12 + s * 0.13));
    }
    for (let b = 0; b < 3; b++) {
      const slat = makeBox(1.16, 0.09, 0.032, teakMat, bx, GROUND_Y + 0.56 + b * 0.12, bz - 0.22 - b * 0.02);
      slat.rotation.x = -0.18;
      group.add(slat);
    }

    // Tall vintage black iron coach lamppost (+X beside bench)
    const lx = 0.72;
    const lz = -0.14;
    group.add(makeCyl(0.11, 0.15, 0.26, 12, ironMat, lx, GROUND_Y + 0.13, lz));
    group.add(makeCyl(0.042, 0.065, 1.48, 12, ironMat, lx, GROUND_Y + 0.96, lz));
    // Glowing hexagonal coach lantern head
    const lanY = GROUND_Y + 1.82;
    group.add(makeCyl(0.11, 0.075, 0.24, 6, glowGlass, lx, lanY, lz));
    group.add(makeCyl(0.02, 0.16, 0.14, 6, ironMat, lx, lanY + 0.18, lz));
    group.add(makeCyl(0.10, 0.10, 0.03, 6, ironMat, lx, lanY - 0.13, lz));

    // Terracotta flower urn beside bench foot
    group.add(makeCyl(0.16, 0.11, 0.22, 14, terracotta, bx - 0.76, GROUND_Y + 0.11, bz + 0.24));
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), leafMat).translateX(bx - 0.76).translateY(GROUND_Y + 0.26).translateZ(bz + 0.24));
    const fb = makeBloomCluster(0xe63b52, 0xf2d044, 0.07, 7, 0.5);
    fb.position.set(bx - 0.76, GROUND_Y + 0.37, bz + 0.24);
    group.add(fb);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 8. TIERED STONE FOUNTAIN (2-Tier Courtyard Water Fountain)
  // =========================================================================
  function buildFountain() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.55, 1.55, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.24,
      roundness: 0.72
    });
    group.add(pad);

    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#d2cdc0", { seed: 1117, rows: 5, cols: 8, mortar: "#b0ab9d" }), roughness: 0.86 });
    const trimStone = new THREE.MeshStandardMaterial({ color: 0xdad5c7, roughness: 0.84 });
    const waterMat = new THREE.MeshStandardMaterial({ map: H.makeWaterTexture("#3b92a6", { seed: 1118 }), roughness: 0.14, metalness: 0.14, transparent: true, opacity: 0.86 });
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xe6f8fc, roughness: 0.35, transparent: true, opacity: 0.75 });

    // Large circular lower stone basin (closed bottom above GROUND_Y!)
    const poolPts = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(1.04, 0.0),
      new THREE.Vector2(1.04, 0.34),
      new THREE.Vector2(1.09, 0.37),
      new THREE.Vector2(1.09, 0.42),
      new THREE.Vector2(0.95, 0.42),
      new THREE.Vector2(0.94, 0.10),
      new THREE.Vector2(0.01, 0.10)
    ];
    const pool = new THREE.Mesh(new THREE.LatheGeometry(poolPts, 28), stoneMat);
    pool.position.y = GROUND_Y;
    group.add(pool);
    group.add(makeCyl(0.94, 0.94, 0.04, 32, waterMat, 0, GROUND_Y + 0.32, 0));
    // 24 chamfered limestone coping blocks ringing the lower fountain rim
    const copeGeo = window.HP ? window.HP.createBeveledBox(0.18, 0.068, 0.255, 0.016, 2) : new THREE.BoxGeometry(0.18, 0.068, 0.255);
    const copeInst = new THREE.InstancedMesh(copeGeo, trimStone, 24);
    copeInst.castShadow = true;
    copeInst.receiveShadow = true;
    const fd = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      fd.position.set(Math.cos(a) * 1.015, GROUND_Y + 0.415, Math.sin(a) * 1.015);
      fd.rotation.set(0, -a, 0);
      fd.scale.set(1, 1, 1);
      fd.updateMatrix();
      copeInst.setMatrixAt(i, fd.matrix);
    }
    copeInst.instanceMatrix.needsUpdate = true;
    group.add(copeInst);
    // Decorative scalloped bead flutes hugging both fountain bowl rims + pool splash ripple rings
    const beadGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.032, 10, 8)) : new THREE.SphereGeometry(0.032, 8, 6);
    for (const [cnt, br, by, scb] of [[28, 0.565, 0.845, 1.0], [20, 0.338, 1.345, 0.78]]) {
      const bi = new THREE.InstancedMesh(beadGeo, trimStone, cnt);
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2;
        fd.position.set(Math.cos(a) * br, GROUND_Y + by, Math.sin(a) * br);
        fd.scale.set(scb * 0.85, scb * 1.15, scb);
        fd.updateMatrix();
        bi.setMatrixAt(i, fd.matrix);
      }
      bi.instanceMatrix.needsUpdate = true;
      group.add(bi);
    }
    for (const rr of [0.46, 0.64, 0.78, 0.86]) {
      const rip = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0085, 8, 40), foamMat);
      rip.rotation.x = Math.PI * 0.5;
      rip.position.y = GROUND_Y + 0.344;
      group.add(rip);
    }

    // 2-tier sculpted central column & scalloped bowls
    const colPts = [
      new THREE.Vector2(0.01, 0.05),
      new THREE.Vector2(0.28, 0.05),
      new THREE.Vector2(0.16, 0.25),
      new THREE.Vector2(0.14, 0.62),
      new THREE.Vector2(0.56, 0.76),
      new THREE.Vector2(0.58, 0.83),
      new THREE.Vector2(0.48, 0.83),
      new THREE.Vector2(0.14, 0.78),
      new THREE.Vector2(0.12, 1.18),
      new THREE.Vector2(0.34, 1.28),
      new THREE.Vector2(0.35, 1.33),
      new THREE.Vector2(0.26, 1.33),
      new THREE.Vector2(0.08, 1.30),
      new THREE.Vector2(0.09, 1.52),
      new THREE.Vector2(0.01, 1.56)
    ];
    const centerPiece = new THREE.Mesh(new THREE.LatheGeometry(colPts, 24), trimStone);
    centerPiece.position.y = GROUND_Y + 0.05;
    group.add(centerPiece);

    group.add(makeCyl(0.49, 0.49, 0.03, 20, waterMat, 0, GROUND_Y + 0.85, 0));
    group.add(makeCyl(0.27, 0.27, 0.025, 16, waterMat, 0, GROUND_Y + 1.35, 0));

    // Cascading water arcs from top bowl into mid bowl & lower pool + animated ripple ring
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const jetPts = [
        new THREE.Vector3(Math.cos(ang) * 0.30, GROUND_Y + 1.34, Math.sin(ang) * 0.30),
        new THREE.Vector3(Math.cos(ang) * 0.42, GROUND_Y + 1.16, Math.sin(ang) * 0.42),
        new THREE.Vector3(Math.cos(ang) * 0.46, GROUND_Y + 0.86, Math.sin(ang) * 0.46)
      ];
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(jetPts), 8, 0.012, 6, false), foamMat));
    }
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.2;
      const jetPts = [
        new THREE.Vector3(Math.cos(ang) * 0.54, GROUND_Y + 0.84, Math.sin(ang) * 0.54),
        new THREE.Vector3(Math.cos(ang) * 0.72, GROUND_Y + 0.60, Math.sin(ang) * 0.72),
        new THREE.Vector3(Math.cos(ang) * 0.78, GROUND_Y + 0.33, Math.sin(ang) * 0.78)
      ];
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(jetPts), 8, 0.014, 6, false), foamMat));
    }

    // Graceful 6-jet top crown spray & nozzle finial
    const crownSpray = new THREE.Group();
    crownSpray.position.set(0, GROUND_Y + 1.59, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const crownPts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(ang) * 0.10, 0.20, Math.sin(ang) * 0.10),
        new THREE.Vector3(Math.cos(ang) * 0.21, -0.02, Math.sin(ang) * 0.21),
        new THREE.Vector3(Math.cos(ang) * 0.23, -0.24, Math.sin(ang) * 0.23)
      ];
      crownSpray.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(crownPts), 10, 0.011, 6, false), foamMat));
    }
    group.add(crownSpray);
    idleParts.push({ mesh: crownSpray, axis: "y", base: 0, spin: 1.6 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  Object.assign(window.DECOR_SPECIES, {
    sunflower_patch: {
      name: "Sunflowers",
      latin: "Helianthus Ornamental Clump",
      color: "#f4be1e",
      sub: "Ornamental · Golden Helianthus Cluster",
      camera: { theta: 0.42, phi: 1.22, radius: 3.8, target: [0, 0.82, 0] },
      build: buildSunflowerPatch
    },
    wildflower_bed: {
      name: "Flower Bed",
      latin: "Poppies, Daisies & Lavender",
      color: "#d92822",
      sub: "Cottage Garden · Wildflower Meadow Bed",
      camera: { theta: 0.44, phi: 1.16, radius: 3.4, target: [0, 0.44, 0] },
      build: buildWildflowerBed
    },
    flower_wagon: {
      name: "Flower Cart",
      latin: "Painted Planter Display Cart",
      color: "#e84878",
      sub: "Garden Accent · Blooming Planter Cart",
      camera: { theta: 0.52, phi: 1.22, radius: 3.5, target: [0, 0.56, 0] },
      build: buildFlowerWagon
    },
    birdbath: {
      name: "Birdbath",
      latin: "Limestone Pedestal & Songbirds",
      color: "#c9c4b8",
      sub: "Courtyard · Carved Basin & Bluebirds",
      camera: { theta: 0.44, phi: 1.22, radius: 3.4, target: [0, 0.72, 0] },
      build: buildBirdbath
    },
    garden_arch: {
      name: "Rose Arch",
      latin: "Cedar Trellis & Climbing Roses",
      color: "#d4223a",
      sub: "Pathway · Rose-Draped Garden Arbor",
      camera: { theta: 0.42, phi: 1.24, radius: 4.8, target: [0, 1.15, 0] },
      build: buildGardenArch
    },
    white_gazebo: {
      name: "Gazebo",
      latin: "Octagonal Country Pavilion",
      color: "#f3efe6",
      sub: "Homestead · White Lattice Garden Gazebo",
      camera: { theta: 0.42, phi: 1.22, radius: 6.4, target: [0, 1.55, 0] },
      build: buildWhiteGazebo
    },
    picket_arbor: {
      name: "Bench & Lamp",
      latin: "Teak Bench & Coach Lamppost",
      color: "#ffbe52",
      sub: "Rest Spot · Iron Bench & Glowing Lamp",
      camera: { theta: 0.40, phi: 1.24, radius: 4.4, target: [0.1, 0.96, 0] },
      build: buildPicketArbor
    },
    fountain: {
      name: "Stone Fountain",
      latin: "Two-Tier Scalloped Courtyard Pool",
      color: "#3b92a6",
      sub: "Centerpiece · Tiered Cascading Fountain",
      camera: { theta: 0.46, phi: 1.20, radius: 4.4, target: [0, 0.88, 0] },
      build: buildFountain
    }
  });
})();

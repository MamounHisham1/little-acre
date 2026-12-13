(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const GROUND_Y = H.GROUND_Y;
  window.ELEMENT_SPECIES = window.ELEMENT_SPECIES || {};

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

  function makeHoneycombTex(seed = 940) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#e0a624";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(130, 74, 8, 0.42)";
      ctx.lineWidth = 1.5;
      for (let y = 0; y < h; y += 10) {
        for (let x = 0; x < w; x += 12) {
          const ox = (Math.floor(y / 10) % 2) * 6;
          ctx.beginPath();
          ctx.arc(x + ox, y, 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = "rgba(255, 228, 120, 0.35)";
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function makeWoodRingTex(seed = 941) {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#cfa56d";
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      for (let r = 8; r < 126; r += 9) {
        ctx.strokeStyle = r % 18 === 8 ? "rgba(138, 92, 46, 0.45)" : "rgba(170, 122, 68, 0.32)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
  }

  function makeBarkTex(seed = 942) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#4f3a29";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(24, 15, 10, 0.45)" : "rgba(110, 86, 62, 0.30)";
        ctx.fillRect(r() * w, r() * h, 3 + r() * 4, 24 + r() * 50);
      }
    });
  }

  // =========================================================================
  // 9. APIARY BEEHIVE (Langstroth Stacked Wooden Hive Boxes)
  // =========================================================================
  function buildBeehive() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.25, 1.25, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e7246", { seed: 943 }), roughness: 0.88 });
    const creamMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#f2ebdc", { horizontal: true, seed: 944, boards: 4 }), roughness: 0.82 });
    const paleGold = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#ead28e", { horizontal: true, seed: 945, boards: 4 }), roughness: 0.82 });
    const tinMat = new THREE.MeshStandardMaterial({ color: 0xc2cad2, roughness: 0.34, metalness: 0.68 });
    const combMat = new THREE.MeshStandardMaterial({ map: makeHoneycombTex(946), roughness: 0.72 });
    const beeBodyMat = new THREE.MeshStandardMaterial({ color: 0xf0b822, roughness: 0.65 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d1a16, roughness: 0.80 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xf4faff, transparent: true, opacity: 0.65, roughness: 0.25, side: THREE.DoubleSide });

    // Cedar stand legs & slatted support frame
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.06, 0.28, 0.06, cedarMat, sx * 0.24, GROUND_Y + 0.14, sz * 0.28));
      }
    }
    group.add(makeBox(0.56, 0.06, 0.74, cedarMat, 0, GROUND_Y + 0.28, 0.03)); // bottom board + front landing lip

    // Stacked deep brood box + 2 honey supers with recessed finger-grip cleats
    group.add(makeBox(0.50, 0.30, 0.60, creamMat, 0, GROUND_Y + 0.46, 0));
    group.add(makeBox(0.50, 0.24, 0.60, paleGold, 0, GROUND_Y + 0.73, 0));
    group.add(makeBox(0.50, 0.22, 0.60, creamMat, 0, GROUND_Y + 0.96, 0));
    for (const y of [0.54, 0.78, 1.00]) {
      group.add(makeBox(0.24, 0.028, 0.03, cedarMat, 0, GROUND_Y + y, 0.31));
    }
    // Entrance slot dark strip
    group.add(makeBox(0.32, 0.026, 0.02, darkMat, 0, GROUND_Y + 0.32, 0.305));

    // Galvanized telescoping cover lid
    group.add(makeBox(0.56, 0.08, 0.66, tinMat, 0, GROUND_Y + 1.11, 0));

    // Pulled-out honeycomb wood frame leaned neatly against stand
    const frameGrp = new THREE.Group();
    frameGrp.position.set(0.46, GROUND_Y + 0.22, 0.14);
    frameGrp.rotation.set(-0.26, -0.35, 0.18);
    frameGrp.add(makeBox(0.44, 0.28, 0.026, combMat));
    frameGrp.add(makeBox(0.48, 0.028, 0.038, cedarMat, 0, 0.14, 0));
    frameGrp.add(makeBox(0.46, 0.024, 0.034, cedarMat, 0, -0.14, 0));
    group.add(frameGrp);

    // Tiny clover blooms & hovering honeybees
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b7d2c, roughness: 0.88 });
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xf6edf2, roughness: 0.82 });
    const cloverOffsets = [[-0.48, 0.32], [-0.58, 0.18], [-0.42, -0.38], [0.55, -0.28]];
    cloverOffsets.forEach(([cx, cz]) => {
      group.add(makeCyl(0.010, 0.012, 0.14, 6, stemMat, cx, GROUND_Y + 0.07, cz));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), petalMat);
      head.position.set(cx, GROUND_Y + 0.15, cz);
      group.add(head);
    });

    for (let i = 0; i < 4; i++) {
      const beeOrbit = new THREE.Group();
      beeOrbit.position.set(0, GROUND_Y + 0.44 + i * 0.14, 0.38);
      const bee = new THREE.Group();
      bee.position.set((i % 2 === 0 ? 1 : -1) * (0.14 + i * 0.04), 0, 0.08);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), beeBodyMat);
      body.scale.set(0.9, 0.9, 1.4);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 8), darkMat);
      stripe.rotation.x = Math.PI * 0.5;
      const wL = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.024), wingMat);
      wL.position.set(-0.022, 0.02, 0);
      wL.rotation.x = Math.PI * 0.42;
      const wR = wL.clone();
      wR.position.x = 0.022;
      bee.add(body, stripe, wL, wR);
      beeOrbit.add(bee);
      group.add(beeOrbit);
      idleParts.push({ mesh: beeOrbit, axis: "y", base: i * 1.4, spin: (i % 2 === 0 ? 1.8 : -1.5) });
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 10. DAIRY MILK CANS & MILKING STOOL
  // =========================================================================
  function buildMilkCans() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.25, 1.25, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcfd7de, roughness: 0.28, metalness: 0.78 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.34, metalness: 0.72 });
    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f643a", { seed: 947 }), roughness: 0.88 });

    // Slatted oak dairy duckboard pallet
    for (const sz of [-0.36, 0.36]) {
      group.add(makeBox(1.18, 0.05, 0.09, oakMat, 0, GROUND_Y + 0.025, sz));
    }
    for (let i = -2; i <= 2; i++) {
      group.add(makeBox(0.19, 0.032, 0.92, oakMat, i * 0.24, GROUND_Y + 0.065, 0));
    }

    const deckY = GROUND_Y + 0.08;
    function makeChurnCan(x, z, scale = 1.0) {
      const cg = new THREE.Group();
      const profile = [
        new THREE.Vector2(0.01, 0.0),
        new THREE.Vector2(0.18, 0.0),
        new THREE.Vector2(0.18, 0.42),
        new THREE.Vector2(0.105, 0.56),
        new THREE.Vector2(0.105, 0.64),
        new THREE.Vector2(0.13, 0.66),
        new THREE.Vector2(0.125, 0.71),
        new THREE.Vector2(0.05, 0.73),
        new THREE.Vector2(0.01, 0.73)
      ];
      const can = new THREE.Mesh(new THREE.LatheGeometry(profile, 22), steelMat);
      cg.add(can);
      // Base wear hoop & lid grip loop
      const baseBand = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.012, 8, 22), rimMat);
      baseBand.rotation.x = Math.PI * 0.5;
      baseBand.position.y = 0.03;
      cg.add(baseBand);
      const topHandle = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.010, 6, 14), rimMat);
      topHandle.position.y = 0.75;
      cg.add(topHandle);
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.010, 6, 12, Math.PI), rimMat);
        ear.rotation.z = sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        ear.position.set(sx * 0.145, 0.51, 0);
        cg.add(ear);
      }
      cg.scale.setScalar(scale);
      cg.position.set(x, deckY, z);
      group.add(cg);
    }

    makeChurnCan(-0.30, -0.10, 1.05);
    makeChurnCan(0.10, -0.18, 0.96);
    makeChurnCan(-0.08, 0.22, 0.88);

    // Classic 3-legged wooden milking stool beside the churn cans
    const stoolX = 0.36;
    const stoolZ = 0.18;
    group.add(makeCyl(0.16, 0.16, 0.045, 16, oakMat, stoolX, deckY + 0.32, stoolZ));
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.4;
      const leg = makeCyl(0.020, 0.016, 0.34, 8, oakMat);
      leg.position.set(stoolX + Math.cos(ang) * 0.10, deckY + 0.16, stoolZ + Math.sin(ang) * 0.10);
      leg.rotation.z = -Math.cos(ang) * 0.18;
      leg.rotation.x = Math.sin(ang) * 0.18;
      group.add(leg);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. CHOPPING BLOCK, FIREWOOD STACK & SPLITTING AXE
  // =========================================================================
  function buildWoodpile() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.35, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.60,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#6e5338", { seed: 948 }), roughness: 0.94 })
    });
    group.add(pad);

    const barkMat = new THREE.MeshStandardMaterial({ map: makeBarkTex(949), roughness: 0.94 });
    const ringMat = new THREE.MeshStandardMaterial({ map: makeWoodRingTex(950), roughness: 0.86 });
    const hickoryMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c29b66", { seed: 951 }), roughness: 0.84 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x454a52, roughness: 0.40, metalness: 0.72 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xd0d7de, roughness: 0.25, metalness: 0.82 });

    // Heavy oak chopping stump front-left
    const stumpSide = makeCyl(0.26, 0.30, 0.56, 16, barkMat, -0.34, GROUND_Y + 0.28, 0.24);
    group.add(stumpSide);
    const stumpTop = makeCyl(0.258, 0.258, 0.02, 16, ringMat, -0.34, GROUND_Y + 0.562, 0.24);
    group.add(stumpTop);

    // Splitting axe bitten crisply into the chopping stump top
    const axeGrp = new THREE.Group();
    axeGrp.position.set(-0.34, GROUND_Y + 0.55, 0.24);
    axeGrp.rotation.set(0.18, 0.35, -0.34);
    const headShape = new THREE.Shape();
    headShape.moveTo(0, -0.04);
    headShape.lineTo(0.14, -0.08);
    headShape.lineTo(0.14, 0.09);
    headShape.lineTo(0, 0.04);
    headShape.closePath();
    const headGeo = new THREE.ExtrudeGeometry(headShape, { depth: 0.042, bevelEnabled: false });
    headGeo.translate(0, 0, -0.021);
    const axeHead = new THREE.Mesh(headGeo, steelMat);
    axeHead.rotation.z = -Math.PI * 0.5;
    axeHead.position.y = 0.04;
    axeGrp.add(axeHead);
    // Shiny honed bit edge
    axeGrp.add(makeBox(0.16, 0.03, 0.012, edgeMat, 0, -0.09, 0));
    axeGrp.add(makeCyl(0.020, 0.024, 0.76, 8, hickoryMat, 0, 0.38, 0));
    group.add(axeGrp);

    // Timber log rack & neat pyramid stack of split firewood logs
    group.add(makeBox(1.22, 0.06, 0.36, barkMat, 0.16, GROUND_Y + 0.03, -0.36));
    for (const sx of [-0.42, 0.74]) {
      group.add(makeBox(0.06, 0.78, 0.06, barkMat, sx, GROUND_Y + 0.39, -0.36));
    }
    const rows = [5, 5, 4, 3];
    rows.forEach((count, rowIdx) => {
      for (let i = 0; i < count; i++) {
        const lx = 0.16 + (i - (count - 1) * 0.5) * 0.185;
        const ly = GROUND_Y + 0.14 + rowIdx * 0.155;
        const log = makeCyl(0.085, 0.088, 0.46, 8, i % 2 === 0 ? barkMat : ringMat, lx, ly, -0.36);
        log.rotation.x = Math.PI * 0.5;
        log.rotation.z = ((i + rowIdx) % 3 - 1) * 0.06;
        group.add(log);
      }
    });

    // Two freshly split halves resting beside the stump
    for (const dx of [0.18, 0.38]) {
      const half = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.38, 6, 1, false, 0, Math.PI), ringMat);
      half.rotation.z = Math.PI * 0.5;
      half.rotation.y = dx * 2.2;
      half.position.set(dx, GROUND_Y + 0.045, 0.34);
      group.add(half);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. OAK BARRELS & BASKET CIDER PRESS
  // =========================================================================
  function buildBarrelPress() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.4, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.62
    });
    group.add(pad);

    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7e5330", { seed: 952 }), roughness: 0.86 });
    const slatMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a47242", { seed: 953 }), roughness: 0.86 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.48, metalness: 0.65 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.34, metalness: 0.72 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xa62a24, roughness: 0.48, metalness: 0.26 });

    function makeOakBarrel() {
      const bg = new THREE.Group();
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const r = 0.22 + 0.065 * Math.sin(t * Math.PI);
        pts.push(new THREE.Vector2(r, t * 0.72));
      }
      bg.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 20), oakMat));
      // Solid recessed oak barrel heads closing both ends cleanly
      bg.add(makeCyl(0.218, 0.218, 0.036, 20, oakMat, 0, 0.04, 0));
      bg.add(makeCyl(0.218, 0.218, 0.036, 20, oakMat, 0, 0.68, 0));
      [0.08, 0.24, 0.48, 0.64].forEach((y) => {
        const t = y / 0.72;
        const hr = 0.224 + 0.065 * Math.sin(t * Math.PI);
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.011, 6, 22), ironMat);
        hoop.rotation.x = Math.PI * 0.5;
        hoop.position.y = y;
        bg.add(hoop);
        const rGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.0085, 6, 5)) : new THREE.SphereGeometry(0.0085, 5, 4);
        for (let k = 0; k < 10; k++) {
          const ra = (k / 10) * Math.PI * 2;
          const rv = new THREE.Mesh(rGeo, ironMat);
          rv.position.set(Math.cos(ra) * (hr + 0.010), y, Math.sin(ra) * (hr + 0.010));
          bg.add(rv);
        }
      });
      return bg;
    }

    // Standing oak cask (-X)
    const barrel1 = makeOakBarrel();
    barrel1.position.set(-0.52, GROUND_Y, -0.15);
    group.add(barrel1);

    // Horizontal tapped cask on timber cradle (+Z front-right)
    group.add(makeBox(0.54, 0.12, 0.44, oakMat, 0.45, GROUND_Y + 0.06, 0.24));
    const barrel2 = makeOakBarrel();
    barrel2.rotation.x = Math.PI * 0.5;
    barrel2.position.set(0.45, GROUND_Y + 0.34, -0.10);
    group.add(barrel2);
    // Brass tap spigot on front lid of horizontal barrel
    const tap = makeCyl(0.018, 0.018, 0.12, 8, brassMat, 0.45, GROUND_Y + 0.28, 0.66);
    tap.rotation.x = Math.PI * 0.5;
    group.add(tap);
    group.add(makeCyl(0.014, 0.014, 0.08, 8, brassMat, 0.45, GROUND_Y + 0.24, 0.71));

    // Cast-iron & oak slatted fruit/cider basket press center-back
    const px = 0.0;
    const pz = -0.32;
    group.add(makeBox(0.56, 0.08, 0.56, oakMat, px, GROUND_Y + 0.38, pz));
    for (const sx of [-0.24, 0.24]) {
      for (const sz of [-0.22, 0.22]) {
        group.add(makeBox(0.06, 0.42, 0.06, oakMat, px + sx, GROUND_Y + 0.20, pz + sz));
      }
      group.add(makeBox(0.06, 0.62, 0.08, ironMat, px + sx, GROUND_Y + 0.70, pz));
    }
    group.add(makeBox(0.58, 0.08, 0.10, redMat, px, GROUND_Y + 1.02, pz));
    // Slatted press basket
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      group.add(makeBox(0.048, 0.36, 0.020, slatMat, px + Math.cos(ang) * 0.18, GROUND_Y + 0.60, pz + Math.sin(ang) * 0.18).rotateY(-ang));
    }
    for (const hy of [0.48, 0.72]) {
      const bh = new THREE.Mesh(new THREE.TorusGeometry(0.198, 0.011, 6, 20), ironMat);
      bh.rotation.x = Math.PI * 0.5;
      bh.position.set(px, GROUND_Y + hy, pz);
      group.add(bh);
    }
    // Real 16-turn helical threaded Acme press screw + pressure disc collar + ruby juice tray
    group.add(makeCyl(0.024, 0.024, 0.56, 16, ironMat, px, GROUND_Y + 0.92, pz));
    const thrPts = [];
    const tTurns = 16, tSteps = 160;
    for (let i = 0; i <= tSteps; i++) {
      const t = i / tSteps;
      const a = t * tTurns * Math.PI * 2;
      thrPts.push(new THREE.Vector3(px + Math.cos(a) * 0.0275, GROUND_Y + 0.67 + t * 0.49, pz + Math.sin(a) * 0.0275));
    }
    const thrGeo = window.HP
      ? window.HP.raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(thrPts), 192, 0.0068, 7, false))
      : new THREE.TubeGeometry(new THREE.CatmullRomCurve3(thrPts), 120, 0.0068, 6, false);
    group.add(new THREE.Mesh(thrGeo, ironMat));
    group.add(makeCyl(0.068, 0.074, 0.045, 16, redMat, px, GROUND_Y + 1.08, pz));
    const juiceMat = THREE.MeshPhysicalMaterial
      ? new THREE.MeshPhysicalMaterial({ color: 0x7c1420, roughness: 0.10, clearcoat: 0.95 })
      : new THREE.MeshStandardMaterial({ color: 0x7c1420, roughness: 0.14 });
    group.add(makeCyl(0.24, 0.24, 0.014, 24, juiceMat, px, GROUND_Y + 0.425, pz));
    const tBar = makeCyl(0.016, 0.016, 0.46, 8, redMat, px, GROUND_Y + 1.18, pz);
    tBar.rotation.z = Math.PI * 0.5;
    group.add(tBar);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. FARM TOOLS RACK (Spade, Rake, Hoe, Scythe & Watering Can)
  // =========================================================================
  function buildToolsRack() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.25, 1.2, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.60,
      mat: new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#8f8a80", { seed: 954, rows: 5, cols: 5 }), roughness: 0.92 })
    });
    group.add(pad);

    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f623c", { seed: 955 }), roughness: 0.88 });
    const ashMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#be9763", { seed: 956 }), roughness: 0.84 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x626870, roughness: 0.36, metalness: 0.74 });
    const galvMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#b6c0c9", { seed: 957, ribs: 8 }), roughness: 0.36, metalness: 0.68 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xa62a24, roughness: 0.48 });

    // Cedar standing A-frame tool rack
    for (const sx of [-0.56, 0.56]) {
      const fLeg = makeBox(0.06, 1.18, 0.06, cedarMat, sx, GROUND_Y + 0.56, 0.14);
      fLeg.rotation.x = -0.18;
      group.add(fLeg);
      const bLeg = makeBox(0.06, 1.18, 0.06, cedarMat, sx, GROUND_Y + 0.56, -0.18);
      bLeg.rotation.x = 0.18;
      group.add(bLeg);
    }
    group.add(makeBox(1.24, 0.08, 0.08, cedarMat, 0, GROUND_Y + 0.96, 0.06));
    group.add(makeBox(1.20, 0.06, 0.36, cedarMat, 0, GROUND_Y + 0.06, 0.0));

    // 1. Steel spade shovel (left)
    group.add(makeCyl(0.017, 0.018, 1.12, 8, ashMat, -0.36, GROUND_Y + 0.72, 0.12).rotateX(-0.08));
    group.add(makeBox(0.18, 0.24, 0.016, steelMat, -0.36, GROUND_Y + 0.16, 0.16).rotateX(-0.08));
    group.add(makeBox(0.12, 0.03, 0.03, redMat, -0.36, GROUND_Y + 1.28, 0.07));

    // 2. Garden bow rake (center-left)
    group.add(makeCyl(0.016, 0.017, 1.24, 8, ashMat, -0.10, GROUND_Y + 0.66, 0.12).rotateX(-0.06));
    group.add(makeBox(0.32, 0.03, 0.025, steelMat, -0.10, GROUND_Y + 1.28, 0.08));
    for (let t = -3; t <= 3; t++) {
      group.add(makeBox(0.012, 0.07, 0.012, steelMat, -0.10 + t * 0.045, GROUND_Y + 1.24, 0.10));
    }

    // 3. Draw hoe (center-right)
    group.add(makeCyl(0.016, 0.017, 1.18, 8, ashMat, 0.18, GROUND_Y + 0.64, 0.12).rotateX(-0.06));
    group.add(makeBox(0.16, 0.09, 0.018, steelMat, 0.18, GROUND_Y + 1.22, 0.14).rotateX(0.45));

    // 4. Curved scythe / hand sickle (right)
    group.add(makeCyl(0.018, 0.020, 1.16, 8, ashMat, 0.42, GROUND_Y + 0.64, 0.12).rotateX(-0.06));
    const scythePts = [
      new THREE.Vector3(0.42, GROUND_Y + 1.20, 0.08),
      new THREE.Vector3(0.28, GROUND_Y + 1.26, 0.12),
      new THREE.Vector3(0.12, GROUND_Y + 1.22, 0.18)
    ];
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(scythePts), 10, 0.014, 6, false), steelMat));

    // 5. Galvanized steel watering can resting front-right
    group.add(makeCyl(0.13, 0.14, 0.24, 14, galvMat, 0.34, GROUND_Y + 0.18, 0.38));
    const spout = makeCyl(0.014, 0.026, 0.28, 8, galvMat, 0.18, GROUND_Y + 0.26, 0.42);
    spout.rotation.z = 0.78;
    group.add(spout);
    group.add(makeCyl(0.036, 0.018, 0.04, 10, steelMat, 0.07, GROUND_Y + 0.36, 0.42).rotateZ(0.78));
    const canHandle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 14, Math.PI * 1.25), galvMat);
    canHandle.position.set(0.42, GROUND_Y + 0.24, 0.38);
    canHandle.rotation.z = -0.5;
    group.add(canHandle);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. GRAIN SACKS & HAY MANGER (Livestock Feed Station)
  // =========================================================================
  function buildFeedManger() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.35, 1.3, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.62
    });
    group.add(pad);

    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7c5533", { seed: 958 }), roughness: 0.88 });
    const strawMat = new THREE.MeshStandardMaterial({
      map: H.makeCanvasTex(256, 256, (ctx, w, h) => {
        const rr = H.mulberry32(961);
        ctx.fillStyle = "#dfb448";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          ctx.strokeStyle = rr() < 0.5 ? "rgba(248, 224, 132, 0.55)" : "rgba(155, 110, 22, 0.45)";
          ctx.lineWidth = 1.6;
          const x = rr() * w;
          const y = rr() * h;
          const ang = (rr() - 0.5) * 0.7;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(ang) * 20, y + Math.sin(ang) * 20);
          ctx.stroke();
        }
      }, 2, 2),
      roughness: 0.94
    });
    const burlapTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c8a36d";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(80,55,28,0.22)";
      ctx.lineWidth = 2;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
      ctx.fillStyle = "#5c241c";
      ctx.font = "bold 46px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("OATS", 128, 140);
    });
    const sackMat = new THREE.MeshStandardMaterial({ map: burlapTex, roughness: 0.92 });
    const galvMat = new THREE.MeshStandardMaterial({ color: 0xbcc4cc, roughness: 0.36, metalness: 0.68 });
    const grainMat = new THREE.MeshStandardMaterial({ color: 0xd9b664, roughness: 0.90 });

    // Timber A-frame V-manger hay rack (-X)
    const mx = -0.26;
    const mz = -0.14;
    for (const sz of [-0.46, 0.46]) {
      group.add(makeBox(0.06, 0.96, 0.06, woodMat, mx - 0.16, GROUND_Y + 0.48, mz + sz));
      group.add(makeBox(0.06, 0.96, 0.06, woodMat, mx + 0.16, GROUND_Y + 0.48, mz + sz));
    }
    group.add(makeBox(0.56, 0.14, 0.98, woodMat, mx, GROUND_Y + 0.44, mz)); // bottom feed tray
    for (const sSide of [-1, 1]) {
      for (let z = -0.38; z <= 0.38; z += 0.19) {
        const slat = makeBox(0.032, 0.56, 0.036, woodMat, mx + sSide * 0.24, GROUND_Y + 0.72, mz + z);
        slat.rotation.z = -sSide * 0.34;
        group.add(slat);
      }
      group.add(makeBox(0.045, 0.055, 0.98, woodMat, mx + sSide * 0.34, GROUND_Y + 0.96, mz));
    }
    // Hay mound stuffed inside V-manger
    const hayMound = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), strawMat);
    hayMound.scale.set(0.85, 0.72, 1.45);
    hayMound.position.set(mx, GROUND_Y + 0.72, mz);
    group.add(hayMound);

    // Upright open-collar burlap OATS grain sack + tilted backup sack (+X)
    const sack1 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.52, 14), sackMat);
    sack1.position.set(0.42, GROUND_Y + 0.26, -0.08);
    group.add(sack1);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.030, 8, 16), sackMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(0.42, GROUND_Y + 0.50, -0.08);
    group.add(collar);
    group.add(makeCyl(0.16, 0.16, 0.04, 12, grainMat, 0.42, GROUND_Y + 0.49, -0.08));

    // Galvanized grain pail & bail handle front-right
    group.add(makeCyl(0.15, 0.12, 0.24, 14, galvMat, 0.28, GROUND_Y + 0.12, 0.38));
    group.add(makeCyl(0.135, 0.135, 0.02, 12, grainMat, 0.28, GROUND_Y + 0.22, 0.38));
    const pailBail = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 16, Math.PI), galvMat);
    pailBail.position.set(0.28, GROUND_Y + 0.23, 0.38);
    pailBail.rotation.x = 0.45;
    group.add(pailBail);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 15. COUNTRY FARM MAILBOX (Timber Gate Post, Steel Box & Sunflowers)
  // =========================================================================
  function buildMailbox() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.25, 1.25, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#755030", { seed: 959 }), roughness: 0.90 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xb6bec6, roughness: 0.36, metalness: 0.68 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.68 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xc9241e, roughness: 0.46 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b7d2c, roughness: 0.88 });
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xf0be22, roughness: 0.78 });
    const centerMat = new THREE.MeshStandardMaterial({ color: 0x422614, roughness: 0.92 });

    // Braced roadside timber post + arm + horizontal fence rail stub
    group.add(makeBox(0.14, 1.18, 0.14, cedarMat, -0.08, GROUND_Y + 0.59, 0));
    group.add(makeBox(0.10, 0.10, 0.48, cedarMat, -0.08, GROUND_Y + 1.06, 0.12));
    const brace = makeBox(0.08, 0.44, 0.08, cedarMat, -0.08, GROUND_Y + 0.88, 0.18);
    brace.rotation.x = 0.72;
    group.add(brace);

    // Classic arched sheet-metal mailbox body + hinged front door + raised red flag
    const boxY = GROUND_Y + 1.18;
    const boxZ = 0.14;
    group.add(makeBox(0.24, 0.16, 0.48, steelMat, -0.08, boxY, boxZ));
    const archTop = makeCyl(0.12, 0.12, 0.48, 16, steelMat, -0.08, boxY + 0.08, boxZ);
    archTop.rotation.x = Math.PI * 0.5;
    group.add(archTop);

    // Front black hinged lid & knob
    group.add(makeBox(0.23, 0.16, 0.024, blackMat, -0.08, boxY, boxZ + 0.245));
    const frontArch = makeCyl(0.115, 0.115, 0.024, 16, blackMat, -0.08, boxY + 0.08, boxZ + 0.245);
    frontArch.rotation.x = Math.PI * 0.5;
    group.add(frontArch);

    // Raised bright-red signal flag (right side)
    const flagPivot = new THREE.Group();
    flagPivot.position.set(0.048, boxY + 0.02, boxZ + 0.10);
    flagPivot.add(makeBox(0.015, 0.22, 0.022, flagMat, 0, 0.11, 0));
    flagPivot.add(makeBox(0.015, 0.075, 0.095, flagMat, 0, 0.19, -0.04));
    group.add(flagPivot);
    idleParts.push({ mesh: flagPivot, axis: "x", base: 0.08, freq: 1.6, amp: 0.04, phase: 0 });

    // Trio of cheerful roadside sunflowers blooming around post base
    const flowers = [
      { x: 0.24, z: -0.10, h: 0.72 },
      { x: 0.36, z: 0.08, h: 0.58 },
      { x: -0.32, z: -0.14, h: 0.66 }
    ];
    flowers.forEach((f) => {
      group.add(makeCyl(0.016, 0.022, f.h, 8, stemMat, f.x, GROUND_Y + f.h * 0.5, f.z));
      const head = new THREE.Group();
      head.position.set(f.x, GROUND_Y + f.h, f.z);
      head.rotation.x = 0.22;
      head.add(makeCyl(0.075, 0.075, 0.024, 14, centerMat).rotateX(Math.PI * 0.5));
      for (let p = 0; p < 12; p++) {
        const ang = (p / 12) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), petalMat);
        pet.scale.set(0.65, 1.55, 0.35);
        pet.position.set(Math.cos(ang) * 0.095, Math.sin(ang) * 0.095, -0.005);
        pet.rotation.z = ang - Math.PI * 0.5;
        head.add(pet);
      }
      group.add(head);
    });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  Object.assign(window.ELEMENT_SPECIES, {
    beehive: {
      name: "Beehive",
      latin: "Langstroth Wooden Apiary",
      color: "#eab422",
      sub: "Apiculture · Stacked Supers & Honeybees",
      camera: { theta: 0.46, phi: 1.22, radius: 3.4, target: [0, 0.68, 0] },
      build: buildBeehive
    },
    milk_cans: {
      name: "Milk Cans",
      latin: "Steel Churns & Milking Stool",
      color: "#cfd7de",
      sub: "Dairy · Creamery Pallet & Churn Trio",
      camera: { theta: 0.48, phi: 1.22, radius: 3.0, target: [0, 0.52, 0] },
      build: buildMilkCans
    },
    woodpile: {
      name: "Woodpile & Axe",
      latin: "Chopping Stump & Split Logs",
      color: "#8b5c34",
      sub: "Homestead · Oak Block, Firewood & Axe",
      camera: { theta: 0.44, phi: 1.22, radius: 3.2, target: [0, 0.52, 0] },
      build: buildWoodpile
    },
    barrel_press: {
      name: "Barrels & Press",
      latin: "Oak Casks & Basket Cider Press",
      color: "#7e5330",
      sub: "Harvest · Iron-Hooped Casks & Screw Press",
      camera: { theta: 0.44, phi: 1.22, radius: 3.6, target: [0, 0.62, 0] },
      build: buildBarrelPress
    },
    tools_rack: {
      name: "Tool Rack",
      latin: "Spade, Rake, Hoe, Scythe & Can",
      color: "#8f623c",
      sub: "Tools · Cedar Frame & Farm Hand Tools",
      camera: { theta: 0.42, phi: 1.24, radius: 3.5, target: [0, 0.72, 0] },
      build: buildToolsRack
    },
    feed_manger: {
      name: "Hay Manger",
      latin: "Slatted Rack & Oats Grain Sacks",
      color: "#dfb448",
      sub: "Feed · Timber Hay Rack & Oat Sacks",
      camera: { theta: 0.46, phi: 1.22, radius: 3.3, target: [0, 0.56, 0] },
      build: buildFeedManger
    },
    mailbox: {
      name: "Farm Mailbox",
      latin: "Roadside Post, Box & Sunflowers",
      color: "#c9241e",
      sub: "Homestead · Lane Post & Blooming Sunflowers",
      camera: { theta: 0.46, phi: 1.22, radius: 3.4, target: [0, 0.72, 0] },
      build: buildMailbox
    }
  });
})();

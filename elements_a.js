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

  function makeStrawTexture(seed = 901) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d9af43";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1200; i++) {
        ctx.strokeStyle = r() < 0.5 ? "rgba(246, 222, 130, 0.55)" : "rgba(155, 112, 26, 0.45)";
        ctx.lineWidth = 1.2 + r() * 1.4;
        const x = r() * w;
        const y = r() * h;
        const ang = (r() - 0.5) * 0.45;
        const len = 10 + r() * 26;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        ctx.stroke();
      }
    }, 2, 2);
  }

  function makeBurlapTexture(seed = 902, tint = "#c49f68") {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(75, 52, 25, 0.22)";
      ctx.lineWidth = 2;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,245,220,0.08)";
        ctx.fillRect(r() * w, r() * h, 4, 4);
      }
    });
  }

  function buildLuggedWheel(tireR, tubeR, lugCount, tireMat, rimMat, hubMat) {
    const grp = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(tireR, tubeR, 14, 28), tireMat);
    tire.rotation.y = Math.PI * 0.5;
    grp.add(tire);

    // Alternating angled 3D chevron V-tread agricultural tire lugs
    const lugGeo = window.HP
      ? window.HP.createBeveledBox(tubeR * 0.88, tubeR * 0.36, tubeR * 0.38, tubeR * 0.08, 1)
      : new THREE.BoxGeometry(tubeR * 0.88, tubeR * 0.36, tubeR * 0.38);
    for (let i = 0; i < lugCount; i++) {
      for (const side of [-1, 1]) {
        const ang = ((i + (side === 1 ? 0.5 : 0)) / lugCount) * Math.PI * 2;
        const piv = new THREE.Group();
        piv.rotation.x = ang;
        const lug = new THREE.Mesh(lugGeo, tireMat);
        lug.position.set(side * tubeR * 0.36, tireR + tubeR * 0.84, 0);
        lug.rotation.y = side * 0.42;
        lug.rotation.z = -side * 0.14;
        piv.add(lug);
        grp.add(piv);
      }
    }

    // Stepped bead-lock rim flange rings + recessed steel dish + 6 hex lug bolts on both faces
    const rim = makeCyl(tireR - tubeR * 0.45, tireR - tubeR * 0.45, tubeR * 1.2, 24, rimMat);
    rim.rotation.z = Math.PI * 0.5;
    grp.add(rim);
    for (const sx of [-1, 1]) {
      const bead = new THREE.Mesh(new THREE.TorusGeometry(tireR - tubeR * 0.52, tubeR * 0.12, 10, 28), rimMat);
      bead.rotation.y = Math.PI * 0.5;
      bead.position.x = sx * tubeR * 0.58;
      grp.add(bead);
    }

    const hub = makeCyl(tireR * 0.30, tireR * 0.30, tubeR * 1.56, 16, hubMat);
    hub.rotation.z = Math.PI * 0.5;
    grp.add(hub);
    const boltMat = new THREE.MeshStandardMaterial({ color: 0xbec6ce, roughness: 0.32, metalness: 0.78 });
    const boltGeo = window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(tireR * 0.042, tireR * 0.042, tubeR * 0.24, 6)) : new THREE.CylinderGeometry(tireR * 0.042, tireR * 0.042, tubeR * 0.24, 6);
    boltGeo.rotateZ(Math.PI * 0.5);
    for (const sx of [-1, 1]) {
      for (let b = 0; b < 6; b++) {
        const ba = (b / 6) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, boltMat);
        bolt.position.set(sx * tubeR * 0.80, Math.cos(ba) * tireR * 0.20, Math.sin(ba) * tireR * 0.20);
        grp.add(bolt);
      }
    }
    return grp;
  }

  // =========================================================================
  // 1. FARM TRACTOR (Classic Row-Crop Tractor)
  // =========================================================================
  function buildTractor() {
    const group = new THREE.Group();
    const idleParts = [];

    const dirtPad = H.createTerrainPad(1.65, 2.05, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.28,
      roundness: 0.45,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#6e563b", { seed: 910 }), roughness: 0.94 })
    });
    group.add(dirtPad);

    const redPaint = new THREE.MeshStandardMaterial({ color: 0xb8241c, roughness: 0.40, metalness: 0.22 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.52, metalness: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#b5bec7", { seed: 911, ribs: 12 }), roughness: 0.36, metalness: 0.65 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.88, metalness: 0.02 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe6d7b0, roughness: 0.48, metalness: 0.18 });
    const grillMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.46, metalness: 0.30 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x2e231c, roughness: 0.82 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xfff3be, emissive: 0xffe490, emissiveIntensity: 0.45, roughness: 0.22 });

    // Chassis / engine block / rear transmission housing
    group.add(makeBox(0.56, 0.34, 1.85, darkMetal, 0, GROUND_Y + 0.48, 0.05));
    const rearAxle = makeCyl(0.11, 0.11, 1.38, 12, darkMetal, 0, GROUND_Y + 0.50, -0.52);
    rearAxle.rotation.z = Math.PI * 0.5;
    group.add(rearAxle);

    const frontAxle = makeCyl(0.065, 0.065, 1.06, 10, darkMetal, 0, GROUND_Y + 0.30, 0.82);
    frontAxle.rotation.z = Math.PI * 0.5;
    group.add(frontAxle);

    // Sculpted crimson engine hood & radiator nose (+Z front)
    group.add(makeBox(0.58, 0.54, 1.15, redPaint, 0, GROUND_Y + 0.90, 0.32));
    const hoodTop = makeCyl(0.29, 0.29, 1.16, 16, redPaint, 0, GROUND_Y + 1.16, 0.32);
    hoodTop.rotation.x = Math.PI * 0.5;
    hoodTop.scale.set(1.0, 0.45, 1.0);
    group.add(hoodTop);

    // Front radiator grille + twin headlights
    group.add(makeBox(0.46, 0.46, 0.06, grillMat, 0, GROUND_Y + 0.90, 0.91));
    for (let i = 0; i < 9; i++) {
      group.add(makeBox(0.39, 0.017, 0.075, darkMetal, 0, GROUND_Y + 0.72 + i * 0.045, 0.918));
    }
    group.add(makeBox(0.036, 0.44, 0.082, steelMat, 0, GROUND_Y + 0.90, 0.922));
    for (const sx of [-1, 1]) {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.009, 10, 22), steelMat);
      bezel.position.set(sx * 0.35, GROUND_Y + 0.96, 0.878);
      group.add(bezel);
    }
    for (const sx of [-1, 1]) {
      const lamp = makeCyl(0.068, 0.068, 0.10, 12, darkMetal, sx * 0.35, GROUND_Y + 0.96, 0.82);
      lamp.rotation.x = Math.PI * 0.5;
      group.add(lamp);
      const lens = makeCyl(0.056, 0.056, 0.02, 12, glassMat, sx * 0.35, GROUND_Y + 0.96, 0.875);
      lens.rotation.x = Math.PI * 0.5;
      group.add(lens);
    }

    // Tall vertical exhaust muffler & curved tip
    group.add(makeCyl(0.042, 0.042, 0.72, 10, darkMetal, 0.18, GROUND_Y + 1.48, 0.52));
    group.add(makeCyl(0.068, 0.068, 0.32, 12, darkMetal, 0.18, GROUND_Y + 1.54, 0.52));
    const flapper = makeBox(0.09, 0.015, 0.09, steelMat, 0.18, GROUND_Y + 1.85, 0.52);
    group.add(flapper);
    idleParts.push({ mesh: flapper, axis: "x", base: 0.08, freq: 9.0, amp: 0.16, phase: 0 });

    // Oversized lugged rear wheels & smaller steered front wheels
    for (const sx of [-1, 1]) {
      const rearW = buildLuggedWheel(0.42, 0.145, 16, tireMat, rimMat, redPaint);
      rearW.position.set(sx * 0.64, GROUND_Y + 0.56, -0.52);
      group.add(rearW);

      const frontW = buildLuggedWheel(0.24, 0.075, 12, tireMat, rimMat, redPaint);
      frontW.position.set(sx * 0.50, GROUND_Y + 0.31, 0.82);
      group.add(frontW);

      // Clamshell rear fenders
      const fender = new THREE.Mesh(
        new THREE.CylinderGeometry(0.60, 0.60, 0.30, 16, 1, false, -0.35, Math.PI * 0.72),
        redPaint
      );
      fender.rotation.z = Math.PI * 0.5;
      fender.position.set(sx * 0.64, GROUND_Y + 0.58, -0.52);
      group.add(fender);
    }

    // Operator platform, cushioned pan seat, steering wheel & rear 3-point hitch
    group.add(makeBox(0.68, 0.06, 0.65, darkMetal, 0, GROUND_Y + 0.68, -0.48));
    group.add(makeBox(0.38, 0.07, 0.34, seatMat, 0, GROUND_Y + 0.94, -0.54));
    group.add(makeBox(0.36, 0.24, 0.07, seatMat, 0, GROUND_Y + 1.08, -0.70));
    group.add(makeCyl(0.025, 0.025, 0.24, 8, darkMetal, 0, GROUND_Y + 0.82, -0.54));

    const steerCol = makeCyl(0.028, 0.032, 0.52, 8, darkMetal, 0, GROUND_Y + 1.04, -0.22);
    steerCol.rotation.x = -0.45;
    group.add(steerCol);
    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.020, 8, 20), darkMetal);
    wheelRing.position.set(0, GROUND_Y + 1.24, -0.33);
    wheelRing.rotation.x = Math.PI * 0.36;
    group.add(wheelRing);

    // Rear 3-point hitch & drawbar
    group.add(makeBox(0.46, 0.05, 0.32, darkMetal, 0, GROUND_Y + 0.42, -0.96));
    for (const sx of [-1, 1]) {
      const link = makeBox(0.04, 0.05, 0.45, steelMat, sx * 0.22, GROUND_Y + 0.48, -0.94);
      link.rotation.x = 0.22;
      group.add(link);
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. MOLDBOARD PLOW (3-Bottom Steel Tractor Plow Implement)
  // =========================================================================
  function buildPlow() {
    const group = new THREE.Group();
    const soilTex = H.makeSoilTexture("#5f442a", { furrows: 12, seed: 912 });
    const pad = H.createTerrainPad(1.75, 2.0, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.26,
      mat: new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.95 })
    });
    group.add(pad);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x296a38, roughness: 0.46, metalness: 0.28 });
    const shareMat = new THREE.MeshStandardMaterial({ color: 0xc5cdd6, roughness: 0.30, metalness: 0.78 });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x26282d, roughness: 0.56, metalness: 0.60 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.88 });

    // Heavy diagonal steel backbone beam
    const beam = makeBox(0.12, 0.14, 2.10, frameMat, 0, GROUND_Y + 0.62, 0);
    beam.rotation.y = 0.36;
    group.add(beam);

    // Front 3-point hitch A-frame mast (+Z)
    group.add(makeBox(0.84, 0.09, 0.09, frameMat, 0, GROUND_Y + 0.48, 0.86));
    for (const sx of [-1, 1]) {
      const mast = makeBox(0.065, 0.56, 0.065, frameMat, sx * 0.16, GROUND_Y + 0.72, 0.86);
      mast.rotation.z = -sx * 0.34;
      group.add(mast);
    }
    group.add(makeBox(0.18, 0.14, 0.11, frameMat, 0, GROUND_Y + 0.96, 0.86));
    const topPin = makeCyl(0.028, 0.028, 0.18, 10, shareMat, 0, GROUND_Y + 0.96, 0.86);
    topPin.rotation.z = Math.PI * 0.5;
    group.add(topPin);

    // Three curved moldboard plow shares + coulter discs staggered along beam
    const shares = [
      { x: -0.28, z: 0.55 },
      { x: 0.02, z: -0.02 },
      { x: 0.32, z: -0.58 }
    ];
    shares.forEach((s) => {
      // Vertical frog shank
      const shank = makeBox(0.06, 0.56, 0.16, darkIron, s.x, GROUND_Y + 0.34, s.z);
      group.add(shank);

      // Sculpted sweeping curved steel moldboard blade
      const curvePts = [
        new THREE.Vector3(s.x - 0.03, GROUND_Y + 0.04, s.z + 0.24),
        new THREE.Vector3(s.x - 0.02, GROUND_Y + 0.16, s.z + 0.04),
        new THREE.Vector3(s.x + 0.12, GROUND_Y + 0.32, s.z - 0.16),
        new THREE.Vector3(s.x + 0.24, GROUND_Y + 0.40, s.z - 0.30)
      ];
      const bladeCurve = new THREE.CatmullRomCurve3(curvePts);
      const bladeGeo = new THREE.TubeGeometry(bladeCurve, 12, 0.085, 6, false);
      bladeGeo.scale(1.3, 0.45, 1.0);
      const blade = new THREE.Mesh(bladeGeo, shareMat);
      group.add(blade);

      // Sharp pointed plowshare tip & landside plate
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 4), shareMat);
      tip.rotation.x = Math.PI * 0.5;
      tip.rotation.z = Math.PI * 0.25;
      tip.position.set(s.x - 0.02, GROUND_Y + 0.05, s.z + 0.28);
      group.add(tip);

      // Rolling steel coulter disc ahead of each bottom
      const disc = makeCyl(0.18, 0.18, 0.02, 18, shareMat, s.x - 0.04, GROUND_Y + 0.20, s.z + 0.36);
      disc.rotation.z = Math.PI * 0.5;
      group.add(disc);
    });

    // Rear gauge depth wheel
    const gaugeW = buildLuggedWheel(0.18, 0.055, 10, tireMat, frameMat, darkIron);
    gaugeW.position.set(0.46, GROUND_Y + 0.23, -0.82);
    group.add(gaugeW);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. HARVEST WAGON (Four-Wheeled Timber Hay & Crop Wagon)
  // =========================================================================
  function buildWagon() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.85, 2.35, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.28,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#755c3e", { seed: 913 }), roughness: 0.94 })
    });
    group.add(pad);

    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#875b36", { horizontal: true, seed: 914 }), roughness: 0.88 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x6e4728, roughness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.54, metalness: 0.62 });
    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTexture(915), roughness: 0.93 });
    const sackMat = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(916), roughness: 0.92 });
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xe66814, roughness: 0.52 });

    function makeSpokedWheel(r) {
      const wg = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.042, 10, 24), oakMat);
      rim.rotation.y = Math.PI * 0.5;
      wg.add(rim);
      const band = new THREE.Mesh(new THREE.TorusGeometry(r + 0.036, 0.015, 8, 24), ironMat);
      band.rotation.y = Math.PI * 0.5;
      wg.add(band);
      const hub = makeCyl(0.075, 0.075, 0.15, 16, oakMat);
      hub.rotation.z = Math.PI * 0.5;
      wg.add(hub);
      for (const hx of [-0.055, 0.055]) {
        const hBand = makeCyl(0.080, 0.080, 0.026, 16, ironMat, hx, 0, 0);
        hBand.rotation.z = Math.PI * 0.5;
        wg.add(hBand);
      }
      const cap = makeCyl(0.036, 0.042, 0.19, 12, ironMat);
      cap.rotation.z = Math.PI * 0.5;
      wg.add(cap);
      const rivGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.011, 7, 5)) : new THREE.SphereGeometry(0.011, 6, 5);
      for (let ri = 0; ri < 12; ri++) {
        const ra = (ri / 12) * Math.PI * 2;
        const riv = new THREE.Mesh(rivGeo, ironMat);
        riv.position.set(0, Math.cos(ra) * (r + 0.049), Math.sin(ra) * (r + 0.049));
        wg.add(riv);
      }
      for (let i = 0; i < 10; i++) {
        const sp = makeCyl(0.018, 0.022, r * 1.9, 6, oakMat);
        sp.rotation.x = (i / 10) * Math.PI;
        wg.add(sp);
      }
      return wg;
    }

    // Axles & 4 spoked wheels
    const rearAxle = makeBox(1.34, 0.08, 0.08, ironMat, 0, GROUND_Y + 0.42, -0.78);
    const frontAxle = makeBox(1.30, 0.08, 0.08, ironMat, 0, GROUND_Y + 0.34, 0.72);
    group.add(rearAxle, frontAxle);

    for (const sx of [-1, 1]) {
      const rw = makeSpokedWheel(0.38);
      rw.position.set(sx * 0.68, GROUND_Y + 0.42, -0.78);
      group.add(rw);
      const fw = makeSpokedWheel(0.30);
      fw.position.set(sx * 0.66, GROUND_Y + 0.34, 0.72);
      group.add(fw);
    }

    // Timber flatbed & slatted side racks
    const bedY = GROUND_Y + 0.56;
    group.add(makeBox(1.16, 0.08, 2.05, oakMat, 0, bedY, -0.02));
    for (const sx of [-1, 1]) {
      for (let z = -0.92; z <= 0.88; z += 0.45) {
        group.add(makeBox(0.055, 0.54, 0.055, railMat, sx * 0.56, bedY + 0.27, z));
      }
      group.add(makeBox(0.04, 0.08, 2.0, oakMat, sx * 0.55, bedY + 0.20, -0.02));
      group.add(makeBox(0.04, 0.08, 2.0, oakMat, sx * 0.55, bedY + 0.44, -0.02));
    }
    group.add(makeBox(1.14, 0.44, 0.06, oakMat, 0, bedY + 0.22, -1.00));

    // Front hitch tongue
    const tongue = makeCyl(0.032, 0.040, 0.92, 8, oakMat, 0, GROUND_Y + 0.26, 1.24);
    tongue.rotation.x = Math.PI * 0.46;
    group.add(tongue);

    // Stacked hay bales, burlap sacks & harvest pumpkins in wagon bed
    group.add(makeBox(0.54, 0.34, 0.72, strawMat, -0.22, bedY + 0.21, -0.45));
    group.add(makeBox(0.48, 0.32, 0.66, strawMat, 0.24, bedY + 0.20, -0.35));
    const sack1 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), sackMat);
    sack1.scale.set(1.0, 0.75, 1.3);
    sack1.position.set(-0.20, bedY + 0.16, 0.35);
    group.add(sack1);
    const pumpkin = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), pumpMat);
    pumpkin.scale.set(1.15, 0.85, 1.15);
    pumpkin.position.set(0.24, bedY + 0.18, 0.42);
    group.add(pumpkin);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. WHEELBARROW (Classic Farm & Garden Tray Cart)
  // =========================================================================
  function buildWheelbarrow() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.2, 1.35, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const trayMat = new THREE.MeshStandardMaterial({ color: 0x35783a, roughness: 0.48, metalness: 0.24, side: THREE.DoubleSide });
    const ashMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b08654", { seed: 917 }), roughness: 0.86 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.52, metalness: 0.62 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.88 });
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#513a24", { seed: 918 }), roughness: 0.95 });

    // Front wheel
    const wheel = buildLuggedWheel(0.18, 0.055, 12, tireMat, steelMat, steelMat);
    wheel.position.set(0, GROUND_Y + 0.23, 0.54);
    group.add(wheel);

    // Pair of long ash handles angled from rear grips to wheel axle
    for (const sx of [-1, 1]) {
      const hPts = [
        new THREE.Vector3(sx * 0.28, GROUND_Y + 0.58, -0.76),
        new THREE.Vector3(sx * 0.22, GROUND_Y + 0.44, -0.18),
        new THREE.Vector3(sx * 0.13, GROUND_Y + 0.24, 0.56)
      ];
      const handleGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hPts), 14, 0.025, 8, false);
      group.add(new THREE.Mesh(handleGeo, ashMat));

      // Rear steel support leg resting squarely at GROUND_Y
      const legPts = [
        new THREE.Vector3(sx * 0.24, GROUND_Y + 0.44, -0.24),
        new THREE.Vector3(sx * 0.26, GROUND_Y + 0.03, -0.34),
        new THREE.Vector3(sx * 0.22, GROUND_Y + 0.03, -0.14),
        new THREE.Vector3(sx * 0.20, GROUND_Y + 0.36, -0.02)
      ];
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(legPts), 12, 0.016, 8, false), steelMat));
    }

    // Flared trapezoidal deep metal tub
    const tubPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      tubPts.push(new THREE.Vector2(0.22 + t * 0.22, t * 0.32));
    }
    const tubGeo = new THREE.LatheGeometry(tubPts, 4);
    tubGeo.rotateY(Math.PI * 0.25);
    tubGeo.scale(1.05, 1.0, 1.48);
    const tub = new THREE.Mesh(tubGeo, trayMat);
    tub.position.set(0, GROUND_Y + 0.36, 0.08);
    tub.rotation.x = 0.08;
    group.add(tub);

    // Mound of rich dark garden soil inside tray
    const dirtMound = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), soilMat);
    dirtMound.scale.set(0.92, 0.38, 1.28);
    dirtMound.position.set(0, GROUND_Y + 0.62, 0.08);
    group.add(dirtMound);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 5. HAY BALES & PITCHFORK (Stacked & Rolled Forage)
  // =========================================================================
  function buildHayBale() {
    const group = new THREE.Group();
    const pad = H.createTerrainPad(1.5, 1.5, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.24,
      roundness: 0.65
    });
    group.add(pad);

    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTexture(919), roughness: 0.94 });
    const twineMat = new THREE.MeshStandardMaterial({ color: 0x9c6c30, roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a47949", { seed: 920 }), roughness: 0.86 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x727880, roughness: 0.38, metalness: 0.72 });

    // Large cylindrical rolled hay bale
    const roundBale = makeCyl(0.48, 0.48, 0.86, 22, strawMat, -0.35, GROUND_Y + 0.48, -0.15);
    roundBale.rotation.z = Math.PI * 0.5;
    roundBale.rotation.y = 0.25;
    group.add(roundBale);
    for (const s of [-0.28, 0, 0.28]) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.482, 0.010, 6, 24), twineMat);
      wrap.position.set(-0.35 + Math.cos(0.25) * s, GROUND_Y + 0.48, -0.15 - Math.sin(0.25) * s);
      wrap.rotation.y = Math.PI * 0.5 + 0.25;
      group.add(wrap);
    }

    // Stacked golden rectangular bales with twine straps
    function addRectBale(x, y, z, ry) {
      const b = new THREE.Group();
      b.add(makeBox(0.48, 0.34, 0.84, strawMat));
      for (const tz of [-0.22, 0.22]) {
        b.add(makeBox(0.495, 0.355, 0.014, twineMat, 0, 0, tz));
      }
      const wr = H.mulberry32(Math.round(x * 700 + y * 900 + z * 500 + 33));
      const wGeo = window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(0.0020, 0.0011, 0.13, 4)) : new THREE.CylinderGeometry(0.0020, 0.0011, 0.13, 4);
      const wMat = new THREE.MeshStandardMaterial({ color: 0xdfb95c, roughness: 0.90 });
      const wInst = new THREE.InstancedMesh(wGeo, wMat, 68);
      const wd = new THREE.Object3D();
      for (let i = 0; i < 68; i++) {
        const side = i % 4;
        let wx, wy, wz;
        if (side < 2) {
          wx = (side === 0 ? 0.24 : -0.24);
          wy = (wr() - 0.5) * 0.30;
          wz = (wr() - 0.5) * 0.78;
        } else {
          wx = (wr() - 0.5) * 0.44;
          wy = (wr() - 0.5) * 0.30;
          wz = (side === 2 ? 0.42 : -0.42);
        }
        wd.position.set(wx, wy, wz);
        if (side < 2) wd.rotation.set(Math.PI * 0.5 + (wr() - 0.5) * 0.7, (wr() - 0.5) * 0.45, (wr() - 0.5) * 0.42);
        else wd.rotation.set((wr() - 0.5) * 0.45, (wr() - 0.5) * 0.45, Math.PI * 0.5 + (wr() - 0.5) * 0.7);
        wd.scale.set(1, 0.65 + wr() * 0.85, 1);
        wd.updateMatrix();
        wInst.setMatrixAt(i, wd.matrix);
      }
      wInst.instanceMatrix.needsUpdate = true;
      b.add(wInst);
      b.position.set(x, y, z);
      b.rotation.y = ry;
      group.add(b);
    }
    addRectBale(0.46, GROUND_Y + 0.17, 0.18, 0.14);
    addRectBale(0.42, GROUND_Y + 0.17, -0.36, -0.06);
    addRectBale(0.44, GROUND_Y + 0.51, -0.08, 0.32);

    // 4-tine steel pitchfork planted upright in top square bale
    const forkGroup = new THREE.Group();
    forkGroup.position.set(0.46, GROUND_Y + 0.62, -0.04);
    forkGroup.rotation.set(0.18, 0.2, -0.15);
    forkGroup.add(makeCyl(0.018, 0.020, 1.15, 8, woodMat, 0, 0.55, 0));
    // Curved steel fork head + 4 tines
    forkGroup.add(makeBox(0.26, 0.026, 0.026, steelMat, 0, 0.02, 0));
    for (const tx of [-0.11, -0.036, 0.036, 0.11]) {
      const tinePts = [
        new THREE.Vector3(tx, 0.02, 0),
        new THREE.Vector3(tx, -0.10, 0.035),
        new THREE.Vector3(tx, -0.24, 0.045)
      ];
      forkGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tinePts), 8, 0.008, 6, false), steelMat));
    }
    group.add(forkGroup);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. SCARECROW (Classic Cross-Post Flannel & Straw Field Guardian)
  // =========================================================================
  function buildScarecrow() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.25, 1.25, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.68,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#5e452b", { seed: 921 }), roughness: 0.95 })
    });
    group.add(pad);

    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6b4a2e", { seed: 922 }), roughness: 0.90 });
    const shirtTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#b52f24";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(25, 22, 24, 0.45)";
      for (let i = 0; i < w; i += 32) ctx.fillRect(i, 0, 12, h);
      for (let j = 0; j < h; j += 32) ctx.fillRect(0, j, w, 12);
      ctx.fillStyle = "rgba(245, 220, 160, 0.25)";
      for (let i = 16; i < w; i += 32) ctx.fillRect(i, 0, 4, h);
    });
    const shirtMat = new THREE.MeshStandardMaterial({ map: shirtTex, roughness: 0.90 });
    const denimMat = new THREE.MeshStandardMaterial({ color: 0x385278, roughness: 0.90 });
    const burlapMat = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(923, "#cbb07c"), roughness: 0.92 });
    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTexture(924), roughness: 0.94 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x8c2820, roughness: 0.88 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.85 });

    // Wooden post anchored cleanly into ground
    group.add(makeCyl(0.045, 0.055, 1.68, 10, woodMat, 0, GROUND_Y + 0.78, 0));

    const figurePivot = new THREE.Group();
    figurePivot.position.set(0, GROUND_Y + 0.78, 0);
    group.add(figurePivot);
    idleParts.push({ mesh: figurePivot, axis: "z", base: 0, freq: 1.5, amp: 0.035, phase: 0.4 });

    // Crossbar arms
    const bar = makeCyl(0.034, 0.034, 1.48, 8, woodMat, 0, 0.56, 0);
    bar.rotation.z = Math.PI * 0.5;
    figurePivot.add(bar);

    // Flannel torso & stretched coat sleeves
    figurePivot.add(makeCyl(0.18, 0.23, 0.58, 12, shirtMat, 0, 0.34, 0));
    const sleeves = makeCyl(0.10, 0.10, 1.18, 10, shirtMat, 0, 0.54, 0);
    sleeves.rotation.z = Math.PI * 0.5;
    figurePivot.add(sleeves);
    figurePivot.add(makeBox(0.14, 0.14, 0.02, denimMat, 0.09, 0.34, 0.19)); // pocket patch

    // Denim legs hanging slightly down along post
    for (const sx of [-1, 1]) {
      const leg = makeCyl(0.085, 0.075, 0.42, 10, denimMat, sx * 0.10, -0.08, 0);
      leg.rotation.z = sx * 0.08;
      figurePivot.add(leg);
    }

    // Rope belt + straw tufts bursting from cuffs & hem
    const ropeBelt = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 20), strawMat);
    ropeBelt.rotation.x = Math.PI * 0.5;
    ropeBelt.position.set(0, 0.14, 0);
    figurePivot.add(ropeBelt);
    for (const sx of [-1, 1]) {
      const hand = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 10), strawMat);
      hand.rotation.z = -sx * Math.PI * 0.5;
      hand.position.set(sx * 0.66, 0.54, 0);
      figurePivot.add(hand);
    }

    // Burlap sack head with button eyes + stitched grin
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 14), burlapMat);
    head.scale.set(0.95, 1.05, 0.95);
    head.position.set(0, 0.78, 0);
    figurePivot.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 10), darkMat);
      eye.rotation.x = Math.PI * 0.5;
      eye.position.set(sx * 0.06, 0.81, 0.16);
      figurePivot.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 6), strawMat);
    nose.rotation.x = Math.PI * 0.5;
    nose.position.set(0, 0.77, 0.18);
    figurePivot.add(nose);

    // Wide conical woven straw hat with red ribbon
    const brim = makeCyl(0.42, 0.44, 0.035, 24, strawMat, 0, 0.90, 0);
    brim.rotation.x = -0.10;
    figurePivot.add(brim);
    const crown = makeCyl(0.09, 0.19, 0.24, 18, strawMat, 0, 1.02, -0.01);
    crown.rotation.x = -0.10;
    figurePivot.add(crown);
    const band = makeCyl(0.196, 0.196, 0.045, 18, bandMat, 0, 0.94, 0);
    band.rotation.x = -0.10;
    figurePivot.add(band);

    // Decorative wheat sheaf beside post base
    const sheaf = makeCyl(0.11, 0.14, 0.44, 12, strawMat, 0.44, GROUND_Y + 0.22, 0.28);
    group.add(sheaf);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 7. STONE WATER WELL (Fieldstone Base, Windlass Roof & Rope Bucket)
  // =========================================================================
  function buildWaterWell() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.45, 1.45, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.25,
      roundness: 0.65
    });
    group.add(pad);

    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#88847b", { seed: 925, rows: 6, cols: 8, repX: 4, repY: 2 }), roughness: 0.92 });
    const timberMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6e4c2e", { seed: 926 }), roughness: 0.88 });
    const shingleMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#4f3827", { seed: 927 }), roughness: 0.88 });
    const waterMat = new THREE.MeshStandardMaterial({ map: H.makeWaterTexture("#23687a", { seed: 928 }), roughness: 0.16, metalness: 0.12 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb6955a, roughness: 0.92 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c2e32, roughness: 0.50, metalness: 0.65 });

    // Thick ring masonry wall (solid lathe cross-section with hollow water basin inside!)
    const wallPts = [
      new THREE.Vector2(0.42, 0.0),
      new THREE.Vector2(0.68, 0.0),
      new THREE.Vector2(0.68, 0.72),
      new THREE.Vector2(0.71, 0.74),
      new THREE.Vector2(0.71, 0.80),
      new THREE.Vector2(0.44, 0.80),
      new THREE.Vector2(0.44, 0.15),
      new THREE.Vector2(0.01, 0.15)
    ];
    const wellMesh = new THREE.Mesh(new THREE.LatheGeometry(wallPts, 32), stoneMat);
    wellMesh.position.y = GROUND_Y - 0.02;
    group.add(wellMesh);

    // Individual 3D coursed fieldstone ring blocks (6 courses x 18 stones) with mortar relief
    const wr = H.mulberry32(929);
    const blockGeo = window.HP ? window.HP.createDisplacedRock(0.5, 2, 929, 0.06, 0.10) : new THREE.DodecahedronGeometry(0.5, 1);
    const blockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 });
    const courses = 6, perCourse = 18;
    const stones = new THREE.InstancedMesh(blockGeo, blockMat, courses * perCourse);
    stones.castShadow = true;
    stones.receiveShadow = true;
    const sd = new THREE.Object3D();
    const sc = new THREE.Color();
    let si = 0;
    for (let cr = 0; cr < courses; cr++) {
      const cy = GROUND_Y + 0.055 + cr * 0.112;
      const off = (cr % 2) * (Math.PI / perCourse);
      for (let k = 0; k < perCourse; k++) {
        const a = (k / perCourse) * Math.PI * 2 + off + (wr() - 0.5) * 0.04;
        const rad = 0.655 + (wr() - 0.5) * 0.028;
        sd.position.set(Math.cos(a) * rad, cy + (wr() - 0.5) * 0.008, Math.sin(a) * rad);
        sd.rotation.set((wr() - 0.5) * 0.12, -a + (wr() - 0.5) * 0.08, (wr() - 0.5) * 0.10);
        sd.scale.set(0.115 + wr() * 0.032, 0.105 + wr() * 0.018, 0.225 + wr() * 0.032);
        sd.updateMatrix();
        stones.setMatrixAt(si, sd.matrix);
        const lum = 0.44 + wr() * 0.22;
        const moss = cr === 0 && wr() < 0.45 ? 0.06 : 0;
        sc.setRGB(lum, lum * (0.98 + moss), lum * 0.92);
        stones.setColorAt(si, sc);
        si++;
      }
    }
    stones.instanceMatrix.needsUpdate = true;
    stones.instanceColor.needsUpdate = true;
    group.add(stones);

    // Beveled radial stone coping cap wedges ringing the well lip
    const capGeo = window.HP ? window.HP.createBeveledBox(0.31, 0.088, 0.215, 0.018, 2) : new THREE.BoxGeometry(0.31, 0.088, 0.215);
    const caps = new THREE.InstancedMesh(capGeo, blockMat, 18);
    caps.castShadow = true;
    caps.receiveShadow = true;
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      sd.position.set(Math.cos(a) * 0.585, GROUND_Y + 0.76, Math.sin(a) * 0.585);
      sd.rotation.set((wr() - 0.5) * 0.02, -a, (wr() - 0.5) * 0.02);
      sd.scale.set(1, 1, 1);
      sd.updateMatrix();
      caps.setMatrixAt(k, sd.matrix);
      const lum = 0.54 + wr() * 0.14;
      sc.setRGB(lum, lum * 0.98, lum * 0.93);
      caps.setColorAt(k, sc);
    }
    caps.instanceMatrix.needsUpdate = true;
    caps.instanceColor.needsUpdate = true;
    group.add(caps);

    // Calm water inside the stone shaft
    const waterDisc = makeCyl(0.43, 0.43, 0.04, 20, waterMat, 0, GROUND_Y + 0.42, 0);
    group.add(waterDisc);

    // Twin upright timber roof posts + brace
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.11, 1.56, 0.11, timberMat, sx * 0.56, GROUND_Y + 1.04, 0));
    }

    // Windlass crank roller + coiled rope + hanging wooden bucket
    const roller = makeCyl(0.068, 0.068, 1.06, 12, timberMat, 0, GROUND_Y + 1.38, 0);
    roller.rotation.z = Math.PI * 0.5;
    group.add(roller);
    // Real 12-turn helical coiled hemp rope around windlass barrel
    const helixPts = [];
    const turns = 12, hSteps = 120;
    for (let i = 0; i <= hSteps; i++) {
      const t = i / hSteps;
      const a = t * turns * Math.PI * 2;
      const rx = -0.15 + t * 0.30;
      const rr = 0.079 + Math.sin(t * Math.PI) * 0.008;
      helixPts.push(new THREE.Vector3(rx, GROUND_Y + 1.38 + Math.cos(a) * rr, Math.sin(a) * rr));
    }
    const coilGeo = window.HP
      ? window.HP.raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 144, 0.0125, 9, false))
      : new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 96, 0.0125, 7, false);
    const coil = new THREE.Mesh(coilGeo, ropeMat);
    coil.castShadow = true;
    group.add(coil);

    // Crank handle on right side
    group.add(makeBox(0.04, 0.20, 0.04, ironMat, 0.66, GROUND_Y + 1.30, 0));
    const grip = makeCyl(0.024, 0.024, 0.16, 8, timberMat, 0.74, GROUND_Y + 1.22, 0);
    grip.rotation.z = Math.PI * 0.5;
    group.add(grip);

    // Vertical rope & bucket gently swaying inside opening
    const hangPivot = new THREE.Group();
    hangPivot.position.set(0, GROUND_Y + 1.38, 0);
    hangPivot.add(makeCyl(0.012, 0.012, 0.46, 6, ropeMat, 0, -0.23, 0));
    const bucket = makeCyl(0.13, 0.10, 0.22, 14, timberMat, 0, -0.52, 0);
    hangPivot.add(bucket);
    for (const [hy, hr] of [[-0.45, 0.125], [-0.58, 0.108]]) {
      const bh = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.0095, 10, 22), ironMat);
      bh.rotation.x = Math.PI * 0.5;
      bh.position.set(0, hy, 0);
      hangPivot.add(bh);
    }
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.006, 8, 22, Math.PI), ironMat);
    bail.position.set(0, -0.41, 0);
    hangPivot.add(bail);
    group.add(hangPivot);
    idleParts.push({ mesh: hangPivot, axis: "z", base: 0, freq: 1.4, amp: 0.04, phase: 0.5 });

    // Cedar shingle pitched canopy roof over well
    const roof = H.createGableRoof(1.38, 1.28, 0.62, 0.14, shingleMat, timberMat);
    roof.position.y = GROUND_Y + 1.78;
    group.add(roof);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 8. CAST-IRON WATER PUMP & BASIN (Hand Pitcher Pump + Timber Trough)
  // =========================================================================
  function buildWaterPump() {
    const group = new THREE.Group();
    const idleParts = [];

    const pad = H.createTerrainPad(1.35, 1.45, {
      topY: GROUND_Y,
      skirtY: -0.08,
      bevel: 0.22,
      roundness: 0.65
    });
    group.add(pad);

    const ironRed = new THREE.MeshStandardMaterial({ color: 0xa42420, roughness: 0.50, metalness: 0.35 });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x26282d, roughness: 0.48, metalness: 0.58 });
    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7d5837", { seed: 929 }), roughness: 0.88 });
    const barrelMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6e4b2e", { seed: 930 }), roughness: 0.88 });
    const waterMat = new THREE.MeshStandardMaterial({ map: H.makeWaterTexture("#2f7e8e", { seed: 931 }), roughness: 0.14, metalness: 0.12, transparent: true, opacity: 0.88 });

    // Plank deck base above well pipe
    group.add(makeBox(1.05, 0.09, 1.15, woodMat, 0, GROUND_Y + 0.045, -0.06));

    // Classic pitcher hand pump body (-Z behind half-barrel catch basin)
    const pumpZ = -0.34;
    group.add(makeCyl(0.14, 0.18, 0.08, 14, darkIron, 0, GROUND_Y + 0.13, pumpZ));
    group.add(makeCyl(0.068, 0.082, 0.72, 14, ironRed, 0, GROUND_Y + 0.52, pumpZ));
    group.add(makeCyl(0.11, 0.085, 0.24, 14, ironRed, 0, GROUND_Y + 0.96, pumpZ));
    group.add(makeCyl(0.13, 0.13, 0.05, 14, ironRed, 0, GROUND_Y + 1.09, pumpZ));

    // Curved forward spout extending over barrel center
    const spoutPts = [
      new THREE.Vector3(0, GROUND_Y + 0.88, pumpZ + 0.06),
      new THREE.Vector3(0, GROUND_Y + 0.84, pumpZ + 0.28),
      new THREE.Vector3(0, GROUND_Y + 0.76, pumpZ + 0.40)
    ];
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spoutPts), 10, 0.032, 10, false), ironRed));

    // Animated pumping lever handle
    const handlePivot = new THREE.Group();
    handlePivot.position.set(0, GROUND_Y + 1.08, pumpZ - 0.06);
    const armPts = [
      new THREE.Vector3(0, 0.02, 0.08),
      new THREE.Vector3(0, -0.02, -0.22),
      new THREE.Vector3(0, -0.18, -0.44),
      new THREE.Vector3(0, -0.32, -0.52)
    ];
    handlePivot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(armPts), 12, 0.022, 8, false), darkIron));
    handlePivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), darkIron).translateZ(-0.52).translateY(-0.33));
    group.add(handlePivot);
    idleParts.push({ mesh: handlePivot, axis: "x", base: 0, freq: 2.2, amp: 0.14, phase: 0 });

    // Clear water stream falling from spout all the way into catch basin water
    group.add(makeCyl(0.017, 0.024, 0.42, 8, waterMat, 0, GROUND_Y + 0.56, pumpZ + 0.40));

    // Half-barrel wooden catch tub filled with fresh water
    const tubPts = [
      new THREE.Vector2(0.01, 0.04),
      new THREE.Vector2(0.32, 0.04),
      new THREE.Vector2(0.35, 0.22),
      new THREE.Vector2(0.33, 0.42),
      new THREE.Vector2(0.29, 0.42),
      new THREE.Vector2(0.28, 0.08),
      new THREE.Vector2(0.01, 0.08)
    ];
    const tub = new THREE.Mesh(new THREE.LatheGeometry(tubPts, 20), barrelMat);
    tub.position.set(0, GROUND_Y + 0.02, 0.20);
    group.add(tub);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.014, 8, 22), darkIron);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.set(0, GROUND_Y + 0.32, 0.20);
    group.add(hoop);
    group.add(makeCyl(0.30, 0.30, 0.04, 18, waterMat, 0, GROUND_Y + 0.36, 0.20));

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  Object.assign(window.ELEMENT_SPECIES, {
    tractor: {
      name: "Tractor",
      latin: "Row-Crop Diesel Tractor",
      color: "#b8241c",
      sub: "Machinery · Classic Lug-Wheel Tractor",
      camera: { theta: 0.55, phi: 1.24, radius: 4.4, target: [0, 0.85, 0] },
      build: buildTractor
    },
    plow: {
      name: "Plow",
      latin: "3-Bottom Moldboard Plow",
      color: "#296a38",
      sub: "Implement · Curved Steel Shares & Coulters",
      camera: { theta: 0.58, phi: 1.20, radius: 4.2, target: [0, 0.58, 0] },
      build: buildPlow
    },
    wagon: {
      name: "Harvest Wagon",
      latin: "Spoked-Wheel Timber Wagon",
      color: "#875b36",
      sub: "Transport · Flatbed Crop & Hay Wagon",
      camera: { theta: 0.52, phi: 1.22, radius: 4.8, target: [0, 0.72, 0] },
      build: buildWagon
    },
    wheelbarrow: {
      name: "Wheelbarrow",
      latin: "Single-Wheel Steel Cart",
      color: "#35783a",
      sub: "Tool · Deep Tray & Ash Handles",
      camera: { theta: 0.52, phi: 1.22, radius: 3.1, target: [0, 0.48, 0] },
      build: buildWheelbarrow
    },
    hay_bale: {
      name: "Hay Bales",
      latin: "Rolled & Stacked Bales + Fork",
      color: "#d9af43",
      sub: "Forage · Twine-Bound Straw & Pitchfork",
      camera: { theta: 0.48, phi: 1.22, radius: 4.1, target: [0, 0.76, 0] },
      build: buildHayBale
    },
    scarecrow: {
      name: "Scarecrow",
      latin: "Flannel & Straw Field Guard",
      color: "#b52f24",
      sub: "Field Guardian · Burlap Head & Straw Hat",
      camera: { theta: 0.36, phi: 1.24, radius: 3.6, target: [0, 0.95, 0] },
      build: buildScarecrow
    },
    water_well: {
      name: "Water Well",
      latin: "Fieldstone Windlass Well",
      color: "#88847b",
      sub: "Utility · Stone Ring, Canopy & Bucket",
      camera: { theta: 0.42, phi: 1.24, radius: 4.8, target: [0, 1.18, 0] },
      build: buildWaterWell
    },
    water_pump: {
      name: "Water Pump",
      latin: "Cast-Iron Pitcher Pump",
      color: "#a42420",
      sub: "Utility · Hand Pump & Catch Barrel",
      camera: { theta: 0.46, phi: 1.22, radius: 3.4, target: [0, 0.68, 0] },
      build: buildWaterPump
    }
  });
})();

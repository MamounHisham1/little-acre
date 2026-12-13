(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const GROUND_Y = H.GROUND_Y;

  // ---------- Shared Materials & Texture Builders ----------
  function makePlankMat(hex, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: H.makePlankTexture(hex, opts),
      roughness: opts.roughness ?? 0.88,
      metalness: 0.0
    });
  }

  function makeShingleMat(hex, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: H.makeShingleTexture(hex, opts),
      roughness: opts.roughness ?? 0.91,
      metalness: 0.0
    });
  }

  function makeStoneMat(hex, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: H.makeStoneTexture(hex, opts),
      roughness: opts.roughness ?? 0.92,
      metalness: 0.0
    });
  }

  function makeSoilMat(hex, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: H.makeSoilTexture(hex, opts),
      roughness: opts.roughness ?? 0.94,
      metalness: 0.0
    });
  }

  function makeMatteMat(hex, roughness = 0.88) {
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness: 0.0
    });
  }

  function makeWireMeshMat() {
    const tex = H.makeCanvasTex(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = "rgba(210, 222, 226, 0.28)";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "rgba(48, 56, 60, 0.85)";
        ctx.lineWidth = 2.2;
        const step = 16;
        for (let i = -h; i < w + h; i += step) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + h, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(i + h, 0);
          ctx.lineTo(i, h);
          ctx.stroke();
        }
      },
      4,
      2
    );
    return new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.35
    });
  }

  // ---------- Reusable Structural & Prop Helpers ----------
  function createGableInfill(width, height, depth, mat) {
    const shape = new THREE.Shape();
    shape.moveTo(-width * 0.5, -0.02);
    shape.lineTo(0, height);
    shape.lineTo(width * 0.5, -0.02);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth * 0.5);
    return new THREE.Mesh(geo, mat);
  }

  function createHayBale(w, h, d, hayMat, twineMat) {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hayMat);
    grp.add(body);
    if (twineMat) {
      const bandGeo = new THREE.BoxGeometry(0.018, h + 0.008, d + 0.008);
      for (const sx of [-0.26, 0.26]) {
        const band = new THREE.Mesh(bandGeo, twineMat);
        band.position.x = sx * w;
        grp.add(band);
      }
    }
    return grp;
  }

  function createWoodenBarrel(radius, height, woodMat, bandMat) {
    const grp = new THREE.Group();
    const pts = [];
    const segs = 7;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = (t - 0.5) * height;
      const bulge = 1.0 + 0.14 * Math.sin(t * Math.PI);
      pts.push(new THREE.Vector2(radius * bulge, y));
    }
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), woodMat);
    grp.add(body);

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.02, 16), woodMat);
    lid.position.y = height * 0.48;
    grp.add(lid);

    if (bandMat) {
      for (const frac of [-0.34, 0.34]) {
        const ringR = radius * (1.0 + 0.14 * Math.sin((frac + 0.5) * Math.PI)) + 0.006;
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(ringR, ringR, 0.032, 16, 1, true), bandMat);
        hoop.position.y = frac * height;
        grp.add(hoop);
      }
    }
    return grp;
  }

  function createWallLantern(ironMat, glowMat) {
    const grp = new THREE.Group();
    const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.02), ironMat);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.11), ironMat);
    arm.position.set(0, 0.04, 0.055);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.06, 6), ironMat);
    cap.position.set(0, 0.01, 0.10);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.035, 0.02, 6), ironMat);
    base.position.set(0, -0.10, 0.10);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.030, 0.085, 6), glowMat);
    bulb.position.set(0, -0.05, 0.10);
    grp.add(backplate, arm, cap, base, bulb);
    return grp;
  }

  function createSlattedCrate(w, h, d, woodMat) {
    const grp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.025, d), woodMat);
    base.position.y = 0.0125;
    grp.add(base);

    const postGeo = new THREE.BoxGeometry(0.03, h, 0.03);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(postGeo, woodMat);
        p.position.set(sx * (w * 0.5 - 0.018), h * 0.5, sz * (d * 0.5 - 0.018));
        grp.add(p);
      }
    }

    const slats = 3;
    const slatH = (h - 0.05) / slats;
    const xSlatGeo = new THREE.BoxGeometry(w, slatH * 0.72, 0.016);
    const zSlatGeo = new THREE.BoxGeometry(0.016, slatH * 0.72, d);
    for (let i = 0; i < slats; i++) {
      const sy = 0.04 + (i + 0.5) * slatH;
      for (const sz of [-1, 1]) {
        const s = new THREE.Mesh(xSlatGeo, woodMat);
        s.position.set(0, sy, sz * (d * 0.5 - 0.008));
        grp.add(s);
      }
      for (const sx of [-1, 1]) {
        const s = new THREE.Mesh(zSlatGeo, woodMat);
        s.position.set(sx * (w * 0.5 - 0.008), sy, 0);
        grp.add(s);
      }
    }
    return grp;
  }

  function createStrawTuft(r, hayMat) {
    const grp = new THREE.Group();
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 0.04, 8), hayMat);
    mound.scale.set(1.2, 1, 0.9);
    grp.add(mound);
    for (let i = 0; i < 6; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14 + r() * 0.10, 0.012, 0.022), hayMat);
      blade.position.set((r() - 0.5) * 0.12, 0.018 + r() * 0.01, (r() - 0.5) * 0.10);
      blade.rotation.set((r() - 0.5) * 0.25, r() * Math.PI, (r() - 0.5) * 0.25);
      grp.add(blade);
    }
    return grp;
  }

  // =====================================================================
  // 1. CHICKEN COOP (`coop`)
  // =====================================================================
  window.PLACE_SPECIES.coop = {
    camera: { theta: 0.44, phi: 1.22, radius: 5.4, target: [0, 0.90, 0] },
    build() {
      const group = new THREE.Group();
      const rand = H.mulberry32(1101);

      // Ground pad + warm straw-strewn earth yard inside the run
      const pad = H.createTerrainPad(2.3, 2.1, { topY: GROUND_Y, bumpAmp: 0.012, seed: 101 });
      group.add(pad);

      const earthMat = makeSoilMat("#7d5b38", { seed: 102, repX: 2, repY: 2 });
      const runEarth = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.03, 1.44), earthMat);
      runEarth.position.set(0.54, GROUND_Y + 0.002, 0.0);
      group.add(runEarth);

      // Materials (matte wood & shingles)
      const cedarWallMat = makePlankMat("#a86b3e", { horizontal: true, boards: 7, seed: 103 });
      const darkTrimMat = makePlankMat("#5e3920", { horizontal: false, boards: 4, seed: 104 });
      const shingleMat = makeShingleMat("#6a422b", { rows: 10, cols: 8, seed: 105 });
      const glassMat = makeMatteMat("#2b2620", 0.55);
      const hayMat = makeMatteMat("#d8b658", 0.92);
      const ironMat = new THREE.MeshStandardMaterial({ color: "#36393d", roughness: 0.48, metalness: 0.65 });
      const feederMetalMat = new THREE.MeshStandardMaterial({ color: "#b6bec4", roughness: 0.42, metalness: 0.55 });
      const redMetalMat = new THREE.MeshStandardMaterial({ color: "#b53328", roughness: 0.50, metalness: 0.25 });
      const waterMat = new THREE.MeshStandardMaterial({
        map: H.makeWaterTexture("#3b8594", { seed: 106 }),
        roughness: 0.20,
        metalness: 0.05
      });
      const wireMat = makeWireMeshMat();

      // Elevated cedar-plank coop house on 4 sturdy timber legs (floor y = 0.55)
      const coopX = -0.82;
      const coopZ = 0.0;
      const coopW = 1.16;
      const coopD = 1.22;
      const floorY = 0.55;
      const wallH = 0.80;

      const coopGrp = new THREE.Group();
      coopGrp.position.set(coopX, 0, coopZ);
      group.add(coopGrp);

      // 4 sturdy timber legs + cross stretchers
      const legGeo = new THREE.BoxGeometry(0.095, floorY - GROUND_Y + 0.08, 0.095);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(legGeo, darkTrimMat);
          leg.position.set(sx * (coopW * 0.5 - 0.07), (GROUND_Y + floorY) * 0.5 - 0.02, sz * (coopD * 0.5 - 0.07));
          coopGrp.add(leg);
        }
      }
      // Leg braces
      for (const sz of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(coopW - 0.14, 0.055, 0.045), darkTrimMat);
        brace.position.set(0, GROUND_Y + 0.14, sz * (coopD * 0.5 - 0.07));
        coopGrp.add(brace);
      }

      // Floor deck
      const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(coopW + 0.04, 0.06, coopD + 0.04), darkTrimMat);
      floorDeck.position.y = floorY;
      coopGrp.add(floorDeck);

      // Solid coop body + watertight gable infill + corner posts
      const body = new THREE.Mesh(new THREE.BoxGeometry(coopW, wallH, coopD), cedarWallMat);
      body.position.y = floorY + 0.03 + wallH * 0.5;
      coopGrp.add(body);

      const eaveY = floorY + 0.03 + wallH;
      const roofH = 0.46;
      const gableFill = createGableInfill(coopW, roofH - 0.02, coopD, cedarWallMat);
      gableFill.position.y = eaveY;
      coopGrp.add(gableFill);

      const cornerGeo = new THREE.BoxGeometry(0.065, wallH + 0.04, 0.065);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(cornerGeo, darkTrimMat);
          post.position.set(sx * (coopW * 0.5 - 0.01), floorY + 0.03 + wallH * 0.5, sz * (coopD * 0.5 - 0.01));
          coopGrp.add(post);
        }
      }

      // Pitched cedar shingle roof
      const roof = H.createGableRoof(coopW, coopD, roofH, 0.14, shingleMat, darkTrimMat);
      roof.position.y = eaveY;
      coopGrp.add(roof);

      // Front (+Z) framed coop window + louver vent in gable
      const frontWin = H.createFramedWindow(0.32, 0.28, darkTrimMat, glassMat);
      frontWin.position.set(0.22, floorY + 0.52, coopD * 0.5 + 0.015);
      coopGrp.add(frontWin);

      const gableVent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.04), darkTrimMat);
      gableVent.position.set(0, eaveY + 0.18, coopD * 0.5);
      coopGrp.add(gableVent);

      // Hinged side nesting box bump-out with lift-lid (on +Z side facing camera for crisp visibility)
      const nestBox = new THREE.Group();
      nestBox.position.set(-0.24, floorY + 0.24, coopD * 0.5 + 0.15);
      const nestBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.30), cedarWallMat);
      nestBox.add(nestBody);

      // Sloped hinged lift-lid
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 0.34), shingleMat);
      lid.position.set(0, 0.19, 0.01);
      lid.rotation.x = 0.20;
      nestBox.add(lid);

      // Divider trim & 2 iron strap hinges
      const nestDiv = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.31), darkTrimMat);
      nestDiv.position.set(0, 0, 0);
      nestBox.add(nestDiv);
      for (const hx of [-0.18, 0.18]) {
        const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.10), ironMat);
        hinge.position.set(hx, 0.21, -0.07);
        hinge.rotation.x = 0.20;
        nestBox.add(hinge);
      }
      coopGrp.add(nestBox);

      // Small arched chicken pop-hole door on +X wall facing the run + cleated wooden ramp
      const popDoorGrp = new THREE.Group();
      popDoorGrp.position.set(coopW * 0.5 + 0.01, floorY + 0.22, 0.06);
      const popDark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.30, 0.28), makeMatteMat("#1a1410", 0.95));
      const popArch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12),
        makeMatteMat("#1a1410", 0.95)
      );
      popArch.rotation.z = Math.PI * 0.5;
      popArch.position.y = 0.14;
      popDoorGrp.add(popDark, popArch);

      // Pop-hole frame
      for (const sz of [-0.155, 0.155]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.04), darkTrimMat);
        jamb.position.z = sz;
        popDoorGrp.add(jamb);
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.35), darkTrimMat);
      header.position.y = 0.25;
      popDoorGrp.add(header);
      // Slide-up wooden pop door slightly raised
      const slideDoor = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.25), cedarWallMat);
      slideDoor.position.set(0.015, 0.22, 0);
      popDoorGrp.add(slideDoor);
      coopGrp.add(popDoorGrp);

      // Cleated wooden ramp descending cleanly from pop-hole threshold down to run yard
      const rampStart = new THREE.Vector3(coopX + coopW * 0.5 + 0.01, floorY + 0.04, 0.06);
      const rampEnd = new THREE.Vector3(0.38, GROUND_Y + 0.025, 0.06);
      const rdx = rampEnd.x - rampStart.x;
      const rdy = rampEnd.y - rampStart.y;
      const rampLen = Math.hypot(rdx, rdy);
      const rampAng = Math.atan2(rdy, rdx);

      const rampGrp = new THREE.Group();
      rampGrp.position.set((rampStart.x + rampEnd.x) * 0.5, (rampStart.y + rampEnd.y) * 0.5, rampStart.z);
      rampGrp.rotation.z = rampAng;
      const rampBoard = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.032, 0.26), cedarWallMat);
      rampGrp.add(rampBoard);
      for (let c = 0; c < 6; c++) {
        const cx = -rampLen * 0.4 + (c / 5) * rampLen * 0.8;
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.024, 0.24), darkTrimMat);
        cleat.position.set(cx, 0.024, 0);
        rampGrp.add(cleat);
      }
      group.add(rampGrp);

      // Attached timber-framed fenced poultry run alongside the coop (x = -0.24 .. +1.34, z = -0.68 .. +0.68)
      const runMinX = -0.24;
      const runMaxX = 1.34;
      const runMinZ = -0.68;
      const runMaxZ = 0.68;
      const runH = 0.86;
      const runMidX = (runMinX + runMaxX) * 0.5;
      const runLenX = runMaxX - runMinX;
      const runLenZ = runMaxZ - runMinZ;

      const wirePanels = [];
      function addRunPost(x, z) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.065, runH + 0.04, 0.065), darkTrimMat);
        post.position.set(x, GROUND_Y + runH * 0.5, z);
        group.add(post);
      }
      addRunPost(runMinX, runMinZ);
      addRunPost(runMidX, runMinZ);
      addRunPost(runMaxX, runMinZ);
      addRunPost(runMaxX, 0);
      addRunPost(runMaxX, runMaxZ);
      addRunPost(0.32, runMaxZ); // Gate hinge post
      addRunPost(runMinX, runMaxZ);

      // Top & bottom timber rails around the run
      function addRail(x0, z0, x1, z1, y) {
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, len), darkTrimMat);
        rail.position.set((x0 + x1) * 0.5, y, (z0 + z1) * 0.5);
        rail.rotation.y = Math.atan2(dx, dz);
        group.add(rail);
      }
      const railTopY = GROUND_Y + runH - 0.03;
      const railBotY = GROUND_Y + 0.06;
      for (const ry of [railBotY, railTopY]) {
        addRail(runMinX, runMinZ, runMaxX, runMinZ, ry);
        addRail(runMaxX, runMinZ, runMaxX, runMaxZ, ry);
        addRail(runMinX, runMaxZ, 0.32, runMaxZ, ry);
        addRail(0.84, runMaxZ, runMaxX, runMaxZ, ry);
      }
      // Roof predator mesh cross-rafters over the run
      for (const rx of [runMinX + 0.4, runMidX, runMaxX - 0.3]) {
        addRail(rx, runMinZ, rx, runMaxZ, railTopY);
      }

      // Semi-transparent wire mesh walls & top cover
      function addWireWall(w, h, x, y, z, ry, rx = 0) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wireMat);
        mesh.position.set(x, y, z);
        mesh.rotation.y = ry;
        mesh.rotation.x = rx;
        group.add(mesh);
        wirePanels.push(mesh);
      }
      addWireWall(runLenX, runH - 0.08, runMidX, GROUND_Y + runH * 0.5, runMinZ, 0);
      addWireWall(runLenZ, runH - 0.08, runMaxX, GROUND_Y + runH * 0.5, 0, Math.PI * 0.5);
      addWireWall(0.56, runH - 0.08, (runMinX + 0.32) * 0.5, GROUND_Y + runH * 0.5, runMaxZ, 0);
      addWireWall(0.50, runH - 0.08, (0.84 + runMaxX) * 0.5, GROUND_Y + runH * 0.5, runMaxZ, 0);
      addWireWall(runLenX, runLenZ, runMidX, railTopY + 0.01, 0, 0, -Math.PI * 0.5);

      // Hinged wire gate frame on front (+Z) of run (between x = 0.32 and x = 0.84)
      const gatePostRight = new THREE.Mesh(new THREE.BoxGeometry(0.055, runH + 0.04, 0.055), darkTrimMat);
      gatePostRight.position.set(0.84, GROUND_Y + runH * 0.5, runMaxZ);
      group.add(gatePostRight);

      const gateGrp = new THREE.Group();
      gateGrp.position.set(0.33, GROUND_Y, runMaxZ);
      gateGrp.rotation.y = -0.18; // Slightly ajar to show hinges/frame clearly
      const gateW = 0.50;
      const gateH = runH - 0.08;
      const gTop = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.04, 0.035), darkTrimMat);
      gTop.position.set(gateW * 0.5, gateH, 0);
      const gBot = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.04, 0.035), darkTrimMat);
      gBot.position.set(gateW * 0.5, 0.06, 0);
      const gLeft = new THREE.Mesh(new THREE.BoxGeometry(0.04, gateH - 0.04, 0.035), darkTrimMat);
      gLeft.position.set(0.02, gateH * 0.5 + 0.02, 0);
      const gRight = new THREE.Mesh(new THREE.BoxGeometry(0.04, gateH - 0.04, 0.035), darkTrimMat);
      gRight.position.set(gateW - 0.02, gateH * 0.5 + 0.02, 0);
      const gLatch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.05), ironMat);
      gLatch.position.set(gateW - 0.01, gateH * 0.55, 0.02);
      const gWire = new THREE.Mesh(new THREE.PlaneGeometry(gateW - 0.06, gateH - 0.08), wireMat);
      gWire.position.set(gateW * 0.5, gateH * 0.5 + 0.02, 0);
      wirePanels.push(gWire);
      gateGrp.add(gTop, gBot, gLeft, gRight, gLatch, gWire);
      group.add(gateGrp);

      // Metal hanging bell feeder inside run
      const feederGrp = new THREE.Group();
      feederGrp.position.set(0.76, GROUND_Y + 0.34, -0.22);
      const chainRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.52, 6), ironMat);
      chainRod.position.y = 0.25;
      const coneHopper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.13, 0.22, 14), feederMetalMat);
      coneHopper.position.y = 0.02;
      const panRim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.05, 16), redMetalMat);
      panRim.position.y = -0.10;
      const feedGrain = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 14), hayMat);
      feedGrain.position.y = -0.08;
      feederGrp.add(chainRod, coneHopper, panRim, feedGrain);
      group.add(feederGrp);

      // Waterer dish & inverted bell reservoir
      const watererGrp = new THREE.Group();
      watererGrp.position.set(1.06, GROUND_Y + 0.02, 0.28);
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.04, 16), redMetalMat);
      const trayWater = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.015, 16), waterMat);
      trayWater.position.y = 0.018;
      const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.20, 14), feederMetalMat);
      jug.position.y = 0.11;
      const jugCap = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.05, 14), feederMetalMat);
      jugCap.position.y = 0.235;
      watererGrp.add(tray, trayWater, jug, jugCap);
      group.add(watererGrp);

      // Scattered straw piles inside run
      const strawCoords = [
        [-0.02, -0.44], [0.46, -0.42], [0.98, -0.46],
        [0.14, 0.44], [0.64, 0.34], [1.10, -0.05]
      ];
      for (const [sx, sz] of strawCoords) {
        const tuft = createStrawTuft(rand, hayMat);
        tuft.position.set(sx, GROUND_Y + 0.025, sz);
        tuft.rotation.y = rand() * Math.PI * 2;
        group.add(tuft);
      }

      H.enableShadows(group);
      // Keep semi-transparent wire walls from casting heavy opaque shadows
      for (const wp of wirePanels) {
        wp.castShadow = false;
      }

      return { group, windClusters: [], windFruits: [], idleParts: [] };
    }
  };

  // =====================================================================
  // 2. HORSE STABLE (`stable`)
  // =====================================================================
  window.PLACE_SPECIES.stable = {
    camera: { theta: 0.38, phi: 1.24, radius: 6.8, target: [0, 1.10, 0] },
    build() {
      const group = new THREE.Group();
      const pad = H.createTerrainPad(2.7, 2.5, { topY: GROUND_Y, bumpAmp: 0.012, seed: 202 });
      group.add(pad);

      // Compacted tan sandy dirt apron in front of stable
      const apronMat = makeSoilMat("#b89568", { seed: 203, repX: 2, repY: 2 });
      const apron = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.08, 0.025, 24), apronMat);
      apron.scale.set(1.12, 1.0, 0.56);
      apron.position.set(0, GROUND_Y + 0.004, 1.28);
      group.add(apron);

      // Materials
      const wallPlankMat = makePlankMat("#7d4c2d", { horizontal: true, boards: 10, seed: 204 });
      const trimWoodMat = makePlankMat("#4b2c19", { horizontal: false, boards: 4, seed: 205 });
      const doorPlankMat = makePlankMat("#925c36", { horizontal: false, boards: 5, seed: 206 });
      const shingleMat = makeShingleMat("#4f382a", { rows: 10, cols: 10, seed: 207 });
      const darkInteriorMat = makeMatteMat("#1c130e", 0.96);
      const glassMat = makeMatteMat("#2a2420", 0.50);
      const ironMat = new THREE.MeshStandardMaterial({ color: "#2d3034", roughness: 0.46, metalness: 0.65 });
      const glowMat = new THREE.MeshStandardMaterial({
        color: "#ffd38c",
        emissive: "#ff9e32",
        emissiveIntensity: 1.35,
        roughness: 0.35
      });
      const hayMat = makeMatteMat("#d8b352", 0.92);
      const twineMat = makeMatteMat("#8a6838", 0.90);
      const leatherMat = makeMatteMat("#5c2e18", 0.72);
      const galvMat = new THREE.MeshStandardMaterial({ color: "#aeb6bc", roughness: 0.42, metalness: 0.55 });
      const waterMat = new THREE.MeshStandardMaterial({
        map: H.makeWaterTexture("#327c8c", { seed: 208 }),
        roughness: 0.18,
        metalness: 0.06
      });

      const stableW = 3.10;
      const stableD = 1.96;
      const stableZ = -0.34;
      const wallH = 1.72;
      const eaveY = GROUND_Y + wallH;

      const barn = new THREE.Group();
      barn.position.set(0, 0, stableZ);
      group.add(barn);

      // Dark shaded stall interior backing + bedding straw inside open stalls
      const interiorBack = new THREE.Mesh(
        new THREE.BoxGeometry(stableW - 0.14, wallH - 0.08, stableD - 0.16),
        darkInteriorMat
      );
      interiorBack.position.set(0, GROUND_Y + (wallH - 0.08) * 0.5, -0.04);
      barn.add(interiorBack);

      const interiorStraw = new THREE.Mesh(new THREE.BoxGeometry(stableW - 0.24, 0.06, 0.8), hayMat);
      interiorStraw.position.set(0, GROUND_Y + 0.03, stableD * 0.2);
      barn.add(interiorStraw);

      // Back wall, left wall, right wall
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(stableW, wallH, 0.10), wallPlankMat);
      backWall.position.set(0, GROUND_Y + wallH * 0.5, -stableD * 0.5 + 0.05);
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.10, wallH, stableD), wallPlankMat);
      leftWall.position.set(-stableW * 0.5 + 0.05, GROUND_Y + wallH * 0.5, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.10, wallH, stableD), wallPlankMat);
      rightWall.position.set(stableW * 0.5 - 0.05, GROUND_Y + wallH * 0.5, 0);
      barn.add(backWall, leftWall, rightWall);

      // Front wall built around two stall bays (left bay x = -0.78, right bay x = +0.78, door width = 0.82, doorH = 1.44)
      const doorW = 0.82;
      const doorH = 1.42;
      const fz = stableD * 0.5 - 0.05;
      // Piers: left outer (-1.55..-1.19), center (-0.37..+0.37), right outer (+1.19..+1.55)
      const outerPierW = 0.36;
      const leftPier = new THREE.Mesh(new THREE.BoxGeometry(outerPierW, wallH, 0.10), wallPlankMat);
      leftPier.position.set(-stableW * 0.5 + outerPierW * 0.5, GROUND_Y + wallH * 0.5, fz);
      const rightPier = new THREE.Mesh(new THREE.BoxGeometry(outerPierW, wallH, 0.10), wallPlankMat);
      rightPier.position.set(stableW * 0.5 - outerPierW * 0.5, GROUND_Y + wallH * 0.5, fz);
      const midPier = new THREE.Mesh(new THREE.BoxGeometry(0.74, wallH, 0.10), wallPlankMat);
      midPier.position.set(0, GROUND_Y + wallH * 0.5, fz);
      // Lintel above doors
      const lintelH = wallH - doorH;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(stableW, lintelH, 0.10), wallPlankMat);
      lintel.position.set(0, GROUND_Y + doorH + lintelH * 0.5, fz);
      barn.add(leftPier, rightPier, midPier, lintel);

      // Timber corner & stall framing posts
      for (const px of [-stableW * 0.5 + 0.04, -1.19, -0.37, 0.37, 1.19, stableW * 0.5 - 0.04]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, wallH + 0.02, 0.12), trimWoodMat);
        post.position.set(px, GROUND_Y + wallH * 0.5, fz);
        barn.add(post);
      }

      // Two split Dutch stall doors
      function addDutchDoor(cx, upperSwingAngle) {
        const lowerH = 0.76;
        const upperH = 0.64;

        // Lower half closed with X cross-brace + iron latch bar
        const lowerGrp = new THREE.Group();
        lowerGrp.position.set(cx, GROUND_Y + lowerH * 0.5, fz);
        const lowerPanel = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.02, lowerH, 0.06), doorPlankMat);
        lowerGrp.add(lowerPanel);
        const capRail = new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.045, 0.075), trimWoodMat);
        capRail.position.y = lowerH * 0.5 - 0.02;
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.045, 0.075), trimWoodMat);
        botRail.position.y = -lowerH * 0.5 + 0.02;
        lowerGrp.add(capRail, botRail);

        const diagLen = Math.hypot(doorW - 0.10, lowerH - 0.10);
        const diagAng = Math.atan2(lowerH - 0.10, doorW - 0.10);
        for (const sign of [-1, 1]) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.045, 0.02), trimWoodMat);
          brace.position.z = 0.032;
          brace.rotation.z = sign * diagAng;
          lowerGrp.add(brace);
        }
        const latchBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.025), ironMat);
        latchBar.position.set(doorW * 0.34, lowerH * 0.34, 0.045);
        lowerGrp.add(latchBar);
        barn.add(lowerGrp);

        // Upper half open/recessed showing dark shaded stall interior
        const upperPivot = new THREE.Group();
        const hingeSide = cx < 0 ? -1 : 1;
        upperPivot.position.set(cx + hingeSide * (doorW * 0.5 - 0.02), GROUND_Y + lowerH + 0.02 + upperH * 0.5, fz);
        upperPivot.rotation.y = upperSwingAngle;
        const upperPanel = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.03, upperH, 0.055), doorPlankMat);
        upperPanel.position.x = -hingeSide * (doorW * 0.5 - 0.02);
        const uFrameTop = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.01, 0.04, 0.068), trimWoodMat);
        uFrameTop.position.set(-hingeSide * (doorW * 0.5 - 0.02), upperH * 0.5 - 0.02, 0);
        const uLatch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.02), ironMat);
        uLatch.position.set(-hingeSide * (doorW - 0.08), -0.18, 0.035);
        upperPivot.add(upperPanel, uFrameTop, uLatch);
        barn.add(upperPivot);
      }

      addDutchDoor(-0.78, 1.38);  // Swung open inward/outward
      addDutchDoor(0.78, -1.65);  // Folded back cleanly

      // Warm lantern sconce mounted on the central pier between the doors
      const lantern = createWallLantern(ironMat, glowMat);
      lantern.position.set(0, GROUND_Y + 1.30, fz + 0.05);
      barn.add(lantern);

      // Framed stall windows on side walls & center pier
      for (const sx of [-1, 1]) {
        for (const wz of [-0.42, 0.42]) {
          const sWin = H.createFramedWindow(0.46, 0.38, trimWoodMat, glassMat);
          sWin.rotation.y = sx * Math.PI * 0.5;
          sWin.position.set(sx * (stableW * 0.5 + 0.01), GROUND_Y + 1.12, wz);
          barn.add(sWin);
        }
      }
      const midWin = H.createFramedWindow(0.36, 0.34, trimWoodMat, glassMat);
      midWin.position.set(0, GROUND_Y + 1.02, fz + 0.055);
      barn.add(midWin);

      // Main pitched gable roof rotated so ridge runs along X (wide stable facade)
      const roofH = 0.88;
      const mainRoof = H.createGableRoof(stableD, stableW, roofH, 0.16, shingleMat, trimWoodMat);
      mainRoof.rotation.y = Math.PI * 0.5;
      mainRoof.position.y = eaveY;
      barn.add(mainRoof);

      // Solid gable triangles at -X and +X ends
      for (const sx of [-1, 1]) {
        const gTri = createGableInfill(stableD, roofH - 0.02, 0.10, wallPlankMat);
        gTri.rotation.y = Math.PI * 0.5;
        gTri.position.set(sx * (stableW * 0.5 - 0.05), eaveY, 0);
        barn.add(gTri);
      }

      // Roof ridge cupola centered on ridge
      const cupola = new THREE.Group();
      cupola.position.set(0, eaveY + roofH - 0.04, 0);
      const cupBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.46), wallPlankMat);
      cupBase.position.y = 0.10;
      const cupLouvers = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.28, 0.40), trimWoodMat);
      cupLouvers.position.y = 0.32;
      const cupRoof = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.28, 4), shingleMat);
      cupRoof.rotation.y = Math.PI * 0.25;
      cupRoof.position.y = 0.58;
      const vaneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), ironMat);
      vaneShaft.position.y = 0.82;
      const vaneArrow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.012), ironMat);
      vaneArrow.position.y = 0.92;
      cupola.add(cupBase, cupLouvers, cupRoof, vaneShaft, vaneArrow);
      barn.add(cupola);

      // Overhanging timber porch roof along +Z front supported by knee-braced posts
      const porchStartZ = stableD * 0.5 - 0.02;
      const porchEndZ = stableD * 0.5 + 0.82;
      const porchMidZ = (porchStartZ + porchEndZ) * 0.5;
      const porchSpanZ = porchEndZ - porchStartZ;
      const porchTopY = GROUND_Y + 1.66;
      const porchLowY = GROUND_Y + 1.38;
      const porchAng = Math.atan2(porchTopY - porchLowY, porchSpanZ);
      const porchLen = Math.hypot(porchSpanZ, porchTopY - porchLowY);

      const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(stableW + 0.26, 0.075, porchLen + 0.08), shingleMat);
      porchRoof.position.set(0, (porchTopY + porchLowY) * 0.5, porchMidZ);
      porchRoof.rotation.x = porchAng;
      barn.add(porchRoof);

      // Porch front header beam + 4 knee-braced posts
      const porchBeamZ = porchEndZ - 0.10;
      const porchBeamY = porchLowY - 0.02;
      const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(stableW + 0.14, 0.09, 0.09), trimWoodMat);
      headerBeam.position.set(0, porchBeamY, porchBeamZ);
      barn.add(headerBeam);

      for (const px of [-1.46, -0.44, 0.44, 1.46]) {
        const postH = porchBeamY - GROUND_Y;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.095, postH + 0.04, 0.095), trimWoodMat);
        post.position.set(px, GROUND_Y + postH * 0.5 - 0.01, porchBeamZ);
        barn.add(post);
        // Knee braces along X
        for (const dir of [-1, 1]) {
          if ((px < -1.4 && dir < 0) || (px > 1.4 && dir > 0)) continue;
          const kb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.045), trimWoodMat);
          kb.position.set(px + dir * 0.11, porchBeamY - 0.13, porchBeamZ);
          kb.rotation.z = dir * 0.78;
          barn.add(kb);
        }
      }

      // Front paddock props
      // 1. Stacked square hay bales under porch eaves (left side)
      const bale1 = createHayBale(0.42, 0.22, 0.26, hayMat, twineMat);
      bale1.position.set(-1.14, GROUND_Y + 0.11, 0.94);
      const bale2 = createHayBale(0.42, 0.22, 0.26, hayMat, twineMat);
      bale2.position.set(-1.14, GROUND_Y + 0.33, 0.94);
      bale2.rotation.y = 0.06;
      const bale3 = createHayBale(0.42, 0.22, 0.26, hayMat, twineMat);
      bale3.position.set(-0.70, GROUND_Y + 0.11, 0.96);
      bale3.rotation.y = -0.10;
      group.add(bale1, bale2, bale3);

      // 2. Saddle rack & bucket on right porch edge
      const rackGrp = new THREE.Group();
      rackGrp.position.set(1.16, GROUND_Y, 0.94);
      rackGrp.rotation.y = -0.25;
      const rBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 10), trimWoodMat);
      rBar.rotation.z = Math.PI * 0.5;
      rBar.position.y = 0.44;
      rackGrp.add(rBar);
      for (const sx of [-0.18, 0.18]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.48, 0.035), trimWoodMat);
          leg.position.set(sx, 0.23, sz * 0.11);
          leg.rotation.x = sz * 0.36;
          rackGrp.add(leg);
        }
      }
      // Leather saddle draped over rack
      const saddleBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.30, 12, 1, false, -0.4, Math.PI + 0.8),
        leatherMat
      );
      saddleBody.rotation.z = Math.PI * 0.5;
      saddleBody.position.y = 0.46;
      const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.08, 8), leatherMat);
      pommel.position.set(-0.11, 0.56, 0);
      rackGrp.add(saddleBody, pommel);
      group.add(rackGrp);

      // Galvanized water bucket beside saddle rack
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.20, 14), galvMat);
      bucket.position.set(1.52, GROUND_Y + 0.10, 0.92);
      const bucketWater = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.02, 14), waterMat);
      bucketWater.position.set(1.52, GROUND_Y + 0.17, 0.92);
      group.add(bucket, bucketWater);

      // 3. Wooden water trough on right paddock apron
      const troughGrp = new THREE.Group();
      troughGrp.position.set(1.56, GROUND_Y, 1.56);
      troughGrp.rotation.y = -0.35;
      const tW = 0.72;
      const tH = 0.28;
      const tD = 0.36;
      const tBot = new THREE.Mesh(new THREE.BoxGeometry(tW, 0.035, tD), trimWoodMat);
      tBot.position.y = 0.04;
      const tFront = new THREE.Mesh(new THREE.BoxGeometry(tW, tH, 0.035), wallPlankMat);
      tFront.position.set(0, tH * 0.5 + 0.03, tD * 0.5 - 0.017);
      const tBack = new THREE.Mesh(new THREE.BoxGeometry(tW, tH, 0.035), wallPlankMat);
      tBack.position.set(0, tH * 0.5 + 0.03, -tD * 0.5 + 0.017);
      const tL = new THREE.Mesh(new THREE.BoxGeometry(0.035, tH, tD - 0.04), wallPlankMat);
      tL.position.set(-tW * 0.5 + 0.017, tH * 0.5 + 0.03, 0);
      const tR = new THREE.Mesh(new THREE.BoxGeometry(0.035, tH, tD - 0.04), wallPlankMat);
      tR.position.set(tW * 0.5 - 0.017, tH * 0.5 + 0.03, 0);
      const tWater = new THREE.Mesh(new THREE.BoxGeometry(tW - 0.07, 0.03, tD - 0.07), waterMat);
      tWater.position.y = tH - 0.02;
      troughGrp.add(tBot, tFront, tBack, tL, tR, tWater);
      group.add(troughGrp);

      // 4. Hitching rail post-and-bar on front-left paddock apron
      const hitch = H.createFenceRun(-1.82, 1.52, -0.88, 1.72, GROUND_Y, 1, trimWoodMat, {
        postH: 0.74,
        postR: 0.055,
        rails: 1
      });
      group.add(hitch);

      H.enableShadows(group);
      return { group, windClusters: [], windFruits: [], idleParts: [] };
    }
  };

  // =====================================================================
  // 3. TOOL & TRACTOR SHED (`woodshed`)
  // =====================================================================
  window.PLACE_SPECIES.woodshed = {
    camera: { theta: 0.40, phi: 1.24, radius: 6.0, target: [0, 1.00, 0] },
    build() {
      const group = new THREE.Group();
      const pad = H.createTerrainPad(2.5, 2.3, { topY: GROUND_Y, bumpAmp: 0.012, seed: 303 });
      group.add(pad);

      // Gravel/dirt floor pad
      const gravelMat = makeSoilMat("#857b6e", { seed: 304, repX: 2, repY: 2 });
      const floorPad = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.03, 2.55), gravelMat);
      floorPad.position.set(0, GROUND_Y + 0.004, 0.08);
      group.add(floorPad);

      // Materials
      const oakPostMat = makePlankMat("#6d5034", { horizontal: false, boards: 4, seed: 305 });
      const battenWallMat = makePlankMat("#7f6448", { horizontal: false, boards: 10, seed: 306 });
      const trimMat = makePlankMat("#543c26", { horizontal: false, boards: 4, seed: 307 });
      const stonePierMat = makeStoneMat("#7a776f", { rows: 3, cols: 3, seed: 308 });
      const metalRoofMat = new THREE.MeshStandardMaterial({
        map: H.makeMetalTexture("#8c959c", { ribs: 18, seed: 309, repX: 3, repY: 1 }),
        roughness: 0.48,
        metalness: 0.55
      });
      const hayMat = makeMatteMat("#d6b24e", 0.92);
      const twineMat = makeMatteMat("#8a6838", 0.90);
      const barkMat = makeMatteMat("#5a3e28", 0.92);
      const cutWoodMat = makeMatteMat("#cfb084", 0.88);
      const ironMat = new THREE.MeshStandardMaterial({ color: "#323539", roughness: 0.46, metalness: 0.68 });
      const redPaintMat = new THREE.MeshStandardMaterial({ color: "#b63226", roughness: 0.48, metalness: 0.25 });

      const shedW = 2.86;
      const shedD = 1.92;
      const zBack = -0.96;
      const zFront = 0.96;
      const backH = 1.48;
      const frontH = 1.98;

      // Stone piers & oak posts (open front +Z with 3 posts across front & back)
      for (const px of [-shedW * 0.5 + 0.06, 0, shedW * 0.5 - 0.06]) {
        // Back post
        const bpStone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), stonePierMat);
        bpStone.position.set(px, GROUND_Y + 0.05, zBack + 0.06);
        const bp = new THREE.Mesh(new THREE.BoxGeometry(0.11, backH - 0.08, 0.11), oakPostMat);
        bp.position.set(px, GROUND_Y + 0.10 + (backH - 0.08) * 0.5, zBack + 0.06);
        group.add(bpStone, bp);

        // Front post
        const fpStone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), stonePierMat);
        fpStone.position.set(px, GROUND_Y + 0.05, zFront - 0.06);
        const fp = new THREE.Mesh(new THREE.BoxGeometry(0.11, frontH - 0.08, 0.11), oakPostMat);
        fp.position.set(px, GROUND_Y + 0.10 + (frontH - 0.08) * 0.5, zFront - 0.06);
        group.add(fpStone, fp);
      }

      // Header beams & knee braces along front (+Z)
      const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(shedW + 0.08, 0.12, 0.12), oakPostMat);
      frontHeader.position.set(0, GROUND_Y + frontH, zFront - 0.06);
      const backHeader = new THREE.Mesh(new THREE.BoxGeometry(shedW + 0.08, 0.11, 0.11), oakPostMat);
      backHeader.position.set(0, GROUND_Y + backH, zBack + 0.06);
      group.add(frontHeader, backHeader);

      for (const [px, dir] of [[-shedW * 0.5 + 0.06, 1], [0, -1], [0, 1], [shedW * 0.5 - 0.06, -1]]) {
        const kb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.05), oakPostMat);
        kb.position.set(px + dir * 0.13, GROUND_Y + frontH - 0.16, zFront - 0.06);
        kb.rotation.z = dir * 0.78;
        group.add(kb);
      }

      // Back & side weathered board-and-batten walls (tapered side walls to meet sloped roof cleanly)
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(shedW - 0.04, backH, 0.06), battenWallMat);
      backWall.position.set(0, GROUND_Y + backH * 0.5, zBack + 0.03);
      group.add(backWall);

      for (let i = -5; i <= 5; i++) {
        const batten = new THREE.Mesh(new THREE.BoxGeometry(0.026, backH, 0.025), trimMat);
        batten.position.set(i * 0.25, GROUND_Y + backH * 0.5, zBack - 0.005);
        group.add(batten);
      }

      // Side walls extruded as trapezoids (height backH at zBack -> frontH at zFront)
      function createSideWallMesh(xPos) {
        const s = new THREE.Shape();
        s.moveTo(-shedD * 0.5, 0);
        s.lineTo(shedD * 0.5, 0);
        s.lineTo(shedD * 0.5, backH);
        s.lineTo(-shedD * 0.5, frontH);
        s.closePath();
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
        g.translate(0, 0, -0.03);
        const m = new THREE.Mesh(g, battenWallMat);
        m.rotation.y = Math.PI * 0.5; // +X -> -Z (back), -X -> +Z (front)
        m.position.set(xPos, GROUND_Y, 0);
        return m;
      }
      group.add(createSideWallMesh(-shedW * 0.5 + 0.03));
      group.add(createSideWallMesh(shedW * 0.5 - 0.03));

      // Vertical batten strips on outer sides
      for (const sx of [-1, 1]) {
        const bx = sx * (shedW * 0.5 + 0.005);
        for (let bi = 0; bi < 7; bi++) {
          const t = (bi + 0.5) / 7;
          const bz = zBack + t * shedD;
          const bh = THREE.MathUtils.lerp(backH, frontH, t);
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.022, bh, 0.028), trimMat);
          strip.position.set(bx, GROUND_Y + bh * 0.5, bz);
          group.add(strip);
        }
      }

      // Exposed timber rafters visible underneath sloped corrugated metal roof
      const roofOverhangZ = 0.24;
      const roofOverhangX = 0.16;
      const rZ0 = zBack - roofOverhangZ;
      const rZ1 = zFront + roofOverhangZ;
      const roofSlope = (frontH - backH) / shedD;
      const rY0 = GROUND_Y + backH - roofSlope * roofOverhangZ;
      const rY1 = GROUND_Y + frontH + roofSlope * roofOverhangZ;
      const roofLenZ = Math.hypot(rZ1 - rZ0, rY1 - rY0);
      const roofAngX = -Math.atan2(rY1 - rY0, rZ1 - rZ0);

      for (let ri = 0; ri < 7; ri++) {
        const rx = -shedW * 0.5 + 0.08 + (ri / 6) * (shedW - 0.16);
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, roofLenZ - 0.04), oakPostMat);
        rafter.position.set(rx, (rY0 + rY1) * 0.5 + 0.04, (rZ0 + rZ1) * 0.5);
        rafter.rotation.x = roofAngX;
        group.add(rafter);
      }

      // Sloped corrugated galvanized metal roof slab sitting right atop rafters
      const metalRoof = new THREE.Mesh(
        new THREE.BoxGeometry(shedW + roofOverhangX * 2, 0.045, roofLenZ),
        metalRoofMat
      );
      metalRoof.position.set(0, (rY0 + rY1) * 0.5 + 0.105, (rZ0 + rZ1) * 0.5);
      metalRoof.rotation.x = roofAngX;
      group.add(metalRoof);

      // Partial hayloft shelf in left bay rear
      const loftY = GROUND_Y + 1.06;
      const loftBeam = new THREE.Mesh(new THREE.BoxGeometry(shedW * 0.48, 0.07, 0.07), oakPostMat);
      loftBeam.position.set(-shedW * 0.25, loftY - 0.035, -0.06);
      const loftDeck = new THREE.Mesh(new THREE.BoxGeometry(shedW * 0.46, 0.045, 0.88), oakPostMat);
      loftDeck.position.set(-shedW * 0.25, loftY + 0.02, -0.50);
      group.add(loftBeam, loftDeck);

      // Stacked square golden straw bales using InstancedMesh + twine/rolled bales
      const baleSpecs = [
        // Ground stack in left bay
        [-1.02, GROUND_Y + 0.12, -0.54, 0.02],
        [-0.52, GROUND_Y + 0.12, -0.54, -0.04],
        [-1.02, GROUND_Y + 0.12, -0.18, 0.06],
        [-0.52, GROUND_Y + 0.12, -0.18, 0.01],
        [-1.00, GROUND_Y + 0.36, -0.52, -0.05],
        [-0.54, GROUND_Y + 0.36, -0.52, 0.04],
        [-0.98, GROUND_Y + 0.36, -0.18, -0.03],
        [-0.76, GROUND_Y + 0.60, -0.44, 0.08],
        // Hayloft bales
        [-1.00, loftY + 0.16, -0.56, 0.04],
        [-0.54, loftY + 0.16, -0.56, -0.06],
        [-0.78, loftY + 0.40, -0.58, 0.03]
      ];
      const baleGeo = new THREE.BoxGeometry(0.44, 0.23, 0.30);
      const baleInst = new THREE.InstancedMesh(baleGeo, hayMat, baleSpecs.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < baleSpecs.length; i++) {
        const [bx, by, bz, ry] = baleSpecs[i];
        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, ry, 0);
        dummy.updateMatrix();
        baleInst.setMatrixAt(i, dummy.matrix);
      }
      baleInst.instanceMatrix.needsUpdate = true;
      group.add(baleInst);

      // Large rolled round hay bale tucked at front-left inner bay
      const roundBale = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.44, 16), hayMat);
      roundBale.rotation.z = Math.PI * 0.5;
      roundBale.rotation.y = 0.25;
      roundBale.position.set(-0.62, GROUND_Y + 0.28, 0.44);
      group.add(roundBale);

      // Neatly stacked split firewood log rack along right inner wall
      const rackGrp = new THREE.Group();
      rackGrp.position.set(1.16, GROUND_Y, 0.05);
      const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 1.05), trimMat);
      rackBase.position.y = 0.03;
      rackGrp.add(rackBase);
      for (const rz of [-0.50, 0.50]) {
        const rPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.68, 0.04), trimMat);
        rPost.position.set(0, 0.36, rz);
        rackGrp.add(rPost);
      }
      const logRand = H.mulberry32(310);
      for (let row = 0; row < 5; row++) {
        const cols = 5 - (row % 2);
        for (let col = 0; col < cols; col++) {
          const lz = -0.38 + (col + (row % 2) * 0.5) * 0.19;
          const ly = 0.10 + row * 0.105;
          const rLog = 0.052 + logRand() * 0.012;
          const log = new THREE.Mesh(new THREE.CylinderGeometry(rLog, rLog, 0.32, 7), barkMat);
          log.rotation.z = Math.PI * 0.5;
          log.position.set(0, ly, lz);
          const cutEnd = new THREE.Mesh(new THREE.CylinderGeometry(rLog * 0.86, rLog * 0.86, 0.326, 7), cutWoodMat);
          cutEnd.rotation.z = Math.PI * 0.5;
          cutEnd.position.set(0, ly, lz);
          rackGrp.add(log, cutEnd);
        }
      }
      group.add(rackGrp);

      // Sturdy wooden workbench with bench vise & hand tools against back-right wall
      const benchGrp = new THREE.Group();
      benchGrp.position.set(0.46, GROUND_Y, -0.64);
      const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.055, 0.44), oakPostMat);
      benchTop.position.y = 0.58;
      const benchShelf = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.03, 0.36), trimMat);
      benchShelf.position.y = 0.18;
      benchGrp.add(benchTop, benchShelf);
      for (const lx of [-0.36, 0.36]) {
        for (const lz of [-0.16, 0.16]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.56, 0.055), trimMat);
          leg.position.set(lx, 0.28, lz);
          benchGrp.add(leg);
        }
      }
      // Cast-iron bench vise + hammer on tabletop
      const viseBody = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.12), ironMat);
      viseBody.position.set(-0.32, 0.64, 0.18);
      const viseHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.14, 6), ironMat);
      viseHandle.rotation.z = Math.PI * 0.35;
      viseHandle.position.set(-0.32, 0.65, 0.25);
      const hammerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.24, 6), cutWoodMat);
      hammerHandle.rotation.z = Math.PI * 0.5;
      hammerHandle.rotation.y = 0.3;
      hammerHandle.position.set(0.08, 0.62, 0.02);
      const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.09), ironMat);
      hammerHead.rotation.y = 0.3;
      hammerHead.position.set(0.18, 0.625, -0.01);
      benchGrp.add(viseBody, viseHandle, hammerHandle, hammerHead);
      group.add(benchGrp);

      // Red wheelbarrow parked at front-right bay
      const wbGrp = new THREE.Group();
      wbGrp.position.set(0.42, GROUND_Y, 0.68);
      wbGrp.rotation.y = -0.52;
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.18, 12), redPaintMat);
      tray.scale.set(1.35, 1.0, 0.92);
      tray.position.set(0, 0.26, 0);
      const wbWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 14), ironMat);
      wbWheel.rotation.x = Math.PI * 0.5;
      wbWheel.position.set(0.32, 0.12, 0);
      for (const sz of [-0.12, 0.12]) {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.03, 0.03), oakPostMat);
        handle.position.set(-0.08, 0.24, sz);
        handle.rotation.z = -0.14;
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.20, 0.03), ironMat);
        stand.position.set(-0.18, 0.10, sz);
        wbGrp.add(handle, stand);
      }
      wbGrp.add(tray, wbWheel);
      group.add(wbGrp);

      // Pitchfork & shovel propped against center front oak post
      const forkGrp = new THREE.Group();
      forkGrp.position.set(-0.14, GROUND_Y, zFront - 0.02);
      forkGrp.rotation.x = -0.20;
      forkGrp.rotation.z = 0.10;
      const fHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 1.02, 8), cutWoodMat);
      fHandle.position.y = 0.52;
      const fCross = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.022), ironMat);
      fCross.position.y = 0.02;
      forkGrp.add(fHandle, fCross);
      for (let ti = -1.5; ti <= 1.5; ti += 1) {
        const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.003, 0.18, 5), ironMat);
        tine.position.set(ti * 0.048, -0.07, 0);
        forkGrp.add(tine);
      }
      // Shovel beside it
      const shovGrp = new THREE.Group();
      shovGrp.position.set(0.14, GROUND_Y, zFront - 0.02);
      shovGrp.rotation.x = -0.18;
      shovGrp.rotation.z = -0.08;
      const sHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.96, 8), cutWoodMat);
      sHandle.position.y = 0.56;
      const sBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.20, 0.016), ironMat);
      sBlade.position.y = 0.09;
      shovGrp.add(sHandle, sBlade);
      group.add(forkGrp, shovGrp);

      H.enableShadows(group);
      return { group, windClusters: [], windFruits: [], idleParts: [] };
    }
  };

  // =====================================================================
  // 4. WATERMILL (`watermill`)
  // =====================================================================
  window.PLACE_SPECIES.watermill = {
    camera: { theta: 0.48, phi: 1.22, radius: 6.8, target: [-0.1, 1.15, 0] },
    build() {
      const group = new THREE.Group();

      // Sculpted pad with sunken cobblestone millrace channel along +X side (x in [0.64, 1.62])
      const pad = H.createTerrainPad(2.7, 2.5, {
        topY: GROUND_Y,
        bumpAmp: 0.012,
        segsX: 36,
        segsZ: 32,
        seed: 404
      });
      const padPos = pad.geometry.attributes.position;
      const chMinX = 0.62;
      const chMaxX = 1.64;
      const chMidX = (chMinX + chMaxX) * 0.5;
      const chHalf = (chMaxX - chMinX) * 0.5;
      for (let i = 0; i < padPos.count; i++) {
        const vx = padPos.getX(i);
        const vz = padPos.getZ(i);
        if (Math.abs(vz) < 2.28 && vx >= chMinX && vx <= chMaxX) {
          const distFromCenter = Math.abs(vx - chMidX) / chHalf;
          const depthT = Math.max(0, 1.0 - distFromCenter * distFromCenter);
          padPos.setY(i, padPos.getY(i) - depthT * 0.26);
        }
      }
      pad.geometry.computeVertexNormals();
      group.add(pad);

      // Materials
      const stoneMat = makeStoneMat("#79756d", { rows: 7, cols: 6, seed: 405, repX: 2, repY: 1 });
      const channelStoneMat = makeStoneMat("#64625c", { rows: 5, cols: 8, seed: 406, repX: 3, repY: 1 });
      const plasterMat = makeMatteMat("#e3d8c2", 0.90);
      const beamMat = makePlankMat("#4c3220", { horizontal: false, boards: 4, seed: 407 });
      const wheelWoodMat = makePlankMat("#6e492c", { horizontal: true, boards: 5, seed: 408 });
      const shingleMat = makeShingleMat("#574032", { rows: 10, cols: 8, seed: 409 });
      const doorMat = makePlankMat("#643b20", { horizontal: false, boards: 5, seed: 410 });
      const burlapMat = makeMatteMat("#c9b48d", 0.94);
      const ironMat = new THREE.MeshStandardMaterial({ color: "#34373b", roughness: 0.45, metalness: 0.65 });
      const warmWindowMat = new THREE.MeshStandardMaterial({
        color: "#ffd68a",
        emissive: "#ffa536",
        emissiveIntensity: 0.72,
        roughness: 0.35
      });
      const waterMat = new THREE.MeshStandardMaterial({
        map: H.makeWaterTexture("#2b7485", { seed: 411, repX: 1, repY: 4 }),
        roughness: 0.18,
        metalness: 0.06,
        transparent: true,
        opacity: 0.88
      });
      const foamMat = new THREE.MeshStandardMaterial({
        color: "#d9eff4",
        roughness: 0.65,
        transparent: true,
        opacity: 0.78
      });

      // Cobblestone-lined millrace stream channel + flowing blue-teal water
      const streamGrp = new THREE.Group();
      const chLen = 4.45;
      const bed = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, chLen), channelStoneMat);
      bed.position.set(chMidX, GROUND_Y - 0.22, 0);
      const wallInner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, chLen), channelStoneMat);
      wallInner.position.set(chMinX + 0.04, GROUND_Y - 0.06, 0);
      const wallOuter = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, chLen), channelStoneMat);
      wallOuter.position.set(chMaxX - 0.04, GROUND_Y - 0.06, 0);
      const streamWater = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, chLen - 0.04), waterMat);
      streamWater.position.set(chMidX, GROUND_Y - 0.07, 0);
      streamGrp.add(bed, wallInner, wallOuter, streamWater);
      group.add(streamGrp);

      // Gristmill cottage body (centered at x = -0.62, z = -0.05)
      const millX = -0.62;
      const millZ = -0.05;
      const millW = 1.94;
      const millD = 2.10;
      const stoneH = 1.08;
      const upperH = 0.84;

      const mill = new THREE.Group();
      mill.position.set(millX, 0, millZ);
      group.add(mill);

      // Rustic fieldstone lower story
      const stoneStory = new THREE.Mesh(new THREE.BoxGeometry(millW, stoneH + 0.06, millD), stoneMat);
      stoneStory.position.y = GROUND_Y + stoneH * 0.5 - 0.02;
      mill.add(stoneStory);

      // Half-timbered plastered upper story + gable infill
      const upperY = GROUND_Y + stoneH;
      const upperStory = new THREE.Mesh(new THREE.BoxGeometry(millW - 0.04, upperH, millD - 0.04), plasterMat);
      upperStory.position.y = upperY + upperH * 0.5;
      mill.add(upperStory);

      const eaveY = upperY + upperH;
      const roofH = 0.72;
      const gableInfill = createGableInfill(millW - 0.04, roofH - 0.02, millD - 0.04, plasterMat);
      gableInfill.position.y = eaveY;
      mill.add(gableInfill);

      // Half-timbered dark oak beams around upper story & gables
      const bThick = 0.065;
      for (const sy of [upperY + 0.03, eaveY - 0.02]) {
        const girth = new THREE.Mesh(new THREE.BoxGeometry(millW + 0.02, bThick, millD + 0.02), beamMat);
        girth.position.y = sy;
        mill.add(girth);
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cPost = new THREE.Mesh(new THREE.BoxGeometry(bThick, upperH + 0.04, bThick), beamMat);
          cPost.position.set(sx * (millW * 0.5 - 0.02), upperY + upperH * 0.5, sz * (millD * 0.5 - 0.02));
          mill.add(cPost);
        }
      }
      // Studs & diagonal Tudor braces on front (+Z) and back (-Z)
      for (const sz of [-1, 1]) {
        const bz = sz * (millD * 0.5 - 0.008);
        for (const sx of [-0.46, 0, 0.46]) {
          const stud = new THREE.Mesh(new THREE.BoxGeometry(0.055, upperH, 0.03), beamMat);
          stud.position.set(sx, upperY + upperH * 0.5, bz);
          mill.add(stud);
        }
        for (const sx of [-0.70, 0.70]) {
          const diag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.74, 0.03), beamMat);
          diag.position.set(sx, upperY + upperH * 0.5, bz);
          diag.rotation.z = (sx < 0 ? 1 : -1) * 0.52;
          mill.add(diag);
        }
        // Gable kingpost & collar beam
        const collar = new THREE.Mesh(new THREE.BoxGeometry(millW * 0.58, 0.055, 0.035), beamMat);
        collar.position.set(0, eaveY + 0.28, bz);
        const king = new THREE.Mesh(new THREE.BoxGeometry(0.055, roofH * 0.85, 0.035), beamMat);
        king.position.set(0, eaveY + roofH * 0.42, bz);
        mill.add(collar, king);
      }
      // Side wall timber studs (+X & -X)
      for (const sx of [-1, 1]) {
        const bx = sx * (millW * 0.5 - 0.008);
        for (const sz of [-0.52, 0, 0.52]) {
          const stud = new THREE.Mesh(new THREE.BoxGeometry(0.03, upperH, 0.055), beamMat);
          stud.position.set(bx, upperY + upperH * 0.5, sz);
          mill.add(stud);
        }
      }

      // Shingle gable roof + fieldstone chimney
      const roof = H.createGableRoof(millW, millD, roofH, 0.18, shingleMat, beamMat);
      roof.position.y = eaveY;
      mill.add(roof);

      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.35, 0.34), stoneMat);
      chimney.position.set(-0.56, eaveY + 0.36, -0.52);
      const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.42), beamMat);
      chimCap.position.set(-0.56, eaveY + 1.05, -0.52);
      const chimPot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.18, 10), makeMatteMat("#a44b32", 0.86));
      chimPot.position.set(-0.56, eaveY + 1.15, -0.52);
      mill.add(chimney, chimCap, chimPot);

      // Glowing warm cottage door + stone threshold + framed windows
      const frontZ = millD * 0.5;
      const doorGrp = new THREE.Group();
      doorGrp.position.set(-0.34, GROUND_Y, frontZ + 0.01);
      const doorStep = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.28), stoneMat);
      doorStep.position.set(0, 0.03, 0.10);
      const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.94, 0.055), doorMat);
      doorPanel.position.y = 0.51;
      const doorFrameT = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 0.08), beamMat);
      doorFrameT.position.y = 0.99;
      for (const sx of [-0.30, 0.30]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.96, 0.08), beamMat);
        jamb.position.set(sx, 0.50, 0);
        doorGrp.add(jamb);
      }
      const dWin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.07), warmWindowMat);
      dWin.position.set(0, 0.68, 0.005);
      const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), ironMat);
      dRing.position.set(0.18, 0.46, 0.035);
      doorGrp.add(doorStep, doorPanel, doorFrameT, dWin, dRing);
      mill.add(doorGrp);

      // Warm glowing framed windows
      const frontLowerWin = H.createFramedWindow(0.42, 0.42, beamMat, warmWindowMat);
      frontLowerWin.position.set(0.42, GROUND_Y + 0.60, frontZ + 0.02);
      const frontUpperWin = H.createFramedWindow(0.44, 0.40, beamMat, warmWindowMat);
      frontUpperWin.position.set(0.0, upperY + 0.44, frontZ + 0.02);
      const sideUpperWin = H.createFramedWindow(0.42, 0.38, beamMat, warmWindowMat);
      sideUpperWin.rotation.y = Math.PI * 0.5;
      sideUpperWin.position.set(millW * 0.5 + 0.01, upperY + 0.44, 0.34);
      mill.add(frontLowerWin, frontUpperWin, sideUpperWin);

      // Detailed large wooden spoked overshot paddle waterwheel mounted on heavy timber axle
      const wheelCenterX = 0.96;
      const wheelCenterY = GROUND_Y + 0.74;
      const wheelCenterZ = -0.02;
      const wheelR = 0.75;
      const wheelHalfW = 0.19;

      // Heavy stationary oak axle bearing pier on outer side of millrace
      const outerPier = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.94, 0.36), stoneMat);
      outerPier.position.set(1.56, GROUND_Y + 0.38, wheelCenterZ);
      const bearingBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.22), beamMat);
      bearingBlock.position.set(1.54, wheelCenterY - 0.02, wheelCenterZ);
      group.add(outerPier, bearingBlock);

      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(wheelCenterX, wheelCenterY, wheelCenterZ);
      group.add(wheelGroup);

      // Heavy timber axle shaft bridging from stone mill wall (+0.34) out to outer pier (+1.56)
      const axleLen = 1.28;
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, axleLen, 12), beamMat);
      axle.rotation.z = Math.PI * 0.5;
      axle.position.x = -0.02;
      wheelGroup.add(axle);

      // Iron-banded hubs & twin spoked wooden shroud rings
      for (const sx of [-wheelHalfW, wheelHalfW]) {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), beamMat);
        hub.rotation.z = Math.PI * 0.5;
        hub.position.x = sx;
        const hubBand = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.166, 0.03, 12), ironMat);
        hubBand.rotation.z = Math.PI * 0.5;
        hubBand.position.x = sx;

        // Outer & inner shroud ring built cleanly from 16 segmented wooden rim arcs
        const rimSegs = 16;
        const segLen = (2 * Math.PI * wheelR) / rimSegs + 0.025;
        for (let i = 0; i < rimSegs; i++) {
          const ang = (i / rimSegs) * Math.PI * 2;
          const rimSeg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, segLen), wheelWoodMat);
          rimSeg.position.set(sx, Math.cos(ang) * wheelR, Math.sin(ang) * wheelR);
          rimSeg.rotation.x = -ang;
          wheelGroup.add(rimSeg);
        }
        wheelGroup.add(hub, hubBand);
      }

      // 8 radial spoke pairs (each spoke passes cleanly through hub) + 16 overshot bucket paddles
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI;
        for (const sx of [-wheelHalfW, wheelHalfW]) {
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, wheelR * 2.0, 0.06), wheelWoodMat);
          spoke.position.x = sx;
          spoke.rotation.x = ang;
          wheelGroup.add(spoke);
        }
      }
      const bucketCount = 16;
      for (let i = 0; i < bucketCount; i++) {
        const ang = (i / bucketCount) * Math.PI * 2;
        const paddle = new THREE.Mesh(new THREE.BoxGeometry(wheelHalfW * 2 - 0.02, 0.032, 0.16), wheelWoodMat);
        paddle.position.set(0, Math.cos(ang) * (wheelR - 0.02), Math.sin(ang) * (wheelR - 0.02));
        paddle.rotation.x = -ang + 0.55; // Angled overshot buckets
        wheelGroup.add(paddle);
      }

      // Wooden overhead sluice flume trough feeding water onto top of wheel
      const flumeY = wheelCenterY + wheelR + 0.14;
      const flumeZ0 = -2.18;
      const flumeZ1 = 0.02;
      const flumeLen = flumeZ1 - flumeZ0;
      const flumeMidZ = (flumeZ0 + flumeZ1) * 0.5;

      const flumeGrp = new THREE.Group();
      flumeGrp.position.set(wheelCenterX, flumeY, flumeMidZ);
      flumeGrp.rotation.x = 0.045; // Gentle downward slope toward wheel top
      const fBot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, flumeLen), wheelWoodMat);
      const fLeft = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, flumeLen), wheelWoodMat);
      fLeft.position.set(-0.15, 0.07, 0);
      const fRight = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, flumeLen), wheelWoodMat);
      fRight.position.set(0.15, 0.07, 0);
      const fWater = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, flumeLen - 0.04), waterMat);
      fWater.position.y = 0.06;
      flumeGrp.add(fBot, fLeft, fRight, fWater);
      group.add(flumeGrp);

      // Trestle bents supporting the sluice flume
      for (const tz of [-1.75, -0.95]) {
        const bentH = flumeY - GROUND_Y + 0.06;
        for (const sx of [-0.20, 0.20]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.065, bentH, 0.065), beamMat);
          post.position.set(wheelCenterX + sx, GROUND_Y + bentH * 0.5 - 0.04, tz);
          post.rotation.z = sx * 0.25;
          group.add(post);
        }
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.065), beamMat);
        cap.position.set(wheelCenterX, flumeY - 0.02, tz);
        group.add(cap);
      }

      // Cascading water spout from flume onto wheel top + splash foam at bottom
      const spoutCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(wheelCenterX, flumeY - 0.02, 0.02),
        new THREE.Vector3(wheelCenterX, wheelCenterY + wheelR + 0.02, 0.14),
        new THREE.Vector3(wheelCenterX, wheelCenterY + wheelR - 0.14, 0.22)
      ]);
      const spoutMesh = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 8, 0.075, 8, false), waterMat);
      spoutMesh.scale.set(1.6, 1.0, 0.7);
      group.add(spoutMesh);

      const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.03, 12), foamMat);
      foam.scale.set(0.85, 1.0, 1.45);
      foam.position.set(wheelCenterX, GROUND_Y - 0.04, 0.12);
      group.add(foam);

      // Stacked flour sacks & wooden grain barrel by front door
      function createFlourBag(w, h, d) {
        const bag = new THREE.Group();
        const sack = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), burlapMat);
        sack.scale.set(w, h, d);
        const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.055, 0.045, 10), burlapMat);
        tie.position.y = 0.14 * h;
        const cord = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 12), beamMat);
        cord.rotation.x = Math.PI * 0.5;
        cord.position.y = 0.125 * h;
        bag.add(sack, tie, cord);
        return bag;
      }
      const sack1 = createFlourBag(0.95, 1.25, 0.80);
      sack1.position.set(-0.34, GROUND_Y + 0.16, 1.22);
      sack1.rotation.y = 0.22;
      const sack2 = createFlourBag(0.90, 1.15, 0.78);
      sack2.position.set(-0.08, GROUND_Y + 0.15, 1.16);
      sack2.rotation.y = -0.18;
      const sack3 = createFlourBag(0.88, 1.10, 0.76);
      sack3.position.set(-0.22, GROUND_Y + 0.36, 1.18);
      sack3.rotation.z = 0.25;
      group.add(sack1, sack2, sack3);

      const grainBarrel = createWoodenBarrel(0.18, 0.44, wheelWoodMat, ironMat);
      grainBarrel.position.set(-1.38, GROUND_Y + 0.22, 1.18);
      group.add(grainBarrel);

      H.enableShadows(group);

      return {
        group,
        windClusters: [],
        windFruits: [],
        idleParts: [{ mesh: wheelGroup, axis: "x", base: 0, spin: 0.85 }]
      };
    }
  };

  // =====================================================================
  // 5. ORCHARD PLOT (`orchard_land`)
  // =====================================================================
  window.PLACE_SPECIES.orchard_land = {
    camera: { theta: 0.44, phi: 1.20, radius: 6.8, target: [0, 0.95, 0] },
    build() {
      const group = new THREE.Group();
      const rand = H.mulberry32(5051);
      const windClusters = [];

      // Lush green meadow parcel
      const pad = H.createTerrainPad(2.8, 2.7, { topY: GROUND_Y, bumpAmp: 0.015, seed: 505 });
      group.add(pad);

      // Materials (matte roughness 0.84–0.94, metalness 0 on soil/wood/foliage)
      const soilMat = makeSoilMat("#4e3724", { furrows: 4, seed: 506, repX: 1, repY: 3 });
      const barkMat = makePlankMat("#5d4029", { horizontal: false, boards: 4, seed: 507, roughness: 0.92 });
      const postMat = makePlankMat("#6d5035", { horizontal: false, boards: 4, seed: 508, roughness: 0.89 });
      const crateWoodMat = makePlankMat("#9f794d", { horizontal: true, boards: 4, seed: 509, roughness: 0.87 });
      const wickerMat = makePlankMat("#b88a4a", { horizontal: true, boards: 8, seed: 510, roughness: 0.90 });
      const ladderMat = makePlankMat("#8d6b47", { horizontal: false, boards: 4, seed: 511, roughness: 0.88 });
      const wireMat = new THREE.MeshStandardMaterial({ color: "#9da5ab", roughness: 0.45, metalness: 0.60 });

      const leafMats = [
        makeMatteMat("#4b7b2b", 0.88),
        makeMatteMat("#5b8d35", 0.87),
        makeMatteMat("#3f6a24", 0.90)
      ];
      const appleMat = makeMatteMat("#cf2b24", 0.62);
      const pearMat = makeMatteMat("#d8b02c", 0.65);

      const rowXs = [-1.06, 1.06];
      const treeZs = [-1.32, 0.0, 1.32];

      // 2 neat raised dark mulched/tilled soil planting strips + trellis end-posts & wires
      for (const rx of rowXs) {
        const bed = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.075, 4.18), soilMat);
        bed.position.set(rx, GROUND_Y + 0.032, 0);
        group.add(bed);

        // Stout wooden end-posts + anchor brace + 3 tension trellis wires
        for (const ez of [-2.02, 2.02]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 1.24, 10), postMat);
          post.position.set(rx, GROUND_Y + 0.58, ez);
          group.add(post);

          const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.72, 8), postMat);
          const dir = ez < 0 ? 1 : -1;
          brace.position.set(rx, GROUND_Y + 0.30, ez + dir * 0.24);
          brace.rotation.x = dir * 0.72;
          group.add(brace);
        }

        for (const wy of [0.46, 0.78, 1.08]) {
          const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 4.04, 6), wireMat);
          wire.rotation.x = Math.PI * 0.5;
          wire.position.set(rx, GROUND_Y + wy, 0);
          group.add(wire);
        }
      }

      // 6 gnarled dwarf orchard fruit trees (2 rows of 3) with breeze-swaying canopies & dappled fruit
      let treeIdx = 0;
      for (const rx of rowXs) {
        for (const tz of treeZs) {
          const treeGrp = new THREE.Group();
          treeGrp.position.set(rx, GROUND_Y + 0.06, tz);
          group.add(treeGrp);

          const trunkH = 0.54 + rand() * 0.08;
          const leanX = (rand() - 0.5) * 0.08;
          const leanZ = (rand() - 0.5) * 0.08;

          const trunkPts = [
            new THREE.Vector3(0, -0.02, 0),
            new THREE.Vector3(leanX * 0.6, trunkH * 0.5, leanZ * 0.6),
            new THREE.Vector3(leanX, trunkH, leanZ)
          ];
          const trunkGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 8, 0.068, 8, false);
          const trunk = new THREE.Mesh(trunkGeo, barkMat);
          treeGrp.add(trunk);

          // Flared collar roots
          for (let r = 0; r < 3; r++) {
            const rang = (r / 3) * Math.PI * 2 + rand() * 0.7;
            const root = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.046, 0.18, 6), barkMat);
            root.position.set(Math.cos(rang) * 0.06, 0.04, Math.sin(rang) * 0.06);
            root.rotation.set(Math.sin(rang) * 0.85, 0, -Math.cos(rang) * 0.85);
            treeGrp.add(root);
          }

          // Canopy wind cluster anchored at top of trunk
          const windGroup = new THREE.Group();
          windGroup.position.set(leanX, trunkH, leanZ);
          treeGrp.add(windGroup);

          const isPearRow = rx > 0;
          const fruitMat = isPearRow ? pearMat : appleMat;

          // 4 spreading scaffold branches
          const branchCount = 4;
          for (let b = 0; b < branchCount; b++) {
            const bang = (b / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
            const bLen = 0.34 + rand() * 0.12;
            const bEnd = new THREE.Vector3(
              Math.cos(bang) * bLen,
              0.24 + rand() * 0.16,
              Math.sin(bang) * bLen
            );
            const bCurve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(0, -0.02, 0),
              new THREE.Vector3(bEnd.x * 0.5, bEnd.y * 0.55, bEnd.z * 0.5),
              bEnd
            ]);
            const bMesh = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 6, 0.028, 7, false), barkMat);
            windGroup.add(bMesh);

            // Canopy foliage tuft at branch tip
            const blobR = 0.25 + rand() * 0.07;
            const leafM = leafMats[(treeIdx + b) % leafMats.length];
            const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(blobR, 1), leafM);
            blob.scale.set(1.12, 0.84, 1.12);
            blob.position.set(bEnd.x * 1.05, bEnd.y + 0.06, bEnd.z * 1.05);
            windGroup.add(blob);

            // Ripe apples/pears dappled around each foliage cluster
            for (let f = 0; f < 3; f++) {
              const fang = rand() * Math.PI * 2;
              const fElev = (rand() - 0.35) * 0.8;
              const fr = blobR * 0.88;
              const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), fruitMat);
              if (isPearRow) fruit.scale.set(0.88, 1.18, 0.88);
              fruit.position.set(
                blob.position.x + Math.cos(fang) * fr,
                blob.position.y + Math.sin(fElev) * fr * 0.7,
                blob.position.z + Math.sin(fang) * fr
              );
              windGroup.add(fruit);
            }
          }

          // Top crown canopy cluster
          const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), leafMats[treeIdx % leafMats.length]);
          crown.scale.set(1.15, 0.88, 1.15);
          crown.position.set(0, 0.44, 0);
          windGroup.add(crown);

          windClusters.push({
            group: windGroup,
            baseQuat: windGroup.quaternion.clone(),
            phase: treeIdx * 1.05 + 0.4,
            amp: 0.026
          });
          treeIdx++;
        }
      }

      // Harvest props in center alley
      // 1. Weathered wooden A-frame orchard picking ladder
      const ladderGrp = new THREE.Group();
      ladderGrp.position.set(-0.24, GROUND_Y, 0.16);
      ladderGrp.rotation.y = 0.38;
      const ladderH = 1.24;
      const spread = 0.32;
      const railAng = Math.atan2(spread, ladderH);
      const railLen = Math.hypot(ladderH, spread);

      for (const sx of [-0.17, 0.17]) {
        // Front climbing rails
        const fRail = new THREE.Mesh(new THREE.BoxGeometry(0.035, railLen, 0.055), ladderMat);
        fRail.position.set(sx, ladderH * 0.5, spread * 0.5);
        fRail.rotation.x = -railAng;
        // Back prop rails
        const bRail = new THREE.Mesh(new THREE.BoxGeometry(0.035, railLen, 0.045), ladderMat);
        bRail.position.set(sx, ladderH * 0.5, -spread * 0.5);
        bRail.rotation.x = railAng;
        ladderGrp.add(fRail, bRail);
      }
      const topStep = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.16), ladderMat);
      topStep.position.set(0, ladderH - 0.01, 0);
      ladderGrp.add(topStep);
      for (let s = 1; s <= 4; s++) {
        const frac = s / 5;
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.026, 0.065), ladderMat);
        rung.position.set(0, frac * ladderH, (1 - frac) * spread);
        ladderGrp.add(rung);
      }
      group.add(ladderGrp);

      // Helper to fill crates/baskets with heaped ripe fruit
      function fillFruitHeap(container, w, d, yBase, count, usePear) {
        const fMat = usePear ? pearMat : appleMat;
        for (let i = 0; i < count; i++) {
          const fx = (rand() - 0.5) * w * 0.72;
          const fz = (rand() - 0.5) * d * 0.72;
          const layer = i >= count * 0.62 ? 0.045 : 0;
          const f = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), fMat);
          if (usePear) f.scale.set(0.88, 1.18, 0.88);
          f.position.set(fx, yBase + layer + rand() * 0.015, fz);
          container.add(f);
        }
      }

      // 2. Two slatted wooden harvest crates brimming with ripe fruit
      const crate1 = createSlattedCrate(0.38, 0.22, 0.28, crateWoodMat);
      crate1.position.set(0.06, GROUND_Y, 1.06);
      crate1.rotation.y = 0.22;
      fillFruitHeap(crate1, 0.34, 0.24, 0.20, 14, false);

      const crate2 = createSlattedCrate(0.36, 0.20, 0.26, crateWoodMat);
      crate2.position.set(0.34, GROUND_Y, 1.38);
      crate2.rotation.y = -0.34;
      fillFruitHeap(crate2, 0.32, 0.22, 0.18, 13, true);
      group.add(crate1, crate2);

      // 3. Two woven wicker baskets brimming with ripe fruit
      function createFruitBasket(usePear) {
        const bGrp = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.20, 14), wickerMat);
        body.position.y = 0.10;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 16), wickerMat);
        rim.rotation.x = Math.PI * 0.5;
        rim.position.y = 0.20;
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.014, 6, 14, Math.PI), wickerMat);
        handle.position.y = 0.20;
        bGrp.add(body, rim, handle);
        fillFruitHeap(bGrp, 0.24, 0.24, 0.18, 12, usePear);
        return bGrp;
      }
      const basket1 = createFruitBasket(false);
      basket1.position.set(-0.26, GROUND_Y, 1.36);
      basket1.rotation.y = 0.5;
      const basket2 = createFruitBasket(true);
      basket2.position.set(0.12, GROUND_Y, 1.66);
      basket2.rotation.y = -0.4;
      group.add(basket1, basket2);

      H.enableShadows(group);
      return { group, windClusters, windFruits: [], idleParts: [] };
    }
  };
})();

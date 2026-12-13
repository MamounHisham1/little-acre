(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  if (!H) {
    throw new Error("PLACE_HELPERS must be loaded before places_buildings_a.js");
  }

  const {
    mulberry32,
    makeCanvasTex,
    makePlankTexture,
    makeShingleTexture,
    makeStoneTexture,
    makeMetalTexture,
    makeSoilTexture,
    makeWaterTexture,
    createTerrainPad,
    createGableRoof,
    createGambrelRoof,
    createFramedWindow,
    createFenceRun,
    enableShadows,
    GROUND_Y
  } = H;

  const UP = new THREE.Vector3(0, 1, 0);

  function makeMesh(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function makeBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = makeMesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  }

  // Oriented cylindrical strut/brace connecting two exact 3D points
  function makeStrut(pA, pB, radius, mat, radialSegs = 6) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    if (len < 1e-5) return new THREE.Group();
    const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegs);
    const mesh = makeMesh(geo, mat);
    mesh.position.copy(pA).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
    return mesh;
  }

  // Meadow terrain pad texture with organic dirt/gravel courtyard apron
  function makeCourtyardPadTexture(opts = {}) {
    const r = mulberry32(opts.seed || 811);
    const grassHex = opts.grassHex || "#4f7432";
    const dirtHex = opts.dirtHex || "#8f7553";
    const dirtCx = opts.dirtCx ?? 256;
    const dirtCy = opts.dirtCy ?? 300;
    const dirtRx = opts.dirtRx ?? 130;
    const dirtRy = opts.dirtRy ?? 140;
    return makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = grassHex;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 3200; i++) {
        ctx.fillStyle = r() < 0.48 ? "rgba(128,172,70,0.22)" : "rgba(30,54,18,0.18)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2 + r() * 6, 1.2 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft blended dirt/gravel patch
      const grad = ctx.createRadialGradient(dirtCx, dirtCy, dirtRx * 0.25, dirtCx, dirtCy, Math.max(dirtRx, dirtRy));
      grad.addColorStop(0, dirtHex);
      grad.addColorStop(0.68, dirtHex);
      grad.addColorStop(1, "rgba(143, 117, 83, 0)");
      ctx.save();
      ctx.translate(dirtCx, dirtCy);
      ctx.scale(1, dirtRy / Math.max(1, dirtRx));
      ctx.translate(-dirtCx, -dirtCy);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(dirtCx, dirtCy, dirtRx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (opts.pathRect) {
        const pr = opts.pathRect;
        const pGrad = ctx.createLinearGradient(pr.x, pr.y, pr.x, pr.y + pr.h);
        pGrad.addColorStop(0, dirtHex);
        pGrad.addColorStop(1, "rgba(143, 117, 83, 0)");
        ctx.fillStyle = pGrad;
        ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
      }

      // Pebbles & soil speckles over dirt
      for (let i = 0; i < 1400; i++) {
        const px = r() * w;
        const py = r() * h;
        const dx = (px - dirtCx) / Math.max(1, dirtRx);
        const dy = (py - dirtCy) / Math.max(1, dirtRy);
        if (dx * dx + dy * dy < 0.85) {
          ctx.fillStyle = r() < 0.5 ? "rgba(45, 34, 22, 0.20)" : "rgba(210, 185, 145, 0.16)";
          ctx.beginPath();
          ctx.arc(px, py, 1 + r() * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }

  // Straw bale texture
  function makeStrawTexture(seed = 830) {
    const r = mulberry32(seed);
    return makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#cfa03e";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = r() * w;
        const y = r() * h;
        const len = 12 + r() * 26;
        const ang = (r() - 0.5) * 0.45;
        ctx.strokeStyle = r() < 0.5 ? "rgba(246, 212, 112, 0.48)" : "rgba(138, 96, 28, 0.42)";
        ctx.lineWidth = 1.2 + r() * 1.4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        ctx.stroke();
      }
    });
  }

  // =========================================================================
  // 1. RED BARN (Classic Gambrel Board-and-Batten Timber Barn)
  // =========================================================================
  function buildBarn() {
    const group = new THREE.Group();
    const idleParts = [];

    // Ground courtyard pad
    const padTex = makeCourtyardPadTexture({
      seed: 801,
      dirtCx: 256,
      dirtCy: 365,
      dirtRx: 145,
      dirtRy: 115,
      dirtHex: "#8c7252"
    });
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.94, metalness: 0.0 });
    group.add(createTerrainPad(2.6, 2.8, { mat: padMat, seed: 801 }));

    // Materials
    const stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#878074", { mortar: "#625c53", rows: 5, cols: 8, repX: 4, repY: 1, seed: 802 }),
      roughness: 0.92,
      metalness: 0.0
    });
    const redPlankMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#a82820", { boards: 12, repX: 2, repY: 1, seed: 803 }),
      roughness: 0.87,
      metalness: 0.0
    });
    const redDoorMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#98221b", { boards: 7, repX: 1, repY: 1, seed: 804 }),
      roughness: 0.86,
      metalness: 0.0
    });
    const whiteTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf2ede2,
      roughness: 0.85,
      metalness: 0.0
    });
    const shingleMat = new THREE.MeshStandardMaterial({
      map: makeShingleTexture("#2f353c", { rows: 12, cols: 10, repX: 3, repY: 3, seed: 805 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const darkGlassMat = new THREE.MeshStandardMaterial({
      color: 0x26343d,
      roughness: 0.22,
      metalness: 0.08
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x2c3035,
      roughness: 0.50,
      metalness: 0.55
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc99c3c,
      roughness: 0.30,
      metalness: 0.75
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#7d5a3b", { boards: 8, repX: 1, repY: 1, seed: 806 }),
      roughness: 0.89,
      metalness: 0.0
    });
    const strawMat = new THREE.MeshStandardMaterial({
      map: makeStrawTexture(807),
      roughness: 0.93,
      metalness: 0.0
    });

    const W = 2.48;
    const L = 3.16;
    const hw = W * 0.5;
    const hl = L * 0.5;
    const foundTop = 0.38;
    const eaveY = 1.64;
    const wallH = eaveY - foundTop;
    const h1 = 0.72;
    const h2 = 0.48;
    const midX = W * 0.30;

    // 1. Stone foundation skirt (y = 0.0..0.38)
    group.add(makeBox(W + 0.08, foundTop, L + 0.08, stoneMat, 0, foundTop * 0.5, 0));

    // 2. Main lower timber body (y = 0.38..1.64)
    group.add(makeBox(W, wallH, L, redPlankMat, 0, foundTop + wallH * 0.5, 0));

    // Upper gambrel gable wall extruded solid prism tucked neatly under createGambrelRoof
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-hw + 0.075, 0);
    gableShape.lineTo(-midX + 0.065, h1 - 0.125);
    gableShape.lineTo(0, h1 + h2 - 0.135);
    gableShape.lineTo(midX - 0.065, h1 - 0.125);
    gableShape.lineTo(hw - 0.075, 0);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: L, bevelEnabled: false });
    gableGeo.translate(0, 0, -hl);
    const gableMesh = makeMesh(gableGeo, redPlankMat);
    gableMesh.position.y = eaveY;
    group.add(gableMesh);

    // 3. Gambrel shingle roof
    const roof = createGambrelRoof(W, L, h1, h2, 0.16, shingleMat, whiteTrimMat);
    roof.position.y = eaveY;
    group.add(roof);

    // 4. White corner posts, sill bands, eave fascia, and gambrel gable rake trim
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.09, wallH + 0.04, 0.09, whiteTrimMat, sx * (hw - 0.01), foundTop + wallH * 0.5, sz * (hl - 0.01)));
      }
      // Side eave trim & sill trim
      group.add(makeBox(0.05, 0.07, L + 0.04, whiteTrimMat, sx * (hw + 0.01), eaveY - 0.02, 0));
      group.add(makeBox(0.05, 0.05, L + 0.06, whiteTrimMat, sx * (hw + 0.01), foundTop + 0.02, 0));

      // Vertical batten ribs along side walls
      for (let i = -4; i <= 4; i++) {
        const bz = i * 0.32;
        group.add(makeBox(0.025, wallH - 0.06, 0.028, redPlankMat, sx * (hw + 0.008), foundTop + wallH * 0.5, bz));
      }
    }

    // Gambrel gable rake trim on front and back ends
    const rakePts = [
      new THREE.Vector3(-hw - 0.13, eaveY - 0.05, 0),
      new THREE.Vector3(-midX, eaveY + h1, 0),
      new THREE.Vector3(0, eaveY + h1 + h2, 0),
      new THREE.Vector3(midX, eaveY + h1, 0),
      new THREE.Vector3(hw + 0.13, eaveY - 0.05, 0)
    ];
    for (const sz of [-1, 1]) {
      const zPos = sz * (hl + 0.14);
      for (let i = 0; i < rakePts.length - 1; i++) {
        const a = rakePts[i].clone().setZ(zPos);
        const b = rakePts[i + 1].clone().setZ(zPos);
        group.add(makeStrut(a, b, 0.032, whiteTrimMat, 4));
      }
      // End sill board
      group.add(makeBox(W + 0.06, 0.05, 0.05, whiteTrimMat, 0, foundTop + 0.02, sz * (hl + 0.01)));
    }

    // 5. Front (+z) & Back (-z) sliding double barn doors with white X-bracing & iron track
    function buildSlidingDoors(zSide) {
      const doorGrp = new THREE.Group();
      const zWall = zSide * hl;
      const doorW = 0.54;
      const doorH = 1.12;
      const doorY = foundTop + doorH * 0.5 + 0.01;

      // White outer doorway surround
      doorGrp.add(makeBox(doorW * 2 + 0.12, 0.06, 0.05, whiteTrimMat, 0, foundTop + doorH + 0.04, zWall + zSide * 0.01));
      doorGrp.add(makeBox(0.06, doorH + 0.06, 0.05, whiteTrimMat, -doorW - 0.04, doorY, zWall + zSide * 0.01));
      doorGrp.add(makeBox(0.06, doorH + 0.06, 0.05, whiteTrimMat, doorW + 0.04, doorY, zWall + zSide * 0.01));

      // Two door leaves with white X-bracing
      for (const leafSide of [-1, 1]) {
        const leafGrp = new THREE.Group();
        const lx = leafSide * (doorW * 0.5 + 0.012);
        const lz = zWall + zSide * 0.035;
        leafGrp.add(makeBox(doorW, doorH, 0.04, redDoorMat, lx, doorY, lz));

        const fz = lz + zSide * 0.024;
        // White perimeter frame on leaf
        leafGrp.add(makeBox(doorW + 0.01, 0.055, 0.02, whiteTrimMat, lx, doorY + doorH * 0.5 - 0.025, fz));
        leafGrp.add(makeBox(doorW + 0.01, 0.055, 0.02, whiteTrimMat, lx, doorY - doorH * 0.5 + 0.025, fz));
        leafGrp.add(makeBox(0.055, doorH, 0.02, whiteTrimMat, lx - doorW * 0.5 + 0.025, doorY, fz));
        leafGrp.add(makeBox(0.055, doorH, 0.02, whiteTrimMat, lx + doorW * 0.5 - 0.025, doorY, fz));
        leafGrp.add(makeBox(doorW, 0.048, 0.02, whiteTrimMat, lx, doorY, fz));

        // Crisp white X-brace across upper and lower panels (or full leaf)
        const pBL = new THREE.Vector3(lx - doorW * 0.42, doorY - doorH * 0.44, fz);
        const pTR = new THREE.Vector3(lx + doorW * 0.42, doorY + doorH * 0.44, fz);
        const pTL = new THREE.Vector3(lx - doorW * 0.42, doorY + doorH * 0.44, fz);
        const pBR = new THREE.Vector3(lx + doorW * 0.42, doorY - doorH * 0.44, fz);
        leafGrp.add(makeStrut(pBL, pTR, 0.022, whiteTrimMat, 4));
        leafGrp.add(makeStrut(pTL, pBR, 0.022, whiteTrimMat, 4));

        // Iron roller strap & handle
        leafGrp.add(makeBox(0.035, 0.16, 0.025, ironMat, lx - leafSide * 0.16, doorY + doorH * 0.5 + 0.04, fz + zSide * 0.005));
        leafGrp.add(makeBox(0.035, 0.16, 0.025, ironMat, lx + leafSide * 0.16, doorY + doorH * 0.5 + 0.04, fz + zSide * 0.005));
        leafGrp.add(makeBox(0.028, 0.11, 0.035, ironMat, lx - leafSide * (doorW * 0.36), doorY - 0.06, fz + zSide * 0.018));

        doorGrp.add(leafGrp);
      }

      // Iron sliding track beam above doors
      doorGrp.add(makeBox(1.88, 0.045, 0.055, ironMat, 0, foundTop + doorH + 0.10, zWall + zSide * 0.055));
      for (const bx of [-0.82, -0.28, 0.28, 0.82]) {
        doorGrp.add(makeBox(0.04, 0.06, 0.07, ironMat, bx, foundTop + doorH + 0.10, zWall + zSide * 0.03));
      }
      return doorGrp;
    }

    group.add(buildSlidingDoors(1));
    group.add(buildSlidingDoors(-1));

    // 6. Upper haymow loft door (front +z gable, ajar with hay peeking & overhanging pulley beam)
    const loftY = eaveY + 0.36;
    const loftW = 0.46;
    const loftH = 0.52;
    const loftZ = hl;
    // White frame & dark interior hay recess
    group.add(makeBox(loftW + 0.09, loftH + 0.09, 0.05, whiteTrimMat, 0, loftY, loftZ + 0.01));
    const darkInteriorMat = new THREE.MeshStandardMaterial({ color: 0x1d1610, roughness: 0.95, metalness: 0.0 });
    group.add(makeBox(loftW - 0.03, loftH - 0.03, 0.06, darkInteriorMat, 0, loftY, loftZ + 0.015));
    // Golden hay tuft inside open loft
    group.add(makeBox(loftW * 0.65, loftH * 0.34, 0.08, strawMat, 0.02, loftY - loftH * 0.26, loftZ + 0.03));

    // Hinged loft door leaf swung open slightly
    const loftDoorPivot = new THREE.Group();
    loftDoorPivot.position.set(-loftW * 0.5, loftY, loftZ + 0.045);
    loftDoorPivot.rotation.y = -0.62;
    loftDoorPivot.add(makeBox(loftW, loftH, 0.035, redDoorMat, loftW * 0.5, 0, 0));
    loftDoorPivot.add(makeBox(loftW, 0.04, 0.045, whiteTrimMat, loftW * 0.5, loftH * 0.5 - 0.02, 0.005));
    loftDoorPivot.add(makeBox(loftW, 0.04, 0.045, whiteTrimMat, loftW * 0.5, -loftH * 0.5 + 0.02, 0.005));
    loftDoorPivot.add(makeBox(0.04, loftH, 0.045, whiteTrimMat, 0.02, 0, 0.005));
    loftDoorPivot.add(makeBox(0.04, loftH, 0.045, whiteTrimMat, loftW - 0.02, 0, 0.005));
    loftDoorPivot.add(makeStrut(
      new THREE.Vector3(0.04, -loftH * 0.42, 0.02),
      new THREE.Vector3(loftW - 0.04, loftH * 0.42, 0.02),
      0.016, whiteTrimMat, 4
    ));
    group.add(loftDoorPivot);

    // Overhanging hay-pulley beam + pulley wheel + hook
    const beamY = eaveY + h1 + h2 - 0.16;
    group.add(makeBox(0.11, 0.12, 0.62, whiteTrimMat, 0, beamY, hl + 0.24));
    group.add(makeBox(0.13, 0.04, 0.18, shingleMat, 0, beamY + 0.08, hl + 0.44));
    const pulleyWheel = makeMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14), ironMat);
    pulleyWheel.rotation.z = Math.PI * 0.5;
    pulleyWheel.position.set(0, beamY - 0.10, hl + 0.45);
    group.add(pulleyWheel);
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb99d6b, roughness: 0.92, metalness: 0.0 });
    group.add(makeMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), ropeMat).translateX(0).translateY(beamY - 0.31).translateZ(hl + 0.45));
    const hookRing = makeMesh(new THREE.TorusGeometry(0.042, 0.012, 6, 12, Math.PI * 1.45), ironMat);
    hookRing.position.set(0, beamY - 0.55, hl + 0.45);
    hookRing.rotation.z = Math.PI * 0.75;
    group.add(hookRing);

    // 7. Side framed windows (3 per side)
    for (const sx of [-1, 1]) {
      for (const wz of [-0.94, 0.0, 0.94]) {
        const win = createFramedWindow(0.40, 0.46, whiteTrimMat, darkGlassMat);
        win.position.set(sx * (hw + 0.015), foundTop + wallH * 0.52, wz);
        win.rotation.y = sx * Math.PI * 0.5;
        group.add(win);
      }
    }

    // 8. Rooftop white square cupola louver vent + pyramid shingle cap + brass weathervane
    const cupY = eaveY + h1 + h2 - 0.10;
    const cupGroup = new THREE.Group();
    cupGroup.position.set(0, cupY, 0);
    // Base collar & trim
    cupGroup.add(makeBox(0.52, 0.28, 0.52, whiteTrimMat, 0, 0.12, 0));
    cupGroup.add(makeBox(0.56, 0.05, 0.56, whiteTrimMat, 0, 0.27, 0));
    // Louver chamber
    cupGroup.add(makeBox(0.42, 0.34, 0.42, darkInteriorMat, 0, 0.45, 0));
    // 4 corner cupola posts
    for (const cx of [-0.20, 0.20]) {
      for (const cz of [-0.20, 0.20]) {
        cupGroup.add(makeBox(0.06, 0.36, 0.06, whiteTrimMat, cx, 0.45, cz));
      }
    }
    // Louver slats on 4 sides
    for (let s = 0; s < 4; s++) {
      const sy = 0.34 + s * 0.075;
      for (const side of [-1, 1]) {
        const slatZ = makeBox(0.34, 0.025, 0.045, whiteTrimMat, 0, sy, side * 0.21);
        slatZ.rotation.x = side * 0.55;
        cupGroup.add(slatZ);
        const slatX = makeBox(0.045, 0.025, 0.34, whiteTrimMat, side * 0.21, sy, 0);
        slatX.rotation.z = -side * 0.55;
        cupGroup.add(slatX);
      }
    }
    // Cupola cornice & pyramid shingle cap
    cupGroup.add(makeBox(0.54, 0.05, 0.54, whiteTrimMat, 0, 0.64, 0));
    const cupRoof = makeMesh(new THREE.ConeGeometry(0.42, 0.32, 4), shingleMat);
    cupRoof.rotation.y = Math.PI * 0.25;
    cupRoof.position.y = 0.82;
    cupGroup.add(cupRoof);

    // Brass weathervane
    cupGroup.add(makeMesh(new THREE.CylinderGeometry(0.012, 0.015, 0.42, 8), brassMat).translateY(1.14));
    cupGroup.add(makeMesh(new THREE.SphereGeometry(0.036, 10, 8), brassMat).translateY(1.06));
    cupGroup.add(makeBox(0.28, 0.014, 0.014, brassMat, 0, 1.24, 0));
    cupGroup.add(makeBox(0.014, 0.014, 0.28, brassMat, 0, 1.24, 0));
    const vaneArrow = new THREE.Group();
    vaneArrow.position.y = 1.34;
    vaneArrow.rotation.y = 0.45;
    vaneArrow.add(makeBox(0.32, 0.016, 0.012, brassMat, 0, 0, 0));
    const arrowTip = makeMesh(new THREE.ConeGeometry(0.032, 0.08, 4), brassMat);
    arrowTip.rotation.z = -Math.PI * 0.5;
    arrowTip.position.x = 0.17;
    vaneArrow.add(arrowTip);
    vaneArrow.add(makeBox(0.09, 0.09, 0.012, brassMat, -0.14, 0.02, 0));
    cupGroup.add(vaneArrow);
    group.add(cupGroup);

    // 9. Outside props: 2 straw bales, wooden water barrel, leaning cart wheel, hitching rail
    function addStrawBale(x, y, z, rotY) {
      const baleGrp = new THREE.Group();
      baleGrp.position.set(x, y + 0.14, z);
      baleGrp.rotation.y = rotY;
      baleGrp.add(makeBox(0.48, 0.28, 0.30, strawMat, 0, 0, 0));
      for (const tx of [-0.14, 0.14]) {
        baleGrp.add(makeBox(0.016, 0.292, 0.312, ropeMat, tx, 0, 0));
      }
      group.add(baleGrp);
    }
    addStrawBale(1.38, GROUND_Y, 1.56, 0.22);
    addStrawBale(1.32, GROUND_Y, 1.12, -0.14);

    // Wooden water barrel
    const barrelGrp = new THREE.Group();
    barrelGrp.position.set(-1.38, GROUND_Y, 1.50);
    const barrelPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.18, 0.0),
      new THREE.Vector2(0.22, 0.24),
      new THREE.Vector2(0.185, 0.48),
      new THREE.Vector2(0.16, 0.48),
      new THREE.Vector2(0.16, 0.40),
      new THREE.Vector2(0.0, 0.40)
    ];
    barrelGrp.add(makeMesh(new THREE.LatheGeometry(barrelPts, 16), woodMat));
    for (const hy of [0.10, 0.38]) {
      const hoop = makeMesh(new THREE.TorusGeometry(0.205, 0.012, 6, 20), ironMat);
      hoop.rotation.x = Math.PI * 0.5;
      hoop.position.y = hy;
      barrelGrp.add(hoop);
    }
    const barrelWater = makeMesh(
      new THREE.CircleGeometry(0.16, 16),
      new THREE.MeshStandardMaterial({ map: makeWaterTexture("#2e6e7c", { seed: 808 }), roughness: 0.18, metalness: 0.06 })
    );
    barrelWater.rotation.x = -Math.PI * 0.5;
    barrelWater.position.y = 0.42;
    barrelGrp.add(barrelWater);
    group.add(barrelGrp);

    // Spoked wooden cart wheel leaning against front wall beside the door
    const wheelGrp = new THREE.Group();
    wheelGrp.position.set(-0.88, GROUND_Y + 0.32, hl + 0.15);
    wheelGrp.rotation.x = -0.22;
    wheelGrp.rotation.y = 0.08;
    const wRim = makeMesh(new THREE.TorusGeometry(0.32, 0.028, 8, 22), woodMat);
    wheelGrp.add(wRim);
    const ironTire = makeMesh(new THREE.TorusGeometry(0.345, 0.010, 6, 22), ironMat);
    wheelGrp.add(ironTire);
    const wHub = makeMesh(new THREE.CylinderGeometry(0.06, 0.06, 0.10, 12), woodMat);
    wHub.rotation.x = Math.PI * 0.5;
    wheelGrp.add(wHub);
    for (let s = 0; s < 10; s++) {
      const ang = (s / 10) * Math.PI * 2;
      const spoke = makeMesh(new THREE.CylinderGeometry(0.014, 0.016, 0.60, 6), woodMat);
      spoke.rotation.z = ang;
      wheelGrp.add(spoke);
    }
    group.add(wheelGrp);

    // Rustic hitching rail on front-left yard
    group.add(createFenceRun(-1.72, 0.48, -1.72, 1.32, GROUND_Y, 1, woodMat, { postH: 0.72, postR: 0.048, rails: 1 }));

    enableShadows(group);
    return { group, idleParts, windClusters: [], windFruits: [] };
  }

  // =========================================================================
  // 2. GRAIN SILO (Ribbed Galvanized Steel & Concrete Stave Farm Silo)
  // =========================================================================
  function buildSilo() {
    const group = new THREE.Group();
    const idleParts = [];

    const padTex = makeCourtyardPadTexture({
      seed: 821,
      dirtCx: 256,
      dirtCy: 256,
      dirtRx: 175,
      dirtRy: 145,
      dirtHex: "#877f70"
    });
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.94, metalness: 0.0 });
    group.add(createTerrainPad(2.1, 2.1, { mat: padMat, seed: 821 }));

    // Materials
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x99958c,
      roughness: 0.91,
      metalness: 0.0
    });
    const staveMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#b4b0a5", { mortar: "#888378", rows: 14, cols: 16, repX: 2, repY: 2, seed: 822 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const galvDomeMat = new THREE.MeshStandardMaterial({
      map: makeMetalTexture("#bcc6d0", { ribs: 22, repX: 2, repY: 1, seed: 823 }),
      roughness: 0.34,
      metalness: 0.65
    });
    const galvBinMat = new THREE.MeshStandardMaterial({
      map: makeMetalTexture("#aeb8c2", { ribs: 18, repX: 2, repY: 1, seed: 824 }),
      roughness: 0.36,
      metalness: 0.62
    });
    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0xa4aeb8,
      roughness: 0.38,
      metalness: 0.64
    });
    const hoopSteelMat = new THREE.MeshStandardMaterial({
      color: 0x4b525a,
      roughness: 0.42,
      metalness: 0.58
    });
    const redAccentMat = new THREE.MeshStandardMaterial({
      color: 0xaa3026,
      roughness: 0.72,
      metalness: 0.15
    });

    const sx = -0.44;
    const sz = 0.0;
    const siloR = 0.72;
    const baseTop = 0.32;
    const towerH = 3.18;
    const towerTop = baseTop + towerH; // 3.50

    // 1. Concrete circular pad base (y = 0.08..0.32)
    group.add(makeMesh(new THREE.CylinderGeometry(0.95, 0.99, 0.24, 32), concreteMat).translateX(sx).translateY(0.20).translateZ(sz));

    // 2. Concrete stave cylindrical tower
    group.add(makeMesh(new THREE.CylinderGeometry(siloR, siloR, towerH, 32), staveMat).translateX(sx).translateY(baseTop + towerH * 0.5).translateZ(sz));
    // Top concrete rim collar
    group.add(makeMesh(new THREE.CylinderGeometry(siloR + 0.03, siloR + 0.02, 0.08, 32), concreteMat).translateX(sx).translateY(towerTop - 0.03).translateZ(sz));

    // 3. Darker horizontal steel tension hoops (closer spacing near bottom)
    const hoopHeights = [0.46, 0.64, 0.84, 1.07, 1.32, 1.60, 1.90, 2.22, 2.56, 2.90, 3.20, 3.44];
    for (const hy of hoopHeights) {
      const hoop = makeMesh(new THREE.TorusGeometry(siloR + 0.012, 0.014, 8, 32), hoopSteelMat);
      hoop.rotation.x = Math.PI * 0.5;
      hoop.position.set(sx, hy, sz);
      group.add(hoop);
    }

    // 4. External vertical unloading chute box (facing front-right at angle ~0.55 rad)
    const chuteAng = 0.55;
    const chuteGrp = new THREE.Group();
    chuteGrp.position.set(sx, 0, sz);
    chuteGrp.rotation.y = chuteAng;
    const cz = siloR + 0.09;
    chuteGrp.add(makeBox(0.32, 2.86, 0.22, galvSteelMat, 0, 1.96, cz));
    // Chute seam ribs & small access hatches
    for (let y = 0.72; y <= 3.12; y += 0.48) {
      chuteGrp.add(makeBox(0.35, 0.03, 0.25, hoopSteelMat, 0, y, cz));
      chuteGrp.add(makeBox(0.20, 0.22, 0.03, hoopSteelMat, 0, y + 0.22, cz + 0.11));
    }
    // Curved chute top hood into dome & bottom discharge spout
    chuteGrp.add(makeBox(0.32, 0.22, 0.30, galvSteelMat, 0, 3.42, cz - 0.05));
    const spout = makeBox(0.26, 0.22, 0.26, hoopSteelMat, 0, 0.46, cz + 0.07);
    spout.rotation.x = 0.55;
    chuteGrp.add(spout);
    group.add(chuteGrp);

    // 5. Galvanized safety ladder cage running up the front-left side (InstancedMesh for rungs)
    const ladAng = -0.32;
    const ladGrp = new THREE.Group();
    ladGrp.position.set(sx, 0, sz);
    ladGrp.rotation.y = ladAng;
    const ladZ = siloR + 0.11;
    const ladH = 3.24;
    // Two vertical side rails
    for (const rx of [-0.11, 0.11]) {
      ladGrp.add(makeMesh(new THREE.CylinderGeometry(0.013, 0.013, ladH, 6), galvSteelMat).translateX(rx).translateY(0.34 + ladH * 0.5).translateZ(ladZ));
      // Stand-off brackets to silo wall
      for (const by of [0.65, 1.45, 2.25, 3.05]) {
        ladGrp.add(makeBox(0.02, 0.025, 0.14, hoopSteelMat, rx, by, ladZ - 0.06));
      }
    }
    // Instanced horizontal rungs
    const rungCount = 16;
    const rungGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.22, 6);
    rungGeo.rotateZ(Math.PI * 0.5);
    const rungInst = new THREE.InstancedMesh(rungGeo, galvSteelMat, rungCount);
    rungInst.castShadow = true;
    rungInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rungCount; i++) {
      dummy.position.set(0, 0.44 + i * 0.20, ladZ);
      dummy.updateMatrix();
      rungInst.setMatrixAt(i, dummy.matrix);
    }
    rungInst.instanceMatrix.needsUpdate = true;
    ladGrp.add(rungInst);

    // Safety cage hoops (from y = 1.44 to 3.54) & vertical cage straps
    const cageZ = ladZ + 0.18;
    const cageR = 0.21;
    for (let cy = 1.44; cy <= 3.55; cy += 0.42) {
      const cHoop = makeMesh(new THREE.TorusGeometry(cageR, 0.010, 6, 18), galvSteelMat);
      cHoop.rotation.x = Math.PI * 0.5;
      cHoop.position.set(0, cy, cageZ);
      ladGrp.add(cHoop);
    }
    for (const ang of [-1.2, -0.45, 0.45, 1.2]) {
      const vx = Math.sin(ang) * cageR;
      const vz = cageZ + Math.cos(ang) * cageR;
      ladGrp.add(makeMesh(new THREE.CylinderGeometry(0.008, 0.008, 2.14, 5), galvSteelMat).translateX(vx).translateY(2.50).translateZ(vz));
    }
    group.add(ladGrp);

    // 6. Ribbed silver hemispherical galvanized dome roof (metalness: 0.65, roughness: 0.34)
    const domeR = siloR + 0.035;
    const domeGeo = new THREE.SphereGeometry(domeR, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dome = makeMesh(domeGeo, galvDomeMat);
    dome.position.set(sx, towerTop, sz);
    group.add(dome);

    // Physical raised standing-seam ribs over dome
    for (let i = 0; i < 12; i++) {
      const rib = makeMesh(new THREE.TorusGeometry(domeR + 0.004, 0.011, 6, 16, Math.PI * 0.46), galvSteelMat);
      rib.position.set(sx, towerTop, sz);
      rib.rotation.y = (i / 12) * Math.PI * 2;
      group.add(rib);
    }

    // Dome top mushroom vent cap & manhole hatch
    group.add(makeMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 16), galvSteelMat).translateX(sx).translateY(towerTop + domeR + 0.05).translateZ(sz));
    group.add(makeMesh(new THREE.ConeGeometry(0.19, 0.11, 16), galvDomeMat).translateX(sx).translateY(towerTop + domeR + 0.15).translateZ(sz));
    const hatch = makeMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 14), hoopSteelMat);
    hatch.position.set(sx + 0.24, towerTop + domeR * 0.88, sz + 0.10);
    hatch.rotation.z = -0.34;
    group.add(hatch);

    // 7. Adjacent smaller silver conical hopper grain bin (+x side)
    const bx = 0.94;
    const bz = 0.14;
    const binR = 0.47;
    // Concrete pad for bin
    group.add(makeMesh(new THREE.CylinderGeometry(0.62, 0.66, 0.20, 24), concreteMat).translateX(bx).translateY(0.18).translateZ(bz));

    // 4 steel support legs + perimeter bracing
    const legTopY = 1.24;
    const legBotY = 0.26;
    const legPts = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const pBot = new THREE.Vector3(bx + Math.cos(a) * (binR + 0.03), legBotY, bz + Math.sin(a) * (binR + 0.03));
      const pTop = new THREE.Vector3(bx + Math.cos(a) * (binR - 0.02), legTopY, bz + Math.sin(a) * (binR - 0.02));
      legPts.push({ pBot, pTop });
      group.add(makeStrut(pBot, pTop, 0.024, galvSteelMat, 6));
    }
    for (let i = 0; i < 4; i++) {
      const a = legPts[i];
      const b = legPts[(i + 1) % 4];
      const mA = a.pBot.clone().lerp(a.pTop, 0.45);
      const mB = b.pBot.clone().lerp(b.pTop, 0.45);
      group.add(makeStrut(mA, mB, 0.012, hoopSteelMat, 5));
    }

    // Conical bottom hopper + slide gate
    group.add(makeMesh(new THREE.CylinderGeometry(binR, 0.09, 0.56, 24), galvBinMat).translateX(bx).translateY(0.94).translateZ(bz));
    group.add(makeMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.10, 14), hoopSteelMat).translateX(bx).translateY(0.63).translateZ(bz));

    // Corrugated cylinder body + band + conical roof
    group.add(makeMesh(new THREE.CylinderGeometry(binR, binR, 0.86, 24), galvBinMat).translateX(bx).translateY(1.65).translateZ(bz));
    const binBand = makeMesh(new THREE.TorusGeometry(binR + 0.01, 0.014, 8, 28), hoopSteelMat);
    binBand.rotation.x = Math.PI * 0.5;
    binBand.position.set(bx, 2.08, bz);
    group.add(binBand);
    group.add(makeMesh(new THREE.ConeGeometry(binR + 0.05, 0.38, 24), galvDomeMat).translateX(bx).translateY(2.27).translateZ(bz));
    group.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.10, 12), hoopSteelMat).translateX(bx).translateY(2.47).translateZ(bz));

    // 8. Galvanized grain auger filler pipe angled from ground/hopper up into main silo dome top
    const augBot = new THREE.Vector3(bx + 0.22, 0.32, bz + 0.46);
    const augTop = new THREE.Vector3(sx + 0.18, towerTop + domeR - 0.02, sz + 0.08);
    group.add(makeStrut(augBot, augTop, 0.050, galvSteelMat, 12));

    // Auger intake hopper boot + drive motor at bottom
    group.add(makeMesh(new THREE.CylinderGeometry(0.16, 0.11, 0.22, 14), redAccentMat).translateX(augBot.x).translateY(0.28).translateZ(augBot.z));
    group.add(makeBox(0.18, 0.15, 0.14, hoopSteelMat, augBot.x + 0.10, 0.46, augBot.z + 0.05));

    // Auger top elbow chute dropping into dome hatch
    const augMid = augBot.clone().lerp(augTop, 0.56);
    group.add(makeStrut(augTop, new THREE.Vector3(sx + 0.24, towerTop + domeR * 0.88, sz + 0.10), 0.042, hoopSteelMat, 10));

    // Undercarriage support A-frame for auger tube
    const strutLeft = new THREE.Vector3(0.18, 0.22, 0.58);
    const strutRight = new THREE.Vector3(0.55, 0.22, 0.72);
    group.add(makeStrut(strutLeft, augMid, 0.020, hoopSteelMat, 6));
    group.add(makeStrut(strutRight, augMid, 0.020, hoopSteelMat, 6));
    // Secondary collar bracket bracing auger to smaller bin roof rim
    const binTopRim = new THREE.Vector3(bx - 0.16, 2.12, bz + 0.22);
    const augNearBin = augBot.clone().lerp(augTop, 0.50);
    group.add(makeStrut(binTopRim, augNearBin, 0.016, hoopSteelMat, 6));

    enableShadows(group);
    return { group, idleParts, windClusters: [], windFruits: [] };
  }

  // =========================================================================
  // 3. FARMHOUSE (Classic Country Clapboard Porch Farmhouse)
  // =========================================================================
  function buildFarmhouse() {
    const group = new THREE.Group();
    const idleParts = [];

    const padTex = makeCourtyardPadTexture({
      seed: 841,
      dirtCx: 235,
      dirtCy: 390,
      dirtRx: 75,
      dirtRy: 110,
      dirtHex: "#9b8c74"
    });
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.94, metalness: 0.0 });
    group.add(createTerrainPad(2.7, 2.7, { mat: padMat, seed: 841 }));

    // Materials
    const stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#7c766b", { mortar: "#5c574e", rows: 6, cols: 8, repX: 3, repY: 1, seed: 842 }),
      roughness: 0.92,
      metalness: 0.0
    });
    const brickMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#924838", { mortar: "#c5b9a6", rows: 12, cols: 4, repX: 1, repY: 3, seed: 843 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const clapboardMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#e8dec8", { horizontal: true, boards: 14, repX: 2, repY: 2, seed: 844 }),
      roughness: 0.86,
      metalness: 0.0
    });
    const whiteTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf7f3ea,
      roughness: 0.84,
      metalness: 0.0
    });
    const shingleMat = new THREE.MeshStandardMaterial({
      map: makeShingleTexture("#343940", { rows: 12, cols: 10, repX: 3, repY: 3, seed: 845 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const porchDeckMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#8d6746", { boards: 10, repX: 2, repY: 2, seed: 846 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x527358,
      roughness: 0.84,
      metalness: 0.0
    });
    const shutterMat = new THREE.MeshStandardMaterial({
      color: 0x35523d,
      roughness: 0.86,
      metalness: 0.0
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x263844,
      roughness: 0.18,
      metalness: 0.10
    });
    const soilMat = new THREE.MeshStandardMaterial({
      map: makeSoilTexture("#483322", { seed: 847 }),
      roughness: 0.94,
      metalness: 0.0
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x457c34,
      roughness: 0.88,
      metalness: 0.0
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc99c3c,
      roughness: 0.30,
      metalness: 0.75
    });

    // Main 2-story house body dimensions (ridge along X so front roof faces +Z)
    const mainCx = -0.24;
    const mainCz = -0.12;
    const mainW = 2.00; // X span (-1.24 .. 0.76)
    const mainD = 1.66; // Z span (-0.95 .. 0.71)
    const foundTop = 0.38;
    const wallTop = 2.00;
    const wallH = wallTop - foundTop;
    const roofRise = 0.86;

    // 1. Stone foundations
    group.add(makeBox(mainW + 0.06, foundTop, mainD + 0.06, stoneMat, mainCx, foundTop * 0.5, mainCz));

    // 2. Main 2-story clapboard volume
    group.add(makeBox(mainW, wallH, mainD, clapboardMat, mainCx, foundTop + wallH * 0.5, mainCz));

    // White corner trim posts on main body
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.075, wallH + 0.02, 0.075, whiteTrimMat, mainCx + sx * (mainW * 0.5 - 0.01), foundTop + wallH * 0.5, mainCz + sz * (mainD * 0.5 - 0.01)));
      }
    }

    // Extruded solid gable end wall along X under main roof
    const mainGableShape = new THREE.Shape();
    mainGableShape.moveTo(-mainD * 0.5, 0);
    mainGableShape.lineTo(0, roofRise);
    mainGableShape.lineTo(mainD * 0.5, 0);
    mainGableShape.closePath();
    const mainGableGeo = new THREE.ExtrudeGeometry(mainGableShape, { depth: mainW, bevelEnabled: false });
    mainGableGeo.translate(0, 0, -mainW * 0.5);
    mainGableGeo.rotateY(Math.PI * 0.5);
    const mainGableMesh = makeMesh(mainGableGeo, clapboardMat);
    mainGableMesh.position.set(mainCx, wallTop, mainCz);
    group.add(mainGableMesh);

    // Main gable roof (rotated PI/2 so ridge runs along X)
    const mainRoof = createGableRoof(mainD, mainW, roofRise, 0.15, shingleMat, whiteTrimMat);
    mainRoof.rotation.y = Math.PI * 0.5;
    mainRoof.position.set(mainCx, wallTop, mainCz);
    group.add(mainRoof);

    // 3. Two cute front roof dormers on +Z slope
    for (const dx of [-0.74, 0.26]) {
      const dormGrp = new THREE.Group();
      dormGrp.position.set(dx, wallTop + 0.22, mainCz + mainD * 0.27);
      const dw = 0.42;
      const dh = 0.42;
      const dd = 0.54;
      dormGrp.add(makeBox(dw, dh, dd, clapboardMat, 0, dh * 0.5, 0));
      // Dormer gable fill
      const dGable = new THREE.Shape();
      dGable.moveTo(-dw * 0.5, 0);
      dGable.lineTo(0, 0.20);
      dGable.lineTo(dw * 0.5, 0);
      dGable.closePath();
      const dGableGeo = new THREE.ExtrudeGeometry(dGable, { depth: dd, bevelEnabled: false });
      dGableGeo.translate(0, 0, -dd * 0.5);
      dormGrp.add(makeMesh(dGableGeo, clapboardMat).translateY(dh));

      const dRoof = createGableRoof(dw, dd, 0.20, 0.06, shingleMat, whiteTrimMat);
      dRoof.position.y = dh;
      dormGrp.add(dRoof);

      dormGrp.add(makeBox(0.04, dh, 0.04, whiteTrimMat, -dw * 0.5 + 0.01, dh * 0.5, dd * 0.5 - 0.01));
      dormGrp.add(makeBox(0.04, dh, 0.04, whiteTrimMat, dw * 0.5 - 0.01, dh * 0.5, dd * 0.5 - 0.01));

      const dWin = createFramedWindow(0.26, 0.30, whiteTrimMat, glassMat);
      dWin.position.set(0, dh * 0.52, dd * 0.5 + 0.015);
      dormGrp.add(dWin);
      group.add(dormGrp);
    }

    // 4. Right side wing (+X side)
    const wingCx = 1.18;
    const wingCz = -0.18;
    const wingW = 0.96;
    const wingD = 1.24;
    const wingTop = 1.46;
    const wingH = wingTop - foundTop;
    const wingRise = 0.52;

    group.add(makeBox(wingW + 0.06, foundTop, wingD + 0.06, stoneMat, wingCx, foundTop * 0.5, wingCz));
    group.add(makeBox(wingW, wingH, wingD, clapboardMat, wingCx, foundTop + wingH * 0.5, wingCz));
    group.add(makeBox(0.065, wingH, 0.065, whiteTrimMat, wingCx + wingW * 0.5 - 0.01, foundTop + wingH * 0.5, wingCz + wingD * 0.5 - 0.01));
    group.add(makeBox(0.065, wingH, 0.065, whiteTrimMat, wingCx + wingW * 0.5 - 0.01, foundTop + wingH * 0.5, wingCz - wingD * 0.5 + 0.01));

    const wGableShape = new THREE.Shape();
    wGableShape.moveTo(-wingD * 0.5, 0);
    wGableShape.lineTo(0, wingRise);
    wGableShape.lineTo(wingD * 0.5, 0);
    wGableShape.closePath();
    const wGableGeo = new THREE.ExtrudeGeometry(wGableShape, { depth: wingW, bevelEnabled: false });
    wGableGeo.translate(0, 0, -wingW * 0.5);
    wGableGeo.rotateY(Math.PI * 0.5);
    group.add(makeMesh(wGableGeo, clapboardMat).translateX(wingCx).translateY(wingTop).translateZ(wingCz));

    const wingRoof = createGableRoof(wingD, wingW, wingRise, 0.12, shingleMat, whiteTrimMat);
    wingRoof.rotation.y = Math.PI * 0.5;
    wingRoof.position.set(wingCx, wingTop, wingCz);
    group.add(wingRoof);

    // 5. Red/cedar brick stone chimney rising up left (-X) gable side
    const chimX = mainCx - mainW * 0.5 - 0.06;
    const chimZ = mainCz;
    group.add(makeBox(0.36, 1.32, 0.54, brickMat, chimX, 0.66, chimZ));
    // Tapered stone shoulder collar
    group.add(makeBox(0.33, 0.14, 0.48, stoneMat, chimX, 1.38, chimZ));
    // Upper chimney stack rising past ridge (2.86) to 3.16
    group.add(makeBox(0.28, 1.72, 0.38, brickMat, chimX, 2.30, chimZ));
    group.add(makeBox(0.35, 0.07, 0.45, stoneMat, chimX, 3.18, chimZ));
    // Two terracotta chimney flues
    const flueMat = new THREE.MeshStandardMaterial({ color: 0xb65d3f, roughness: 0.86, metalness: 0.0 });
    group.add(makeMesh(new THREE.CylinderGeometry(0.055, 0.06, 0.14, 12), flueMat).translateX(chimX).translateY(3.26).translateZ(chimZ - 0.09));
    group.add(makeMesh(new THREE.CylinderGeometry(0.055, 0.06, 0.14, 12), flueMat).translateX(chimX).translateY(3.26).translateZ(chimZ + 0.09));

    // 6. Wrap-around front wooden porch (wraps front + right corner to meet side wing)
    const frontPorchZ0 = mainCz + mainD * 0.5; // 0.71
    const frontPorchZ1 = 1.36;
    const frontPorchD = frontPorchZ1 - frontPorchZ0; // 0.65
    const porchX0 = mainCx - mainW * 0.5 - 0.04; // -1.28
    const porchX1 = 1.32;
    const porchW = porchX1 - porchX0; // 2.60

    // Front porch deck & right wrap extension deck
    group.add(makeBox(porchW, 0.08, frontPorchD, porchDeckMat, (porchX0 + porchX1) * 0.5, foundTop - 0.02, (frontPorchZ0 + frontPorchZ1) * 0.5));
    // Side wrap deck bridging from front porch to side wing front (z = 0.44..0.71, x = 0.76..1.32)
    group.add(makeBox(0.56, 0.08, 0.28, porchDeckMat, 1.04, foundTop - 0.02, 0.57));

    // Stone piers under porch corners
    for (const px of [porchX0 + 0.08, -0.58, 0.10, 0.76, porchX1 - 0.08]) {
      group.add(makeBox(0.14, foundTop - 0.04, 0.14, stoneMat, px, (foundTop - 0.04) * 0.5, frontPorchZ1 - 0.08));
    }
    group.add(makeBox(0.14, foundTop - 0.04, 0.14, stoneMat, porchX1 - 0.08, (foundTop - 0.04) * 0.5, 0.52));

    // Sloped shed porch roof (front run + right wrap)
    const porchRoofShape = new THREE.Shape();
    porchRoofShape.moveTo(0, 1.44);
    porchRoofShape.lineTo(frontPorchD + 0.12, 1.20);
    porchRoofShape.lineTo(frontPorchD + 0.12, 1.14);
    porchRoofShape.lineTo(0, 1.38);
    porchRoofShape.closePath();
    const pRoofGeo = new THREE.ExtrudeGeometry(porchRoofShape, { depth: porchW + 0.10, bevelEnabled: false });
    pRoofGeo.rotateY(-Math.PI * 0.5);
    const pRoofMesh = makeMesh(pRoofGeo, shingleMat);
    pRoofMesh.position.set(porchX1 + 0.05, 0, frontPorchZ0);
    group.add(pRoofMesh);

    // Side wrap porch roof section (slopes outward +X from house wall at x=0.76 to x=1.38)
    const sRoofShape = new THREE.Shape();
    sRoofShape.moveTo(0, 1.44);
    sRoofShape.lineTo(0.62, 1.20);
    sRoofShape.lineTo(0.62, 1.14);
    sRoofShape.lineTo(0, 1.38);
    sRoofShape.closePath();
    const sRoofGeo = new THREE.ExtrudeGeometry(sRoofShape, { depth: 0.34, bevelEnabled: false });
    const sRoofMesh = makeMesh(sRoofGeo, shingleMat);
    sRoofMesh.position.set(0.76, 0, 0.42);
    group.add(sRoofMesh);

    // White porch eave fascia beam
    group.add(makeBox(porchW + 0.06, 0.07, 0.06, whiteTrimMat, (porchX0 + porchX1) * 0.5, 1.16, frontPorchZ1 - 0.04));
    group.add(makeBox(0.06, 0.07, 0.94, whiteTrimMat, porchX1 - 0.04, 1.16, 0.90));

    // 5 white porch columns
    const colPositions = [
      [porchX0 + 0.08, frontPorchZ1 - 0.06],
      [-0.56, frontPorchZ1 - 0.06],
      [0.08, frontPorchZ1 - 0.06],
      [porchX1 - 0.08, frontPorchZ1 - 0.06],
      [porchX1 - 0.08, 0.50]
    ];
    for (const [cx, cz] of colPositions) {
      group.add(makeBox(0.085, 0.14, 0.085, whiteTrimMat, cx, foundTop + 0.07, cz));
      group.add(makeMesh(new THREE.CylinderGeometry(0.028, 0.036, 0.62, 10), whiteTrimMat).translateX(cx).translateY(foundTop + 0.45).translateZ(cz));
      group.add(makeBox(0.085, 0.05, 0.085, whiteTrimMat, cx, 1.13, cz));
    }

    // Porch railings with balusters (leaving central opening for steps at x = -0.48..0.0)
    function addPorchRailing(x0, z0, x1, z1) {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      const railGrp = new THREE.Group();
      railGrp.position.set((x0 + x1) * 0.5, foundTop + 0.02, (z0 + z1) * 0.5);
      railGrp.rotation.y = ang;
      railGrp.add(makeBox(0.045, 0.04, len, whiteTrimMat, 0, 0.36, 0));
      railGrp.add(makeBox(0.04, 0.03, len, whiteTrimMat, 0, 0.06, 0));
      const count = Math.max(2, Math.floor(len / 0.10));
      for (let i = 1; i < count; i++) {
        const bz = -len * 0.5 + (i / count) * len;
        railGrp.add(makeBox(0.022, 0.30, 0.022, whiteTrimMat, 0, 0.21, bz));
      }
      group.add(railGrp);
    }
    addPorchRailing(porchX0 + 0.08, frontPorchZ1 - 0.06, -0.56, frontPorchZ1 - 0.06);
    addPorchRailing(0.08, frontPorchZ1 - 0.06, porchX1 - 0.08, frontPorchZ1 - 0.06);
    addPorchRailing(porchX0 + 0.08, frontPorchZ0, porchX0 + 0.08, frontPorchZ1 - 0.06);
    addPorchRailing(porchX1 - 0.08, 0.50, porchX1 - 0.08, frontPorchZ1 - 0.06);

    // Front wooden steps (3 steps centered at x = -0.24)
    const stepX = -0.24;
    group.add(makeBox(0.56, 0.08, 0.16, porchDeckMat, stepX, foundTop - 0.08, frontPorchZ1 + 0.06));
    group.add(makeBox(0.56, 0.08, 0.16, porchDeckMat, stepX, foundTop - 0.16, frontPorchZ1 + 0.20));
    // Cheek stringers
    group.add(makeBox(0.04, 0.22, 0.34, whiteTrimMat, stepX - 0.29, foundTop - 0.10, frontPorchZ1 + 0.12));
    group.add(makeBox(0.04, 0.22, 0.34, whiteTrimMat, stepX + 0.29, foundTop - 0.10, frontPorchZ1 + 0.12));

    // Warm stone stepping stones leading to front steps (all seated on flat pad top)
    for (let i = 0; i < 4; i++) {
      const st = makeMesh(new THREE.CylinderGeometry(0.16 + (i % 2) * 0.02, 0.18, 0.04, 7), stoneMat);
      st.scale.set(1.15, 1, 0.72);
      st.position.set(stepX + (i % 2 === 0 ? -0.04 : 0.05), GROUND_Y + 0.01, frontPorchZ1 + 0.32 + i * 0.22);
      group.add(st);
    }

    // 7. Front panel door (sage green with upper window pane & brass knob)
    const doorZ = frontPorchZ0 + 0.015;
    group.add(makeBox(0.42, 0.80, 0.04, whiteTrimMat, stepX, foundTop + 0.40, doorZ));
    group.add(makeBox(0.34, 0.74, 0.05, doorMat, stepX, foundTop + 0.38, doorZ + 0.01));
    group.add(makeBox(0.20, 0.22, 0.055, glassMat, stepX, foundTop + 0.55, doorZ + 0.012));
    group.add(makeMesh(new THREE.SphereGeometry(0.018, 8, 6), brassMat).translateX(stepX + 0.11).translateY(foundTop + 0.34).translateZ(doorZ + 0.045));

    // 8. Framed windows with dark green shutters & flower boxes
    const flowerColors = [0xd83b2c, 0xf2c838, 0xe85d75];
    const flowerMats = flowerColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }));

    function addWindowWithTrim(x, y, z, rotY, w, h, hasShutters, hasFlowerBox) {
      const winGrp = new THREE.Group();
      winGrp.position.set(x, y, z);
      winGrp.rotation.y = rotY;
      winGrp.add(createFramedWindow(w, h, whiteTrimMat, glassMat));

      if (hasShutters) {
        const sw = w * 0.44;
        for (const side of [-1, 1]) {
          winGrp.add(makeBox(sw, h, 0.025, shutterMat, side * (w * 0.5 + sw * 0.5 + 0.04), 0, 0.01));
        }
      }
      if (hasFlowerBox) {
        const bw = w + 0.10;
        const by = -h * 0.5 - 0.07;
        winGrp.add(makeBox(bw, 0.10, 0.12, whiteTrimMat, 0, by, 0.06));
        winGrp.add(makeBox(bw - 0.04, 0.04, 0.09, soilMat, 0, by + 0.04, 0.06));
        for (let i = -2; i <= 2; i++) {
          const fx = i * (bw * 0.18);
          winGrp.add(makeMesh(new THREE.SphereGeometry(0.045, 7, 6), foliageMat).translateX(fx).translateY(by + 0.08).translateZ(0.07));
          if (i % 2 === 0 || i === 1) {
            const fm = flowerMats[Math.abs(i) % flowerMats.length];
            winGrp.add(makeMesh(new THREE.SphereGeometry(0.022, 6, 5), fm).translateX(fx + 0.01).translateY(by + 0.12).translateZ(0.09));
          }
        }
      }
      group.add(winGrp);
    }

    // Front ground windows (porch) + side wing front window
    addWindowWithTrim(-0.84, foundTop + 0.52, frontPorchZ0 + 0.015, 0, 0.34, 0.44, true, true);
    addWindowWithTrim(0.32, foundTop + 0.52, frontPorchZ0 + 0.015, 0, 0.34, 0.44, true, true);
    addWindowWithTrim(1.22, foundTop + 0.52, wingCz + wingD * 0.5 + 0.015, 0, 0.34, 0.42, true, true);

    // Side & back windows
    addWindowWithTrim(wingCx + wingW * 0.5 + 0.015, foundTop + 0.52, wingCz, Math.PI * 0.5, 0.36, 0.42, true, false);
    addWindowWithTrim(mainCx - mainW * 0.5 - 0.015, foundTop + 0.52, mainCz - 0.44, -Math.PI * 0.5, 0.34, 0.42, true, false);
    addWindowWithTrim(mainCx - mainW * 0.5 - 0.015, foundTop + 1.24, mainCz + 0.40, -Math.PI * 0.5, 0.32, 0.38, true, false);
    addWindowWithTrim(mainCx - 0.48, foundTop + 0.54, mainCz - mainD * 0.5 - 0.015, Math.PI, 0.34, 0.42, true, false);
    addWindowWithTrim(mainCx + 0.34, foundTop + 1.24, mainCz - mainD * 0.5 - 0.015, Math.PI, 0.34, 0.40, true, false);

    // Cute wooden porch bench on front-right porch
    const benchGrp = new THREE.Group();
    benchGrp.position.set(0.46, foundTop + 0.02, frontPorchZ0 + 0.22);
    benchGrp.add(makeBox(0.46, 0.03, 0.18, porchDeckMat, 0, 0.16, 0));
    benchGrp.add(makeBox(0.46, 0.16, 0.025, porchDeckMat, 0, 0.26, -0.08));
    for (const bx of [-0.19, 0.19]) {
      benchGrp.add(makeBox(0.03, 0.16, 0.16, porchDeckMat, bx, 0.08, 0));
    }
    group.add(benchGrp);

    enableShadows(group);
    return { group, idleParts, windClusters: [], windFruits: [] };
  }

  // =========================================================================
  // 4. GREENHOUSE (Cedar-and-Iron Glass Conservatory)
  // =========================================================================
  function buildGreenhouse() {
    const group = new THREE.Group();
    const idleParts = [];

    const padTex = makeCourtyardPadTexture({
      seed: 861,
      dirtCx: 256,
      dirtCy: 380,
      dirtRx: 110,
      dirtRy: 110,
      dirtHex: "#8d8678"
    });
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.94, metalness: 0.0 });
    group.add(createTerrainPad(2.4, 2.6, { mat: padMat, seed: 861 }));

    // Materials
    const brickMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#9e4e3a", { mortar: "#cfc3b0", rows: 8, cols: 6, repX: 3, repY: 1, seed: 862 }),
      roughness: 0.90,
      metalness: 0.0
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#858077", { mortar: "#635e55", rows: 5, cols: 6, repX: 2, repY: 2, seed: 863 }),
      roughness: 0.91,
      metalness: 0.0
    });
    const ironFrameMat = new THREE.MeshStandardMaterial({
      color: 0x2d3834,
      roughness: 0.50,
      metalness: 0.36
    });
    const cedarMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#8f5e39", { boards: 8, repX: 1, repY: 1, seed: 864 }),
      roughness: 0.86,
      metalness: 0.0
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbfe8e4,
      transparent: true,
      opacity: 0.42,
      roughness: 0.14,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const terraMat = new THREE.MeshStandardMaterial({
      color: 0xb85d3b,
      roughness: 0.87,
      metalness: 0.0
    });
    const soilMat = new THREE.MeshStandardMaterial({
      map: makeSoilTexture("#3d2a1b", { seed: 865 }),
      roughness: 0.94,
      metalness: 0.0
    });
    const leafMatA = new THREE.MeshStandardMaterial({ color: 0x4b8f39, roughness: 0.86, metalness: 0.0 });
    const leafMatB = new THREE.MeshStandardMaterial({ color: 0x62a846, roughness: 0.85, metalness: 0.0 });
    const tomatoMat = new THREE.MeshStandardMaterial({ color: 0xd93022, roughness: 0.35, metalness: 0.02 });
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xf4cf3a, roughness: 0.72, metalness: 0.0 });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0xb89a5e, roughness: 0.86, metalness: 0.0 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc87542, roughness: 0.28, metalness: 0.78 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.30, metalness: 0.75 });

    const W = 2.00;
    const L = 2.48;
    const hw = W * 0.5;
    const hl = L * 0.5;
    const kneeH = 0.48;
    const kneeTop = GROUND_Y + kneeH; // 0.64
    const eaveY = 1.50;
    const ridgeY = 2.16;
    const roofRise = ridgeY - eaveY;
    const doorHalfW = 0.36;

    // 1. Interior flagstone floor & front entry threshold stone
    group.add(makeBox(W - 0.06, 0.08, L - 0.06, stoneMat, 0, GROUND_Y - 0.02, 0));
    group.add(makeBox(0.92, 0.06, 0.34, stoneMat, 0, GROUND_Y - 0.01, hl + 0.14));

    // 2. Red/terracotta brick knee-wall base (height 0.48 above GROUND_Y, seated down to 0.04)
    const brickTotalH = kneeTop - 0.04;
    const brickCy = 0.04 + brickTotalH * 0.5;
    const wallT = 0.11;
    // Left & right walls
    group.add(makeBox(wallT, brickTotalH, L, brickMat, -hw + wallT * 0.5, brickCy, 0));
    group.add(makeBox(wallT, brickTotalH, L, brickMat, hw - wallT * 0.5, brickCy, 0));
    // Back wall
    group.add(makeBox(W, brickTotalH, wallT, brickMat, 0, brickCy, -hl + wallT * 0.5));
    // Front knee-wall wings flanking doorway
    const frontWingW = hw - doorHalfW;
    group.add(makeBox(frontWingW, brickTotalH, wallT, brickMat, -hw + frontWingW * 0.5, brickCy, hl - wallT * 0.5));
    group.add(makeBox(frontWingW, brickTotalH, wallT, brickMat, hw - frontWingW * 0.5, brickCy, hl - wallT * 0.5));

    // Stone sill caps on top of knee walls
    group.add(makeBox(wallT + 0.04, 0.04, L + 0.04, stoneMat, -hw + wallT * 0.5, kneeTop + 0.01, 0));
    group.add(makeBox(wallT + 0.04, 0.04, L + 0.04, stoneMat, hw - wallT * 0.5, kneeTop + 0.01, 0));
    group.add(makeBox(W + 0.04, 0.04, wallT + 0.04, stoneMat, 0, kneeTop + 0.01, -hl + wallT * 0.5));
    group.add(makeBox(frontWingW + 0.03, 0.04, wallT + 0.04, stoneMat, -hw + frontWingW * 0.5, kneeTop + 0.01, hl - wallT * 0.5));
    group.add(makeBox(frontWingW + 0.03, 0.04, wallT + 0.04, stoneMat, hw - frontWingW * 0.5, kneeTop + 0.01, hl - wallT * 0.5));

    // 3. Dark painted iron / cedar mullion frame ribs + pitched roof trusses
    const frameX = hw - wallT * 0.5;
    const frameZ = hl - wallT * 0.5;
    const bayZs = [-frameZ, -0.59, 0.0, 0.59, frameZ];
    const transomY = 1.08;

    // Horizontal eave & transom rails on sides
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.055, 0.055, L - 0.04, ironFrameMat, sx * frameX, eaveY, 0));
      group.add(makeBox(0.04, 0.032, L - 0.06, cedarMat, sx * frameX, transomY, 0));
    }
    // Ridge beam + decorative cresting
    group.add(makeBox(0.06, 0.07, L - 0.02, ironFrameMat, 0, ridgeY, 0));
    for (let z = -frameZ + 0.14; z <= frameZ - 0.14; z += 0.22) {
      group.add(makeMesh(new THREE.ConeGeometry(0.018, 0.075, 4), ironFrameMat).translateX(0).translateY(ridgeY + 0.065).translateZ(z));
    }

    // Vertical mullions, roof rafters, and interior tie-rod trusses at every bay
    for (let bi = 0; bi < bayZs.length; bi++) {
      const bz = bayZs[bi];
      for (const sx of [-1, 1]) {
        const pSill = new THREE.Vector3(sx * frameX, kneeTop + 0.02, bz);
        const pEave = new THREE.Vector3(sx * frameX, eaveY, bz);
        const pRidge = new THREE.Vector3(0, ridgeY, bz);
        group.add(makeStrut(pSill, pEave, 0.022, ironFrameMat, 6));
        group.add(makeStrut(pEave, pRidge, 0.020, ironFrameMat, 6));
      }
      // Interior roof trusses at intermediate bays
      if (bi > 0 && bi < bayZs.length - 1) {
        group.add(makeStrut(
          new THREE.Vector3(-frameX, eaveY, bz),
          new THREE.Vector3(frameX, eaveY, bz),
          0.012, ironFrameMat, 6
        ));
        group.add(makeStrut(
          new THREE.Vector3(0, eaveY, bz),
          new THREE.Vector3(0, ridgeY, bz),
          0.011, ironFrameMat, 6
        ));
      }
    }

    // End wall vertical mullions (back & front)
    for (const mx of [-0.46, 0.0, 0.46]) {
      const topH = ridgeY - Math.abs(mx) * (roofRise / frameX);
      group.add(makeStrut(new THREE.Vector3(mx, kneeTop + 0.02, -frameZ), new THREE.Vector3(mx, topH, -frameZ), 0.018, ironFrameMat, 6));
    }
    group.add(makeBox(W - 0.12, 0.035, 0.035, cedarMat, 0, eaveY, -frameZ));
    group.add(makeBox(W - 0.12, 0.035, 0.035, cedarMat, 0, eaveY, frameZ));
    // Door frame posts (front)
    for (const sx of [-1, 1]) {
      group.add(makeStrut(
        new THREE.Vector3(sx * doorHalfW, GROUND_Y, frameZ),
        new THREE.Vector3(sx * doorHalfW, ridgeY - doorHalfW * (roofRise / frameX), frameZ),
        0.024, ironFrameMat, 6
      ));
    }
    group.add(makeBox(doorHalfW * 2, 0.045, 0.05, ironFrameMat, 0, eaveY, frameZ));

    // 4. Translucent pale-aqua glass panes (collect for disabling castShadow so interior stays bright)
    const glassMeshes = [];
    function addGlassMesh(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
      const m = new THREE.Mesh(geo, glassMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = false;
      m.receiveShadow = true;
      glassMeshes.push(m);
      group.add(m);
      return m;
    }

    // Side wall glass panels
    const sideGlassH = eaveY - kneeTop - 0.02;
    const sideGlassGeo = new THREE.PlaneGeometry(L - wallT, sideGlassH);
    addGlassMesh(sideGlassGeo, -frameX, kneeTop + sideGlassH * 0.5 + 0.01, 0, 0, Math.PI * 0.5, 0);
    addGlassMesh(sideGlassGeo, frameX, kneeTop + sideGlassH * 0.5 + 0.01, 0, 0, -Math.PI * 0.5, 0);

    // Back wall glass + gable triangle
    addGlassMesh(new THREE.PlaneGeometry(W - wallT, sideGlassH), 0, kneeTop + sideGlassH * 0.5 + 0.01, -frameZ, 0, 0, 0);
    const gableGlassShape = new THREE.Shape();
    gableGlassShape.moveTo(-frameX, 0);
    gableGlassShape.lineTo(0, roofRise);
    gableGlassShape.lineTo(frameX, 0);
    gableGlassShape.closePath();
    const gableGlassGeo = new THREE.ShapeGeometry(gableGlassShape);
    addGlassMesh(gableGlassGeo, 0, eaveY, -frameZ, 0, 0, 0);
    addGlassMesh(gableGlassGeo, 0, eaveY, frameZ, 0, 0, 0);

    // Front wing glass beside doors
    addGlassMesh(new THREE.PlaneGeometry(frontWingW - wallT * 0.5, sideGlassH), -hw + frontWingW * 0.5 + 0.02, kneeTop + sideGlassH * 0.5 + 0.01, frameZ);
    addGlassMesh(new THREE.PlaneGeometry(frontWingW - wallT * 0.5, sideGlassH), hw - frontWingW * 0.5 - 0.02, kneeTop + sideGlassH * 0.5 + 0.01, frameZ);

    // Roof sloped glass panes (with 1 bay open on +X side for propped roof vent sash!)
    const slopeLen = Math.hypot(frameX, roofRise);
    const slopeAng = Math.atan2(roofRise, frameX);
    const bayLen = 0.59;
    for (let b = 0; b < 4; b++) {
      const bz = -frameZ + (b + 0.5) * bayLen;
      // Left roof slope full glass
      addGlassMesh(
        new THREE.PlaneGeometry(slopeLen, bayLen - 0.02),
        -frameX * 0.5, eaveY + roofRise * 0.5, bz,
        -Math.PI * 0.5, -slopeAng, 0
      );
      // Right roof slope: lower half + upper vent sash (bay 1 & 2 propped open!)
      if (b === 1 || b === 2) {
        // Lower pane
        addGlassMesh(
          new THREE.PlaneGeometry(slopeLen * 0.55, bayLen - 0.02),
          frameX * 0.72, eaveY + roofRise * 0.28, bz,
          -Math.PI * 0.5, slopeAng, 0
        );
        // Propped upper vent sash hinged near ridge
        const ventPivot = new THREE.Group();
        ventPivot.position.set(0.03, ridgeY - 0.02, bz);
        ventPivot.rotation.z = -slopeAng + 0.42; // propped upward!
        const sashFrame = makeBox(slopeLen * 0.46, 0.024, bayLen - 0.05, ironFrameMat, slopeLen * 0.23, 0, 0);
        const sashGlass = new THREE.Mesh(new THREE.PlaneGeometry(slopeLen * 0.42, bayLen - 0.10), glassMat);
        sashGlass.rotation.x = -Math.PI * 0.5;
        sashGlass.position.set(slopeLen * 0.23, 0.005, 0);
        sashGlass.castShadow = false;
        glassMeshes.push(sashGlass);
        ventPivot.add(sashFrame, sashGlass);
        group.add(ventPivot);

        // Slender prop rod holding vent open
        group.add(makeStrut(
          new THREE.Vector3(frameX * 0.42, eaveY + roofRise * 0.58, bz),
          new THREE.Vector3(frameX * 0.38, eaveY + roofRise * 0.78, bz),
          0.008, ironFrameMat, 5
        ));
      } else {
        addGlassMesh(
          new THREE.PlaneGeometry(slopeLen, bayLen - 0.02),
          frameX * 0.5, eaveY + roofRise * 0.5, bz,
          -Math.PI * 0.5, slopeAng, 0
        );
      }
    }

    // 5. Front framed glass double doors (one slightly ajar)
    function buildGlassDoorLeaf(leafW, hingeSide, openAngle) {
      const pivot = new THREE.Group();
      pivot.position.set(hingeSide * doorHalfW, GROUND_Y + 0.02, frameZ);
      pivot.rotation.y = openAngle;
      const dir = -hingeSide;
      const dh = eaveY - GROUND_Y - 0.04;
      const cx = dir * leafW * 0.5;
      // Cedar lower kickplate + iron stiles/rails
      pivot.add(makeBox(leafW, 0.38, 0.035, cedarMat, cx, 0.19, 0));
      pivot.add(makeBox(0.04, dh, 0.04, ironFrameMat, dir * 0.02, dh * 0.5, 0));
      pivot.add(makeBox(0.04, dh, 0.04, ironFrameMat, dir * (leafW - 0.02), dh * 0.5, 0));
      pivot.add(makeBox(leafW, 0.04, 0.04, ironFrameMat, cx, dh - 0.02, 0));
      pivot.add(makeBox(leafW, 0.035, 0.04, ironFrameMat, cx, 0.39, 0));
      // Glass pane in upper door
      const dGlass = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 0.08, dh - 0.44), glassMat);
      dGlass.position.set(cx, 0.39 + (dh - 0.42) * 0.5, 0);
      dGlass.castShadow = false;
      glassMeshes.push(dGlass);
      pivot.add(dGlass);
      // Brass doorknob
      pivot.add(makeMesh(new THREE.SphereGeometry(0.018, 8, 6), brassMat).translateX(dir * (leafW - 0.06)).translateY(0.60).translateZ(0.035));
      return pivot;
    }
    group.add(buildGlassDoorLeaf(doorHalfW - 0.01, -1, 0.0));
    group.add(buildGlassDoorLeaf(doorHalfW - 0.01, 1, 0.34)); // welcomingly ajar

    // 6. INTERIOR: Cedar slatted potting benches on both sides
    const benchH = 0.72;
    const benchW = 0.44;
    const benchL = 1.96;
    const benchTopY = benchH;
    for (const sx of [-1, 1]) {
      const bx = sx * 0.66;
      const bzCenter = -0.06;
      // 6 cedar legs
      for (const lx of [-benchW * 0.42, benchW * 0.42]) {
        for (const lz of [-benchL * 0.46, 0, benchL * 0.46]) {
          group.add(makeBox(0.04, benchH - GROUND_Y, 0.04, cedarMat, bx + lx, (GROUND_Y + benchH) * 0.5, bzCenter + lz));
        }
      }
      // Slatted cedar tabletop (5 slats)
      for (let s = 0; s < 5; s++) {
        const slx = bx - benchW * 0.40 + s * (benchW * 0.20);
        group.add(makeBox(0.068, 0.025, benchL, cedarMat, slx, benchTopY, bzCenter));
      }
      // Lower shelf
      for (let s = 0; s < 4; s++) {
        const slx = bx - benchW * 0.34 + s * (benchW * 0.22);
        group.add(makeBox(0.065, 0.02, benchL - 0.08, cedarMat, slx, GROUND_Y + 0.22, bzCenter));
      }
    }

    // 7. INTERIOR: Terracotta pots with lush green seedlings & blooming red tomatoes
    function addPottedPlant(x, y, z, scale, type, seed) {
      const r = mulberry32(seed);
      const pGrp = new THREE.Group();
      pGrp.position.set(x, y, z);
      const potH = 0.13 * scale;
      const potR = 0.075 * scale;

      pGrp.add(makeMesh(new THREE.CylinderGeometry(potR, potR * 0.72, potH, 12), terraMat).translateY(potH * 0.5));
      pGrp.add(makeMesh(new THREE.CylinderGeometry(potR * 1.08, potR * 1.04, potH * 0.22, 12), terraMat).translateY(potH * 0.90));
      pGrp.add(makeMesh(new THREE.CylinderGeometry(potR * 0.90, potR * 0.90, 0.015, 12), soilMat).translateY(potH * 0.92));

      if (type === "tomato") {
        // Bamboo stake
        pGrp.add(makeMesh(new THREE.CylinderGeometry(0.006, 0.008, 0.46 * scale, 6), bambooMat).translateY(potH + 0.21 * scale));
        // Vine leaf clusters
        for (let i = 0; i < 9; i++) {
          const ly = potH + (0.08 + i * 0.042) * scale;
          const la = i * 2.1 + r() * 0.6;
          const lr = (0.04 + r() * 0.05) * scale;
          const leaf = makeMesh(new THREE.SphereGeometry(0.055 * scale, 7, 6), i % 2 === 0 ? leafMatA : leafMatB);
          leaf.scale.set(1.3, 0.65, 1.0);
          leaf.position.set(Math.cos(la) * lr, ly, Math.sin(la) * lr);
          pGrp.add(leaf);
          // Red cherry tomatoes & yellow blossoms
          if (i >= 2 && i % 2 === 0) {
            const tom = makeMesh(new THREE.SphereGeometry(0.022 * scale, 8, 6), tomatoMat);
            tom.position.set(Math.cos(la + 0.5) * (lr + 0.02), ly - 0.01, Math.sin(la + 0.5) * (lr + 0.02));
            pGrp.add(tom);
          } else if (i >= 5) {
            const fl = makeMesh(new THREE.SphereGeometry(0.012 * scale, 6, 5), blossomMat);
            fl.position.set(Math.cos(la - 0.4) * (lr + 0.02), ly + 0.02, Math.sin(la - 0.4) * (lr + 0.02));
            pGrp.add(fl);
          }
        }
      } else {
        // Lush leafy seedling rosette
        const count = 6 + Math.floor(r() * 4);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + r() * 0.35;
          const rad = (0.02 + r() * 0.035) * scale;
          const leaf = makeMesh(new THREE.SphereGeometry(0.042 * scale, 7, 6), i % 2 === 0 ? leafMatA : leafMatB);
          leaf.scale.set(1.4, 0.55, 0.85);
          leaf.position.set(Math.cos(a) * rad, potH + (0.04 + (i % 3) * 0.025) * scale, Math.sin(a) * rad);
          leaf.rotation.y = -a;
          leaf.rotation.z = 0.25;
          pGrp.add(leaf);
        }
      }
      group.add(pGrp);
    }

    // Left bench: seedlings & 2 blooming tomato plants
    addPottedPlant(-0.68, benchTopY + 0.012, -0.78, 1.15, "tomato", 870);
    addPottedPlant(-0.62, benchTopY + 0.012, -0.44, 1.05, "tomato", 871);
    addPottedPlant(-0.66, benchTopY + 0.012, -0.10, 0.95, "seedling", 872);
    addPottedPlant(-0.74, benchTopY + 0.012, 0.20, 0.85, "seedling", 873);
    addPottedPlant(-0.56, benchTopY + 0.012, 0.32, 0.90, "seedling", 874);
    addPottedPlant(-0.66, benchTopY + 0.012, 0.64, 1.00, "seedling", 875);

    // Right bench: tomatoes, seedlings, and copper watering can
    addPottedPlant(0.68, benchTopY + 0.012, -0.76, 1.15, "tomato", 876);
    addPottedPlant(0.62, benchTopY + 0.012, -0.42, 0.95, "seedling", 877);
    addPottedPlant(0.74, benchTopY + 0.012, -0.12, 0.90, "seedling", 878);
    addPottedPlant(0.58, benchTopY + 0.012, 0.14, 1.05, "seedling", 879);

    // Floor pots on lower shelf & back corner
    addPottedPlant(-0.65, GROUND_Y + 0.23, -0.25, 1.05, "seedling", 880);
    addPottedPlant(0.65, GROUND_Y + 0.23, 0.25, 1.05, "seedling", 881);
    addPottedPlant(0.0, GROUND_Y + 0.02, -0.92, 1.25, "tomato", 882);

    // 8. Copper watering can sitting on front-right potting bench
    const canGrp = new THREE.Group();
    canGrp.position.set(0.64, benchTopY + 0.012, 0.58);
    canGrp.rotation.y = -0.75;
    canGrp.add(makeMesh(new THREE.CylinderGeometry(0.075, 0.082, 0.15, 14), copperMat).translateY(0.075));
    canGrp.add(makeMesh(new THREE.CylinderGeometry(0.055, 0.075, 0.03, 14), copperMat).translateY(0.16));
    // Long spout + rose sprinkler head
    const spoutBase = new THREE.Vector3(0.06, 0.04, 0);
    const spoutTip = new THREE.Vector3(0.20, 0.19, 0);
    canGrp.add(makeStrut(spoutBase, spoutTip, 0.013, copperMat, 8));
    const rose = makeMesh(new THREE.ConeGeometry(0.028, 0.035, 10), brassMat);
    rose.position.copy(spoutTip);
    rose.rotation.z = 0.72;
    canGrp.add(rose);
    // Arched handle
    const handle = makeMesh(new THREE.TorusGeometry(0.075, 0.010, 6, 14, Math.PI * 1.15), copperMat);
    handle.position.set(-0.04, 0.14, 0);
    handle.rotation.z = 0.55;
    canGrp.add(handle);
    group.add(canGrp);

    enableShadows(group);
    // Keep glass panes luminous without casting heavy shadows onto interior seedlings
    for (const gm of glassMeshes) {
      gm.castShadow = false;
    }

    return { group, idleParts, windClusters: [], windFruits: [] };
  }

  // =========================================================================
  // 5. FARM WINDMILL (Lattice Steel Water-Pump Windmill)
  // =========================================================================
  function buildWindmill() {
    const group = new THREE.Group();
    const idleParts = [];

    const padTex = makeCourtyardPadTexture({
      seed: 891,
      dirtCx: 256,
      dirtCy: 256,
      dirtRx: 140,
      dirtRy: 130,
      dirtHex: "#8c7a5f"
    });
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.94, metalness: 0.0 });
    group.add(createTerrainPad(2.2, 2.2, { mat: padMat, seed: 891 }));

    // Materials
    const stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture("#858078", { mortar: "#615d55", rows: 5, cols: 6, repX: 2, repY: 1, seed: 892 }),
      roughness: 0.92,
      metalness: 0.0
    });
    const steelLatticeMat = new THREE.MeshStandardMaterial({
      color: 0x8e98a2,
      roughness: 0.40,
      metalness: 0.58
    });
    const gearboxMat = new THREE.MeshStandardMaterial({
      color: 0x4c545c,
      roughness: 0.42,
      metalness: 0.56
    });
    const bladeMetalMat = new THREE.MeshStandardMaterial({
      color: 0xc2ccd6,
      roughness: 0.34,
      metalness: 0.65
    });
    const redTipMat = new THREE.MeshStandardMaterial({
      color: 0xba2c22,
      roughness: 0.68,
      metalness: 0.16
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#886646", { boards: 8, repX: 1, repY: 1, seed: 893 }),
      roughness: 0.89,
      metalness: 0.0
    });
    const cedarMat = new THREE.MeshStandardMaterial({
      map: makePlankTexture("#8e5b38", { boards: 10, repX: 2, repY: 1, seed: 894 }),
      roughness: 0.88,
      metalness: 0.0
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x2e3338,
      roughness: 0.52,
      metalness: 0.55
    });
    const waterMat = new THREE.MeshStandardMaterial({
      map: makeWaterTexture("#2e6e7c", { seed: 895 }),
      roughness: 0.16,
      metalness: 0.08
    });

    const towerBotY = 0.28;
    const towerTopY = 4.26;
    const botHW = 0.58;
    const topHW = 0.135;

    // 1. Stone footing blocks at 4 corners
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of corners) {
      group.add(makeMesh(new THREE.CylinderGeometry(0.11, 0.14, 0.28, 6), stoneMat).translateX(sx * botHW).translateY(0.18).translateZ(sz * botHW));
      const pBot = new THREE.Vector3(sx * botHW, towerBotY, sz * botHW);
      const pTop = new THREE.Vector3(sx * topHW, towerTopY, sz * topHW);
      group.add(makeStrut(pBot, pTop, 0.025, steelLatticeMat, 6));
    }

    // 2. Horizontal steel girts & X-bracing crossbars across 6 tiers
    const tierFrac = [0.04, 0.20, 0.37, 0.54, 0.71, 0.87, 0.99];
    function legPoint(cornerIdx, frac) {
      const [sx, sz] = corners[cornerIdx];
      const hw = THREE.MathUtils.lerp(botHW, topHW, frac);
      const y = THREE.MathUtils.lerp(towerBotY, towerTopY, frac);
      return new THREE.Vector3(sx * hw, y, sz * hw);
    }

    for (let t = 0; t < tierFrac.length; t++) {
      const f0 = tierFrac[t];
      // Horizontal girt ring
      for (let c = 0; c < 4; c++) {
        group.add(makeStrut(legPoint(c, f0), legPoint((c + 1) % 4, f0), 0.015, steelLatticeMat, 6));
      }
      // Diagonal X-bracing on all 4 faces up to next tier
      if (t < tierFrac.length - 1) {
        const f1 = tierFrac[t + 1];
        for (let c = 0; c < 4; c++) {
          const nc = (c + 1) % 4;
          group.add(makeStrut(legPoint(c, f0), legPoint(nc, f1), 0.011, steelLatticeMat, 5));
          group.add(makeStrut(legPoint(nc, f0), legPoint(c, f1), 0.011, steelLatticeMat, 5));
        }
      }
    }

    // 3. Maintenance steel ladder climbing up the -X face
    const ladBots = [new THREE.Vector3(-botHW - 0.04, towerBotY, -0.09), new THREE.Vector3(-botHW - 0.04, towerBotY, 0.09)];
    const ladTops = [new THREE.Vector3(-topHW - 0.04, 3.68, -0.09), new THREE.Vector3(-topHW - 0.04, 3.68, 0.09)];
    group.add(makeStrut(ladBots[0], ladTops[0], 0.012, steelLatticeMat, 5));
    group.add(makeStrut(ladBots[1], ladTops[1], 0.012, steelLatticeMat, 5));
    for (let r = 1; r <= 14; r++) {
      const rf = r / 15;
      group.add(makeStrut(
        ladBots[0].clone().lerp(ladTops[0], rf),
        ladBots[1].clone().lerp(ladTops[1], rf),
        0.008, steelLatticeMat, 5
      ));
    }

    // 4. Tiny timber maintenance platform near top (y = 3.64)
    const platY = 3.64;
    for (let s = -2; s <= 2; s++) {
      group.add(makeBox(0.54, 0.028, 0.09, woodMat, 0, platY, s * 0.105));
    }
    // Safety handrail posts & rails
    for (const px of [-0.25, 0.25]) {
      for (const pz of [-0.25, 0.25]) {
        group.add(makeBox(0.022, 0.34, 0.022, woodMat, px, platY + 0.17, pz));
      }
    }
    for (const side of [-1, 1]) {
      group.add(makeBox(0.52, 0.022, 0.022, woodMat, 0, platY + 0.33, side * 0.25));
      group.add(makeBox(0.022, 0.022, 0.52, woodMat, side * 0.25, platY + 0.33, 0));
    }

    // 5. Vertical wooden pump rod down center into well casing
    group.add(makeMesh(new THREE.CylinderGeometry(0.018, 0.020, 3.92, 8), woodMat).translateY(2.38));
    // Wellhead stone & iron pump housing at center base
    group.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.27, 0.24, 12), stoneMat).translateY(0.22));
    group.add(makeMesh(new THREE.CylinderGeometry(0.075, 0.095, 0.42, 12), gearboxMat).translateY(0.46));

    // 6. Top gearbox + long red-tipped sheet-metal tail vane + multi-blade rotor
    const headY = 4.38;
    group.add(makeMesh(new THREE.CylinderGeometry(0.10, 0.12, 0.16, 12), gearboxMat).translateY(towerTopY + 0.04));
    group.add(makeBox(0.18, 0.20, 0.34, gearboxMat, 0, headY, -0.02));
    group.add(makeMesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 10), ironMat).translateY(headY).translateZ(0.14).rotateX(Math.PI * 0.5));

    // Tail boom & sheet-metal tail vane extending toward -Z
    group.add(makeStrut(new THREE.Vector3(0, headY, -0.15), new THREE.Vector3(0, headY + 0.04, -1.26), 0.018, steelLatticeMat, 6));
    const vaneShape = new THREE.Shape();
    vaneShape.moveTo(-0.56, -0.12);
    vaneShape.lineTo(-1.26, -0.26);
    vaneShape.lineTo(-1.32, 0.28);
    vaneShape.lineTo(-0.62, 0.18);
    vaneShape.closePath();
    const vaneGeo = new THREE.ExtrudeGeometry(vaneShape, { depth: 0.014, bevelEnabled: false });
    vaneGeo.translate(0, 0, -0.007);
    vaneGeo.rotateY(-Math.PI * 0.5);
    group.add(makeMesh(vaneGeo, bladeMetalMat).translateY(headY + 0.04));

    // Bold red tip stripe on rear edge of tail vane
    const tipShape = new THREE.Shape();
    tipShape.moveTo(-1.08, -0.22);
    tipShape.lineTo(-1.26, -0.26);
    tipShape.lineTo(-1.32, 0.28);
    tipShape.lineTo(-1.14, 0.25);
    tipShape.closePath();
    const tipGeo = new THREE.ExtrudeGeometry(tipShape, { depth: 0.018, bevelEnabled: false });
    tipGeo.translate(0, 0, -0.009);
    tipGeo.rotateY(-Math.PI * 0.5);
    group.add(makeMesh(tipGeo, redTipMat).translateY(headY + 0.04));

    // Multi-blade (18 angled sheet-metal blades) spinning wheel rotor group
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(0, headY, 0.30);

    // Hub & nose cap
    const hubMesh = makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.10, 14), gearboxMat);
    hubMesh.rotation.x = Math.PI * 0.5;
    wheelPivot.add(hubMesh);
    const noseCap = makeMesh(new THREE.ConeGeometry(0.06, 0.08, 12), redTipMat);
    noseCap.rotation.x = Math.PI * 0.5;
    noseCap.position.set(0, 0, 0.06);
    wheelPivot.add(noseCap);

    // Inner & outer concentric steel rim rings
    wheelPivot.add(makeMesh(new THREE.TorusGeometry(0.32, 0.012, 8, 28), steelLatticeMat));
    wheelPivot.add(makeMesh(new THREE.TorusGeometry(0.80, 0.014, 8, 36), steelLatticeMat));

    // 6 radial spoke arms
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      wheelPivot.add(makeStrut(
        new THREE.Vector3(0, 0, -0.01),
        new THREE.Vector3(Math.cos(a) * 0.80, Math.sin(a) * 0.80, 0),
        0.011, steelLatticeMat, 6
      ));
    }

    // 18 pitched sheet-metal fan blades
    const bladeCount = 18;
    for (let b = 0; b < bladeCount; b++) {
      const ang = (b / bladeCount) * Math.PI * 2;
      const bHolder = new THREE.Group();
      bHolder.rotation.z = ang;
      const blade = makeBox(0.15, 0.49, 0.010, bladeMetalMat, 0, 0.54, 0.01);
      blade.rotation.y = 0.48; // ~27.5 deg pitch
      bHolder.add(blade);
      // Red outer tip accent band on each blade
      const bTip = makeBox(0.155, 0.07, 0.012, redTipMat, 0, 0.75, 0.01);
      bTip.rotation.y = 0.48;
      bHolder.add(bTip);
      wheelPivot.add(bHolder);
    }

    group.add(wheelPivot);
    idleParts.push({ mesh: wheelPivot, axis: "z", base: 0, spin: 1.35 });

    // 7. Rustic slatted cedar round water trough tank filled with calm blue water
    const tx = 1.04;
    const tz = 0.46;
    const troughR = 0.48;
    const troughH = 0.42;
    const troughBaseY = GROUND_Y + 0.04;

    // Stone sleepers under trough
    for (const sz of [-0.26, 0.0, 0.26]) {
      group.add(makeBox(troughR * 1.75, 0.06, 0.10, stoneMat, tx, GROUND_Y + 0.01, tz + sz));
    }
    // Trough wooden floor
    group.add(makeMesh(new THREE.CylinderGeometry(troughR - 0.02, troughR - 0.02, 0.04, 24), cedarMat).translateX(tx).translateY(troughBaseY + 0.02).translateZ(tz));

    // 20 vertical cedar staves around circumference
    const staveCount = 20;
    for (let i = 0; i < staveCount; i++) {
      const a = (i / staveCount) * Math.PI * 2;
      const sx = tx + Math.cos(a) * troughR;
      const sz = tz + Math.sin(a) * troughR;
      const stave = makeBox(0.036, troughH, 0.145, cedarMat, sx, troughBaseY + troughH * 0.5, sz);
      stave.rotation.y = -a;
      group.add(stave);
    }

    // 2 dark iron tension hoops around trough
    for (const hy of [troughBaseY + 0.11, troughBaseY + 0.32]) {
      const tHoop = makeMesh(new THREE.TorusGeometry(troughR + 0.02, 0.012, 8, 28), ironMat);
      tHoop.rotation.x = Math.PI * 0.5;
      tHoop.position.set(tx, hy, tz);
      group.add(tHoop);
    }

    // Calm blue water surface inside trough
    const waterDisc = makeMesh(new THREE.CircleGeometry(troughR - 0.015, 24), waterMat);
    waterDisc.rotation.x = -Math.PI * 0.5;
    waterDisc.position.set(tx, troughBaseY + troughH - 0.06, tz);
    group.add(waterDisc);

    // Pump discharge pipe connecting central wellhead over to water trough rim
    const p1 = new THREE.Vector3(0.06, 0.52, 0.04);
    const p2 = new THREE.Vector3(0.58, 0.66, 0.30);
    const p3 = new THREE.Vector3(0.72, 0.66, 0.36);
    const p4 = new THREE.Vector3(0.72, 0.58, 0.36);
    group.add(makeStrut(p1, p2, 0.018, ironMat, 8));
    group.add(makeStrut(p2, p3, 0.018, ironMat, 8));
    group.add(makeStrut(p3, p4, 0.016, ironMat, 8));

    // Small water trickle dropping from pipe nozzle into trough
    const trickleMat = new THREE.MeshStandardMaterial({
      color: 0x9edbe6,
      transparent: true,
      opacity: 0.72,
      roughness: 0.12
    });
    group.add(makeMesh(new THREE.CylinderGeometry(0.009, 0.013, 0.12, 8), trickleMat).translateX(0.72).translateY(0.51).translateZ(0.36));

    enableShadows(group);
    return { group, idleParts, windClusters: [], windFruits: [] };
  }

  // =========================================================================
  // REGISTER PLACE SPECIES
  // =========================================================================
  Object.assign(window.PLACE_SPECIES, {
    barn: {
      name: "Red Barn",
      latin: "Gambrel Timber Barn",
      color: "#a82820",
      sub: "Farmstead · Board-and-Batten Gambrel Barn",
      camera: { theta: 0.42, phi: 1.24, radius: 8.1, target: [0, 1.50, 0] },
      build: buildBarn
    },
    silo: {
      name: "Grain Silo",
      latin: "Galvanized Tower & Auger",
      color: "#9da8b3",
      sub: "Storage · Concrete Stave Silo & Hopper Bin",
      camera: { theta: 0.46, phi: 1.24, radius: 7.6, target: [0.15, 1.85, 0] },
      build: buildSilo
    },
    farmhouse: {
      name: "Farmhouse",
      latin: "Wrap-Around Porch Homestead",
      color: "#dfd3be",
      sub: "Residence · Clapboard Porch Farmhouse",
      camera: { theta: 0.40, phi: 1.24, radius: 7.2, target: [0, 1.30, 0] },
      build: buildFarmhouse
    },
    greenhouse: {
      name: "Greenhouse",
      latin: "Glass & Cedar Conservatory",
      color: "#6aa89e",
      sub: "Horticulture · Cedar-and-Iron Conservatory",
      camera: { theta: 0.42, phi: 1.22, radius: 6.2, target: [0, 1.05, 0] },
      build: buildGreenhouse
    },
    windmill: {
      name: "Windmill",
      latin: "Lattice Water-Pump Tower",
      color: "#8b98a6",
      sub: "Utilities · Steel Lattice Pump Windmill",
      camera: { theta: 0.46, phi: 1.24, radius: 9.6, target: [0, 2.38, 0] },
      build: buildWindmill
    }
  });
})();

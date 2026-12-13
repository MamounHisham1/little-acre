(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const {
    mulberry32, hexToRgb01, createTaperedLimb: _createTaperedLimbRaw, makeEye, createSculptedEar,
    createHairLock, createHorn, addClovenHoof, addEquineHoof,
    scatterWoolOnSDF, scatterFurTuftsOnSDF, makeSculptCoatMat, makeHornMat,
    makeWetNoseMat, sdChain, GROUND_Y
  } = H;
  const {
    smin, smax, sdSphere, sdEllipsoid, sdEllipsoidRotX, sdCapsule,
    sdRoundCone, sdTaperedLimbSeg, fbm3, ridged3, noise3, smoothstep, clamp, lerp
  } = HP;

  const createTaperedLimb = (...args) => _createTaperedLimbRaw(...args).geo;

  function enableShadows(root) {
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  function addMultiStrandTail(parent, rootPos, curvePts, count, baseR, tipR, mat, opts = {}) {
    const pivot = new THREE.Group();
    pivot.position.set(rootPos[0], rootPos[1], rootPos[2]);
    const rand = mulberry32(opts.seed ?? 101);
    const spread = opts.spread ?? 0.032;
    const dockLen = opts.dockLen ?? 0;

    if (dockLen > 0 && opts.dockPts) {
      const dockGeo = createTaperedLimb(
        opts.dockPts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        opts.dockR0 ?? baseR * 1.15,
        opts.dockR1 ?? baseR * 0.48,
        24,
        18
      );
      pivot.add(new THREE.Mesh(dockGeo, opts.dockMat || mat));
    }

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const rad = (0.28 + 0.72 * Math.sqrt((i + 0.5) / count)) * spread;
      const wavePhase = rand() * Math.PI * 2;
      const pts = curvePts.map((p, idx) => {
        const t = idx / Math.max(1, curvePts.length - 1);
        const flare = opts.switchTail
          ? Math.sin(Math.pow(t, 0.85) * Math.PI) * 1.65 + t * 0.25
          : (0.22 + 0.95 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.88));
        const ox = Math.cos(ang) * rad * flare + Math.sin(t * 7.5 + wavePhase) * spread * 0.34 * t;
        const oz = Math.sin(ang) * rad * flare * 0.85 + Math.cos(t * 6.2 + wavePhase) * spread * 0.28 * t;
        const oy = -(rand() * (opts.lenJitter ?? 0.04)) * t;
        return [p[0] + ox, p[1] + oy, p[2] + oz];
      });
      const r0 = baseR * (0.72 + rand() * 0.45);
      const r1 = tipR * (0.55 + rand() * 0.75);
      const lock = createHairLock(pts, r0, r1, mat, {
        tubularSegs: opts.tubularSegs ?? 20,
        radialSegs: opts.radialSegs ?? 10,
        flatX: 0.72,
        fluteCount: 3,
        fluteAmp: 0.14
      });
      pivot.add(lock);
    }

    parent.add(pivot);
    return pivot;
  }

  // Helper to write blended coat rgb
  function setRGB(out, r, g, b) {
    out[0] = clamp(r, 0, 1);
    out[1] = clamp(g, 0, 1);
    out[2] = clamp(b, 0, 1);
  }

  function mixRGB(out, c0, c1, t) {
    const k = clamp(t, 0, 1);
    out[0] = c0[0] + (c1[0] - c0[0]) * k;
    out[1] = c0[1] + (c1[1] - c0[1]) * k;
    out[2] = c0[2] + (c1[2] - c0[2]) * k;
  }

  // =========================================================================
  // 1. HOLSTEIN DAIRY COW (Bos taurus) — Unified SDF + Sculpted Accessories
  // =========================================================================
  function buildCow() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.045, fShiftL = -0.04;
    const hShiftR = -0.045, hShiftL = 0.045;
    const hoofH = 0.088;
    const footY = GROUND_Y + hoofH * 0.74;

    const eyeX = 0.128, eyeY = 1.295, eyeZ = 0.995, eyeR = 0.031;

    function cowSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Barrel torso: deep dairy ribcage, slightly wider low abdomen (rumen), crisp spine & withers
      let d = sdEllipsoid(px, py, pz, 0, 0.985, 0.03, 0.345, 0.325, 0.655);
      // Fuller lower rumen belly
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.875, -0.08, 0.365, 0.255, 0.44), 0.14);
      // Prominent deep brisket/chest
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.89, 0.50, 0.275, 0.275, 0.30), 0.14);
      // Angular dairy withers crest
      d = smin(d, sdCapsule(px, py, pz, 0, 1.295, 0.46, 0, 1.255, 0.02, 0.115), 0.15);
      // Dorsal spine topline to sacrum
      d = smin(d, sdCapsule(px, py, pz, 0, 1.255, 0.02, 0, 1.275, -0.52, 0.105), 0.14);
      // Broad muscular rump & angular dairy hip hooks (tuber coxae)
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.075, -0.49, 0.315, 0.255, 0.32), 0.14);
      d = smin(d, sdEllipsoid(ax, py, pz, 0.235, 1.215, -0.42, 0.095, 0.085, 0.145), 0.10);
      // Pin bones framing tailhead
      d = smin(d, sdEllipsoid(ax, py, pz, 0.125, 1.195, -0.74, 0.072, 0.078, 0.095), 0.08);
      // Raised tailhead ridge
      d = smin(d, sdCapsule(px, py, pz, 0, 1.265, -0.56, 0, 1.215, -0.785, 0.056), 0.06);

      // Shoulder blade & muscular point of shoulder
      d = smin(d, sdRoundCone(ax, py, pz, 0.185, 1.215, 0.37, 0.228, 0.915, 0.52 + fz * 0.25, 0.115, 0.145), 0.11);
      // Thigh & gluteal contour
      d = smin(d, sdRoundCone(ax, py, pz, 0.195, 1.135, -0.48, 0.215, 0.805, -0.45 + hz * 0.3, 0.15, 0.13), 0.11);

      // Neck: slightly lowered grazing-alert bovine neck with thick hanging dewlap fold
      const neck = sdChain(px, py, pz, [
        [0, 1.09, 0.56, 0.205],
        [0, 1.165, 0.72, 0.172],
        [0, 1.235, 0.87, 0.154]
      ], 0.09, 0.80);
      d = smin(d, neck, 0.12);
      // Hanging throat dewlap skin fold (thin transverse blade)
      const dewlap = sdTaperedLimbSeg(px, py, pz, 0, 0.745, 0.56, 0, 1.055, 0.87, 0.095, 0.056, 0.36);
      d = smin(d, dewlap, 0.085);

      // Bovine sculpted head: flat broad forehead, poll dome, tapering bridge, wide flat soft muzzle
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.275, 0.96, 0.152, 0.145, 0.165, 0.36);
      // Elevated poll ridge between horn bosses
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.405, 0.895, 0.128, 0.066, 0.072), 0.055);
      // Angular cheeks / masseter jaw muscles
      head = smin(head, sdEllipsoid(ax, py, pz, 0.106, 1.185, 0.945, 0.068, 0.085, 0.105), 0.065);
      // Tapered nasal bridge
      head = smin(head, sdRoundCone(px, py, pz, 0, 1.255, 1.01, 0, 1.105, 1.235, 0.116, 0.092), 0.055);
      // Wide pillowy bovine rhinarium / muzzle pad
      const muzzle = sdEllipsoidRotX(px, py, pz, 0, 1.088, 1.268, 0.118, 0.084, 0.078, 0.28);
      head = smin(head, muzzle, 0.045);
      // Lower jaw & chin lip
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.018, 1.215, 0.082, 0.048, 0.102, 0.22), 0.036);
      // Protective brow ridges above eyes
      head = smin(head, sdCapsule(ax, py, pz, 0.082, 1.335, 0.96, 0.138, 1.325, 1.015, 0.032), 0.03);
      // Cheekbone zygomatic ridge
      head = smin(head, sdCapsule(ax, py, pz, 0.118, 1.25, 0.96, 0.095, 1.195, 1.09, 0.028), 0.03);
      // Carve subtle eye socket orbits
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.01, eyeY, eyeZ + 0.008, eyeR * 1.15), 0.022);
      // Carve wide comma-shaped bovine nostrils
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.064, 1.112, 1.332, 0.026, 0.019, 0.028), 0.011);
      // Carve subtle mouth line
      head = smax(head, -sdCapsule(px, py, pz, -0.076, 1.044, 1.318, 0.076, 1.044, 1.318, 0.010), 0.008);
      d = smin(d, head, 0.065);

      // Front legs (anatomical angulation: elbow -> forearm -> knee -> cannon -> fetlock -> pastern)
      const fl = sdChain(ax, py, pz, [
        [0.215, 0.915, 0.49 + fz * 0.25, 0.108],
        [0.205, 0.725, 0.42 + fz * 0.55, 0.076],
        [0.198, 0.515, 0.46 + fz * 0.85, 0.054], // knee
        [0.195, 0.485, 0.455 + fz * 0.88, 0.056],
        [0.194, 0.325, 0.448 + fz, 0.041],       // cannon
        [0.194, 0.278, 0.440 + fz, 0.047],       // fetlock knob
        [0.194, footY, 0.470 + fz, 0.040]        // pastern into hoof
      ], 0.026, 0.90);
      d = smin(d, fl, 0.055);

      // Hind legs (stifle -> gaskin -> crisp hock point -> cannon -> fetlock -> pastern)
      const hl = sdChain(ax, py, pz, [
        [0.212, 0.835, -0.45 + hz * 0.28, 0.118],
        [0.206, 0.675, -0.51 + hz * 0.55, 0.080],
        [0.202, 0.540, -0.615 + hz * 0.85, 0.057], // hock
        [0.200, 0.335, -0.578 + hz, 0.043],        // hind cannon
        [0.200, 0.280, -0.584 + hz, 0.048],        // fetlock
        [0.200, footY, -0.550 + hz, 0.041]         // pastern
      ], 0.028, 0.88);
      // Bony calcaneus point at back of hock
      d = smin(d, hl, 0.06);
      d = smin(d, sdSphere(ax, py, pz, 0.202, 0.548, -0.635 + hz * 0.85, 0.042), 0.024);

      // Full sculpted dairy udder nested naturally between hind thighs
      const udder = sdEllipsoid(px, py, pz, 0, 0.665, -0.34, 0.158, 0.128, 0.185);
      d = smin(d, udder, 0.055);

      // Subtle anatomical relief: faint rib undulations & muscular coat micro-surface
      const ribMask = smoothstep(clamp(1 - Math.abs(pz - 0.04) / 0.34, 0, 1))
        * smoothstep(clamp(1 - Math.abs(py - 0.99) / 0.21, 0, 1))
        * smoothstep(clamp((ax - 0.22) / 0.11, 0, 1));
      d -= Math.sin(pz * 52) * 0.0038 * ribMask;
      d += (fbm3(px * 9.5, py * 9.5, pz * 9.5, 2) - 0.5) * 0.0042;
      return d;
    }

    const colWhite = hexToRgb01(0xf3efe6);
    const colCream = hexToRgb01(0xe3dbcc);
    const colBlack = hexToRgb01(0x1e2025);
    const colSlate = hexToRgb01(0x31343d);
    const colPink  = hexToRgb01(0xe5a4a0);
    const colPinkDark = hexToRgb01(0xc47775);
    const colUdder = hexToRgb01(0xedb8b2);

    const bounds = { min: [-0.40, footY - 0.03, -0.84], max: [0.40, 1.49, 1.38] };
    const bodyGeo = HP.buildSDFMesh(cowSDF, bounds, {
      resolution: 140,
      pad: 0.05,
      smoothPasses: 2,
      projectSteps: 2,
      uvScale: 1.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        // Domain-warped organic Holstein Friesian piebald blotches
        const wx = x + (fbm3(x * 2.1 + 3.1, y * 2.1, z * 2.1, 3) - 0.5) * 0.34;
        const wy = y + (fbm3(x * 2.1, y * 2.1 + 7.4, z * 2.1, 3) - 0.5) * 0.30;
        const wz = z + (fbm3(x * 2.1, y * 2.1, z * 2.1 + 11.2, 3) - 0.5) * 0.34;
        const nPatch = fbm3(wx * 1.45 + 1.2, wy * 1.55 - 0.4, wz * 1.35 + 2.7, 3);
        let isBlack = smoothstep(clamp((nPatch - 0.505) * 18, 0, 1));
        // Classic Holstein dark saddle bias & dark head sides with crisp white blaze
        const saddle = Math.exp(-((z + 0.02) ** 2) * 4.4) * smoothstep(clamp((y - 0.80) * 3.5, 0, 1));
        const flankBlobR = Math.exp(-(((z - 0.10) / 0.24) ** 2 + ((y - 0.94) / 0.24) ** 2)) * smoothstep(clamp((x + 0.05) * 4, 0, 1));
        const flankBlobL = Math.exp(-(((z + 0.26) / 0.26) ** 2 + ((y - 0.96) / 0.23) ** 2)) * smoothstep(clamp((-x + 0.12) * 4, 0, 1));
        const shldBlob = Math.exp(-(((z - 0.45) / 0.19) ** 2 + ((y - 0.96) / 0.20) ** 2)) * 0.85;
        const rumpPatch = Math.exp(-((z + 0.60) ** 2) * 8.2) * smoothstep(clamp((y - 0.82) * 3.2, 0, 1));
        const headMask = smoothstep(clamp((z - 0.78) * 5.2, 0, 1));
        isBlack = clamp(isBlack * 0.55 + saddle * 0.48 + flankBlobR * 0.88 + flankBlobL * 0.82 + shldBlob + rumpPatch * 0.68 + headMask * 0.86, 0, 1);
        isBlack = smoothstep(clamp((isBlack - 0.48) * 14, 0, 1));
        // White diamond blaze down forehead
        const blazeW = 0.048 * (1 - clamp((1.22 - y) * 1.8, -0.25, 0.55));
        const blaze = smoothstep(clamp((blazeW - ax) * 48, 0, 1))
          * smoothstep(clamp((z - 0.98) * 12, 0, 1))
          * smoothstep(clamp((1.38 - y) * 14, 0, 1));
        isBlack *= (1 - blaze);
        // Clean white stockings on lower legs
        const sock = smoothstep(clamp((0.50 - y + (nPatch - 0.5) * 0.14) * 14, 0, 1));
        isBlack *= (1 - sock);

        const furVar = (noise3(x * 26, y * 26, z * 26) - 0.5) * 0.05;
        const baseW = [colWhite[0] * (1 - 0.08 * (1 - ny * 0.5)) + furVar, colWhite[1] * 0.99 + furVar, colWhite[2] * 0.98 + furVar];
        const bellyT = smoothstep(clamp((0.86 - y) * 3.5, 0, 1)) * 0.5;
        mixRGB(baseW, baseW, colCream, bellyT);
        const baseB = [lerp(colBlack[0], colSlate[0], clamp(ny * 0.5 + 0.5, 0, 1)) + furVar * 0.4,
                       lerp(colBlack[1], colSlate[1], clamp(ny * 0.5 + 0.5, 0, 1)) + furVar * 0.4,
                       lerp(colBlack[2], colSlate[2], clamp(ny * 0.5 + 0.5, 0, 1)) + furVar * 0.4];
        mixRGB(out, baseW, baseB, isBlack);

        // Soft rosy pink wet muzzle
        const muzT = smoothstep(clamp((z - 1.195 + (ny - 0.2) * 0.028) * 26, 0, 1));
        const nosDark = smoothstep(clamp((0.036 - Math.hypot(ax - 0.064, y - 1.112, z - 1.332)) * 45, 0, 1));
        const pCol = [lerp(colPink[0], colPinkDark[0], nosDark), lerp(colPink[1], colPinkDark[1], nosDark), lerp(colPink[2], colPinkDark[2], nosDark)];
        mixRGB(out, out, pCol, muzT);

        // Warm pink dairy udder between hind legs
        const udD = Math.hypot(x / 0.18, (y - 0.65) / 0.15, (z + 0.34) / 0.205);
        const udT = smoothstep(clamp((1.12 - udD) * 5.2, 0, 1));
        mixRGB(out, out, colUdder, udT);

        // Subtle hoof-band darkening
        const bandT = smoothstep(clamp((footY + 0.025 - y) * 30, 0, 1));
        out[0] *= 1 - bandT * 0.18;
        out[1] *= 1 - bandT * 0.18;
        out[2] *= 1 - bandT * 0.20;
      }
    });

    const coatMat = makeSculptCoatMat("fur", { repX: 7, repY: 7, normalScale: 0.34, sheen: 0.35, sheenColor: 0xf7f2ea });
    group.add(new THREE.Mesh(bodyGeo, coatMat));

    // Four plump sculpted pink teats on the udder
    const teatMat = makeWetNoseMat(0xdca09a);
    teatMat.roughness = 0.48;
    const teatGeo = createTaperedLimb(
      [new THREE.Vector3(0, 0.015, 0), new THREE.Vector3(0, -0.028, 0.004), new THREE.Vector3(0, -0.068, 0.006)],
      0.018, 0.010, 14, 14
    );
    [[-0.056, -0.265], [0.056, -0.265], [-0.048, -0.395], [0.048, -0.395]].forEach(([tx, tz]) => {
      const m = new THREE.Mesh(teatGeo, teatMat);
      m.position.set(tx, 0.562, tz);
      group.add(m);
    });

    // Glossy eyes with dark lids and long gentle cow lashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x3b2314, { lidColor: 0x1e1b1d, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.08, s * 1.10, 0);
      group.add(eye);
    }

    // Broad sculpted bovine ears held laterally & angled slightly forward
    const earOuterMat = new THREE.MeshStandardMaterial({ color: 0x1e2025, roughness: 0.78 });
    const earInnerMat = new THREE.MeshStandardMaterial({ color: 0xd9a19c, roughness: 0.72 });
    const earTuftMat = new THREE.MeshStandardMaterial({ color: 0xede6da, roughness: 0.85 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.24, width: 0.135, depth: 0.052, pointiness: 0.62, curlBack: 0.10,
        segU: 18, segV: 22, outerMat: earOuterMat, innerMat: earInnerMat, tufts: true, tuftMat: earTuftMat
      });
      ear.position.set(s * 0.138, 1.335, 0.895);
      ear.rotation.set(0.28, s * 0.42, -s * 1.24);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.35 + s * 0.15, amp: 0.06, phase: s > 0 ? 0 : 1.7 });
    }

    // Creamy-amber curved ribbed dairy horns tipping dark charcoal
    const hornMat = makeHornMat(0xd5c4a1, 0.36);
    for (const s of [-1, 1]) {
      const horn = createHorn([
        [s * 0.105, 1.395, 0.895],
        [s * 0.195, 1.438, 0.905],
        [s * 0.258, 1.505, 0.955],
        [s * 0.268, 1.585, 1.022]
      ], 0.035, 0.006, hornMat, { ridgeAmp: 0.08, ridgeFreq: 16, tubularSegs: 28, radialSegs: 20 });
      group.add(horn);
    }

    // Fluffy poll tuft between horns
    const pollMat = new THREE.MeshStandardMaterial({ color: 0xf0ebe1, roughness: 0.86 });
    const pollRng = mulberry32(77);
    for (let i = 0; i < 14; i++) {
      const ox = (pollRng() - 0.5) * 0.12;
      const oz = (pollRng() - 0.5) * 0.05;
      group.add(createHairLock([
        [ox, 1.425, 0.905 + oz],
        [ox * 1.15, 1.458 + pollRng() * 0.025, 0.935 + oz],
        [ox * 1.28, 1.418, 0.985 + oz]
      ], 0.014, 0.002, pollMat, { tubularSegs: 10, radialSegs: 7 }));
    }

    // Four cloven hooves + dewclaws aligned precisely to leg pastern centers
    const hoofMat = makeHornMat(0x282423, 0.38);
    const dewMat = makeHornMat(0x3a3432, 0.45);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xd8cec0, roughness: 0.82 });
    addClovenHoof(group,  0.194,  0.470 + fShiftR, 0.052, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.194,  0.470 + fShiftL, 0.052, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group,  0.200, -0.550 + hShiftR, 0.052, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.200, -0.550 + hShiftL, 0.052, hoofH, hoofMat, dewMat, bandMat);

    // Classic brass Swiss cowbell on stitched brown leather strap
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x6b3a1f, roughness: 0.62 });
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.318, 0.69),
      new THREE.Vector3(0.165, 1.215, 0.72),
      new THREE.Vector3(0.155, 1.01, 0.77),
      new THREE.Vector3(0, 0.895, 0.79),
      new THREE.Vector3(-0.155, 1.01, 0.77),
      new THREE.Vector3(-0.165, 1.215, 0.72)
    ], true);
    group.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(strapCurve, 44, 0.017, 12, true)), strapMat));

    const bellPivot = new THREE.Group();
    bellPivot.position.set(0, 0.885, 0.795);
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a443, metalness: 0.84, roughness: 0.26 });
    const bellGeo = H.makeLathe((t) => [lerp(0.054, 0.032, Math.pow(t, 0.78)), -lerp(0.105, 0, t)], 32, 16);
    const bellMesh = new THREE.Mesh(bellGeo, brassMat);
    bellMesh.scale.set(1.18, 1.0, 0.76);
    bellPivot.add(bellMesh);
    const clapper = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.015, 14, 12)), new THREE.MeshStandardMaterial({ color: 0x3b352d, metalness: 0.7, roughness: 0.4 }));
    clapper.position.set(0, -0.108, 0);
    bellPivot.add(clapper);
    group.add(bellPivot);
    idleParts.push({ mesh: bellPivot, axis: "z", base: 0, freq: 1.65, amp: 0.075, phase: 0.4 });

    // Rope-like dock tail ending in multi-strand cream tufted switch
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x1e2025, roughness: 0.80 });
    const tailPivot = addMultiStrandTail(
      group,
      [0, 1.215, -0.765],
      [[0, -0.50, -0.095], [0, -0.59, -0.105], [0, -0.70, -0.098], [0, -0.79, -0.088]],
      18, 0.016, 0.0025, pollMat,
      {
        spread: 0.028, switchTail: true, dockLen: 0.52, dockR0: 0.034, dockR1: 0.015, dockMat,
        dockPts: [[0, 0.01, 0.02], [0, -0.09, -0.055], [0, -0.28, -0.088], [0, -0.52, -0.096]],
        seed: 201
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.5, amp: 0.14, phase: 0.6 });

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. WATER BUFFALO (Bubalus bubalis) — Muscular Crest + Massive Crescent Horns
  // =========================================================================
  function buildBuffalo() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.04, fShiftL = -0.04;
    const hShiftR = -0.04, hShiftL = 0.04;
    const hoofH = 0.094;
    const footY = GROUND_Y + hoofH * 0.72;
    const eyeX = 0.142, eyeY = 1.265, eyeZ = 1.00, eyeR = 0.030;

    function buffaloSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Huge heavy barrel chest & slightly sloped lower hindquarters
      let d = sdEllipsoid(px, py, pz, 0, 0.99, 0.06, 0.40, 0.365, 0.67);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.89, -0.06, 0.415, 0.275, 0.46), 0.15);
      // Massive broad shoulder hump / withers
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.275, 0.38, 0.275, 0.235, 0.34), 0.16);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.91, 0.50, 0.335, 0.305, 0.31), 0.14);
      // Heavy sloped croup
      d = smin(d, sdEllipsoidRotX(px, py, pz, 0, 1.045, -0.49, 0.35, 0.275, 0.34, -0.22), 0.14);
      d = smin(d, sdCapsule(px, py, pz, 0, 1.24, 0.26, 0, 1.195, -0.52, 0.14), 0.15);

      // Thick muscular shoulders & bulky thighs
      d = smin(d, sdRoundCone(ax, py, pz, 0.22, 1.22, 0.38, 0.255, 0.895, 0.50 + fz * 0.25, 0.145, 0.168), 0.12);
      d = smin(d, sdRoundCone(ax, py, pz, 0.21, 1.10, -0.47, 0.23, 0.785, -0.46 + hz * 0.3, 0.165, 0.142), 0.12);

      // Short, thick bull-like neck carried low & forward
      const neck = sdChain(px, py, pz, [
        [0, 1.11, 0.55, 0.255],
        [0, 1.165, 0.73, 0.218],
        [0, 1.215, 0.89, 0.185]
      ], 0.09, 0.86);
      d = smin(d, neck, 0.13);
      // Neck collar folds / heavy brisket fold
      d = smin(d, sdTaperedLimbSeg(px, py, pz, 0, 0.76, 0.57, 0, 1.04, 0.89, 0.12, 0.072, 0.48), 0.09);

      // Broad heavy buffalo skull thrust slightly forward
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.255, 0.96, 0.175, 0.155, 0.178, 0.52);
      // Thick frontal horn boss shield
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.385, 0.905, 0.178, 0.076, 0.092), 0.06);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.118, 1.165, 0.96, 0.078, 0.092, 0.115), 0.065);
      // Broad strong nasal plane
      head = smin(head, sdRoundCone(px, py, pz, 0, 1.225, 1.03, 0, 1.095, 1.275, 0.135, 0.106), 0.06);
      // Wide bulbous glossy wet snout
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.082, 1.312, 0.134, 0.092, 0.088, 0.35), 0.045);
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.012, 1.245, 0.094, 0.054, 0.11, 0.28), 0.036);
      // Heavy overhanging brow ridges
      head = smin(head, sdCapsule(ax, py, pz, 0.085, 1.315, 0.965, 0.155, 1.305, 1.025, 0.038), 0.03);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.012, eyeY, eyeZ + 0.008, eyeR * 1.15), 0.022);
      // Wide flaring nostrils
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.075, 1.106, 1.382, 0.030, 0.021, 0.030), 0.011);
      head = smax(head, -sdCapsule(px, py, pz, -0.086, 1.036, 1.366, 0.086, 1.036, 1.366, 0.011), 0.008);
      d = smin(d, head, 0.07);

      // Sturdy stocky columnar legs
      const fl = sdChain(ax, py, pz, [
        [0.238, 0.895, 0.48 + fz * 0.25, 0.128],
        [0.228, 0.705, 0.43 + fz * 0.55, 0.092],
        [0.220, 0.505, 0.46 + fz * 0.85, 0.068],
        [0.218, 0.320, 0.452 + fz, 0.056],
        [0.218, 0.278, 0.445 + fz, 0.062],
        [0.218, footY, 0.478 + fz, 0.056]
      ], 0.03, 0.94);
      d = smin(d, fl, 0.06);

      const hl = sdChain(ax, py, pz, [
        [0.232, 0.815, -0.46 + hz * 0.28, 0.132],
        [0.225, 0.655, -0.52 + hz * 0.55, 0.094],
        [0.220, 0.525, -0.618 + hz * 0.85, 0.070],
        [0.218, 0.325, -0.580 + hz, 0.057],
        [0.218, 0.278, -0.586 + hz, 0.063],
        [0.218, footY, -0.552 + hz, 0.056]
      ], 0.03, 0.92);
      d = smin(d, hl, 0.065);
      d = smin(d, sdSphere(ax, py, pz, 0.220, 0.535, -0.642 + hz * 0.85, 0.048), 0.026);

      // Subtle neck skin wrinkles & weathered hide texture
      const wrinkleMask = smoothstep(clamp(1 - Math.abs(pz - 0.72) / 0.18, 0, 1))
        * smoothstep(clamp((1.22 - py) * 3.5, 0, 1));
      d -= Math.sin(pz * 58) * 0.0058 * wrinkleMask;
      d += (fbm3(px * 8.5, py * 8.5, pz * 8.5, 2) - 0.5) * 0.0055;
      return d;
    }

    const colTop = hexToRgb01(0x555e6c);
    const colMid = hexToRgb01(0x3d4450);
    const colDark = hexToRgb01(0x282d36);
    const colChev = hexToRgb01(0x6c6e73);
    const colSock = hexToRgb01(0x5d5a58);

    const bounds = { min: [-0.46, footY - 0.03, -0.86], max: [0.46, 1.54, 1.44] };
    const bodyGeo = HP.buildSDFMesh(buffaloSDF, bounds, {
      resolution: 130,
      pad: 0.05,
      smoothPasses: 2,
      projectSteps: 2,
      uvScale: 1.4,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const mottle = fbm3(x * 4.5, y * 4.5, z * 4.5, 3);
        const topT = smoothstep(clamp((ny + 0.35) * 0.82, 0, 1));
        mixRGB(out, colDark, colMid, topT);
        mixRGB(out, out, colTop, smoothstep(clamp((y - 1.12) * 3.5, 0, 1)) * 0.55 + (mottle - 0.5) * 0.28);
        // Subtle water-buffalo pale throat chevron stripes
        const chev1 = Math.exp(-((z - 0.83 + (y - 1.03) * 0.65) ** 2) * 380) * smoothstep(clamp((1.10 - y) * 10, 0, 1)) * smoothstep(clamp((0.20 - ax) * 14, 0, 1));
        const chev2 = Math.exp(-((z - 0.69 + (y - 0.91) * 0.65) ** 2) * 340) * smoothstep(clamp((1.00 - y) * 10, 0, 1)) * smoothstep(clamp((0.24 - ax) * 14, 0, 1));
        mixRGB(out, out, colChev, clamp(chev1 + chev2 * 0.8, 0, 0.72));
        // Characteristic pale muddy grey lower stockings
        const sockT = smoothstep(clamp((0.46 - y + (mottle - 0.5) * 0.07) * 13, 0, 1));
        mixRGB(out, out, colSock, sockT * 0.68);
        // Darker sleek wet nose pad
        const noseT = smoothstep(clamp((z - 1.24) * 20, 0, 1));
        mixRGB(out, out, [0.09, 0.095, 0.11], noseT * 0.82);
      }
    });

    const hideMat = makeSculptCoatMat("leather", { repX: 6, repY: 6, normalScale: 0.42, sheen: 0.22, sheenColor: 0x6e7684, clearcoat: 0.08, clearcoatRoughness: 0.62 });
    group.add(new THREE.Mesh(bodyGeo, hideMat));

    // Massive flattened deeply-annulated sweeping crescent horns (iconic Bubalus silhouette)
    const hornMat = makeHornMat(0x3a3634, 0.32);
    for (const s of [-1, 1]) {
      const horn = createHorn([
        [s * 0.132, 1.365, 0.905],
        [s * 0.315, 1.355, 0.825],
        [s * 0.485, 1.395, 0.685],
        [s * 0.585, 1.505, 0.545],
        [s * 0.535, 1.635, 0.495],
        [s * 0.385, 1.695, 0.535]
      ], 0.068, 0.011, hornMat, {
        flatX: 1.0, flatZ: 0.62, ridgeAmp: 0.145, ridgeFreq: 34, tubularSegs: 42, radialSegs: 22
      });
      group.add(horn);
    }

    // Thick bristly crown tuft & shoulder ridge hairs
    const bristleMat = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.86 });
    const bRng = mulberry32(303);
    for (let i = 0; i < 24; i++) {
      const ox = (bRng() - 0.5) * 0.17;
      const oz = (bRng() - 0.5) * 0.07;
      group.add(createHairLock([
        [ox, 1.40, 0.94 + oz],
        [ox * 1.1, 1.425 + bRng() * 0.02, 0.985 + oz],
        [ox * 1.18, 1.368, 1.045 + oz]
      ], 0.016, 0.003, bristleMat, { tubularSegs: 10, radialSegs: 7 }));
    }

    // Dark intense eyes under heavy brows
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x26180f, { lidColor: 0x1a1c21, pupilType: "horizontal", scleraColor: 0xd9d0c4 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.04, s * 1.12, 0);
      group.add(eye);
    }

    // Broad drooping fringed ears tucked below horn bases
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x282b33, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0x5c4c4b, roughness: 0.76 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.23, width: 0.14, depth: 0.048, pointiness: 0.58, curlBack: 0.12,
        outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: bristleMat
      });
      ear.position.set(s * 0.155, 1.285, 0.875);
      ear.rotation.set(0.18, s * 0.36, -s * 1.52);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.15, amp: 0.055, phase: s > 0 ? 0.5 : 2.1 });
    }

    // Wide splayed wetland cloven hooves
    const hoofMat = makeHornMat(0x1d1b1c, 0.36);
    const dewMat = makeHornMat(0x2a2729, 0.42);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x4b4849, roughness: 0.82 });
    addClovenHoof(group,  0.218,  0.478 + fShiftR, 0.068, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.218,  0.478 + fShiftL, 0.068, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group,  0.218, -0.552 + hShiftR, 0.068, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.218, -0.552 + hShiftL, 0.068, hoofH, hoofMat, dewMat, bandMat);

    // Tufted tail hanging down back of rump
    const tailPivot = addMultiStrandTail(
      group,
      [0, 1.14, -0.785],
      [[0, -0.44, -0.075], [0, -0.53, -0.085], [0, -0.63, -0.080]],
      16, 0.017, 0.003, bristleMat,
      {
        spread: 0.026, switchTail: true, dockLen: 0.45, dockR0: 0.036, dockR1: 0.016, dockMat: earOuter,
        dockPts: [[0, 0.01, 0.02], [0, -0.10, -0.048], [0, -0.26, -0.072], [0, -0.46, -0.076]],
        seed: 309
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.35, amp: 0.13, phase: 0.2 });

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. CHESTNUT WARMBLOOD HORSE (Equus caballus) — Noble Sculpted Anatomy
  // =========================================================================
  function buildHorse() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.065, fShiftL = -0.055;
    const hShiftR = -0.06, hShiftL = 0.055;
    const hoofH = 0.095;
    const footY = GROUND_Y + hoofH * 0.72;
    const eyeX = 0.098, eyeY = 1.915, eyeZ = 1.005, eyeR = 0.028;

    function horseSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Athletic deep-hearted warmblood barrel with tapered tucked flank
      let d = sdEllipsoid(px, py, pz, 0, 1.24, 0.06, 0.305, 0.315, 0.62);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.21, 0.44, 0.285, 0.305, 0.31), 0.16);
      // Slight graceful dipped saddle back transitioning up to sculpted high withers
      d = smax(d, -sdSphere(px, py, pz, 0, 1.815, -0.04, 0.275), 0.16);
      // High noble withers crest
      d = smin(d, sdRoundCone(px, py, pz, 0, 1.48, 0.18, 0, 1.545, 0.44, 0.115, 0.142), 0.14);
      // Rounded powerful gluteal croup / hindquarters
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.345, -0.49, 0.30, 0.275, 0.34), 0.15);
      // Bilateral muscular pectoral chest halves with subtle center sternum cleft
      d = smin(d, sdEllipsoid(ax, py, pz, 0.118, 1.155, 0.635, 0.145, 0.195, 0.165), 0.09);
      // Sloped muscular scapula shoulder & crisp hindquarter gaskin bulge
      d = smin(d, sdRoundCone(ax, py, pz, 0.155, 1.46, 0.36, 0.185, 1.14, 0.56 + fz * 0.22, 0.105, 0.135), 0.10);
      d = smin(d, sdRoundCone(ax, py, pz, 0.165, 1.35, -0.49, 0.175, 1.00, -0.47 + hz * 0.28, 0.152, 0.128), 0.10);

      // Sweeping gracefully arched cresty neck
      const neck = sdChain(px, py, pz, [
        [0, 1.29, 0.54, 0.215],
        [0, 1.50, 0.66, 0.182],
        [0, 1.72, 0.77, 0.152],
        [0, 1.915, 0.875, 0.128]
      ], 0.095, 0.68);
      d = smin(d, neck, 0.12);
      // Arched nuchal mane crest curve along dorsal edge of neck
      const crest = sdChain(px, py, pz, [
        [0, 1.535, 0.44, 0.095],
        [0, 1.745, 0.59, 0.088],
        [0, 1.955, 0.745, 0.076],
        [0, 2.025, 0.875, 0.068]
      ], 0.08, 0.55);
      d = smin(d, crest, 0.08);

      // Refined chiseled equine head held at a proud 42-degree dressage angle
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.925, 0.945, 0.118, 0.128, 0.155, 0.72);
      // Iconic bold rounded equine jowl (mandibular cheek curves)
      head = smin(head, sdEllipsoid(ax, py, pz, 0.068, 1.815, 0.925, 0.068, 0.092, 0.102), 0.055);
      // Clean straight tapered foreface & nasal bone
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 1.885, 0.99, 0, 1.635, 1.255, 0.098, 0.064, 0.82), 0.048);
      // Soft velvety rounded muzzle & upper/lower lips
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.605, 1.295, 0.068, 0.066, 0.076, 0.68), 0.036);
      head = smin(head, sdSphere(px, py, pz, 0, 1.552, 1.252, 0.049), 0.028);
      // Flared nostril wing ridges
      head = smin(head, sdSphere(ax, py, pz, 0.045, 1.648, 1.292, 0.030), 0.022);
      // Crisp supraorbital brow ridges & sunken cheek hollows
      head = smin(head, sdCapsule(ax, py, pz, 0.055, 1.965, 0.97, 0.102, 1.945, 1.025, 0.024), 0.024);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.008, eyeY, eyeZ + 0.008, eyeR * 1.15), 0.018);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.049, 1.645, 1.318, 0.017, 0.021, 0.024), 0.009);
      head = smax(head, -sdCapsule(px, py, pz, -0.050, 1.572, 1.320, 0.050, 1.572, 1.320, 0.009), 0.007);
      d = smin(d, head, 0.055);

      // Long athletic equine front legs with well-defined forearm, carpus knee, cannon, fetlock, sloped pastern
      const fl = sdChain(ax, py, pz, [
        [0.168, 1.135, 0.51 + fz * 0.22, 0.105],
        [0.162, 0.875, 0.47 + fz * 0.55, 0.070],
        [0.156, 0.625, 0.505 + fz * 0.86, 0.048], // knee
        [0.155, 0.592, 0.500 + fz * 0.88, 0.050],
        [0.154, 0.345, 0.494 + fz, 0.036],        // slender cannon + tendon
        [0.154, 0.295, 0.484 + fz, 0.044],        // prominent fetlock joint
        [0.154, footY, 0.526 + fz, 0.038]         // angled pastern
      ], 0.022, 0.86);
      d = smin(d, fl, 0.05);

      // Long powerful equine hind legs with sweeping gaskin & sharp sculpted hock
      const hl = sdChain(ax, py, pz, [
        [0.172, 1.035, -0.47 + hz * 0.25, 0.118],
        [0.166, 0.835, -0.53 + hz * 0.55, 0.076],
        [0.160, 0.660, -0.655 + hz * 0.85, 0.051], // hock
        [0.158, 0.355, -0.612 + hz, 0.038],        // hind cannon
        [0.158, 0.298, -0.620 + hz, 0.045],        // fetlock
        [0.158, footY, -0.576 + hz, 0.039]         // pastern
      ], 0.024, 0.84);
      d = smin(d, hl, 0.055);
      d = smin(d, sdSphere(ax, py, pz, 0.160, 0.672, -0.676 + hz * 0.85, 0.038), 0.02);

      // Subtle glossy muscle tone micro-contour
      const rumpSplit = Math.exp(-(px * px) * 180) * smoothstep(clamp((-pz - 0.56) * 6, 0, 1)) * smoothstep(clamp((py - 1.08) * 5, 0, 1));
      d += rumpSplit * 0.012;
      d += (fbm3(px * 11, py * 11, pz * 11, 2) - 0.5) * 0.0028;
      return d;
    }

    const colBright = hexToRgb01(0xb96836);
    const colRich   = hexToRgb01(0x924822);
    const colDeep   = hexToRgb01(0x562511);
    const colMuzzle = hexToRgb01(0x3f2c26);
    const colBlaze  = hexToRgb01(0xf3eee6);
    const colPoint  = hexToRgb01(0x3a1c10);

    const bounds = { min: [-0.36, footY - 0.03, -0.89], max: [0.36, 2.09, 1.39] };
    const bodyGeo = HP.buildSDFMesh(horseSDF, bounds, {
      resolution: 138,
      pad: 0.045,
      smoothPasses: 2,
      projectSteps: 2,
      uvScale: 1.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const dapple = fbm3(x * 7.2, y * 7.2, z * 7.2, 3);
        const dorsal = smoothstep(clamp((ny + 0.25) * 0.82, 0, 1));
        mixRGB(out, colDeep, colRich, dorsal);
        mixRGB(out, out, colBright, smoothstep(clamp((ny - 0.15) * 1.1, 0, 1)) * 0.72 + (dapple - 0.5) * 0.22);
        // Subtle darker bay/chestnut shading on lower limbs above white socks
        const legDark = smoothstep(clamp((0.76 - y) * 3.8, 0, 1)) * smoothstep(clamp((y - 0.42) * 8, 0, 1));
        mixRGB(out, out, colPoint, legDark * 0.55);
        // Crisp white tall stockings on both hind legs + short left front sock
        const hindSock = smoothstep(clamp((-z - 0.2) * 5, 0, 1)) * smoothstep(clamp((0.50 - y + (dapple - 0.5) * 0.04) * 24, 0, 1));
        const lfSock = smoothstep(clamp((z - 0.15) * 5, 0, 1)) * smoothstep(clamp((-x) * 18, 0, 1)) * smoothstep(clamp((0.39 - y) * 24, 0, 1));
        mixRGB(out, out, colBlaze, clamp(hindSock + lfSock, 0, 1));
        // Soft velvety charcoal-rose muzzle
        const muzDist = Math.hypot(x / 0.11, (y - 1.60) / 0.11, (z - 1.30) / 0.11);
        mixRGB(out, out, colMuzzle, smoothstep(clamp((1.05 - muzDist) * 3.8, 0, 1)) * 0.78);
        // Elegant tapered white face blaze
        const faceMask = smoothstep(clamp((z - 1.02) * 10, 0, 1)) * smoothstep(clamp((y - 1.61) * 12, 0, 1)) * smoothstep(clamp((1.99 - y) * 12, 0, 1)) * smoothstep(clamp((ny + nz) * 1.4, 0, 1));
        const blazeW = 0.032 - (1.84 - y) * 0.025;
        const blaze = faceMask * smoothstep(clamp((blazeW - ax) * 62, 0, 1));
        mixRGB(out, out, colBlaze, blaze);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 8, repY: 8, normalScale: 0.28, sheen: 0.48, sheenRoughness: 0.52, sheenColor: 0xe39e6d,
      clearcoat: 0.14, clearcoatRoughness: 0.46
    });
    group.add(new THREE.Mesh(bodyGeo, coatMat));

    // Expressive dark equine eyes with eyelashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x351e10, { lidColor: 0x3c1e10, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.10, s * 1.10, 0);
      group.add(eye);
    }

    // Crisp alert upright forward-cupped horse ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x6f3318, roughness: 0.70 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xc2937c, roughness: 0.78 });
    const earTuft = new THREE.MeshStandardMaterial({ color: 0xd9bca6, roughness: 0.84 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.195, width: 0.088, depth: 0.038, pointiness: 0.82, curlBack: -0.05,
        outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: earTuft
      });
      ear.position.set(s * 0.072, 2.01, 0.878);
      ear.rotation.set(0.28, s * 0.24, -s * 0.22);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "x", base: ear.rotation.x, freq: 1.7 + s * 0.2, amp: 0.08, phase: s > 0 ? 0.2 : 1.5 });
    }

    // Lush cascading multi-strand dark mahogany-chestnut mane flowing to right side
    const hairMat = new THREE.MeshPhysicalMaterial({
      color: 0x201009, roughness: 0.52, sheen: 0.52, sheenColor: 0x8f4e2e, sheenRoughness: 0.50
    });
    const mRng = mulberry32(404);
    const maneGroup = new THREE.Group();
    const maneCount = Math.round(46 * HP.preset().instScale);
    for (let i = 0; i < maneCount; i++) {
      const t = i / (maneCount - 1);
      const y0 = lerp(2.035, 1.545, t) + (mRng() - 0.5) * 0.015;
      const z0 = lerp(0.875, 0.425, t) + (mRng() - 0.5) * 0.015;
      const len = lerp(0.28, 0.42, Math.sin(t * Math.PI * 0.84)) * (0.88 + mRng() * 0.26);
      const sideBias = (i % 9 === 0) ? -1 : 1; // few wispy locks flip left naturally
      const drift = (mRng() - 0.5) * 0.035;
      const lock = createHairLock([
        [0, y0, z0],
        [sideBias * 0.088, y0 - len * 0.16, z0 + 0.012 + drift * 0.3],
        [sideBias * 0.145, y0 - len * 0.56, z0 - 0.015 + drift],
        [sideBias * 0.132, y0 - len, z0 - 0.052 + drift * 1.3]
      ], 0.028 + mRng() * 0.010, 0.004, hairMat, {
        tubularSegs: 16, radialSegs: 9, flatX: 0.52, fluteCount: 3, fluteAmp: 0.18
      });
      maneGroup.add(lock);
    }
    // Sweeping dramatic forelock tumbling between the ears across the brow
    for (let i = 0; i < 11; i++) {
      const spread = (i / 10 - 0.5) * 0.085;
      const len = 0.22 + (1 - Math.abs(spread) * 14) * 0.10 + mRng() * 0.04;
      maneGroup.add(createHairLock([
        [spread * 0.4, 2.035, 0.895],
        [spread * 0.9, 2.025, 0.985],
        [spread * 1.15 + 0.018, 2.02 - len * 0.52, 1.075],
        [spread * 1.0 + 0.032, 2.02 - len, 1.115]
      ], 0.017, 0.0025, hairMat, { tubularSegs: 14, radialSegs: 8, flatX: 0.6 }));
    }
    group.add(maneGroup);

    // Subtle fitted brown leather stable halter with brass rings
    const halterMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.52 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad4e, metalness: 0.85, roughness: 0.25 });
    const noseBand = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.745, 1.245),
      new THREE.Vector3(0.072, 1.710, 1.225),
      new THREE.Vector3(0.068, 1.655, 1.175),
      new THREE.Vector3(0, 1.628, 1.148),
      new THREE.Vector3(-0.068, 1.655, 1.175),
      new THREE.Vector3(-0.072, 1.710, 1.225)
    ], true);
    group.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(noseBand, 36, 0.009, 10, true)), halterMat));
    for (const s of [-1, 1]) {
      const cheekStrap = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.072, 1.710, 1.222),
        new THREE.Vector3(s * 0.104, 1.845, 1.065),
        new THREE.Vector3(s * 0.095, 1.985, 0.925),
        new THREE.Vector3(0, 2.015, 0.875)
      ]);
      group.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(cheekStrap, 26, 0.008, 10, false)), halterMat));
      const ring = new THREE.Mesh(HP.raw(() => new HP.Orig.TorusGeometry(0.017, 0.004, 10, 22)), brassMat);
      ring.position.set(s * 0.075, 1.708, 1.222);
      ring.rotation.y = Math.PI * 0.45 * s;
      group.add(ring);
    }

    // Lush full-flowing multi-strand equine tail arching off the croup
    const tailPivot = addMultiStrandTail(
      group,
      [0, 1.385, -0.78],
      [
        [0, 0.02, 0.0],
        [0, -0.06, -0.145],
        [0, -0.28, -0.235],
        [0, -0.58, -0.275],
        [0, -0.88, -0.265],
        [0, -1.08, -0.235]
      ],
      Math.round(30 * HP.preset().instScale),
      0.030, 0.004, hairMat,
      { spread: 0.068, lenJitter: 0.09, tubularSegs: 24, radialSegs: 10, seed: 412 }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.25, amp: 0.11, phase: 0.8 });

    // Sculpted equine hooves with coronary hair bands & iron shoes
    const hoofDark = makeHornMat(0x2a2625, 0.34);
    const hoofPale = makeHornMat(0x8e8373, 0.36); // lighter horn beneath white socks
    const bandDark = new THREE.MeshStandardMaterial({ color: 0x452214, roughness: 0.78 });
    const bandWhite = new THREE.MeshStandardMaterial({ color: 0xede7dd, roughness: 0.78 });
    addEquineHoof(group,  0.154,  0.526 + fShiftR, 0.056, hoofH, hoofDark, bandDark);
    addEquineHoof(group, -0.154,  0.526 + fShiftL, 0.056, hoofH, hoofPale, bandWhite);
    addEquineHoof(group,  0.158, -0.576 + hShiftR, 0.056, hoofH, hoofPale, bandWhite);
    addEquineHoof(group, -0.158, -0.576 + hShiftL, 0.056, hoofH, hoofPale, bandWhite);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 4. DONKEY (Equus africanus asinus) — Tall Cupped Ears + Dorsal Cross
  // =========================================================================
  function buildDonkey() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.04, fShiftL = -0.038;
    const hShiftR = -0.04, hShiftL = 0.038;
    const hoofH = 0.078;
    const footY = GROUND_Y + hoofH * 0.72;
    const eyeX = 0.092, eyeY = 1.465, eyeZ = 0.805, eyeR = 0.026;

    function donkeySDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      let d = sdEllipsoid(px, py, pz, 0, 1.005, 0.02, 0.258, 0.255, 0.505);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.945, -0.04, 0.268, 0.215, 0.36), 0.13);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.99, 0.35, 0.23, 0.24, 0.25), 0.13);
      // Straighter flatter donkey topline & subtly higher croup
      d = smin(d, sdCapsule(px, py, pz, 0, 1.225, 0.34, 0, 1.245, -0.39, 0.112), 0.13);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.075, -0.38, 0.248, 0.228, 0.275), 0.13);
      d = smin(d, sdRoundCone(ax, py, pz, 0.135, 1.175, 0.28, 0.155, 0.905, 0.42 + fz * 0.22, 0.092, 0.112), 0.09);
      d = smin(d, sdRoundCone(ax, py, pz, 0.145, 1.085, -0.38, 0.148, 0.795, -0.38 + hz * 0.28, 0.125, 0.105), 0.09);

      // Straighter stocky upright donkey neck
      const neck = sdChain(px, py, pz, [
        [0, 1.06, 0.44, 0.175],
        [0, 1.23, 0.55, 0.148],
        [0, 1.40, 0.66, 0.128],
        [0, 1.50, 0.74, 0.114]
      ], 0.08, 0.72);
      d = smin(d, neck, 0.10);

      // Charming slightly larger stout donkey skull & plush round cream muzzle
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.475, 0.755, 0.114, 0.122, 0.145, 0.64);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.068, 1.385, 0.742, 0.064, 0.084, 0.092), 0.048);
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 1.445, 0.80, 0, 1.245, 1.035, 0.092, 0.066, 0.86), 0.045);
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.225, 1.068, 0.074, 0.068, 0.074, 0.52), 0.036);
      head = smin(head, sdSphere(px, py, pz, 0, 1.175, 1.028, 0.050), 0.026);
      head = smin(head, sdCapsule(ax, py, pz, 0.052, 1.515, 0.775, 0.096, 1.495, 0.822, 0.022), 0.022);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.008, eyeY, eyeZ + 0.008, eyeR * 1.15), 0.017);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.044, 1.252, 1.098, 0.016, 0.018, 0.022), 0.008);
      head = smax(head, -sdCapsule(px, py, pz, -0.048, 1.195, 1.098, 0.048, 1.195, 1.098, 0.009), 0.007);
      d = smin(d, head, 0.052);

      // Sturdy neat sure-footed legs
      const fl = sdChain(ax, py, pz, [
        [0.140, 0.905, 0.39 + fz * 0.22, 0.088],
        [0.135, 0.705, 0.36 + fz * 0.55, 0.062],
        [0.132, 0.515, 0.388 + fz * 0.86, 0.045],
        [0.130, 0.310, 0.380 + fz, 0.034],
        [0.130, 0.268, 0.372 + fz, 0.040],
        [0.130, footY, 0.402 + fz, 0.036]
      ], 0.02, 0.88);
      d = smin(d, fl, 0.046);

      const hl = sdChain(ax, py, pz, [
        [0.144, 0.825, -0.37 + hz * 0.25, 0.098],
        [0.140, 0.675, -0.43 + hz * 0.55, 0.066],
        [0.135, 0.535, -0.525 + hz * 0.85, 0.046],
        [0.134, 0.315, -0.488 + hz, 0.035],
        [0.134, 0.270, -0.494 + hz, 0.041],
        [0.134, footY, -0.460 + hz, 0.037]
      ], 0.022, 0.86);
      d = smin(d, hl, 0.05);
      d = smin(d, sdSphere(ax, py, pz, 0.135, 0.545, -0.545 + hz * 0.85, 0.034), 0.018);

      // Shaggier rustic coat softness
      d += (fbm3(px * 13, py * 13, pz * 13, 3) - 0.5) * 0.0052;
      return d;
    }

    const colCoat = hexToRgb01(0x837b72);
    const colWarm = hexToRgb01(0x9a9186);
    const colCream = hexToRgb01(0xebe3d5);
    const colCross = hexToRgb01(0x3a3531);
    const colNose = hexToRgb01(0x2d2928);

    const bounds = { min: [-0.32, footY - 0.03, -0.71], max: [0.32, 1.62, 1.16] };
    const bodyGeo = HP.buildSDFMesh(donkeySDF, bounds, {
      resolution: 130,
      pad: 0.045,
      smoothPasses: 2,
      projectSteps: 2,
      uvScale: 1.7,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const fuzz = fbm3(x * 10, y * 10, z * 10, 3);
        mixRGB(out, colCoat, colWarm, smoothstep(clamp(ny * 0.6 + 0.4, 0, 1)) * 0.6 + (fuzz - 0.5) * 0.25);
        // Classic pale pangare belly & inner thighs
        const belly = smoothstep(clamp((-ny + 0.12) * 1.45, 0, 1)) * smoothstep(clamp((0.92 - y) * 3.8, 0, 1)) * smoothstep(clamp((0.46 - Math.abs(z)) * 3.5, 0, 1));
        mixRGB(out, out, colCream, belly * 0.85);
        // Iconic dark dorsal stripe & transverse shoulder cross
        const dorsalStripe = smoothstep(clamp((0.038 - ax) * 45, 0, 1)) * smoothstep(clamp((ny - 0.58) * 5, 0, 1)) * smoothstep(clamp((0.68 - z) * 5, 0, 1));
        const shoulderBar = smoothstep(clamp((0.036 - Math.abs(z - 0.29)) * 42, 0, 1)) * smoothstep(clamp((y - 0.90) * 6, 0, 1));
        mixRGB(out, out, colCross, clamp(dorsalStripe + shoulderBar * 0.9, 0, 0.9));
        // Subtle primitive dark horizontal zebra-like leg bars
        const legMask = smoothstep(clamp((0.62 - y) * 8, 0, 1)) * smoothstep(clamp((y - 0.30) * 10, 0, 1));
        const bar = smoothstep(clamp((Math.sin(y * 92) - 0.58) * 6, 0, 1)) * legMask * 0.35;
        mixRGB(out, out, colCross, bar);
        // Soft creamy white muzzle & mealy eye rings
        const muzT = smoothstep(clamp((z - 0.925 - (y - 1.24) * 0.55) * 16, 0, 1));
        mixRGB(out, out, colCream, muzT * 0.94);
        const noseTip = smoothstep(clamp((z - 1.072) * 28, 0, 1));
        mixRGB(out, out, colNose, noseTip * 0.72);
        const eyeDist = Math.hypot(ax - eyeX, y - eyeY, z - eyeZ);
        const eyeRing = smoothstep(clamp((0.068 - eyeDist) * 28, 0, 1)) * 0.78;
        mixRGB(out, out, colCream, eyeRing);
      }
    });

    const coatMat = makeSculptCoatMat("fur", { repX: 8, repY: 8, normalScale: 0.44, sheen: 0.50, sheenColor: 0xe2dad0 });
    group.add(new THREE.Mesh(bodyGeo, coatMat));

    // Gentle brown eyes with soft lashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x3b2618, { lidColor: 0x3d3632, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.08, s * 1.06, 0);
      group.add(eye);
    }

    // Signature tall sculpted cupped donkey ears with plush cream interior fluff
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x5c554e, roughness: 0.84 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.88 });
    const darkHairMat = new THREE.MeshStandardMaterial({ color: 0x35302c, roughness: 0.84 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.365, width: 0.125, depth: 0.052, pointiness: 0.70, curlBack: 0.04,
        segU: 18, segV: 26, outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: earInner
      });
      ear.position.set(s * 0.072, 1.545, 0.705);
      ear.rotation.set(0.16, s * 0.32, -s * 0.48);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.45 + s * 0.18, amp: 0.09, phase: s > 0 ? 0 : 1.3 });
    }

    // Iconic stiff upright brush-like donkey mane standing along the neck crest
    const dRng = mulberry32(505);
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      const y0 = lerp(1.56, 1.245, t);
      const z0 = lerp(0.685, 0.335, t);
      const h = lerp(0.085, 0.115, Math.sin(t * Math.PI)) * (0.84 + dRng() * 0.3);
      const tilt = (dRng() - 0.5) * 0.035;
      group.add(createHairLock([
        [0, y0 - 0.02, z0],
        [tilt * 0.6, y0 + h * 0.55, z0 - h * 0.25],
        [tilt, y0 + h, z0 - h * 0.48]
      ], 0.019, 0.004, darkHairMat, { tubularSegs: 10, radialSegs: 8, flatX: 0.65 }));
    }

    // Short tufted tassel tail
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x766e66, roughness: 0.84 });
    const tailPivot = addMultiStrandTail(
      group,
      [0, 1.155, -0.635],
      [[0, -0.34, -0.07], [0, -0.43, -0.08], [0, -0.53, -0.074]],
      16, 0.015, 0.0028, darkHairMat,
      {
        spread: 0.026, switchTail: true, dockLen: 0.35, dockR0: 0.028, dockR1: 0.014, dockMat,
        dockPts: [[0, 0.01, 0.02], [0, -0.09, -0.044], [0, -0.22, -0.066], [0, -0.35, -0.070]],
        seed: 511
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.55, amp: 0.15, phase: 0.3 });

    // Compact upright donkey hooves
    const hoofMat = makeHornMat(0x282524, 0.38);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x676059, roughness: 0.85 });
    addEquineHoof(group,  0.130,  0.402 + fShiftR, 0.043, hoofH, hoofMat, bandMat);
    addEquineHoof(group, -0.130,  0.402 + fShiftL, 0.043, hoofH, hoofMat, bandMat);
    addEquineHoof(group,  0.134, -0.460 + hShiftR, 0.043, hoofH, hoofMat, bandMat);
    addEquineHoof(group, -0.134, -0.460 + hShiftL, 0.043, hoofH, hoofMat, bandMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. SUFFOLK-CROSS WOOL SHEEP (Ovis aries) — Plush Coiled Instanced Fleece
  // =========================================================================
  function buildSheep() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.025, fShiftL = -0.025;
    const hShiftR = -0.025, hShiftL = 0.025;
    const hoofH = 0.056;
    const footY = GROUND_Y + hoofH * 0.72;
    const eyeX = 0.088, eyeY = 0.968, eyeZ = 0.650, eyeR = 0.022;

    function fleeceCoreSDF(px, py, pz) {
      let d = sdEllipsoid(px, py, pz, 0, 0.725, 0.01, 0.285, 0.255, 0.455);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.745, 0.30, 0.245, 0.235, 0.24), 0.12);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.745, -0.29, 0.265, 0.235, 0.24), 0.12);
      // Thick woolly neck ruff collar
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.875, 0.435, 0.175, 0.165, 0.185), 0.09);
      // Subtle sculpted billowy fleece lobes baked right into the base SDF
      const puffs = ridged3(px * 6.4 + 1.1, py * 6.4, pz * 6.4 - 0.7, 2);
      d -= (puffs - 0.42) * 0.046;
      return d;
    }

    function sheepSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      let d = fleeceCoreSDF(px, py, pz);
      // Stubby woolly tail cushion
      d = smin(d, sdEllipsoidRotX(px, py, pz, 0, 0.715, -0.505, 0.095, 0.115, 0.075, 0.38), 0.06);

      // Smooth dark espresso Roman-nosed sheep head emerging cleanly from collar wool
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.945, 0.615, 0.104, 0.108, 0.132, 0.34);
      // Arched convex ovine Roman nose bridge
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.935, 0.665, 0, 0.835, 0.818, 0.082, 0.056), 0.04);
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.915, 0.735, 0.058, 0.056, 0.085, 0.48), 0.032);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 0.818, 0.832, 0.058, 0.046, 0.050), 0.025);
      // Fluffy crown poll dome
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.038, 0.595, 0.096, 0.062, 0.092), 0.038);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.006, eyeY, eyeZ + 0.005, eyeR * 1.15), 0.015);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.029, 0.836, 0.875, 0.013, 0.010, 0.018), 0.007);
      head = smax(head, -sdCapsule(px, py, pz, -0.036, 0.790, 0.868, 0.036, 0.790, 0.868, 0.007), 0.006);
      d = smin(d, head, 0.042);

      // Slender dark woolen-top legs
      const fl = sdChain(ax, py, pz, [
        [0.145, 0.56, 0.285 + fz * 0.3, 0.054],
        [0.140, 0.39, 0.275 + fz * 0.7, 0.034],
        [0.138, 0.25, 0.272 + fz, 0.029],
        [0.138, footY, 0.290 + fz, 0.028]
      ], 0.018, 0.92);
      d = smin(d, fl, 0.042);

      const hl = sdChain(ax, py, pz, [
        [0.148, 0.56, -0.29 + hz * 0.3, 0.058],
        [0.142, 0.41, -0.355 + hz * 0.7, 0.036],
        [0.140, 0.255, -0.328 + hz, 0.030],
        [0.140, footY, -0.308 + hz, 0.028]
      ], 0.018, 0.90);
      d = smin(d, hl, 0.045);

      return d;
    }

    const woolBright = hexToRgb01(0xf6f0e2);
    const woolWarm   = hexToRgb01(0xdccfb9);
    const faceDark   = hexToRgb01(0x2a2422);
    const faceSoft   = hexToRgb01(0x3e3531);

    const bounds = { min: [-0.36, footY - 0.02, -0.62], max: [0.36, 1.15, 0.93] };
    const bodyGeo = HP.buildSDFMesh(sheepSDF, bounds, {
      resolution: 112,
      pad: 0.04,
      smoothPasses: 2,
      projectSteps: 2,
      uvScale: 2.2,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const n = fbm3(x * 11, y * 11, z * 11, 2);
        const topknot = smoothstep(clamp((y - 0.995 + (n - 0.5) * 0.03) * 26, 0, 1)) * smoothstep(clamp((0.68 - z) * 16, 0, 1));
        const isFace = smoothstep(clamp((z - 0.545 + (n - 0.5) * 0.045) * 20, 0, 1)) * (1 - topknot);
        const isLeg = smoothstep(clamp((0.495 - y + (n - 0.5) * 0.05) * 18, 0, 1));
        const darkT = clamp(isFace + isLeg, 0, 1);
        const wCol = [
          lerp(woolWarm[0], woolBright[0], clamp(ny * 0.5 + 0.55 + (n - 0.5) * 0.2, 0, 1)),
          lerp(woolWarm[1], woolBright[1], clamp(ny * 0.5 + 0.55 + (n - 0.5) * 0.2, 0, 1)),
          lerp(woolWarm[2], woolBright[2], clamp(ny * 0.5 + 0.55 + (n - 0.5) * 0.2, 0, 1))
        ];
        const fCol = [
          lerp(faceDark[0], faceSoft[0], clamp(ny * 0.5 + 0.5, 0, 1)),
          lerp(faceDark[1], faceSoft[1], clamp(ny * 0.5 + 0.5, 0, 1)),
          lerp(faceDark[2], faceSoft[2], clamp(ny * 0.5 + 0.5, 0, 1))
        ];
        mixRGB(out, wCol, fCol, darkT);
      }
    });

    const baseMat = makeSculptCoatMat("wool", { repX: 9, repY: 9, normalScale: 0.58, sheen: 0.72, sheenColor: 0xfbf7ee });
    group.add(new THREE.Mesh(bodyGeo, baseMat));

    // Dense plush sculpted coiled wool locks blanketed across torso, neck collar & topknot
    const woolMat = makeSculptCoatMat("wool", {
      color: 0xffffff, vertexColors: false, repX: 4, repY: 4, normalScale: 0.52,
      sheen: 0.78, sheenRoughness: 0.90, sheenColor: 0xfffaf0
    });
    const woolInst = scatterWoolOnSDF(
      fleeceCoreSDF,
      { min: [-0.36, 0.44, -0.54], max: [0.36, 1.09, 0.59] },
      430,
      [0.050, 0.078],
      woolMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const shade = clamp(0.84 + ny * 0.14 + (rnd - 0.5) * 0.09 + smoothstep(clamp((y - 0.52) * 3, 0, 1)) * 0.05, 0.72, 1.0);
        col.setRGB(shade * 0.96, shade * 0.935, shade * 0.875).convertSRGBToLinear();
      },
      (x, y, z) => z < 0.545 && y > 0.47,
      612
    );
    if (woolInst) group.add(woolInst);

    // Cute curly wool forehead bonnet cap on crown
    const capGeo = H.getWoolLockGeo();
    const capRng = mulberry32(619);
    const capGroup = new THREE.Group();
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xf4eee0, roughness: 0.92, sheen: 0.75, sheenColor: 0xfffaf0 });
    for (let i = 0; i < 24; i++) {
      const a = capRng() * Math.PI * 2;
      const rr = Math.sqrt(capRng()) * 0.088;
      const m = new THREE.Mesh(capGeo, capMat);
      m.position.set(Math.cos(a) * rr, 1.045 + (1 - rr / 0.09) * 0.038 + (capRng() - 0.5) * 0.012, 0.585 + Math.sin(a) * rr * 1.15);
      const s = 0.032 + capRng() * 0.022;
      m.scale.set(s * 1.1, s * 0.82, s * 1.1);
      m.rotation.set(capRng() * 6, capRng() * 6, capRng() * 6);
      capGroup.add(m);
    }
    group.add(capGroup);

    // Fluffy clustered tail bob
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.74, -0.49);
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const m = new THREE.Mesh(capGeo, capMat);
      m.position.set((capRng() - 0.5) * 0.065, -t * 0.14, -0.035 - Math.sin(t * Math.PI) * 0.032);
      const s = 0.044 + (1 - t) * 0.018;
      m.scale.set(s, s * 0.92, s);
      m.rotation.set(capRng() * 6, capRng() * 6, capRng() * 6);
      tailPivot.add(m);
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.1, amp: 0.14, phase: 0.5 });

    // Golden-amber glossy eyes with distinctive horizontal goat/sheep pupils
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0xb5883c, { lidColor: 0x201b19, pupilType: "horizontal", scleraColor: 0xe8decb });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.04, s * 1.06, 0);
      group.add(eye);
    }

    // Soft velvety dark drooping sculpted ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x262120, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0x624d4a, roughness: 0.78 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.165, width: 0.095, depth: 0.036, pointiness: 0.56, curlBack: 0.10,
        outerMat: earOuter, innerMat: earInner
      });
      ear.position.set(s * 0.098, 0.988, 0.605);
      ear.rotation.set(0.32, s * 0.48, -s * 1.28);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.8, amp: 0.075, phase: s > 0 ? 0.3 : 1.9 });
    }

    // Neat small cloven hooves
    const hoofMat = makeHornMat(0x1f1c1c, 0.36);
    const dewMat = makeHornMat(0x2d2828, 0.42);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.84 });
    addClovenHoof(group,  0.138,  0.290 + fShiftR, 0.036, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.138,  0.290 + fShiftL, 0.036, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group,  0.140, -0.308 + hShiftR, 0.036, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.140, -0.308 + hShiftL, 0.036, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 6. ALPINE DAPPLED GOAT (Capra hircus) — Scimitar Horns & Sculpted Goatee
  // =========================================================================
  function buildGoat() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.035, fShiftL = -0.032;
    const hShiftR = -0.035, hShiftL = 0.032;
    const hoofH = 0.064;
    const footY = GROUND_Y + hoofH * 0.72;
    const eyeX = 0.078, eyeY = 1.185, eyeZ = 0.575, eyeR = 0.022;

    function goatSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Lean agile laterally compressed caprine torso
      let d = sdEllipsoid(px, py, pz, 0, 0.795, 0.01, 0.205, 0.215, 0.435);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.805, 0.27, 0.175, 0.195, 0.205), 0.11);
      d = smin(d, sdCapsule(px, py, pz, 0, 0.995, 0.27, 0, 0.985, -0.33, 0.088), 0.11);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.855, -0.32, 0.192, 0.188, 0.22), 0.10);
      d = smin(d, sdRoundCone(ax, py, pz, 0.11, 0.935, 0.23, 0.122, 0.715, 0.31 + fz * 0.25, 0.072, 0.088), 0.075);
      d = smin(d, sdRoundCone(ax, py, pz, 0.118, 0.875, -0.32, 0.118, 0.655, -0.32 + hz * 0.28, 0.095, 0.082), 0.075);

      // Alert upright slender neck
      const neck = sdChain(px, py, pz, [
        [0, 0.865, 0.34, 0.132],
        [0, 1.025, 0.425, 0.106],
        [0, 1.165, 0.495, 0.092]
      ], 0.065, 0.72);
      d = smin(d, neck, 0.08);

      // Refined triangular dished caprine skull
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.185, 0.54, 0.094, 0.095, 0.118, 0.56);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.268, 0.505, 0.078, 0.048, 0.062), 0.036);
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 1.165, 0.58, 0, 1.025, 0.745, 0.074, 0.043, 0.82), 0.036);
      head = smin(head, sdSphere(px, py, pz, 0, 1.012, 0.762, 0.044), 0.022);
      head = smin(head, sdSphere(px, py, pz, 0, 0.978, 0.726, 0.036), 0.02);
      head = smin(head, sdCapsule(ax, py, pz, 0.045, 1.225, 0.545, 0.082, 1.210, 0.592, 0.019), 0.018);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.006, eyeY, eyeZ + 0.005, eyeR * 1.15), 0.014);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.024, 1.032, 0.798, 0.011, 0.009, 0.016), 0.006);
      d = smin(d, head, 0.042);

      // Nimble mountain-climbing slender legs
      const fl = sdChain(ax, py, pz, [
        [0.115, 0.705, 0.30 + fz * 0.25, 0.068],
        [0.112, 0.555, 0.28 + fz * 0.55, 0.048],
        [0.108, 0.425, 0.302 + fz * 0.85, 0.036],
        [0.107, 0.268, 0.296 + fz, 0.028],
        [0.107, 0.235, 0.290 + fz, 0.033],
        [0.107, footY, 0.312 + fz, 0.028]
      ], 0.017, 0.88);
      d = smin(d, fl, 0.038);

      const hl = sdChain(ax, py, pz, [
        [0.118, 0.655, -0.32 + hz * 0.25, 0.075],
        [0.114, 0.535, -0.365 + hz * 0.55, 0.052],
        [0.110, 0.435, -0.435 + hz * 0.85, 0.038],
        [0.110, 0.270, -0.405 + hz, 0.029],
        [0.110, 0.235, -0.410 + hz, 0.033],
        [0.110, footY, -0.386 + hz, 0.029]
      ], 0.018, 0.86);
      d = smin(d, hl, 0.04);
      d = smin(d, sdSphere(ax, py, pz, 0.110, 0.442, -0.450 + hz * 0.85, 0.028), 0.016);

      d += (fbm3(px * 14, py * 14, pz * 14, 2) - 0.5) * 0.0045;
      return d;
    }

    const colTan   = hexToRgb01(0xcab590);
    const colCream = hexToRgb01(0xefe6d4);
    const colBrown = hexToRgb01(0x523b2a);
    const colDark  = hexToRgb01(0x2d221b);

    const bounds = { min: [-0.26, footY - 0.02, -0.58], max: [0.26, 1.34, 0.84] };
    const bodyGeo = HP.buildSDFMesh(goatSDF, bounds, {
      resolution: 146,
      pad: 0.04,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 1.9,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 3.8, y * 3.8, z * 3.8, 3);
        mixRGB(out, colTan, colCream, smoothstep(clamp((n - 0.45) * 6, 0, 1)) * 0.58 + smoothstep(clamp((z - 0.12) * 3.2, 0, 1)) * 0.26);
        // Dark brown chamoisee hindquarters & spine stripe
        const dorsal = smoothstep(clamp((0.034 - ax) * 48, 0, 1)) * smoothstep(clamp((ny - 0.56) * 5, 0, 1));
        const hindDark = smoothstep(clamp((-z - 0.10 + (n - 0.5) * 0.22) * 5.2, 0, 1));
        mixRGB(out, out, colBrown, clamp(hindDark * 0.68 + dorsal * 0.85, 0, 0.9));
        // Dark sleek boots below knees
        const boot = smoothstep(clamp((0.46 - y + (n - 0.5) * 0.04) * 18, 0, 1));
        mixRGB(out, out, colDark, boot * 0.88);
        // Crisp Alpine dark facial bands down snout + pale cream cheek stripes
        const headMask = smoothstep(clamp((z - 0.48) * 12, 0, 1));
        const noseDark = headMask * smoothstep(clamp((0.028 - ax) * 55, 0, 1)) * smoothstep(clamp((z - 0.58) * 12, 0, 1));
        const paleBand = headMask * smoothstep(clamp((0.024 - Math.abs(ax - 0.046)) * 55, 0, 1)) * smoothstep(clamp((y - 1.01) * 12, 0, 1));
        mixRGB(out, out, colDark, noseDark * 0.86);
        mixRGB(out, out, colCream, paleBand * 0.92);
        mixRGB(out, out, colDark, smoothstep(clamp((z - 0.745) * 28, 0, 1)) * 0.78);
      }
    });

    const coatMat = makeSculptCoatMat("fur", { repX: 9, repY: 9, normalScale: 0.44, sheen: 0.45, sheenColor: 0xf0e4cf });
    group.add(new THREE.Mesh(bodyGeo, coatMat));

    // Dramatic sweeping ridged scimitar caprine horns arching high behind the crown
    const hornMat = makeHornMat(0x5a4c3e, 0.36);
    for (const s of [-1, 1]) {
      group.add(createHorn([
        [s * 0.042, 1.265, 0.515],
        [s * 0.078, 1.405, 0.455],
        [s * 0.118, 1.505, 0.345],
        [s * 0.148, 1.545, 0.215],
        [s * 0.162, 1.515, 0.105]
      ], 0.032, 0.005, hornMat, {
        flatX: 0.72, ridgeAmp: 0.16, ridgeFreq: 28, tubularSegs: 36, radialSegs: 18
      }));
    }

    // Iconic multi-strand flowing shaggy chin goatee beard + wispy dorsal fringe
    const beardMat = new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.86 });
    const gRng = mulberry32(707);
    const beardPivot = new THREE.Group();
    beardPivot.position.set(0, 0.968, 0.718);
    for (let i = 0; i < 16; i++) {
      const ox = (gRng() - 0.5) * 0.045;
      const oz = (gRng() - 0.5) * 0.036;
      const len = 0.15 + (1 - Math.abs(ox) * 18) * 0.07 + gRng() * 0.04;
      beardPivot.add(createHairLock([
        [ox, 0.012, oz],
        [ox * 0.85, -len * 0.45, oz - 0.015],
        [ox * 0.45, -len, oz - 0.042]
      ], 0.012, 0.002, beardMat, { tubularSegs: 12, radialSegs: 8 }));
    }
    group.add(beardPivot);
    idleParts.push({ mesh: beardPivot, axis: "z", base: 0, freq: 2.0, amp: 0.07, phase: 0.1 });

    // Dorsal crest fur locks along spine & scattered shaggy chest/flank tufts
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const z0 = lerp(0.40, -0.34, t);
      const y0 = lerp(1.06, 1.00, t);
      group.add(createHairLock([
        [(gRng() - 0.5) * 0.02, y0 - 0.01, z0],
        [(gRng() - 0.5) * 0.04, y0 + 0.042, z0 - 0.045],
        [(gRng() - 0.5) * 0.05, y0 + 0.022, z0 - 0.095]
      ], 0.015, 0.0025, beardMat, { tubularSegs: 9, radialSegs: 6 }));
    }
    const tuftMat = makeSculptCoatMat("fur", { color: 0xffffff, vertexColors: false, sheen: 0.48 });
    const tufts = scatterFurTuftsOnSDF(
      goatSDF,
      { min: [-0.24, 0.58, -0.48], max: [0.24, 0.96, 0.44] },
      80,
      [0.036, 0.058],
      tuftMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const dark = z < -0.1 ? 0.55 : 0.92;
        col.setRGB(dark * (0.82 + rnd * 0.1), dark * (0.74 + rnd * 0.08), dark * (0.60 + rnd * 0.07)).convertSRGBToLinear();
      },
      (x, y, z, nx, ny) => ny < 0.25 && y > 0.60,
      null,
      713
    );
    if (tufts) group.add(tufts);

    // Bright pale amber-gold eyes with crisp horizontal bar pupils
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0xd9ad3c, { lidColor: 0x261d17, pupilType: "horizontal", scleraColor: 0xf2ead9 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.06, s * 1.04, 0);
      group.add(eye);
    }

    // Perky outward-cocked concave triangular goat ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x5c4331, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xdcc5b0, roughness: 0.78 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.155, width: 0.074, depth: 0.032, pointiness: 0.78, curlBack: 0.06,
        outerMat: earOuter, innerMat: earInner
      });
      ear.position.set(s * 0.076, 1.225, 0.485);
      ear.rotation.set(0.28, s * 0.42, -s * 0.96);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.9, amp: 0.09, phase: s > 0 ? 0.2 : 1.8 });
    }

    // Jaunty upturned fanned caprine tail
    const tailPivot = addMultiStrandTail(
      group,
      [0, 0.965, -0.50],
      [[0, 0.02, -0.02], [0, 0.10, -0.075], [0, 0.175, -0.055]],
      12, 0.015, 0.003, beardMat,
      { spread: 0.022, tubularSegs: 10, radialSegs: 7, seed: 721 }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.6, amp: 0.18, phase: 0.4 });

    // Cloven caprine hooves
    const hoofMat = makeHornMat(0x24201e, 0.36);
    const dewMat = makeHornMat(0x36302d, 0.42);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x2c221b, roughness: 0.84 });
    addClovenHoof(group,  0.107,  0.312 + fShiftR, 0.035, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.107,  0.312 + fShiftL, 0.035, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group,  0.110, -0.386 + hShiftR, 0.035, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(group, -0.110, -0.386 + hShiftL, 0.035, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 7. HUACAYA ALPACA (Vicugna pacos) — Tall Woolly Neck + Forehead Bonnet
  // =========================================================================
  function buildAlpaca() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.028, fShiftL = -0.028;
    const hShiftR = -0.028, hShiftL = 0.028;
    const padY = GROUND_Y + 0.032;
    const eyeX = 0.074, eyeY = 1.775, eyeZ = 0.468, eyeR = 0.024;

    function alpacaFleeceSDF(px, py, pz) {
      let d = sdEllipsoid(px, py, pz, 0, 0.995, -0.04, 0.238, 0.242, 0.405);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.005, 0.22, 0.205, 0.215, 0.215), 0.11);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.025, -0.29, 0.222, 0.215, 0.215), 0.11);
      // Iconic long straight plush cylindrical woolly Andean neck
      const neck = sdChain(px, py, pz, [
        [0, 1.08, 0.27, 0.168],
        [0, 1.32, 0.315, 0.132],
        [0, 1.56, 0.348, 0.114],
        [0, 1.73, 0.372, 0.106]
      ], 0.075, 0.95);
      d = smin(d, neck, 0.10);
      const puffs = ridged3(px * 7.2 + 2.3, py * 7.2, pz * 7.2, 2);
      d -= (puffs - 0.42) * 0.036;
      return d;
    }

    function alpacaSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      let d = alpacaFleeceSDF(px, py, pz);
      // Soft drooping woolly tail
      d = smin(d, sdRoundCone(px, py, pz, 0, 1.03, -0.45, 0, 0.77, -0.525, 0.068, 0.048), 0.055);

      // Cute petite short-muzzled camelid head with fluffy cheeks & split upper lip
      let head = sdEllipsoid(px, py, pz, 0, 1.785, 0.415, 0.098, 0.098, 0.112);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.875, 0.405, 0.092, 0.062, 0.088), 0.04);
      head = smin(head, sdRoundCone(px, py, pz, 0, 1.745, 0.465, 0, 1.695, 0.585, 0.066, 0.044), 0.032);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.022, 1.688, 0.598, 0.029, 0.026, 0.028), 0.015);
      head = smin(head, sdSphere(px, py, pz, 0, 1.658, 0.576, 0.030), 0.018);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.005, eyeY, eyeZ + 0.005, eyeR * 1.12), 0.014);
      // Iconic camelid vertical cleft philtrum
      head = smax(head, -sdCapsule(px, py, pz, 0, 1.668, 0.625, 0, 1.712, 0.625, 0.006), 0.005);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.022, 1.712, 0.618, 0.009, 0.007, 0.014), 0.005);
      d = smin(d, head, 0.042);

      // Woolly upper legs tapering cleanly to slender lower shanks
      const fl = sdChain(ax, py, pz, [
        [0.125, 0.835, 0.225 + fz * 0.25, 0.072],
        [0.122, 0.625, 0.215 + fz * 0.55, 0.050],
        [0.118, 0.445, 0.222 + fz * 0.85, 0.036],
        [0.116, 0.245, 0.216 + fz, 0.029],
        [0.116, padY, 0.236 + fz, 0.029]
      ], 0.02, 0.94);
      d = smin(d, fl, 0.048);

      const hl = sdChain(ax, py, pz, [
        [0.128, 0.835, -0.28 + hz * 0.25, 0.078],
        [0.125, 0.645, -0.34 + hz * 0.55, 0.052],
        [0.120, 0.475, -0.395 + hz * 0.85, 0.038],
        [0.118, 0.248, -0.365 + hz, 0.030],
        [0.118, padY, -0.344 + hz, 0.030]
      ], 0.022, 0.92);
      d = smin(d, hl, 0.05);

      return d;
    }

    const colFawn   = hexToRgb01(0xebd9be);
    const colWarm   = hexToRgb01(0xd2b792);
    const colFace   = hexToRgb01(0xf3e8d8);
    const colMuzzle = hexToRgb01(0x8e7767);

    const bounds = { min: [-0.30, padY - 0.02, -0.60], max: [0.30, 1.97, 0.66] };
    const bodyGeo = HP.buildSDFMesh(alpacaSDF, bounds, {
      resolution: 118,
      pad: 0.04,
      smoothPasses: 2,
      projectSteps: 2,
      uvScale: 2.1,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const n = fbm3(x * 9, y * 9, z * 9, 2);
        mixRGB(out, colWarm, colFawn, smoothstep(clamp(ny * 0.48 + 0.54 + (n - 0.5) * 0.22, 0, 1)));
        const faceT = smoothstep(clamp((z - 0.44) * 16, 0, 1)) * smoothstep(clamp((y - 1.63) * 14, 0, 1)) * smoothstep(clamp((1.84 - y) * 18, 0, 1));
        mixRGB(out, out, colFace, faceT * 0.72);
        const muzT = smoothstep(clamp((z - 0.56) * 26, 0, 1)) * smoothstep(clamp((1.75 - y) * 18, 0, 1));
        mixRGB(out, out, colMuzzle, muzT * 0.76);
        const legShade = smoothstep(clamp((0.46 - y) * 6, 0, 1));
        mixRGB(out, out, colWarm, legShade * 0.42);
      }
    });

    const baseMat = makeSculptCoatMat("wool", { repX: 9, repY: 9, normalScale: 0.56, sheen: 0.76, sheenColor: 0xfff5e4 });
    group.add(new THREE.Mesh(bodyGeo, baseMat));

    // Ultra-plush Huacaya coiled fleece locks over torso & tall upright neck
    const woolMat = makeSculptCoatMat("wool", {
      color: 0xffffff, vertexColors: false, repX: 4, repY: 4, normalScale: 0.50,
      sheen: 0.80, sheenRoughness: 0.88, sheenColor: 0xfff7e8
    });
    const woolInst = scatterWoolOnSDF(
      alpacaFleeceSDF,
      { min: [-0.30, 0.72, -0.50], max: [0.30, 1.84, 0.47] },
      460,
      [0.040, 0.068],
      woolMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const s = clamp(0.84 + ny * 0.12 + (rnd - 0.5) * 0.10, 0.72, 1.0);
        col.setRGB(s * 0.94, s * 0.865, s * 0.755).convertSRGBToLinear();
      },
      (x, y, z) => y > 0.74 && !(y > 1.68 && z > 0.42),
      808
    );
    if (woolInst) group.add(woolInst);

    // Adorable puffy Huacaya topknot forehead bonnet
    const capGeo = H.getWoolLockGeo();
    const aRng = mulberry32(819);
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xefe0c8, roughness: 0.90, sheen: 0.78, sheenColor: 0xfff8ec });
    for (let i = 0; i < 24; i++) {
      const a = aRng() * Math.PI * 2;
      const rr = Math.sqrt(aRng()) * 0.082;
      const m = new THREE.Mesh(capGeo, capMat);
      m.position.set(Math.cos(a) * rr, 1.882 + (1 - rr / 0.085) * 0.042, 0.418 + Math.sin(a) * rr * 1.1);
      const s = 0.030 + aRng() * 0.020;
      m.scale.set(s * 1.1, s * 0.85, s * 1.1);
      m.rotation.set(aRng() * 6, aRng() * 6, aRng() * 6);
      group.add(m);
    }

    // Fluffy drooping tail motion group
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 1.02, -0.45);
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const m = new THREE.Mesh(capGeo, capMat);
      m.position.set((aRng() - 0.5) * 0.052, -t * 0.23, -0.028 - t * 0.055);
      const s = 0.040 + Math.sin(t * Math.PI) * 0.018;
      m.scale.set(s, s * 0.92, s);
      m.rotation.set(aRng() * 6, aRng() * 6, aRng() * 6);
      tailPivot.add(m);
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.65, amp: 0.14, phase: 0.7 });

    // Large soulful dark brown alpaca eyes with sweeping lashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x2a190e, { lidColor: 0x5c4a3e, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.0, s * 0.96, 0);
      group.add(eye);
    }

    // Tall straight spear-shaped upright alpaca ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0xdcc5a4, roughness: 0.86 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xb99a84, roughness: 0.82 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.185, width: 0.068, depth: 0.032, pointiness: 0.92, curlBack: -0.06,
        outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: capMat
      });
      ear.position.set(s * 0.062, 1.885, 0.365);
      ear.rotation.set(0.14, s * 0.24, -s * 0.18);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "x", base: ear.rotation.x, freq: 1.85 + s * 0.2, amp: 0.08, phase: s > 0 ? 0.4 : 1.7 });
    }

    // Authentic two-toed padded camelid feet with curved dark toenails
    const padMat = new THREE.MeshStandardMaterial({ color: 0x6f5e50, roughness: 0.86 });
    const nailMat = makeHornMat(0x2a2420, 0.38);
    const toeGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.020, 16, 12));
    const nailGeo = createHorn([[0, 0.022, 0.016], [0, 0.015, 0.036], [0, 0.003, 0.048]], 0.010, 0.003, nailMat, { tubularSegs: 10, radialSegs: 10 }).geometry;
    [
      [0.116, 0.236 + fShiftR], [-0.116, 0.236 + fShiftL],
      [0.118, -0.344 + hShiftR], [-0.118, -0.344 + hShiftL]
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Group();
      foot.position.set(fx, GROUND_Y, fz);
      for (const s of [-1, 1]) {
        const pad = new THREE.Mesh(toeGeo, padMat);
        pad.scale.set(0.82, 0.72, 1.48);
        pad.position.set(s * 0.014, 0.014, 0.012);
        foot.add(pad);
        const nail = new THREE.Mesh(nailGeo, nailMat);
        nail.position.set(s * 0.014, 0.0, 0.006);
        foot.add(nail);
      }
      group.add(foot);
    });

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // Register all 7 livestock & equine species (preserving exact IDs, names & framing)
  window.ANIMAL_SPECIES = window.ANIMAL_SPECIES || {};
  Object.assign(window.ANIMAL_SPECIES, {
    cow: {
      name: "Holstein Dairy Cow",
      latin: "Bos taurus",
      color: "#1f1f1f",
      sub: "Livestock · Holstein Friesian",
      camera: { theta: 0.72, phi: 1.34, radius: 3.7, target: [0.0, 0.96, 0.08] },
      build: buildCow
    },
    buffalo: {
      name: "Water Buffalo",
      latin: "Bubalus bubalis",
      color: "#2d3036",
      sub: "Livestock · Swept-Horned Bovidae",
      camera: { theta: 0.76, phi: 1.32, radius: 3.9, target: [0.0, 0.92, 0.04] },
      build: buildBuffalo
    },
    horse: {
      name: "Chestnut Horse",
      latin: "Equus caballus",
      color: "#8b4726",
      sub: "Equine · Chestnut Warmblood",
      camera: { theta: 0.74, phi: 1.35, radius: 4.3, target: [0.0, 1.20, 0.12] },
      build: buildHorse
    },
    donkey: {
      name: "Donkey",
      latin: "Equus africanus asinus",
      color: "#7c756d",
      sub: "Equine · Domestic Ass",
      camera: { theta: 0.72, phi: 1.34, radius: 3.5, target: [0.0, 1.02, 0.08] },
      build: buildDonkey
    },
    sheep: {
      name: "Sheep",
      latin: "Ovis aries",
      color: "#ede7d8",
      sub: "Livestock · Wool Fleece",
      camera: { theta: 0.70, phi: 1.33, radius: 2.55, target: [0.0, 0.65, 0.06] },
      build: buildSheep
    },
    goat: {
      name: "Goat",
      latin: "Capra hircus",
      color: "#bfa882",
      sub: "Livestock · Dappled Caprine",
      camera: { theta: 0.70, phi: 1.32, radius: 2.85, target: [0.0, 0.85, 0.04] },
      build: buildGoat
    },
    alpaca: {
      name: "Alpaca",
      latin: "Vicugna pacos",
      color: "#e8dcc4",
      sub: "Livestock · Andean Camelid",
      camera: { theta: 0.72, phi: 1.35, radius: 3.55, target: [0.0, 1.08, 0.04] },
      build: buildAlpaca
    }
  });
})();

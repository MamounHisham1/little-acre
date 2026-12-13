(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const {
    mulberry32, hexToRgb01, createTaperedLimb: _createTaperedLimbRaw, makeEye, createSculptedEar,
    createHairLock, getWoolLockGeo, scatterFurTuftsOnSDF, makeSculptCoatMat,
    makeHornMat, makeWetNoseMat, sdChain, GROUND_Y
  } = H;
  const {
    smin, smax, sdSphere, sdEllipsoid, sdEllipsoidRotX, sdCapsule,
    sdRoundCone, fbm3, noise3, smoothstep, clamp, lerp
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

  function mixRGB(out, c0, c1, t) {
    const k = clamp(t, 0, 1);
    out[0] = c0[0] + (c1[0] - c0[0]) * k;
    out[1] = c0[1] + (c1[1] - c0[1]) * k;
    out[2] = c0[2] + (c1[2] - c0[2]) * k;
  }

  // Articulated 4-toe padded mammal paw with subtle curved claws resting flush at GROUND_Y
  function addPaw(parent, x, z, radius, pawMat, clawMat, opts = {}) {
    const grp = new THREE.Group();
    grp.position.set(x, GROUND_Y, z);
    const stretchZ = opts.stretchZ ?? 1.25;
    const h = radius * 0.56;
    const base = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(radius, 18, 14)), pawMat);
    base.scale.set(0.95, h / radius, stretchZ);
    base.position.set(0, h * 0.92, radius * 0.16 * stretchZ);
    grp.add(base);

    const toeGeo = HP.raw(() => new HP.Orig.SphereGeometry(radius * 0.34, 14, 10));
    const clawGeo = createTaperedLimb([
      new THREE.Vector3(0, radius * 0.24, 0),
      new THREE.Vector3(0, radius * 0.20, radius * 0.28),
      new THREE.Vector3(0, radius * 0.04, radius * 0.44)
    ], radius * 0.11, 0.0009, 8, 8);

    const offsets = [-0.66, -0.23, 0.23, 0.66];
    offsets.forEach((u, i) => {
      const fwd = (i === 1 || i === 2) ? 1.0 : 0.80;
      const tx = u * radius * 0.92;
      const tz = radius * (0.62 + 0.46 * fwd) * stretchZ;
      const toe = new THREE.Mesh(toeGeo, pawMat);
      toe.scale.set(0.84, 0.86, 1.32);
      toe.position.set(tx, radius * 0.29, tz);
      grp.add(toe);
      if (clawMat && !opts.noClaws) {
        const claw = new THREE.Mesh(clawGeo, clawMat);
        claw.position.set(tx, 0, tz + radius * 0.26);
        claw.rotation.y = u * 0.25;
        grp.add(claw);
      }
    });
    parent.add(grp);
  }

  function addWhiskers(parent, origin, count, len, droop, sweepBack, mat) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const t = i / Math.max(1, count - 1) - 0.5;
        const y0 = origin[1] + t * 0.016;
        const z0 = origin[2] - Math.abs(t) * 0.008;
        const l = len * (1 - Math.abs(t) * 0.22);
        parent.add(createHairLock([
          [s * origin[0], y0, z0],
          [s * (origin[0] + l * 0.52), y0 + 0.004 - t * 0.008, z0 - sweepBack * 0.35],
          [s * (origin[0] + l), y0 - droop + t * 0.016, z0 - sweepBack]
        ], 0.0012, 0.00025, mat, { tubularSegs: 10, radialSegs: 5 }));
      }
    }
  }

  // =========================================================================
  // 13. COTTONTAIL FARM RABBIT (Oryctolagus cuniculus) — Poised Seated Sculpt
  // =========================================================================
  function buildRabbit() {
    const group = new THREE.Group();
    const idleParts = [];
    const pawY = GROUND_Y + 0.022;
    const eyeX = 0.062, eyeY = 0.415, eyeZ = 0.165, eyeR = 0.0185;

    function rabbitSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Plump rounded crouched teardrop lagomorph torso rising high over hindquarters
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.285, -0.028, 0.128, 0.124, 0.172, -0.28);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.305, 0.072, 0.104, 0.102, 0.105), 0.068);
      // Iconic plush folded rounded muscular hind haunches tucked beside ribs
      d = smin(d, sdEllipsoidRotX(ax, py, pz, 0.098, 0.252, -0.075, 0.076, 0.096, 0.118, 0.22), 0.048);
      // Soft pillowy chin dewlap collar
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.335, 0.132, 0.078, 0.048, 0.062), 0.042);

      // Adorable domed round head with chubby whiskered cheek puffs
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.408, 0.135, 0.082, 0.078, 0.092, 0.18);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.048, 0.382, 0.168, 0.052, 0.044, 0.056), 0.032);
      // Soft tapered whiskered muzzle pads flanking the Y-cleft
      head = smin(head, sdSphere(ax, py, pz, 0.019, 0.376, 0.218, 0.024), 0.014);
      head = smin(head, sdSphere(px, py, pz, 0, 0.354, 0.205, 0.022), 0.014);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.004, eyeY, eyeZ + 0.003, eyeR * 1.12), 0.011);
      head = smax(head, -sdCapsule(px, py, pz, 0, 0.360, 0.240, 0, 0.384, 0.240, 0.0045), 0.004);
      d = smin(d, head, 0.042);

      // Tucked dainty vertical forelegs
      const fl = sdChain(ax, py, pz, [
        [0.055, 0.295, 0.112, 0.036],
        [0.050, 0.225, 0.125, 0.028],
        [0.048, pawY, 0.134, 0.024]
      ], 0.016, 0.94);
      d = smin(d, fl, 0.03);

      // Flat elongated hind feet resting grounded underneath haunches
      const hf = sdCapsule(ax, py, pz, 0.092, GROUND_Y + 0.024, -0.145, 0.096, GROUND_Y + 0.020, 0.018, 0.030);
      d = smin(d, hf, 0.025);

      // Soft clipping just above ground mat so tummy sits snugly
      d = smax(d, GROUND_Y + 0.002 - py, 0.012);
      d += (fbm3(px * 22, py * 22, pz * 22, 2) - 0.5) * 0.0028;
      return d;
    }

    const colWarm  = hexToRgb01(0xcca074);
    const colCinna = hexToRgb01(0xa6774c);
    const colCream = hexToRgb01(0xf5eee2);
    const colBack  = hexToRgb01(0x8e623d);

    const bodyGeo = HP.buildSDFMesh(rabbitSDF, { min: [-0.20, GROUND_Y - 0.01, -0.24], max: [0.20, 0.51, 0.27] }, {
      resolution: 158, pad: 0.022, smoothPasses: 3, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const agouti = fbm3(x * 24, y * 24, z * 24, 3);
        mixRGB(out, colCinna, colWarm, smoothstep(clamp(ny * 0.5 + 0.5 + (agouti - 0.5) * 0.35, 0, 1)));
        mixRGB(out, out, colBack, smoothstep(clamp((ny - 0.62) * 3.2, 0, 1)) * smoothstep(clamp((0.08 - z) * 6, 0, 1)) * 0.52);
        // Creamy soft bib, chest dewlap, underside, eye halo & whisker muzzle
        const bib = smoothstep(clamp((z - 0.09) * 14, 0, 1)) * smoothstep(clamp((0.365 - y) * 18, 0, 1));
        const belly = smoothstep(clamp((-ny + 0.1) * 2.2, 0, 1)) * smoothstep(clamp((0.23 - y) * 14, 0, 1));
        const eyeRing = smoothstep(clamp((0.036 - Math.hypot(ax - eyeX, y - eyeY, z - eyeZ)) * 42, 0, 1)) * 0.72;
        const forePaw = smoothstep(clamp((0.215 - y) * 26, 0, 1)) * smoothstep(clamp((z - 0.08) * 14, 0, 1));
        mixRGB(out, out, colCream, clamp(bib * 0.85 + belly * 0.9 + eyeRing + forePaw * 0.85, 0, 0.94));
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("wool", { repX: 10, repY: 10, normalScale: 0.36, sheen: 0.72, sheenColor: 0xfff3e2 })));

    // Ultra-plush delicate fur tufts hugging cheeks, chest dewlap & plump haunches
    const tuftMat = makeSculptCoatMat("fur", { color: 0xffffff, vertexColors: false, sheen: 0.75, sheenColor: 0xfff5e8 });
    const tufts = scatterFurTuftsOnSDF(
      rabbitSDF,
      { min: [-0.18, 0.19, -0.22], max: [0.18, 0.45, 0.22] },
      0,
      [0.014, 0.022],
      tuftMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const cream = (z > 0.10 && y < 0.36) ? 1 : 0;
        const r = lerp(0.80, 0.96, cream) + (rnd - 0.5) * 0.06;
        const g = lerp(0.63, 0.92, cream) + (rnd - 0.5) * 0.05;
        const b = lerp(0.45, 0.86, cream) + (rnd - 0.5) * 0.05;
        col.setRGB(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)).convertSRGBToLinear();
      },
      (x, y, z) => !(y > 0.37 && z > 0.175),
      null,
      1301
    );
    if (tufts) group.add(tufts);

    // Oversized ultra-fluffy snow-white cottontail burst
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.258, -0.192);
    const puffGeo = getWoolLockGeo();
    const tailMat = makeSculptCoatMat("wool", { color: 0xfbf8f2, vertexColors: false, sheen: 0.85, sheenColor: 0xffffff });
    const rRng = mulberry32(1309);
    for (let i = 0; i < 18; i++) {
      const a = rRng() * Math.PI * 2;
      const phi = Math.acos(2 * rRng() - 1);
      const rad = 0.018 + rRng() * 0.022;
      const m = new THREE.Mesh(puffGeo, tailMat);
      m.position.set(Math.sin(phi) * Math.cos(a) * rad, Math.cos(phi) * rad + 0.012, -Math.abs(Math.sin(phi) * Math.sin(a)) * rad - 0.015);
      const s = 0.022 + rRng() * 0.016;
      m.scale.set(s, s, s);
      m.rotation.set(rRng() * 6, rRng() * 6, rRng() * 6);
      tailPivot.add(m);
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 3.1, amp: 0.12, phase: 0.2 });

    // Rosy wet button triangle nose + twitch pivot
    const noseMat = makeWetNoseMat(0xe5979b);
    noseMat.roughness = 0.36;
    const nose = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.014, 16, 14)), noseMat);
    nose.scale.set(1.18, 0.80, 0.72);
    nose.position.set(0, 0.391, 0.236);
    group.add(nose);
    idleParts.push({ mesh: nose, axis: "x", base: 0, freq: 5.5, amp: 0.12, phase: 0 });

    // Big glossy warm chocolate rabbit eyes with lush upper rims
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x3b2214, { lidColor: 0x6e4e35, scleraColor: 0xf4eee4, lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.04, s * 1.06, 0);
      group.add(eye);
    }

    // Tall velvety sculpted double-walled concave rabbit ears opening forward-outward
    const earOuter = new THREE.MeshStandardMaterial({ color: 0xb6885b, roughness: 0.86 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xeeb5b2, roughness: 0.78 });
    const rimFluff = new THREE.MeshStandardMaterial({ color: 0xf4ebe0, roughness: 0.90 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.215, width: 0.072, depth: 0.030, pointiness: 0.54, curlBack: 0.12,
        segU: 18, segV: 26, outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: rimFluff
      });
      ear.position.set(s * 0.036, 0.468, 0.112);
      ear.rotation.set(-0.22, s * 0.28, -s * 0.24);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "x", base: ear.rotation.x, freq: 1.9 + s * 0.25, amp: 0.095, phase: s > 0 ? 0.1 : 1.4 });
    }

    // Dainty articulated forepaws & splayed 4-toe hind hopper paws
    const creamPawMat = new THREE.MeshStandardMaterial({ color: 0xf2e9dc, roughness: 0.88 });
    const tanPawMat = new THREE.MeshStandardMaterial({ color: 0xd9b995, roughness: 0.88 });
    const clawMat = makeHornMat(0xb8a088, 0.45);
    addPaw(group,  0.048, 0.136, 0.025, creamPawMat, clawMat, { stretchZ: 1.18 });
    addPaw(group, -0.048, 0.136, 0.025, creamPawMat, clawMat, { stretchZ: 1.18 });
    addPaw(group,  0.096, 0.016, 0.031, tanPawMat, clawMat, { stretchZ: 1.48 });
    addPaw(group, -0.096, 0.016, 0.031, tanPawMat, clawMat, { stretchZ: 1.48 });

    const whiskMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f2, roughness: 0.42 });
    addWhiskers(group, [0.028, 0.378, 0.222], 5, 0.092, 0.016, 0.028, whiskMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 14. BORDER COLLIE FARM DOG (Canis lupus familiaris) — Alert Working Sculpt
  // =========================================================================
  function buildDog() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.035, fShiftL = -0.032;
    const hShiftR = -0.035, hShiftL = 0.032;
    const pawY = GROUND_Y + 0.028;
    const eyeX = 0.046, eyeY = 0.778, eyeZ = 0.486, eyeR = 0.0155;

    function dogSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Athletic deep-chested herding barrel tapering to a lithe tucked waist
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.545, 0.12, 0.146, 0.148, 0.245, -0.14);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.562, -0.11, 0.116, 0.114, 0.195), 0.10);
      // Slight sculpted athletic abdominal tuck
      d = smax(d, -sdSphere(px, py, pz, 0, 0.305, -0.135, 0.175), 0.10);
      // Broad muscular pelvis & sloped shoulders
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.565, -0.255, 0.128, 0.118, 0.155), 0.085);
      d = smin(d, sdRoundCone(ax, py, pz, 0.088, 0.635, 0.16, 0.092, 0.465, 0.215 + fz * 0.25, 0.064, 0.068), 0.058);
      d = smin(d, sdRoundCone(ax, py, pz, 0.092, 0.565, -0.245, 0.090, 0.425, -0.245 + hz * 0.28, 0.078, 0.062), 0.058);

      // Plush thick-ruffed alert arching neck
      const neck = sdChain(px, py, pz, [
        [0, 0.575, 0.245, 0.122],
        [0, 0.672, 0.325, 0.102],
        [0, 0.755, 0.392, 0.088]
      ], 0.052, 0.88);
      d = smin(d, neck, 0.072);

      // Chiseled intelligent Border Collie skull with crisp frontal stop & tapered muzzle
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.778, 0.432, 0.086, 0.078, 0.096, 0.16);
      // Slight muscular cheek puffs
      head = smin(head, sdEllipsoid(ax, py, pz, 0.056, 0.742, 0.442, 0.044, 0.046, 0.056), 0.032);
      // Tapered straight canine bridge + gentle upper flews (lips)
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.748, 0.495, 0, 0.728, 0.608, 0.050, 0.032), 0.025);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.019, 0.715, 0.585, 0.024, 0.022, 0.034), 0.014);
      // Slightly open friendly lower jaw
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.706, 0.488, 0, 0.684, 0.588, 0.038, 0.022), 0.018);
      // Subtle expressive brow domes
      head = smin(head, sdSphere(ax, py, pz, 0.038, 0.812, 0.478, 0.024), 0.018);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.004, eyeY, eyeZ + 0.004, eyeR * 1.15), 0.011);
      d = smin(d, head, 0.036);

      // Front athletic canine legs with wrist pastern angle
      const fl = sdChain(ax, py, pz, [
        [0.086, 0.465, 0.21 + fz * 0.25, 0.054],
        [0.084, 0.345, 0.192 + fz * 0.58, 0.038],
        [0.082, 0.242, 0.205 + fz * 0.88, 0.029],
        [0.082, pawY,  0.228 + fz, 0.025]
      ], 0.016, 0.90);
      d = smin(d, fl, 0.035);

      // Deeply angulated swift Border Collie hind legs with sharp hock
      const hl = sdChain(ax, py, pz, [
        [0.090, 0.425, -0.245 + hz * 0.25, 0.062],
        [0.088, 0.340, -0.315 + hz * 0.58, 0.040],
        [0.086, 0.278, -0.368 + hz * 0.88, 0.030],
        [0.086, pawY,  -0.332 + hz, 0.026]
      ], 0.017, 0.88);
      d = smin(d, hl, 0.038);

      d += (fbm3(px * 16, py * 16, pz * 16, 2) - 0.5) * 0.0042;
      return d;
    }

    const colBlack = hexToRgb01(0x1f2127);
    const colChar  = hexToRgb01(0x343742);
    const colWhite = hexToRgb01(0xf5f3ee);

    const bounds = { min: [-0.20, pawY - 0.02, -0.46], max: [0.20, 0.89, 0.66] };
    const bodyGeo = HP.buildSDFMesh(dogSDF, bounds, {
      resolution: 146, pad: 0.03, smoothPasses: 2, projectSteps: 1, uvScale: 2.5, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const f = fbm3(x * 14, y * 14, z * 14, 2);
        mixRGB(out, colBlack, colChar, smoothstep(clamp(ny * 0.5 + 0.5 + (f - 0.5) * 0.2, 0, 1)));
        // Classic Border Collie snow-white Irish collar ruff & chest tuxedo
        const ruffRing = smoothstep(clamp((0.085 - Math.abs((z - 0.315) + (y - 0.64) * 0.48) + (f - 0.5) * 0.03) * 26, 0, 1))
          * smoothstep(clamp((0.77 - y) * 18, 0, 1));
        const chestBib = smoothstep(clamp((z - 0.205 + (f - 0.5) * 0.035) * 18, 0, 1)) * smoothstep(clamp((0.68 - y) * 12, 0, 1)) * smoothstep(clamp((0.125 - ax) * 20, 0, 1));
        const bellyW = smoothstep(clamp((-ny + 0.08) * 3.0, 0, 1)) * smoothstep(clamp((0.46 - y) * 16, 0, 1));
        // Clean white face blaze flaring over the upper muzzle
        const blazeW = 0.021 + smoothstep(clamp((z - 0.515) * 18, 0, 1)) * 0.036;
        const blaze = smoothstep(clamp((z - 0.445) * 22, 0, 1)) * smoothstep(clamp((blazeW - ax) * 70, 0, 1)) * smoothstep(clamp((ny + nz * 0.9) * 2.0, 0, 1));
        // White lower socks & paws
        const fSock = smoothstep(clamp((z) * 8, 0, 1)) * smoothstep(clamp((0.335 - y + (f - 0.5) * 0.025) * 26, 0, 1));
        const hSock = smoothstep(clamp((-z) * 8, 0, 1)) * smoothstep(clamp((0.285 - y + (f - 0.5) * 0.025) * 26, 0, 1));
        const wMask = clamp(ruffRing * 0.95 + chestBib + bellyW + blaze + fSock + hSock, 0, 1);
        mixRGB(out, out, colWhite, wMask);
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("fur", { repX: 9, repY: 9, normalScale: 0.40, sheen: 0.56, sheenColor: 0xe6e8f0 })));

    // Lush feathered snow-white chest mane ruff + silky black back-of-leg feathering
    const tuftMat = makeSculptCoatMat("fur", { color: 0xffffff, vertexColors: false, sheen: 0.65, sheenColor: 0xffffff });
    // Silky flowing overlapping white Border Collie chest apron locks draping gracefully beneath collar
    const ruffMat = makeSculptCoatMat("fur", { color: 0xf4f2ec, vertexColors: false, sheen: 0.72, sheenColor: 0xffffff });
    const drRng = mulberry32(1407);
    for (let i = 0; i < 26; i++) {
      const u = (i / 25 - 0.5) * 2;
      const ang = u * 1.18;
      const rad = 0.098 + (1 - Math.abs(u)) * 0.018;
      const y0 = 0.635 + Math.abs(u) * 0.048 + (drRng() - 0.5) * 0.015;
      const z0 = 0.335 + Math.cos(ang) * rad * 0.62;
      const x0 = Math.sin(ang) * rad;
      const len = (0.165 - Math.abs(u) * 0.045) * (0.9 + drRng() * 0.2);
      group.add(createHairLock([
        [x0 * 0.88, y0 + 0.015, z0 - 0.012],
        [x0 * 1.08, y0 - len * 0.38, z0 + 0.022 * Math.cos(ang)],
        [x0 * 0.96, y0 - len * 0.78, z0 - 0.010],
        [x0 * 0.76, y0 - len, z0 - 0.052]
      ], 0.024, 0.004, ruffMat, { tubularSegs: 14, radialSegs: 9, flatX: 1.35, flatZ: 0.48, fluteCount: 3, fluteAmp: 0.14 }));
    }

    // Sculpted glossy pebbled black canine nose with recessed nostril slits & cheerful peeking pink tongue
    const noseMat = makeWetNoseMat(0x16161a);
    const nose = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.022, 20, 16)), noseMat);
    nose.scale.set(1.18, 0.84, 0.88);
    nose.position.set(0, 0.734, 0.625);
    group.add(nose);
    const tongueMat = makeWetNoseMat(0xe57582);
    tongueMat.roughness = 0.26;
    const tongueGeo = createTaperedLimb([
      new THREE.Vector3(0, 0.704, 0.562),
      new THREE.Vector3(0, 0.692, 0.592),
      new THREE.Vector3(0, 0.672, 0.608)
    ], 0.015, 0.011, 12, 12, { flatX: 1.45, flatZ: 0.42 });
    const tongue = new THREE.Mesh(tongueGeo, tongueMat);
    group.add(tongue);
    idleParts.push({ mesh: tongue, axis: "x", base: 0, freq: 5.2, amp: 0.045, phase: 0 });

    // Bright alert warm amber-hazel eyes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x9d6428, { lidColor: 0x16171b });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.02, s * 0.56, 0);
      group.add(eye);
    }

    // Semi-pricked expressive folded-tip concave Border Collie ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xc9a09d, roughness: 0.78 });
    const earFluff = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.88 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.132, width: 0.088, depth: 0.036, pointiness: 0.68, curlBack: -0.58,
        segU: 16, segV: 22, outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: earFluff
      });
      ear.position.set(s * 0.064, 0.832, 0.408);
      ear.rotation.set(0.28, s * 0.28, -s * 0.48);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 2.1 + s * 0.2, amp: 0.075, phase: s > 0 ? 0.2 : 1.5 });
    }

    // Beveled stitched red leather farm collar + metallic buckle, D-ring & shiny gold round ID tag
    const collarMat = new THREE.MeshPhysicalMaterial({ color: 0xb62622, roughness: 0.46, clearcoat: 0.18 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9dde4, metalness: 0.88, roughness: 0.22 });
    const goldMat   = new THREE.MeshStandardMaterial({ color: 0xe4b848, metalness: 0.88, roughness: 0.22 });
    const collarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.778, 0.340),
      new THREE.Vector3(0.096, 0.735, 0.352),
      new THREE.Vector3(0.096, 0.652, 0.378),
      new THREE.Vector3(0, 0.612, 0.398),
      new THREE.Vector3(-0.096, 0.652, 0.378),
      new THREE.Vector3(-0.096, 0.735, 0.352)
    ], true);
    group.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(collarCurve, 44, 0.015, 14, true)), collarMat));
    const dRing = new THREE.Mesh(HP.raw(() => new HP.Orig.TorusGeometry(0.013, 0.003, 10, 20)), chromeMat);
    dRing.position.set(0, 0.598, 0.408);
    group.add(dRing);
    const idTag = new THREE.Mesh(HP.raw(() => new HP.Orig.CylinderGeometry(0.018, 0.018, 0.004, 24)), goldMat);
    idTag.rotation.x = Math.PI * 0.42;
    idTag.position.set(0, 0.576, 0.415);
    group.add(idTag);
    idleParts.push({ mesh: idTag, axis: "z", base: 0, freq: 2.4, amp: 0.12, phase: 0.3 });

    // Richly plumed sweeping curved brush tail ending in signature bright white tip
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.585, -0.378);
    const blackHair = new THREE.MeshPhysicalMaterial({ color: 0x1e2026, roughness: 0.72, sheen: 0.55, sheenColor: 0x626878 });
    const whiteHair = new THREE.MeshPhysicalMaterial({ color: 0xf4f2ec, roughness: 0.78, sheen: 0.62, sheenColor: 0xffffff });
    const tRng = mulberry32(1414);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const spread = 0.022;
      const isWhiteTip = i % 3 === 0;
      const ox = Math.cos(a) * spread * 0.55;
      const oy = Math.sin(a) * spread * 0.45;
      tailPivot.add(createHairLock([
        [ox * 0.5, oy * 0.5, 0.01],
        [ox * 1.1, oy * 0.9 - 0.08, -0.14],
        [ox * 1.4, oy * 1.2 - 0.13, -0.28],
        [ox * 0.7, oy * 0.7 - 0.04 + (tRng() - 0.5) * 0.02, -0.41]
      ], 0.022, 0.004, blackHair, { tubularSegs: 18, radialSegs: 8, flatX: 0.7 }));
      if (i % 2 === 0) {
        tailPivot.add(createHairLock([
          [ox * 1.05, oy * 0.9 - 0.115, -0.25],
          [ox * 0.85, oy * 0.7 - 0.045, -0.38],
          [ox * 0.45, oy * 0.4 + 0.032, -0.47],
          [ox * 0.18, oy * 0.18 + 0.075, -0.52]
        ], 0.026, 0.003, whiteHair, { tubularSegs: 14, radialSegs: 8, flatX: 0.85 }));
      }
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 3.6, amp: 0.28, phase: 0 });

    // Articulated white canine paws with dark claws
    const whitePaw = new THREE.MeshStandardMaterial({ color: 0xf3f0e9, roughness: 0.82 });
    const clawMat = makeHornMat(0x282628, 0.36);
    addPaw(group,  0.082,  0.228 + fShiftR, 0.032, whitePaw, clawMat);
    addPaw(group, -0.082,  0.228 + fShiftL, 0.032, whitePaw, clawMat);
    addPaw(group,  0.086, -0.332 + hShiftR, 0.031, whitePaw, clawMat);
    addPaw(group, -0.086, -0.332 + hShiftL, 0.031, whitePaw, clawMat);

    addWhiskers(group, [0.028, 0.718, 0.592], 4, 0.072, 0.014, 0.025, whitePaw);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 15. GINGER TABBY BARN CAT (Felis catus) — Mackerel Stripes & S-Tail
  // =========================================================================
  function buildCat() {
    const group = new THREE.Group();
    const idleParts = [];

    const fShiftR = 0.026, fShiftL = -0.024;
    const hShiftR = -0.026, hShiftL = 0.024;
    const pawY = GROUND_Y + 0.018;
    const eyeX = 0.030, eyeY = 0.494, eyeZ = 0.264, eyeR = 0.0135;

    function catSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Lithe supple arched feline spine & tapered waist
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.372, 0.05, 0.078, 0.078, 0.148, -0.08);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.386, -0.10, 0.072, 0.074, 0.135), 0.068);
      d = smax(d, -sdSphere(px, py, pz, 0, 0.228, -0.04, 0.115), 0.068);
      // Fluid vertical-leaning neck rising to poised feline skull
      const neck = sdChain(px, py, pz, [
        [0, 0.398, 0.135, 0.062],
        [0, 0.452, 0.175, 0.052],
        [0, 0.488, 0.205, 0.048]
      ], 0.036, 0.94);
      d = smin(d, neck, 0.046);
      // Slightly elevated feline shoulder blades
      d = smin(d, sdRoundCone(ax, py, pz, 0.046, 0.432, 0.11, 0.048, 0.335, 0.128 + fz * 0.25, 0.038, 0.038), 0.038);
      d = smin(d, sdRoundCone(ax, py, pz, 0.050, 0.398, -0.155, 0.050, 0.315, -0.155 + hz * 0.28, 0.048, 0.038), 0.038);

      // Rounded broad wedge feline face with plump rounded whisker pads
      let head = sdEllipsoid(px, py, pz, 0, 0.494, 0.218, 0.064, 0.056, 0.060);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.038, 0.474, 0.228, 0.034, 0.028, 0.036), 0.022);
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.482, 0.252, 0, 0.474, 0.285, 0.030, 0.020), 0.016);
      // Plump symmetrical peanut whisker pads
      head = smin(head, sdSphere(ax, py, pz, 0.015, 0.464, 0.280, 0.017), 0.011);
      head = smin(head, sdSphere(px, py, pz, 0, 0.448, 0.268, 0.015), 0.011);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.003, eyeY, eyeZ + 0.004, eyeR * 1.12), 0.008);
      d = smin(d, head, 0.028);

      // Graceful slender feline legs
      const fl = sdChain(ax, py, pz, [
        [0.044, 0.335, 0.125 + fz * 0.25, 0.032],
        [0.042, 0.258, 0.118 + fz * 0.58, 0.024],
        [0.040, 0.198, 0.124 + fz * 0.88, 0.019],
        [0.040, pawY,  0.136 + fz, 0.017]
      ], 0.012, 0.94);
      d = smin(d, fl, 0.024);

      const hl = sdChain(ax, py, pz, [
        [0.048, 0.315, -0.155 + hz * 0.25, 0.038],
        [0.046, 0.262, -0.196 + hz * 0.58, 0.025],
        [0.044, 0.218, -0.222 + hz * 0.88, 0.019],
        [0.044, pawY,  -0.198 + hz, 0.017]
      ], 0.013, 0.92);
      d = smin(d, hl, 0.026);

      d += (fbm3(px * 22, py * 22, pz * 22, 2) - 0.5) * 0.0022;
      return d;
    }

    const colGinger = hexToRgb01(0xe0893d);
    const colStripe = hexToRgb01(0x9a4217);
    const colApricot = hexToRgb01(0xf1b677);
    const colWhite  = hexToRgb01(0xf7f2ea);

    const bounds = { min: [-0.12, pawY - 0.015, -0.27], max: [0.12, 0.58, 0.33] };
    const bodyGeo = HP.buildSDFMesh(catSDF, bounds, {
      resolution: 154, pad: 0.022, smoothPasses: 3, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const warp = (fbm3(x * 16, y * 16, z * 16, 2) - 0.5) * 0.035;
        mixRGB(out, colApricot, colGinger, smoothstep(clamp(ny * 0.55 + 0.52, 0, 1)));
        // Organic volumetric mackerel tabby vertical flank stripes + dorsal spine stripe
        const stripeWave = Math.sin((z + warp - Math.abs(y - 0.41) * 0.42) * 112);
        const flankStripe = smoothstep(clamp((stripeWave - 0.32) * 4.5, 0, 1)) * smoothstep(clamp((0.20 - z) * 14, 0, 1));
        const spineStripe = smoothstep(clamp((0.020 - ax) * 75, 0, 1)) * smoothstep(clamp((ny - 0.65) * 5, 0, 1));
        const legRing = smoothstep(clamp((0.30 - y) * 18, 0, 1)) * smoothstep(clamp((Math.sin(y * 145) - 0.35) * 5, 0, 1)) * 0.72;
        // Distinct tabby forehead "M" / crown chevron streaks
        const browMask = smoothstep(clamp((z - 0.21) * 28, 0, 1)) * smoothstep(clamp((y - 0.505) * 32, 0, 1));
        const browLines = browMask * smoothstep(clamp((Math.cos(ax * 195 + (y - 0.51) * 40) - 0.35) * 4.5, 0, 1));
        // Cheek mascara streaks radiating back from eyes
        const cheekStreak = smoothstep(clamp((z - 0.20) * 25, 0, 1)) * smoothstep(clamp((0.008 - Math.abs(y - 0.478 + (z - 0.24) * 0.16)) * 180, 0, 1)) * smoothstep(clamp((ax - 0.036) * 45, 0, 1));
        mixRGB(out, out, colStripe, clamp(flankStripe * 0.78 + spineStripe * 0.85 + legRing + browLines * 0.82 + cheekStreak * 0.75, 0, 0.90));

        // Soft cream bib, belly, whisker peanut chin & four tidy white mittens
        const bib = smoothstep(clamp((z - 0.13) * 22, 0, 1)) * smoothstep(clamp((0.435 - y) * 22, 0, 1)) * smoothstep(clamp((0.056 - ax) * 38, 0, 1));
        const belly = smoothstep(clamp((-ny + 0.15) * 3.0, 0, 1)) * smoothstep(clamp((0.33 - y) * 22, 0, 1));
        const muzzleW = smoothstep(clamp((z - 0.258) * 36, 0, 1)) * smoothstep(clamp((0.478 - y) * 38, 0, 1));
        const mitten = smoothstep(clamp((0.215 - y + warp * 0.4) * 42, 0, 1));
        mixRGB(out, out, colWhite, clamp(bib + belly * 0.92 + muzzleW + mitten, 0, 0.96));
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("fur", { repX: 11, repY: 11, normalScale: 0.32, sheen: 0.62, sheenColor: 0xffe2bc })));

    // Subtle soft cheek ruff tufts
    const tuftMat = makeSculptCoatMat("fur", { color: 0xffffff, vertexColors: false, sheen: 0.65, sheenColor: 0xffe8c8 });
    const tufts = scatterFurTuftsOnSDF(
      catSDF,
      { min: [-0.09, 0.42, 0.14], max: [0.09, 0.51, 0.26] },
      0,
      [0.010, 0.018],
      tuftMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const w = y < 0.455 && Math.abs(x) < 0.04 ? 1 : 0;
        col.setRGB(lerp(0.88, 0.97, w), lerp(0.56, 0.94, w), lerp(0.28, 0.89, w)).convertSRGBToLinear();
      },
      (x, y, z, nx) => Math.abs(nx) > 0.42 || (y < 0.445 && z > 0.16),
      null,
      1501
    );
    if (tufts) group.add(tufts);

    // Sinuous high question-mark ringed tabby tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.415, -0.215);
    const tailTex = H.makePaintedTexture(64, 256, (ctx, w, h) => {
      ctx.fillStyle = "#e0893d";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#984016";
      for (let i = 0; i < 9; i++) {
        ctx.fillRect(0, i * 28 + 6, w, 14);
      }
      ctx.fillStyle = "#f7f2ea";
      ctx.fillRect(0, h - 24, w, 24);
    });
    const tailGeo = createTaperedLimb([
      new THREE.Vector3(0, 0.0, 0.01),
      new THREE.Vector3(0, 0.06, -0.075),
      new THREE.Vector3(0, 0.155, -0.118),
      new THREE.Vector3(0, 0.245, -0.105),
      new THREE.Vector3(0, 0.295, -0.058)
    ], 0.021, 0.014, 28, 18);
    tailPivot.add(new THREE.Mesh(tailGeo, new THREE.MeshPhysicalMaterial({ map: tailTex, roughness: 0.76, sheen: 0.55, sheenColor: 0xffd9a8 })));
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.55, amp: 0.17, phase: 0.2 });

    // Glowing emerald-green feline eyes with crisp vertical slit pupils
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x4ca84a, { lidColor: 0x3b261b, pupilType: "vertical", scleraColor: 0xdff0cc });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.0, s * 0.42, 0);
      group.add(eye);
    }

    // Terracotta-pink feline nose button
    const noseMat = makeWetNoseMat(0xd97d76);
    const nose = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.0095, 16, 12)), noseMat);
    nose.scale.set(1.22, 0.78, 0.72);
    nose.position.set(0, 0.474, 0.296);
    group.add(nose);

    // Tall perky pointed pink-lined triangular ears with creamy ear tufts
    const earOuter = new THREE.MeshStandardMaterial({ color: 0xcc732c, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xebb0aa, roughness: 0.76 });
    const earTuft  = new THREE.MeshStandardMaterial({ color: 0xf7efe4, roughness: 0.88 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.082, width: 0.058, depth: 0.024, pointiness: 0.88, curlBack: 0.02,
        segU: 16, segV: 20, outerMat: earOuter, innerMat: earInner, tufts: true, tuftMat: earTuft
      });
      ear.position.set(s * 0.039, 0.532, 0.208);
      ear.rotation.set(0.14, s * 0.20, -s * 0.28);
      group.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.9 + s * 0.2, amp: 0.065, phase: s > 0 ? 0 : 1.6 });
    }

    // Dainty neat white paws (retracted feline claws)
    const pawMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e9, roughness: 0.84 });
    addPaw(group,  0.040,  0.136 + fShiftR, 0.021, pawMat, null, { noClaws: true });
    addPaw(group, -0.040,  0.136 + fShiftL, 0.021, pawMat, null, { noClaws: true });
    addPaw(group,  0.044, -0.198 + hShiftR, 0.020, pawMat, null, { noClaws: true });
    addPaw(group, -0.044, -0.198 + hShiftL, 0.020, pawMat, null, { noClaws: true });

    // Delicate arched cheek & tiny supraorbital brow whiskers
    const whiskMat = new THREE.MeshStandardMaterial({ color: 0xfcfaf6, roughness: 0.36 });
    addWhiskers(group, [0.022, 0.465, 0.282], 5, 0.095, 0.014, 0.026, whiskMat);
    addWhiskers(group, [0.025, 0.514, 0.258], 2, 0.042, -0.018, 0.016, whiskMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  window.ANIMAL_SPECIES = window.ANIMAL_SPECIES || {};
  Object.assign(window.ANIMAL_SPECIES, {
    rabbit: {
      name: "Rabbit",
      latin: "Oryctolagus cuniculus",
      color: "#c89d72",
      camera: { theta: 0.72, phi: 1.30, radius: 1.15, target: [0.01, 0.33, 0.02] },
      build: buildRabbit
    },
    dog: {
      name: "Farm Dog",
      latin: "Canis lupus familiaris",
      color: "#242424",
      camera: { theta: 0.78, phi: 1.31, radius: 1.88, target: [0.02, 0.50, 0.05] },
      build: buildDog
    },
    cat: {
      name: "Barn Cat",
      latin: "Felis catus",
      color: "#d4813b",
      camera: { theta: 0.74, phi: 1.30, radius: 1.32, target: [0.02, 0.39, 0.02] },
      build: buildCat
    }
  });
})();

(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const {
    mulberry32, makePaintedTexture, hexToRgb01,
    createTaperedLimb: _createTaperedLimbRaw, makeEye, createSculptedEar,
    createHairLock, createHorn, addClovenHoof, addEquineHoof,
    getWoolLockGeo, scatterWoolOnSDF, scatterFurTuftsOnSDF,
    makeSculptCoatMat, makeHornMat, sdChain, GROUND_Y
  } = H;
  const {
    smin, smax, sdSphere, sdEllipsoid, sdEllipsoidRotX, sdCapsule,
    sdRoundCone, sdTaperedLimbSeg, fbm3, ridged3, noise3, smoothstep, clamp, lerp
  } = HP;

  // Unwrap { geo, curve } returned by H.createTaperedLimb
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

  // Smooth beveled elliptical flat snout disc pitched upward (>0 tilts front face skyward)
  function sdSnoutDisk(px, py, pz, cx, cy, cz, rx, ry, halfDepth, bevel, pitch = 0) {
    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const ly = dy * cp - dz * sp;
    const lz = dy * sp + dz * cp;
    const eLen = Math.hypot(dx / rx, ly / ry);
    const dRadial = (eLen - 1.0) * Math.min(rx, ry);
    const dAxial = Math.abs(lz) - halfDepth;
    const ox = Math.max(dRadial, 0);
    const oy = Math.max(dAxial, 0);
    return Math.min(Math.max(dRadial, dAxial), 0) + Math.hypot(ox, oy) - bevel;
  }

  // Springy tapered helical corkscrew tail built from THREE.TubeGeometry
  function addCorkscrewTail(parent, rootPos, mat, tuftMat, opts = {}) {
    const pivot = new THREE.Group();
    pivot.position.set(rootPos[0], rootPos[1], rootPos[2]);

    const turns = opts.turns ?? 1.85;
    const length = opts.length ?? 0.145;
    const helixR = opts.helixR ?? 0.032;
    const baseR = opts.baseR ?? 0.0155;
    const tipRatio = opts.tipRatio ?? 0.24;
    const lift = opts.lift ?? 0.018;
    const tubularSegs = opts.tubularSegs ?? 56;
    const radialSegs = opts.radialSegs ?? 12;
    const samples = 44;

    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const env = smoothstep(clamp(t * 2.8, 0, 1)) * (1.0 - t * 0.26);
      const ang = t * Math.PI * 2 * turns - Math.PI * 0.45;
      const x = Math.cos(ang) * helixR * env;
      const y = lift * Math.sin(t * Math.PI * 1.15) - t * t * helixR * 0.42 + (Math.sin(ang) + 0.35) * helixR * env;
      const z = 0.022 - t * length - Math.sin(ang * 0.5) * 0.008 * env;
      pts.push(new THREE.Vector3(x, y, z));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = HP.raw(() => new HP.Orig.TubeGeometry(curve, tubularSegs, baseR, radialSegs, false));
    const pos = geo.attributes.position;
    const stride = radialSegs + 1;

    for (let i = 0; i <= tubularSegs; i++) {
      const u = i / tubularSegs;
      let cx = 0, cy = 0, cz = 0;
      for (let j = 0; j < radialSegs; j++) {
        const idx = i * stride + j;
        cx += pos.getX(idx);
        cy += pos.getY(idx);
        cz += pos.getZ(idx);
      }
      cx /= radialSegs;
      cy /= radialSegs;
      cz /= radialSegs;
      const scale = lerp(1.0, tipRatio, Math.pow(u, 0.72));
      for (let j = 0; j <= radialSegs; j++) {
        const idx = i * stride + j;
        pos.setXYZ(
          idx,
          cx + (pos.getX(idx) - cx) * scale,
          cy + (pos.getY(idx) - cy) * scale,
          cz + (pos.getZ(idx) - cz) * scale
        );
      }
    }
    geo.computeVertexNormals();
    geo.userData.hpUpgraded = true;
    pivot.add(new THREE.Mesh(geo, mat));

    // Rounded cap + delicate tip whisk bristles
    const endPt = pts[pts.length - 1];
    const prevPt = pts[pts.length - 2];
    const endDir = new THREE.Vector3().subVectors(endPt, prevPt).normalize();
    const capR = baseR * tipRatio * 1.05;
    const cap = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(capR, 10, 8)), mat);
    cap.position.copy(endPt);
    pivot.add(cap);

    const tuftCount = opts.tuftCount ?? 5;
    const tuftLen = opts.tuftLen ?? 0.032;
    const rng = mulberry32(opts.seed ?? 307);
    for (let i = 0; i < tuftCount; i++) {
      const a = (i / tuftCount) * Math.PI * 2 + rng() * 0.4;
      const sp = capR * 1.8;
      const mid = endPt.clone().addScaledVector(endDir, tuftLen * 0.52);
      mid.x += Math.cos(a) * sp * 0.55;
      mid.y += Math.sin(a) * sp * 0.55 - tuftLen * 0.08;
      const tip = endPt.clone().addScaledVector(endDir, tuftLen * (0.85 + rng() * 0.3));
      tip.x += Math.cos(a) * sp;
      tip.y += Math.sin(a) * sp - tuftLen * 0.22;
      pivot.add(createHairLock([
        [endPt.x, endPt.y, endPt.z],
        [mid.x, mid.y, mid.z],
        [tip.x, tip.y, tip.z]
      ], capR * 0.65, capR * 0.12, tuftMat || mat, { tubularSegs: 7, radialSegs: 5 }));
    }

    parent.add(pivot);
    return pivot;
  }

  // Multi-strand docked tail helper matching animals_livestock.js
  function addMultiStrandTail(parent, rootPos, curvePts, count, baseR, tipR, mat, opts = {}) {
    const pivot = new THREE.Group();
    pivot.position.set(rootPos[0], rootPos[1], rootPos[2]);
    const rand = mulberry32(opts.seed ?? 101);
    const spread = opts.spread ?? 0.028;

    if (opts.dockLen > 0 && opts.dockPts) {
      const dockGeo = createTaperedLimb(
        opts.dockPts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        opts.dockR0 ?? baseR * 1.15,
        opts.dockR1 ?? baseR * 0.48,
        opts.dockSegs ?? 20,
        14
      );
      pivot.add(new THREE.Mesh(dockGeo, opts.dockMat || mat));
    }

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.42;
      const rad = (0.25 + 0.75 * Math.sqrt((i + 0.5) / count)) * spread;
      const wavePhase = rand() * Math.PI * 2;
      const pts = curvePts.map((p, idx) => {
        const t = idx / Math.max(1, curvePts.length - 1);
        const flare = opts.switchTail
          ? Math.sin(Math.pow(t, 0.85) * Math.PI) * 1.65 + t * 0.25
          : (0.24 + 0.96 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.88));
        const ox = Math.cos(ang) * rad * flare + Math.sin(t * 7.2 + wavePhase) * spread * 0.34 * t;
        const oz = Math.sin(ang) * rad * flare * 0.85 + Math.cos(t * 6.0 + wavePhase) * spread * 0.28 * t;
        const oy = -(rand() * (opts.lenJitter ?? 0.035)) * t;
        return [p[0] + ox, p[1] + oy, p[2] + oz];
      });
      const r0 = baseR * (0.72 + rand() * 0.44);
      const r1 = tipR * (0.55 + rand() * 0.72);
      const lockMat = (opts.altMat && rand() < (opts.altChance ?? 0.35)) ? opts.altMat : mat;
      pivot.add(createHairLock(pts, r0, r1, lockMat, {
        tubularSegs: opts.tubularSegs ?? 16,
        radialSegs: opts.radialSegs ?? 8,
        flatX: opts.flatX ?? 0.76,
        fluteCount: 3,
        fluteAmp: 0.14
      }));
    }

    parent.add(pivot);
    return pivot;
  }

  // Exact floor grounding across regular meshes & InstancedMeshes without mutating outer group.position
  const _gBox = new THREE.Box3();
  const _iBox = new THREE.Box3();
  const _iMat = new THREE.Matrix4();
  function groundRootToFloor(root) {
    root.updateMatrixWorld(true);
    let minY = Infinity;
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry) return;
      const g = o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox || g.boundingBox.isEmpty()) return;
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, _iMat);
          _iMat.premultiply(o.matrixWorld);
          _iBox.copy(g.boundingBox).applyMatrix4(_iMat);
          if (_iBox.min.y < minY) minY = _iBox.min.y;
        }
      } else {
        _gBox.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
        if (_gBox.min.y < minY) minY = _gBox.min.y;
      }
    });
    if (Number.isFinite(minY)) {
      const shift = GROUND_Y - minY;
      if (Math.abs(shift) > 1e-6) {
        root.position.y += shift;
        root.updateMatrixWorld(true);
      }
    }
  }

  // Cached vertical pale-dark striped horn texture for juvenile foal hooves
  let cachedStripedHoofTex = null;
  function getStripedHoofTexture() {
    if (cachedStripedHoofTex) return cachedStripedHoofTex;
    const rng = mulberry32(941);
    cachedStripedHoofTex = makePaintedTexture(128, 64, (ctx, w, h) => {
      ctx.fillStyle = "#9c856b";
      ctx.fillRect(0, 0, w, h);
      let x = 0;
      while (x < w) {
        const bw = 4 + Math.floor(rng() * 9);
        const pick = rng();
        ctx.fillStyle = pick < 0.42 ? "#3b302a" : (pick < 0.72 ? "#c8b397" : "#6c5848");
        ctx.fillRect(x, 0, bw, h);
        x += bw;
      }
      // Faint horizontal horn growth bands
      for (let y = 6; y < h; y += 9) {
        ctx.fillStyle = "rgba(35,26,20,0.14)";
        ctx.fillRect(0, y, w, 1.5);
      }
    });
    return cachedStripedHoofTex;
  }

  // =========================================================================
  // 1. PIG (Sus scrofa domesticus) — Plump Rosy Barrel + Beveled Snout Disk
  // =========================================================================
  function buildPig() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.030, fShiftL = -0.026;
    const hShiftR = -0.026, hShiftL = 0.030;
    const hoofH = 0.056;
    const footY = GROUND_Y + 0.052; // pastern radius 0.027 -> clears floor cleanly inside hoof crown

    const snoutPitch = 0.14;
    const eyeX = 0.158, eyeY = 0.718, eyeZ = 0.632, eyeR = 0.020;

    function pigSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Plump cylindrical barrel body with gently convex arched topline
      let d = sdEllipsoid(px, py, pz, 0, 0.595, -0.03, 0.278, 0.262, 0.505);
      // Soft sagging low belly hammock
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.488, -0.04, 0.268, 0.188, 0.375), 0.11);
      // Gentle arched dorsal loin crest
      d = smin(d, sdCapsule(px, py, pz, 0, 0.805, 0.28, 0, 0.822, -0.08, 0.125), 0.13);
      d = smin(d, sdCapsule(px, py, pz, 0, 0.822, -0.08, 0, 0.775, -0.40, 0.122), 0.13);
      // Deep full brisket & wide muscular shoulders
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.565, 0.31, 0.245, 0.235, 0.235), 0.11);
      d = smin(d, sdEllipsoid(ax, py, pz, 0.168, 0.625, 0.29 + fz * 0.2, 0.128, 0.162, 0.172), 0.09);
      // Plump rounded muscular hams / hindquarters with subtle midline cleft
      d = smin(d, sdEllipsoid(ax, py, pz, 0.128, 0.602, -0.425 + hz * 0.22, 0.168, 0.215, 0.225), 0.095);
      d = smax(d, -sdCapsule(px, py, pz, 0, 0.47, -0.625, 0, 0.70, -0.625, 0.018), 0.025);

      // Arched sturdy short porcine neck
      const neck = sdChain(px, py, pz, [
        [0, 0.635, 0.34, 0.222],
        [0, 0.672, 0.455, 0.194],
        [0, 0.688, 0.535, 0.168]
      ], 0.08, 0.92);
      d = smin(d, neck, 0.09);

      // Sculpted head: domed sloped forehead, chubby jowly cheek pads, concave dish, tapered snout
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.702, 0.565, 0.146, 0.142, 0.158, 0.26);
      // Rounded poll dome
      head = smin(head, sdEllipsoid(px, py, pz, 0, 0.805, 0.515, 0.118, 0.072, 0.098), 0.055);
      // Full jowly sagging cheek pads & throat dewlap roll
      head = smin(head, sdEllipsoid(ax, py, pz, 0.106, 0.578, 0.535, 0.092, 0.094, 0.122), 0.065);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 0.532, 0.485, 0.142, 0.076, 0.126), 0.06);
      // Conical tapering snout shaft tilting subtly upward
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 0.636, 0.625, 0, 0.622, 0.778, 0.096, 0.064, 1.12), 0.045);
      // Subtle concave dish indent between forehead and snout bridge
      head = smax(head, -sdEllipsoid(px, py, pz, 0, 0.742, 0.705, 0.095, 0.044, 0.064), 0.036);
      // Distinctive flat beveled oval snout disk (rostrum)
      const disk = sdSnoutDisk(px, py, pz, 0, 0.624, 0.788, 0.068, 0.054, 0.014, 0.012, snoutPitch);
      head = smin(head, disk, 0.016);
      // Very shallow recessed central face of rostrum leaving a soft tactile fleshy rim
      head = smax(head, -sdEllipsoidRotX(px, py, pz, 0, 0.626, 0.818, 0.048, 0.034, 0.014, snoutPitch), 0.008);
      // Lower jaw tucked softly under snout
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.556, 0.678, 0.068, 0.042, 0.092, 0.12), 0.034);
      // Soft fleshy brow cushions above eye sockets
      head = smin(head, sdCapsule(ax, py, pz, 0.105, 0.756, 0.602, 0.152, 0.742, 0.642, 0.025), 0.024);
      // Eye orbits
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.008, eyeY, eyeZ + 0.007, eyeR * 1.16), 0.016);
      // Crisp dual oval nostrils
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.026, 0.628, 0.808, 0.0135, 0.0165, 0.026), 0.006);
      // Warm gentle curved porcine mouth line
      head = smax(head, -sdCapsule(ax, py, pz, 0.0, 0.568, 0.748, 0.072, 0.582, 0.665, 0.0085), 0.008);
      d = smin(d, head, 0.065);

      // Sturdy short tapered front legs
      const fl = sdChain(ax, py, pz, [
        [0.156, 0.525, 0.305 + fz * 0.25, 0.088],
        [0.148, 0.395, 0.285 + fz * 0.55, 0.059],
        [0.142, 0.295, 0.298 + fz * 0.82, 0.042],
        [0.140, 0.242, 0.292 + fz, 0.036],
        [0.140, footY, 0.312 + fz, 0.027]
      ], 0.024, 0.94);
      d = smin(d, fl, 0.05);

      // Sturdy plump-gaskin hind legs with angled hock
      const hl = sdChain(ax, py, pz, [
        [0.162, 0.505, -0.375 + hz * 0.25, 0.098],
        [0.154, 0.382, -0.425 + hz * 0.55, 0.062],
        [0.148, 0.305, -0.462 + hz * 0.82, 0.044],
        [0.145, 0.242, -0.436 + hz, 0.036],
        [0.145, footY, -0.415 + hz, 0.027]
      ], 0.025, 0.92);
      d = smin(d, hl, 0.055);
      // Subtle calcaneus hock nub
      d = smin(d, sdSphere(ax, py, pz, 0.148, 0.312, -0.474 + hz * 0.82, 0.028), 0.018);

      // Delicate organic skin micro-relief + faint shoulder fold crease
      const neckFold = Math.exp(-Math.pow((pz - 0.41) / 0.028, 2)) * smoothstep(clamp((0.68 - py) / 0.18, 0, 1)) * 0.0055;
      d += neckFold + (fbm3(px * 10, py * 10, pz * 10, 2) - 0.5) * 0.0034;
      return d;
    }

    const colPinkBase = hexToRgb01(0xf0b2a7);
    const colPinkPale = hexToRgb01(0xf7cdc4);
    const colPinkRosy = hexToRgb01(0xe38f8f);
    const colMottle   = hexToRgb01(0xd29794);
    const colSpotSoft = hexToRgb01(0xb88b8d);
    const colNostril  = hexToRgb01(0x74393e);
    const colMudLight = hexToRgb01(0x88725e);
    const colMudDark  = hexToRgb01(0x665445);

    const bounds = { min: [-0.32, footY - 0.032, -0.66], max: [0.32, 0.92, 0.84] };
    const bodyGeo = HP.buildSDFMesh(pigSDF, bounds, {
      resolution: 130,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const nBroad = fbm3(x * 3.1 + 1.4, y * 3.1, z * 3.1 + 4.2, 3);
        const nFine = (noise3(x * 26, y * 26, z * 26) - 0.5) * 0.04;
        const topGrad = smoothstep(clamp(ny * 0.45 + 0.52, 0, 1));
        mixRGB(out, colPinkPale, colPinkBase, topGrad);

        // Soft warm rosy mottling & faint muted freckle-blotches on rump/back
        const motT = smoothstep(clamp((nBroad - 0.48) * 5.2, 0, 1)) * 0.52;
        mixRGB(out, out, colMottle, motT);
        const spotN = fbm3(x * 4.8 + 8.3, y * 4.8 - 2.1, z * 4.8 + 3.7, 2);
        const spotT = smoothstep(clamp((spotN - 0.65) * 14, 0, 1)) * smoothstep(clamp((y - 0.46) * 4, 0, 1)) * 0.44;
        mixRGB(out, out, colSpotSoft, spotT);

        // Rosy blush on snout disk, cheeks & rump
        const snoutT = smoothstep(clamp((z - 0.725) * 24, 0, 1));
        mixRGB(out, out, colPinkRosy, snoutT * 0.82);
        const diskRimT = smoothstep(clamp((z - 0.778) * 42, 0, 1));
        mixRGB(out, out, colPinkRosy, diskRimT * 0.35);
        const nosD = Math.hypot(ax - 0.026, y - 0.628, z - 0.806);
        const nosT = smoothstep(clamp((0.022 - nosD) * 75, 0, 1));
        mixRGB(out, out, colNostril, nosT * 0.92);

        // Cheek & eye-rim warmth
        const cheekD = Math.hypot((ax - 0.11) / 0.09, (y - 0.61) / 0.08, (z - 0.56) / 0.10);
        mixRGB(out, out, colPinkRosy, smoothstep(clamp(1.0 - cheekD, 0, 1)) * 0.24);

        // Subtle grey-tan dried mud dappling around ankles & sparse lower-belly specks
        const mudN = fbm3(x * 11.5 + 2.7, y * 13.5, z * 11.5 + 6.1, 3);
        const ankleMud = smoothstep(clamp((0.355 - y + (mudN - 0.48) * 0.15) * 16, 0, 1)) * smoothstep(clamp((mudN - 0.34) * 5.2, 0, 1));
        const splashN = noise3(x * 24 + 5, y * 24, z * 24 - 3);
        const bellySplash = smoothstep(clamp((0.415 - y) * 14, 0, 1)) * smoothstep(clamp((-ny - 0.15) * 3, 0, 1)) * smoothstep(clamp((splashN - 0.62) * 16, 0, 1)) * 0.45;
        const mudMix = clamp(ankleMud * 0.74 + bellySplash, 0, 0.80);
        const mudCol = [
          lerp(colMudDark[0], colMudLight[0], clamp(mudN * 1.4, 0, 1)),
          lerp(colMudDark[1], colMudLight[1], clamp(mudN * 1.4, 0, 1)),
          lerp(colMudDark[2], colMudLight[2], clamp(mudN * 1.4, 0, 1))
        ];
        mixRGB(out, out, mudCol, mudMix);

        out[0] = clamp(out[0] + nFine, 0, 1);
        out[1] = clamp(out[1] + nFine * 0.88, 0, 1);
        out[2] = clamp(out[2] + nFine * 0.86, 0, 1);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 8, repY: 8, normalScale: 0.26, roughness: 0.88,
      sheen: 0.44, sheenRoughness: 0.74, sheenColor: 0xffdcd4
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Tiny soft ventral teats tucked under belly
    const teatMat = new THREE.MeshStandardMaterial({ color: 0xdfa09b, roughness: 0.62 });
    const teatGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.011, 10, 8));
    teatGeo.scale(0.85, 1.25, 0.85);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const tz = lerp(0.15, -0.23, i / 3);
        const tm = new THREE.Mesh(teatGeo, teatMat);
        tm.position.set(s * 0.068, 0.308 + Math.abs(i - 1.5) * 0.008, tz);
        root.add(tm);
      }
    }

    // Realistic glossy warm-brown porcine eyes with rosy eyelids & light lashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x4b2e1c, { lidColor: 0xd98f8c, pupilType: "round", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.04, s * 0.92, 0);
      root.add(eye);
    }

    // Large soft forward-drooping sculpted ears overhanging temples
    const earOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xeba99f, roughness: 0.72, sheen: 0.38, sheenColor: 0xffdcd5
    });
    const earInnerMat = new THREE.MeshPhysicalMaterial({
      color: 0xe69496, roughness: 0.64, emissive: 0x1a0607, emissiveIntensity: 0.35
    });
    const bristleMat = new THREE.MeshStandardMaterial({ color: 0xf7e1d7, roughness: 0.84 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.255, width: 0.158, depth: 0.045, thickness: 0.017,
        pointiness: 0.44, curlBack: -0.44, segU: 20, segV: 24,
        outerMat: earOuterMat, innerMat: earInnerMat, tufts: 3, tuftMat: bristleMat
      });
      ear.position.set(s * 0.136, 0.822, 0.522);
      ear.rotation.set(1.48, s * 0.16, -s * 0.56);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "x", base: ear.rotation.x, freq: 1.55 + s * 0.16, amp: 0.065, phase: s > 0 ? 0.1 : 1.4 });
    }

    // Delicate springy curled corkscrew tail (TubeGeometry helix)
    const tailMat = new THREE.MeshPhysicalMaterial({ color: 0xecaba0, roughness: 0.72, sheen: 0.35, sheenColor: 0xffdcd4 });
    const tailPivot = addCorkscrewTail(root, [0, 0.710, -0.570], tailMat, bristleMat, {
      turns: 1.9, length: 0.145, helixR: 0.032, baseR: 0.0155, tipRatio: 0.24,
      lift: 0.022, tubularSegs: 58, radialSegs: 12, tuftCount: 5, tuftLen: 0.034, seed: 301
    });
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.35, amp: 0.17, phase: 0.5 });

    // Four crisp cloven trotters with rear dewclaws
    const hoofMat = makeHornMat(0x5a483c, 0.38);
    const dewMat = makeHornMat(0x4a3b31, 0.44);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xa48573, roughness: 0.84 });
    addClovenHoof(root,  0.140,  0.312 + fShiftR, 0.038, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.140,  0.312 + fShiftL, 0.038, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root,  0.145, -0.415 + hShiftR, 0.038, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.145, -0.415 + hShiftL, 0.038, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. PIGLET (Sus scrofa domesticus) — Compact Juvenile + Translucent Ears
  // =========================================================================
  function buildPiglet() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.022, fShiftL = -0.018;
    const hShiftR = -0.018, hShiftL = 0.022;
    const hoofH = 0.036;
    const footY = GROUND_Y + 0.035; // pastern radius 0.017 -> stays cleanly above floor

    const snoutPitch = 0.28; // cute petite upturned button nose
    const eyeX = 0.094, eyeY = 0.482, eyeZ = 0.342, eyeR = 0.019;

    function pigletSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Endearing compact plump jellybean torso & pudgy little belly
      let d = sdEllipsoid(px, py, pz, 0, 0.388, -0.02, 0.156, 0.144, 0.258);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.332, -0.02, 0.152, 0.112, 0.195), 0.068);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.386, 0.155, 0.135, 0.132, 0.132), 0.065);
      // Cute round baby hams
      d = smin(d, sdEllipsoid(ax, py, pz, 0.074, 0.392, -0.215 + hz * 0.2, 0.095, 0.122, 0.128), 0.058);

      // Cozy short baby neck blending cleanly into oversized head
      const neck = sdRoundCone(px, py, pz, 0, 0.422, 0.165, 0, 0.456, 0.268, 0.126, 0.108);
      d = smin(d, neck, 0.062);

      // Oversized round domed baby forehead & apple cheeks
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.475, 0.288, 0.104, 0.105, 0.114, 0.18);
      head = smin(head, sdSphere(px, py, pz, 0, 0.538, 0.274, 0.088), 0.045);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.068, 0.408, 0.278, 0.058, 0.056, 0.072), 0.04);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 0.385, 0.258, 0.078, 0.044, 0.068), 0.036);
      // Petite upturned conical button snout
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 0.436, 0.342, 0, 0.448, 0.424, 0.062, 0.041, 1.14), 0.032);
      // Soft concave stop between huge round brow and tiny nose
      head = smax(head, -sdEllipsoid(px, py, pz, 0, 0.514, 0.392, 0.068, 0.030, 0.042), 0.025);
      // Crisp cute beveled button snout disk
      const disk = sdSnoutDisk(px, py, pz, 0, 0.452, 0.432, 0.045, 0.035, 0.010, 0.0085, snoutPitch);
      head = smin(head, disk, 0.011);
      head = smax(head, -sdEllipsoidRotX(px, py, pz, 0, 0.456, 0.453, 0.031, 0.022, 0.009, snoutPitch), 0.006);
      // Tiny chin & joyful subtle smile
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.394, 0.368, 0.044, 0.027, 0.056, 0.10), 0.024);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.005, eyeY, eyeZ + 0.006, eyeR * 1.12), 0.012);
      // Petite oval nostrils tilted with upturned disc
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.017, 0.457, 0.446, 0.009, 0.011, 0.018), 0.0045);
      head = smax(head, -sdCapsule(ax, py, pz, 0.0, 0.402, 0.412, 0.045, 0.414, 0.362, 0.0058), 0.0055);
      d = smin(d, head, 0.045);

      // Short dainty tapered baby front legs
      const fl = sdChain(ax, py, pz, [
        [0.088, 0.345, 0.155 + fz * 0.25, 0.052],
        [0.084, 0.268, 0.146 + fz * 0.58, 0.034],
        [0.080, 0.215, 0.155 + fz * 0.88, 0.024],
        [0.080, footY, 0.165 + fz, 0.017]
      ], 0.016, 0.95);
      d = smin(d, fl, 0.032);

      // Short dainty baby hind legs
      const hl = sdChain(ax, py, pz, [
        [0.092, 0.335, -0.195 + hz * 0.25, 0.058],
        [0.086, 0.262, -0.225 + hz * 0.58, 0.036],
        [0.082, 0.216, -0.242 + hz * 0.85, 0.025],
        [0.082, footY, -0.216 + hz, 0.017]
      ], 0.017, 0.94);
      d = smin(d, hl, 0.035);

      d += (fbm3(px * 15, py * 15, pz * 15, 2) - 0.5) * 0.0018;
      return d;
    }

    const colPeach    = hexToRgb01(0xf8d0c7);
    const colCream    = hexToRgb01(0xfce4dc);
    const colBlush    = hexToRgb01(0xef9ea3);
    const colPeachMid = hexToRgb01(0xeeb4ac);
    const colNostril  = hexToRgb01(0x88474e);

    const bounds = { min: [-0.19, footY - 0.022, -0.35], max: [0.19, 0.65, 0.47] };
    const bodyGeo = HP.buildSDFMesh(pigletSDF, bounds, {
      resolution: 128,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 5.2 + 2.1, y * 5.2, z * 5.2 + 3.4, 2);
        const fine = (noise3(x * 34, y * 34, z * 34) - 0.5) * 0.028;
        mixRGB(out, colCream, colPeach, smoothstep(clamp(ny * 0.48 + 0.54, 0, 1)));
        mixRGB(out, out, colPeachMid, smoothstep(clamp((n - 0.53) * 5.0, 0, 1)) * 0.34);

        // Petal-pink button nose, cheeks & soft hoof-top blush
        mixRGB(out, out, colBlush, smoothstep(clamp((z - 0.392) * 32, 0, 1)) * 0.85);
        const nosD = Math.hypot(ax - 0.017, y - 0.457, z - 0.444);
        mixRGB(out, out, colNostril, smoothstep(clamp((0.0145 - nosD) * 105, 0, 1)) * 0.90);
        const cheekD = Math.hypot((ax - 0.068) / 0.055, (y - 0.422) / 0.048, (z - 0.305) / 0.06);
        mixRGB(out, out, colBlush, smoothstep(clamp(1.0 - cheekD, 0, 1)) * 0.28);
        mixRGB(out, out, colBlush, smoothstep(clamp((footY + 0.032 - y) * 30, 0, 1)) * 0.26);

        out[0] = clamp(out[0] + fine, 0, 1);
        out[1] = clamp(out[1] + fine * 0.9, 0, 1);
        out[2] = clamp(out[2] + fine * 0.9, 0, 1);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 9, repY: 9, normalScale: 0.20, roughness: 0.86,
      sheen: 0.58, sheenRoughness: 0.68, sheenColor: 0xffeeea
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Wider expressive glossy dark eyes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x351e12, { lidColor: 0xe6a1a2, pupilType: "round", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.04, s * 0.78, 0);
      root.add(eye);
    }

    // Huge semi-floppy pink translucent-tinted ears
    const earOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7c3bc, roughness: 0.68, sheen: 0.52, sheenColor: 0xffd5d5,
      emissive: 0x2a0b0d, emissiveIntensity: 0.26
    });
    const earInnerMat = new THREE.MeshPhysicalMaterial({
      color: 0xf29ca4, roughness: 0.58, sheen: 0.45, sheenColor: 0xffc4ca,
      emissive: 0x3b0e13, emissiveIntensity: 0.42
    });
    const fuzzMat = new THREE.MeshStandardMaterial({ color: 0xfdeae5, roughness: 0.86 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.178, width: 0.114, depth: 0.030, thickness: 0.010,
        pointiness: 0.48, curlBack: -0.34, segU: 20, segV: 24,
        outerMat: earOuterMat, innerMat: earInnerMat, tufts: 4, tuftMat: fuzzMat
      });
      ear.position.set(s * 0.078, 0.556, 0.256);
      ear.rotation.set(1.06, s * 0.18, -s * 0.72);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 2.35 + s * 0.22, amp: 0.095, phase: s > 0 ? 0.0 : 1.5 });
    }

    // Tight curly baby corkscrew tail (TubeGeometry helix)
    const tailMat = new THREE.MeshPhysicalMaterial({ color: 0xf6c8bf, roughness: 0.68, sheen: 0.48, sheenColor: 0xffebe6 });
    const tailPivot = addCorkscrewTail(root, [0, 0.440, -0.294], tailMat, fuzzMat, {
      turns: 1.72, length: 0.088, helixR: 0.022, baseR: 0.0105, tipRatio: 0.25,
      lift: 0.018, tubularSegs: 50, radialSegs: 12, tuftCount: 4, tuftLen: 0.022, seed: 319
    });
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 3.15, amp: 0.21, phase: 0.3 });

    // Tiny pale rosy-taupe cloven hooves
    const hoofMat = makeHornMat(0x7c6458, 0.36);
    const dewMat = makeHornMat(0x6b564b, 0.42);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe6b5ad, roughness: 0.80 });
    addClovenHoof(root,  0.080,  0.165 + fShiftR, 0.023, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.080,  0.165 + fShiftL, 0.023, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root,  0.082, -0.216 + hShiftR, 0.023, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.082, -0.216 + hShiftL, 0.023, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. BOAR (Sus scrofa) — Heavy-Shouldered Wild Silhouette + Dual Tusks
  // =========================================================================
  function buildBoar() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.036, fShiftL = -0.032;
    const hShiftR = -0.032, hShiftL = 0.036;
    const hoofH = 0.064;
    const footY = GROUND_Y + 0.058; // pastern radius 0.028 -> cleanly inside hoof

    const snoutPitch = 0.16;
    const eyeX = 0.152, eyeY = 0.782, eyeZ = 0.628, eyeR = 0.019;

    function boarSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Powerful heavy-shouldered sloping thoracic core tapering to lean hindquarters
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.692, 0.21, 0.285, 0.305, 0.365, -0.14);
      // High muscular armored shoulder shield & humped withers dome
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.885, 0.255, 0.185, 0.142, 0.245), 0.12);
      d = smin(d, sdEllipsoid(ax, py, pz, 0.188, 0.725, 0.275 + fz * 0.2, 0.135, 0.205, 0.195), 0.10);
      // Sloping ridge spine running steeply down from tall withers to leaner rump
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.925, 0.24, 0, 0.795, -0.42, 0.125, 0.095), 0.12);
      // Deep powerful wild chest / brisket
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.568, 0.305, 0.225, 0.195, 0.235), 0.10);
      // Tapered lean athletic waist & tucked flank
      d = smin(d, sdEllipsoidRotX(px, py, pz, 0, 0.665, -0.14, 0.228, 0.215, 0.305, 0.16), 0.11);
      // Narrower lean sloping wild hindquarters
      d = smin(d, sdEllipsoid(ax, py, pz, 0.108, 0.642, -0.435 + hz * 0.22, 0.132, 0.175, 0.205), 0.088);

      // Thick braced muscular neck seamlessly driving forward into wedge skull
      const neck = sdChain(px, py, pz, [
        [0, 0.768, 0.34, 0.232],
        [0, 0.765, 0.455, 0.202],
        [0, 0.752, 0.545, 0.174]
      ], 0.075, 0.86);
      d = smin(d, neck, 0.095);

      // Elongated aggressive straight wedge-shaped wild boar head & tapered snout
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.758, 0.582, 0.146, 0.148, 0.172, 0.34);
      // Thick angular brow ridges & rough cheek bristle bosses
      head = smin(head, sdCapsule(ax, py, pz, 0.104, 0.822, 0.592, 0.162, 0.810, 0.644, 0.028), 0.024);
      head = smin(head, sdEllipsoid(ax, py, pz, 0.115, 0.645, 0.548, 0.086, 0.088, 0.128), 0.062);
      // Long straight tapered conical wedge snout
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 0.715, 0.635, 0, 0.625, 0.868, 0.108, 0.056, 0.98), 0.044);
      // Raised muscular lip flange framing upper tusk base
      head = smin(head, sdEllipsoid(ax, py, pz, 0.058, 0.612, 0.755, 0.036, 0.028, 0.052), 0.022);
      // Rugged flat beveled snout disk
      const disk = sdSnoutDisk(px, py, pz, 0, 0.626, 0.882, 0.058, 0.049, 0.014, 0.010, snoutPitch);
      head = smin(head, disk, 0.015);
      head = smax(head, -sdEllipsoidRotX(px, py, pz, 0, 0.629, 0.910, 0.041, 0.030, 0.012, snoutPitch), 0.007);
      // Strong tapered lower jaw
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.618, 0.615, 0, 0.558, 0.798, 0.082, 0.042), 0.034);
      // Deep-set eye sockets
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.008, eyeY, eyeZ + 0.007, eyeR * 1.18), 0.016);
      // Dual flaring oval nostrils
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.023, 0.630, 0.898, 0.0125, 0.015, 0.025), 0.0055);
      // Stern mouth cleft
      head = smax(head, -sdCapsule(ax, py, pz, 0.0, 0.578, 0.818, 0.072, 0.612, 0.672, 0.009), 0.007);
      d = smin(d, head, 0.062);

      // Muscular sturdy forelegs
      const fl = sdChain(ax, py, pz, [
        [0.168, 0.585, 0.295 + fz * 0.25, 0.095],
        [0.158, 0.435, 0.272 + fz * 0.55, 0.062],
        [0.150, 0.320, 0.286 + fz * 0.82, 0.044],
        [0.146, 0.255, 0.280 + fz, 0.036],
        [0.146, footY, 0.304 + fz, 0.028]
      ], 0.024, 0.90);
      d = smin(d, fl, 0.052);

      // Lean taut angled wild hind legs
      const hl = sdChain(ax, py, pz, [
        [0.144, 0.555, -0.405 + hz * 0.25, 0.088],
        [0.140, 0.422, -0.468 + hz * 0.55, 0.056],
        [0.136, 0.332, -0.515 + hz * 0.82, 0.042],
        [0.134, 0.258, -0.486 + hz, 0.034],
        [0.134, footY, -0.462 + hz, 0.026]
      ], 0.025, 0.88);
      d = smin(d, hl, 0.052);
      d = smin(d, sdSphere(ax, py, pz, 0.136, 0.340, -0.528 + hz * 0.82, 0.027), 0.018);

      // Coarse bristled wild coat micro-sculpting
      d += (fbm3(px * 12.5, py * 12.5, pz * 7.5, 2) - 0.5) * 0.0068;
      return d;
    }

    const colCharcoal = hexToRgb01(0x1f1a18);
    const colUmber    = hexToRgb01(0x3a2c22);
    const colRust     = hexToRgb01(0x5b4230);
    const colGrizzle  = hexToRgb01(0x746353);
    const colSnout    = hexToRgb01(0x332b2a);
    const colSnoutRim = hexToRgb01(0x5e4947);
    const colMud      = hexToRgb01(0x46382b);

    const bounds = { min: [-0.33, footY - 0.034, -0.66], max: [0.33, 1.06, 0.93] };
    const bodyGeo = HP.buildSDFMesh(boarSDF, bounds, {
      resolution: 116,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 5.2 + 3.7, y * 5.2, z * 3.8 + 1.9, 3);
        const grain = (noise3(x * 32, y * 28, z * 12) - 0.5) * 0.065;

        // Charcoal-umber base with warm rusty shoulder tones & grizzled agouti sides
        mixRGB(out, colCharcoal, colUmber, smoothstep(clamp(ny * 0.4 + 0.48 + (n - 0.5) * 0.35, 0, 1)));
        const flankGrizzle = smoothstep(clamp((ax - 0.12) * 5.2, 0, 1)) * smoothstep(clamp((y - 0.48) * 3.6, 0, 1)) * smoothstep(clamp((n - 0.42) * 4.2, 0, 1));
        mixRGB(out, out, colRust, flankGrizzle * 0.55);
        const frost = smoothstep(clamp((n - 0.57) * 6.5, 0, 1)) * smoothstep(clamp((y - 0.56) * 3.2, 0, 1));
        mixRGB(out, out, colGrizzle, frost * 0.38);

        // Grizzled coarse cheek-whisker sweep behind tusks
        const cheekFrost = Math.exp(-(((ax - 0.13) / 0.075) ** 2 + ((y - 0.65) / 0.07) ** 2 + ((z - 0.58) / 0.12) ** 2));
        mixRGB(out, out, colGrizzle, cheekFrost * 0.52);

        // Darker dorsal spine ridge & charcoal lower legs
        const spineDark = Math.exp(-Math.pow(ax / 0.095, 2)) * smoothstep(clamp((ny - 0.45) * 3, 0, 1));
        mixRGB(out, out, colCharcoal, spineDark * 0.65);
        mixRGB(out, out, colCharcoal, smoothstep(clamp((0.44 - y) * 5.5, 0, 1)) * 0.68);
        mixRGB(out, out, colMud, smoothstep(clamp((0.28 - y) * 14, 0, 1)) * 0.48);

        // Damp slate-charcoal snout disk & faint rosy-grey nostril rims
        const snoutT = smoothstep(clamp((z - 0.835) * 28, 0, 1));
        mixRGB(out, out, colSnout, snoutT * 0.88);
        const rimT = smoothstep(clamp((z - 0.875) * 46, 0, 1)) * 0.38;
        mixRGB(out, out, colSnoutRim, rimT);
        const nosD = Math.hypot(ax - 0.023, y - 0.630, z - 0.896);
        mixRGB(out, out, colCharcoal, smoothstep(clamp((0.019 - nosD) * 85, 0, 1)) * 0.95);

        out[0] = clamp(out[0] + grain, 0, 1);
        out[1] = clamp(out[1] + grain * 0.92, 0, 1);
        out[2] = clamp(out[2] + grain * 0.85, 0, 1);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 9, repY: 9, normalScale: 0.56, roughness: 0.94,
      sheen: 0.36, sheenRoughness: 0.84, sheenColor: 0x7b6a5a
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Rugged bristled coat via scatterFurTuftsOnSDF (swept rearward/downward along heavy shoulders, flanks & cheek ruff)
    const bristleInstMat = makeSculptCoatMat("fur", {
      color: 0xffffff, vertexColors: false, repX: 4, repY: 4, normalScale: 0.50,
      sheen: 0.34, sheenColor: 0x806e5c
    });
    const furInst = scatterFurTuftsOnSDF(
      boarSDF,
      { min: [-0.33, 0.44, -0.58], max: [0.33, 1.00, 0.66] },
      175,
      [0.052, 0.092],
      bristleInstMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const griz = rnd > 0.66 ? 1.38 : (rnd < 0.30 ? 0.68 : 1.0);
        const cheekBoost = z > 0.44 && y < 0.72 ? 1.24 : 1.0;
        const v = griz * cheekBoost;
        col.setRGB(clamp(0.24 * v, 0.08, 0.56), clamp(0.185 * v, 0.06, 0.46), clamp(0.145 * v, 0.05, 0.38)).convertSRGBToLinear();
      },
      (x, y, z, nx, ny) => y > 0.46 && z < 0.63 && !(z > 0.52 && y > 0.70 && Math.abs(x) < 0.13) && ny < 0.78,
      (x, y, z, nx, ny, nz, dir) => {
        // Swept briskly backward and gently downward across the shaggy boar shoulder shield
        const gx = nx * 0.24, gy = -0.38, gz = -0.90;
        const dn = gx * nx + gy * ny + gz * nz;
        dir.set(gx - nx * dn + nx * 0.26, gy - ny * dn + ny * 0.26, gz - nz * dn + nz * 0.26);
        if (dir.lengthSq() < 1e-4) dir.set(0, -0.3, -1);
      },
      407
    );
    if (furInst) root.add(furInst);

    // Thick spiky crest dorsal ridge mane running from poll over tall humped withers down sloping spine
    const bRng = mulberry32(419);
    const maneDark = new THREE.MeshStandardMaterial({ color: 0x1d1715, roughness: 0.90 });
    const maneTip = new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.88 });
    for (let i = 0; i < 36; i++) {
      const t = i / 35;
      const z0 = lerp(0.54, -0.44, t);
      // Approximate topline elevation matching boarSDF
      const withersArch = Math.exp(-Math.pow((z0 - 0.25) / 0.29, 2)) * 0.115;
      const y0 = lerp(0.865, 0.825, t) + withersArch;
      const hEnv = 0.46 + 0.78 * Math.exp(-Math.pow((t - 0.28) / 0.34, 2));
      const h = (0.125 + bRng() * 0.048) * hEnv;
      const lane = (i % 3) - 1;
      const ox = lane * (0.018 + bRng() * 0.010);
      const splay = lane * (0.022 + bRng() * 0.014);
      const mat = bRng() < 0.34 ? maneTip : maneDark;
      root.add(createHairLock([
        [ox, y0 - 0.028, z0],
        [ox + splay * 0.55, y0 + h * 0.56, z0 - h * 0.34],
        [ox + splay, y0 + h, z0 - h * 0.68]
      ], 0.020 * hEnv + 0.006, 0.0028, mat, { tubularSegs: 9, radialSegs: 6, flatX: 0.68 }));
    }

    // Dramatic sweeping upward-curved ridged ivory LOWER & UPPER tusks
    const lowerTuskMat = makeHornMat(0xebe1ca, 0.28);
    const upperTuskMat = makeHornMat(0xd6c7aa, 0.34);
    for (const s of [-1, 1]) {
      // Lower tusks (long gleaming razor-swept cutters)
      root.add(createHorn([
        [s * 0.056, 0.568, 0.746],
        [s * 0.118, 0.596, 0.774],
        [s * 0.164, 0.664, 0.772],
        [s * 0.160, 0.762, 0.744]
      ], 0.021, 0.0025, lowerTuskMat, { ridgeAmp: 0.065, ridgeFreq: 20, tubularSegs: 26, radialSegs: 16 }));

      // Upper tusks (stout outward-and-upward hooked whetters behind lowers)
      root.add(createHorn([
        [s * 0.054, 0.602, 0.748],
        [s * 0.112, 0.614, 0.746],
        [s * 0.140, 0.654, 0.738],
        [s * 0.128, 0.700, 0.728]
      ], 0.020, 0.0045, upperTuskMat, { ridgeAmp: 0.075, ridgeFreq: 16, tubularSegs: 20, radialSegs: 14 }));
    }

    // Small intense amber-brown eyes set beneath rugged brows
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x6b3e1b, { lidColor: 0x1c1715, pupilType: "round", scleraColor: 0xd9cbb8 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.06, s * 0.98, 0);
      root.add(eye);
    }

    // Pointed upright tufted wild ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x241d1a, roughness: 0.88 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0x5c4a40, roughness: 0.86 });
    const earTuft = new THREE.MeshStandardMaterial({ color: 0x7b6a58, roughness: 0.90 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.178, width: 0.106, depth: 0.044, thickness: 0.015,
        pointiness: 0.86, curlBack: 0.06, segU: 16, segV: 22,
        outerMat: earOuter, innerMat: earInner, tufts: 5, tuftMat: earTuft
      });
      ear.position.set(s * 0.138, 0.876, 0.534);
      ear.rotation.set(0.18, s * 0.28, -s * 0.36);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.85 + s * 0.18, amp: 0.075, phase: s > 0 ? 0.2 : 1.7 });
    }

    // Straight-hanging tufted wild whisk tail
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x2a221d, roughness: 0.88 });
    const tailPivot = addMultiStrandTail(
      root,
      [0, 0.748, -0.560],
      [[0, -0.24, -0.055], [0, -0.31, -0.064], [0, -0.39, -0.058]],
      15, 0.013, 0.0022, maneDark,
      {
        altMat: maneTip, altChance: 0.35, spread: 0.025, switchTail: true,
        dockLen: 0.25, dockR0: 0.021, dockR1: 0.010, dockMat,
        dockPts: [[0, 0.01, 0.02], [0, -0.06, -0.036], [0, -0.15, -0.052], [0, -0.25, -0.056]],
        seed: 423
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.1, amp: 0.15, phase: 0.8 });

    // Dark rugged wild cloven hooves
    const hoofMat = makeHornMat(0x1b1817, 0.36);
    const dewMat = makeHornMat(0x272220, 0.44);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x352b24, roughness: 0.88 });
    addClovenHoof(root,  0.146,  0.304 + fShiftR, 0.042, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.146,  0.304 + fShiftL, 0.042, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root,  0.134, -0.462 + hShiftR, 0.040, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.134, -0.462 + hShiftL, 0.040, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 4. MULE (Equus asinus × caballus) — Sturdy Bay Hybrid + Tall Ears + Collar
  // =========================================================================
  function buildMule() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.044, fShiftL = -0.040;
    const hShiftR = -0.040, hShiftL = 0.044;
    const hoofH = 0.082;
    const footY = GROUND_Y + 0.064; // pastern radius 0.035 -> clears GROUND_Y safely

    const eyeX = 0.098, eyeY = 1.668, eyeZ = 0.905, eyeR = 0.0265;

    function muleSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Sturdy athletic hybrid barrel torso between horse & donkey
      let d = sdEllipsoid(px, py, pz, 0, 1.072, 0.01, 0.285, 0.272, 0.565);
      // Broad muscular pectoral chest
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.018, 0.44, 0.238, 0.235, 0.245), 0.13);
      d = smin(d, sdEllipsoid(ax, py, pz, 0.118, 0.975, 0.535, 0.125, 0.145, 0.138), 0.08);
      // Crisp sturdy withers & strong hardworking straight back
      d = smin(d, sdCapsule(px, py, pz, 0, 1.352, 0.355, 0, 1.288, -0.06, 0.112), 0.13);
      d = smin(d, sdCapsule(px, py, pz, 0, 1.288, -0.06, 0, 1.318, -0.44, 0.118), 0.13);
      // Solid rounded muscular croup & gluteals
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.148, -0.465, 0.278, 0.242, 0.305), 0.13);
      d = smin(d, sdEllipsoid(ax, py, pz, 0.142, 1.185, -0.525, 0.148, 0.175, 0.215), 0.095);
      // Sloping sculpted shoulder blades & powerful thighs
      d = smin(d, sdRoundCone(ax, py, pz, 0.148, 1.295, 0.32, 0.188, 0.985, 0.465 + fz * 0.24, 0.105, 0.138), 0.105);
      d = smin(d, sdRoundCone(ax, py, pz, 0.168, 1.145, -0.44, 0.172, 0.825, -0.42 + hz * 0.28, 0.145, 0.118), 0.105);

      // Noble muscular slightly straighter hybrid neck rising proudly
      const neck = sdChain(px, py, pz, [
        [0, 1.185, 0.435, 0.198],
        [0, 1.365, 0.555, 0.168],
        [0, 1.545, 0.678, 0.144],
        [0, 1.692, 0.778, 0.126]
      ], 0.085, 0.72);
      d = smin(d, neck, 0.115);

      // Noble sturdy mule head: flat brow, solid round jowls, straight elongated nasal bridge, velvety muzzle
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.678, 0.855, 0.118, 0.126, 0.156, 0.52);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.785, 0.788, 0.092, 0.056, 0.078), 0.045);
      // Deep rounded equine masseter jowl cheeks
      head = smin(head, sdEllipsoid(ax, py, pz, 0.086, 1.592, 0.835, 0.058, 0.084, 0.096), 0.052);
      // Long straight hybrid nasal bridge
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 1.635, 0.905, 0, 1.448, 1.168, 0.098, 0.068, 0.88), 0.048);
      // Soft pillowy equine muzzle & lower chin lip
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.432, 1.198, 0.078, 0.066, 0.068, 0.44), 0.036);
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.372, 1.158, 0.056, 0.038, 0.066, 0.34), 0.028);
      // Clean brow arches & carved orbits
      head = smin(head, sdCapsule(ax, py, pz, 0.058, 1.725, 0.872, 0.104, 1.708, 0.922, 0.025), 0.024);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.007, eyeY, eyeZ + 0.006, eyeR * 1.15), 0.017);
      // Softly flared equine crescent nostrils & mouth parting
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.044, 1.454, 1.242, 0.017, 0.014, 0.024), 0.009);
      head = smax(head, -sdCapsule(px, py, pz, -0.052, 1.396, 1.224, 0.052, 1.396, 1.224, 0.008), 0.007);
      d = smin(d, head, 0.055);

      // Clean sturdy equine forelegs
      const fl = sdChain(ax, py, pz, [
        [0.156, 0.965, 0.465 + fz * 0.24, 0.096],
        [0.150, 0.745, 0.435 + fz * 0.54, 0.066],
        [0.146, 0.545, 0.452 + fz * 0.84, 0.049], // knee
        [0.144, 0.342, 0.444 + fz, 0.035],        // cannon
        [0.144, 0.282, 0.436 + fz, 0.042],        // fetlock
        [0.144, footY, 0.472 + fz, 0.035]         // pastern
      ], 0.024, 0.90);
      d = smin(d, fl, 0.052);

      // Strong angled hind legs with crisp bony hock
      const hl = sdChain(ax, py, pz, [
        [0.160, 0.875, -0.435 + hz * 0.26, 0.106],
        [0.156, 0.695, -0.502 + hz * 0.54, 0.072],
        [0.150, 0.558, -0.578 + hz * 0.84, 0.051], // hock
        [0.148, 0.348, -0.542 + hz, 0.036],        // hind cannon
        [0.148, 0.284, -0.548 + hz, 0.043],        // fetlock
        [0.148, footY, -0.514 + hz, 0.035]         // pastern
      ], 0.026, 0.88);
      d = smin(d, hl, 0.056);
      d = smin(d, sdSphere(ax, py, pz, 0.150, 0.568, -0.598 + hz * 0.84, 0.034), 0.020);

      d += (fbm3(px * 10, py * 10, pz * 10, 2) - 0.5) * 0.0032;
      return d;
    }

    const colBayMid   = hexToRgb01(0x824222);
    const colBayWarm  = hexToRgb01(0xa1572e);
    const colBayDeep  = hexToRgb01(0x522612);
    const colPointBlk = hexToRgb01(0x251a14);
    const colMealy    = hexToRgb01(0xdec7a6);
    const colMealyBel = hexToRgb01(0xc8a47c);
    const colNostril  = hexToRgb01(0x281e1a);

    const bounds = { min: [-0.34, footY - 0.04, -0.78], max: [0.34, 1.86, 1.28] };
    const bodyGeo = HP.buildSDFMesh(muleSDF, bounds, {
      resolution: 128,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 4.2 + 1.1, y * 4.2, z * 4.2 + 5.6, 2);
        const grain = (noise3(x * 28, y * 28, z * 28) - 0.5) * 0.036;

        // Rich burnished bay-chestnut coat
        mixRGB(out, colBayDeep, colBayMid, smoothstep(clamp(ny * 0.45 + 0.52, 0, 1)));
        const gleam = smoothstep(clamp(ny * 0.6 + 0.35 + (n - 0.5) * 0.32, 0, 1)) * smoothstep(clamp((y - 0.88) * 3.0, 0, 1));
        mixRGB(out, out, colBayWarm, gleam * 0.58);

        // Subtle warm mealy underbelly & light inner flank softening
        const bellyT = smoothstep(clamp((-ny - 0.25) * 2.4, 0, 1)) * smoothstep(clamp((0.92 - y) * 3.6, 0, 1)) * smoothstep(clamp(0.42 - Math.abs(z + 0.04), 0, 0.42) * 3.0, 0, 1);
        mixRGB(out, out, colMealyBel, bellyT * 0.52);

        // Iconic dark dorsal stripe running cleanly from withers to tailhead
        const dorsalBand = smoothstep(clamp((0.034 - ax) * 65, 0, 1))
          * smoothstep(clamp((ny - 0.52) * 4.5, 0, 1))
          * smoothstep(clamp((0.40 - z) * 10, 0, 1))
          * smoothstep(clamp((z + 0.77) * 14, 0, 1));
        mixRGB(out, out, colPointBlk, dorsalBand * 0.88);

        // Dark bay-black lower leg points grading up to knees & hocks
        const legDark = smoothstep(clamp((0.62 - y + (n - 0.5) * 0.09) * 8.5, 0, 1));
        mixRGB(out, out, colPointBlk, legDark * 0.86);

        // Distinctive paler mealy-cream muzzle & gentle soft eye halo
        const muzT = smoothstep(clamp((z - 1.105 + (ny - 0.15) * 0.04) * 17, 0, 1)) * smoothstep(clamp((1.55 - y) * 14, 0, 1));
        mixRGB(out, out, colMealy, muzT * 0.88);
        const eyeDist = Math.hypot(ax - eyeX, y - eyeY, z - eyeZ);
        mixRGB(out, out, colMealyBel, smoothstep(clamp((0.062 - eyeDist) * 26, 0, 1)) * 0.42);
        const nosD = Math.hypot(ax - 0.044, y - 1.454, z - 1.240);
        mixRGB(out, out, colNostril, smoothstep(clamp((0.025 - nosD) * 65, 0, 1)) * 0.88);

        out[0] = clamp(out[0] + grain, 0, 1);
        out[1] = clamp(out[1] + grain * 0.88, 0, 1);
        out[2] = clamp(out[2] + grain * 0.82, 0, 1);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 8, repY: 8, normalScale: 0.34, roughness: 0.82,
      sheen: 0.52, sheenRoughness: 0.62, sheenColor: 0xe8b58a
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Gentle alert glossy dark eyes with lashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x331e10, { lidColor: 0x261a14, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.06, s * 1.06, 0);
      root.add(eye);
    }

    // Distinctive tall expressive tapered mule ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x4b2614, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xe6d6bc, roughness: 0.86 });
    const darkHairMat = new THREE.MeshStandardMaterial({ color: 0x201712, roughness: 0.82 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.355, width: 0.116, depth: 0.048, thickness: 0.015,
        pointiness: 0.78, curlBack: 0.05, segU: 18, segV: 26,
        outerMat: earOuter, innerMat: earInner, tufts: 5, tuftMat: earInner
      });
      ear.position.set(s * 0.088, 1.782, 0.768);
      ear.rotation.set(0.16, s * 0.30, -s * 0.42);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.48 + s * 0.19, amp: 0.09, phase: s > 0 ? 0.1 : 1.4 });
    }

    // Short upright bristly horse-donkey crest mane + tiny dark forelock tuft
    const mRng = mulberry32(541);
    for (let i = 0; i < 32; i++) {
      const t = i / 31;
      const y0 = lerp(1.795, 1.362, t);
      const z0 = lerp(0.765, 0.365, t);
      const h = lerp(0.072, 0.118, Math.sin(Math.pow(t, 0.82) * Math.PI)) * (0.86 + mRng() * 0.26);
      const tilt = (mRng() - 0.5) * 0.028;
      root.add(createHairLock([
        [0, y0 - 0.024, z0],
        [tilt * 0.55, y0 + h * 0.55, z0 - h * 0.36],
        [tilt, y0 + h, z0 - h * 0.64]
      ], 0.019, 0.0038, darkHairMat, { tubularSegs: 10, radialSegs: 7, flatX: 0.66 }));
    }
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * 0.013;
      root.add(createHairLock([
        [ox, 1.805, 0.788],
        [ox * 1.15, 1.818, 0.848],
        [ox * 1.25, 1.762, 0.896]
      ], 0.012, 0.0022, darkHairMat, { tubularSegs: 8, radialSegs: 6 }));
    }

    // Dark leather work bridle halter & sturdy padded neck collar accent with brass rings
    const leatherMat = new THREE.MeshPhysicalMaterial({
      color: 0x382014, roughness: 0.50, clearcoat: 0.18, clearcoatRoughness: 0.52
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xcfa040, metalness: 0.86, roughness: 0.25 });

    // Padded oval work collar nestled cleanly around neck-shoulder base
    const collarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.504, 0.392),
      new THREE.Vector3(0.198, 1.292, 0.486),
      new THREE.Vector3(0.232, 1.122, 0.588),
      new THREE.Vector3(0, 0.928, 0.678),
      new THREE.Vector3(-0.232, 1.122, 0.588),
      new THREE.Vector3(-0.198, 1.292, 0.486)
    ], true);
    root.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(collarCurve, 48, 0.028, 12, true)), leatherMat));

    // Simple leather headstall halter: noseband, crownpiece, browband, cheekpieces
    const noseBandCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.584, 1.126),
      new THREE.Vector3(0.072, 1.522, 1.086),
      new THREE.Vector3(0.064, 1.462, 1.066),
      new THREE.Vector3(0, 1.430, 1.058),
      new THREE.Vector3(-0.064, 1.462, 1.066),
      new THREE.Vector3(-0.072, 1.522, 1.086)
    ], true);
    root.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(noseBandCurve, 34, 0.011, 8, true)), leatherMat));

    const crownCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.108, 1.662, 0.808),
      new THREE.Vector3(0.098, 1.786, 0.738),
      new THREE.Vector3(0, 1.836, 0.726),
      new THREE.Vector3(-0.098, 1.786, 0.738),
      new THREE.Vector3(-0.108, 1.662, 0.808)
    ], false);
    root.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(crownCurve, 28, 0.010, 8, false)), leatherMat));

    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.105, 1.735, 0.810),
      new THREE.Vector3(0.080, 1.778, 0.888),
      new THREE.Vector3(0, 1.800, 0.916),
      new THREE.Vector3(-0.080, 1.778, 0.888),
      new THREE.Vector3(-0.105, 1.735, 0.810)
    ], false);
    root.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(browCurve, 24, 0.009, 8, false)), leatherMat));

    const ringGeo = HP.raw(() => new HP.Orig.TorusGeometry(0.019, 0.0045, 8, 18));
    for (const s of [-1, 1]) {
      const cheekCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.108, 1.662, 0.808),
        new THREE.Vector3(s * 0.104, 1.592, 0.946),
        new THREE.Vector3(s * 0.074, 1.522, 1.086)
      ]);
      root.add(new THREE.Mesh(HP.raw(() => new HP.Orig.TubeGeometry(cheekCurve, 18, 0.0095, 8, false)), leatherMat));
      const cRing = new THREE.Mesh(ringGeo, brassMat);
      cRing.position.set(s * 0.077, 1.518, 1.088);
      cRing.rotation.y = Math.PI * 0.42;
      root.add(cRing);

      // Brass hame draft ring on side of work collar
      const hRing = new THREE.Mesh(HP.raw(() => new HP.Orig.TorusGeometry(0.025, 0.0055, 8, 20)), brassMat);
      hRing.position.set(s * 0.246, 1.168, 0.556);
      hRing.rotation.y = Math.PI * 0.45;
      root.add(hRing);
    }

    // Hanging brass collar pendant tag for subtle glint & motion
    const tagPivot = new THREE.Group();
    tagPivot.position.set(0, 0.900, 0.688);
    const tagRing = new THREE.Mesh(HP.raw(() => new HP.Orig.TorusGeometry(0.022, 0.005, 8, 18)), brassMat);
    tagRing.position.y = -0.022;
    tagPivot.add(tagRing);
    root.add(tagPivot);
    idleParts.push({ mesh: tagPivot, axis: "z", base: 0, freq: 1.6, amp: 0.08, phase: 0.5 });

    // Slender tail with lush tufted dark switch at bottom half
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x4b2816, roughness: 0.82 });
    const tailPivot = addMultiStrandTail(
      root,
      [0, 1.245, -0.735],
      [[0, -0.40, -0.082], [0, -0.54, -0.095], [0, -0.70, -0.088], [0, -0.84, -0.076]],
      22, 0.017, 0.0026, darkHairMat,
      {
        spread: 0.032, switchTail: true, dockLen: 0.42, dockR0: 0.030, dockR1: 0.014, dockMat,
        dockPts: [[0, 0.01, 0.025], [0, -0.10, -0.050], [0, -0.26, -0.075], [0, -0.42, -0.082]],
        tubularSegs: 16, radialSegs: 8, seed: 557
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.38, amp: 0.13, phase: 0.7 });

    // Four neat sturdy equine hooves
    const hoofMat = makeHornMat(0x262220, 0.36);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x302119, roughness: 0.84 });
    addEquineHoof(root,  0.144,  0.472 + fShiftR, 0.048, hoofH, hoofMat, bandMat);
    addEquineHoof(root, -0.144,  0.472 + fShiftL, 0.048, hoofH, hoofMat, bandMat);
    addEquineHoof(root,  0.148, -0.514 + hShiftR, 0.048, hoofH, hoofMat, bandMat);
    addEquineHoof(root, -0.148, -0.514 + hShiftL, 0.048, hoofH, hoofMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. LLAMA (Lama glama) — Tall Dignified Silhouette + Banana Ears + Fleece
  // =========================================================================
  function buildLlama() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.036, fShiftL = -0.034;
    const hShiftR = -0.034, hShiftL = 0.036;
    const padY = GROUND_Y + 0.044; // ankle radius 0.028 -> pad flush at GROUND_Y
    const eyeX = 0.074, eyeY = 2.005, eyeZ = 0.518, eyeR = 0.0245;

    // Shared saddle-brown / cinnamon patchy pinto mask unifying SDF base & wool rosettes
    function llamaPatchMask(x, y, z) {
      const w = (fbm3(x * 2.4 + 4.1, y * 2.2 - 1.3, z * 2.4 + 2.7, 3) - 0.5) * 0.24;
      const saddleR = Math.exp(-(((z + 0.03 + w * 0.6) / 0.30) ** 2 + ((y - 1.18 + w * 0.5) / 0.24) ** 2)) * smoothstep(clamp((x + 0.14) * 3.8, 0, 1));
      const saddleL = Math.exp(-(((z - 0.10 - w * 0.5) / 0.26) ** 2 + ((y - 1.20 + w * 0.4) / 0.23) ** 2)) * smoothstep(clamp((-x + 0.16) * 3.8, 0, 1));
      const neckPatch = Math.exp(-(((y - 1.56 + w * 0.65) / 0.20) ** 2 + ((z - 0.36) / 0.19) ** 2));
      const hipSplash = Math.exp(-(((z + 0.42 + w * 0.4) / 0.20) ** 2 + ((y - 1.09) / 0.22) ** 2)) * smoothstep(clamp((-x + 0.18) * 3.2, 0, 1));
      const raw = saddleR * 0.96 + saddleL * 0.88 + neckPatch * 0.85 + hipSplash * 0.82;
      return smoothstep(clamp((raw - 0.44) * 7.5, 0, 1));
    }

    // Thick layered fleece core across torso, upright high-carried neck & upper thighs
    function llamaFleeceSDF(px, py, pz) {
      const ax = Math.abs(px);
      let d = sdEllipsoid(px, py, pz, 0, 1.135, -0.05, 0.248, 0.238, 0.475);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.132, 0.25, 0.215, 0.218, 0.225), 0.11);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 1.158, -0.35, 0.228, 0.220, 0.235), 0.11);
      // Tall graceful upright high-carried neck
      const neck = sdChain(px, py, pz, [
        [0, 1.22, 0.31, 0.168],
        [0, 1.48, 0.352, 0.128],
        [0, 1.74, 0.386, 0.106],
        [0, 1.94, 0.415, 0.094]
      ], 0.075, 0.88);
      d = smin(d, neck, 0.105);
      // Soft wool pantaloons on upper shoulders & thighs tapering before sleek knees
      d = smin(d, sdRoundCone(ax, py, pz, 0.132, 0.985, 0.255, 0.130, 0.785, 0.248, 0.096, 0.062), 0.065);
      d = smin(d, sdRoundCone(ax, py, pz, 0.138, 1.005, -0.335, 0.134, 0.795, -0.375, 0.108, 0.066), 0.068);
      const puffs = ridged3(px * 6.8 + 1.5, py * 6.8, pz * 6.8, 2);
      d -= (puffs - 0.44) * 0.032;
      return d;
    }

    function llamaSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      let d = llamaFleeceSDF(px, py, pz);

      // Longer straighter aristocratic llama head & muzzle (distinct from short-faced alpaca!)
      let head = sdEllipsoidRotX(px, py, pz, 0, 2.012, 0.462, 0.092, 0.094, 0.122, 0.16);
      head = smin(head, sdEllipsoid(px, py, pz, 0, 2.078, 0.442, 0.074, 0.044, 0.072), 0.036);
      // Sleek cheekbones
      head = smin(head, sdEllipsoid(ax, py, pz, 0.056, 1.968, 0.488, 0.042, 0.050, 0.068), 0.036);
      // Elongated straight dignified nasal bridge
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 1.988, 0.525, 0, 1.922, 0.728, 0.068, 0.040, 0.88), 0.034);
      // Sculpted split upper lip pads (camelid prehensile lip contour)
      head = smin(head, sdEllipsoid(ax, py, pz, 0.021, 1.914, 0.744, 0.027, 0.025, 0.030), 0.013);
      // Neat tucked lower jaw & chin
      head = smin(head, sdRoundCone(px, py, pz, 0, 1.918, 0.515, 0, 1.882, 0.718, 0.052, 0.028), 0.024);
      // Crisp supraorbital rim & eye orbits
      head = smin(head, sdCapsule(ax, py, pz, 0.045, 2.046, 0.488, 0.078, 2.038, 0.528, 0.018), 0.018);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.005, eyeY, eyeZ + 0.006, eyeR * 1.14), 0.013);
      // Distinct vertical split upper-lip philtrum cleft + high slit nostrils + aloof mouth line
      head = smax(head, -sdCapsule(px, py, pz, 0, 1.888, 0.772, 0, 1.938, 0.770, 0.0062), 0.0045);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.022, 1.942, 0.752, 0.0085, 0.0068, 0.018), 0.0045);
      head = smax(head, -sdCapsule(ax, py, pz, 0.0, 1.894, 0.756, 0.038, 1.908, 0.678, 0.0052), 0.0045);
      d = smin(d, head, 0.042);

      // Sleek slender short-furred lower front legs
      const fl = sdChain(ax, py, pz, [
        [0.130, 0.815, 0.250 + fz * 0.28, 0.058],
        [0.128, 0.605, 0.242 + fz * 0.58, 0.040],
        [0.124, 0.395, 0.248 + fz * 0.88, 0.030],
        [0.122, 0.245, 0.242 + fz, 0.027],
        [0.122, padY, 0.264 + fz, 0.026]
      ], 0.020, 0.94);
      d = smin(d, fl, 0.044);

      // Sleek slender short-furred lower hind legs with crisp angled camelid hock
      const hl = sdChain(ax, py, pz, [
        [0.134, 0.815, -0.365 + hz * 0.28, 0.062],
        [0.130, 0.625, -0.438 + hz * 0.58, 0.042],
        [0.126, 0.425, -0.408 + hz * 0.88, 0.031],
        [0.124, 0.248, -0.396 + hz, 0.028],
        [0.124, padY, -0.376 + hz, 0.026]
      ], 0.022, 0.92);
      d = smin(d, hl, 0.046);

      return d;
    }

    const colIvory    = hexToRgb01(0xf3ead9);
    const colCreamSh  = hexToRgb01(0xd9cbb2);
    const colCinn     = hexToRgb01(0x9b552e);
    const colSaddle   = hexToRgb01(0x6e371b);
    const colFaceLite = hexToRgb01(0xf0e5d4);
    const colMuzzle   = hexToRgb01(0x524036);

    const bounds = { min: [-0.31, padY - 0.032, -0.62], max: [0.31, 2.15, 0.79] };
    const bodyGeo = HP.buildSDFMesh(llamaSDF, bounds, {
      resolution: 124,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 8.5, y * 8.5, z * 8.5, 2);
        const light = smoothstep(clamp(ny * 0.46 + 0.54 + (n - 0.5) * 0.20, 0, 1));
        const cream = [lerp(colCreamSh[0], colIvory[0], light), lerp(colCreamSh[1], colIvory[1], light), lerp(colCreamSh[2], colIvory[2], light)];
        const brown = [lerp(colSaddle[0], colCinn[0], light), lerp(colSaddle[1], colCinn[1], light), lerp(colSaddle[2], colCinn[2], light)];
        const patch = llamaPatchMask(x, y, z) * smoothstep(clamp((y - 0.72) * 8, 0, 1)) * smoothstep(clamp((0.50 - z) * 10, 0, 1));
        mixRGB(out, cream, brown, patch);

        // Sleek short-furred face with refined cinnamon cheek mark & dark taupe split muzzle
        const faceT = smoothstep(clamp((z - 0.47) * 15, 0, 1)) * smoothstep(clamp((y - 1.84) * 14, 0, 1));
        mixRGB(out, out, colFaceLite, faceT * 0.76);
        const cheekPatch = Math.exp(-(((ax - 0.055) / 0.045) ** 2 + ((y - 1.98) / 0.048) ** 2 + ((z - 0.55) / 0.075) ** 2));
        mixRGB(out, out, colCinn, cheekPatch * 0.56);
        const muzT = smoothstep(clamp((z - 0.675) * 20, 0, 1)) * smoothstep(clamp((1.99 - y) * 14, 0, 1));
        mixRGB(out, out, colMuzzle, muzT * 0.84);
        // Subtle warm-taupe tint on front of sleek lower legs
        mixRGB(out, out, colCreamSh, smoothstep(clamp((0.68 - y) * 5, 0, 1)) * 0.42);
      }
    });

    const baseMat = makeSculptCoatMat("wool", {
      repX: 9, repY: 9, normalScale: 0.46, sheen: 0.70, sheenColor: 0xfff5e4
    });
    root.add(new THREE.Mesh(bodyGeo, baseMat));

    // Thick layered plush fleece blanket over torso, upright neck & upper thighs (leaving face & lower legs sleek)
    const woolMat = makeSculptCoatMat("wool", {
      color: 0xffffff, vertexColors: false, repX: 4, repY: 4, normalScale: 0.52,
      sheen: 0.80, sheenRoughness: 0.88, sheenColor: 0xfff6e6
    });
    const woolInst = scatterWoolOnSDF(
      llamaFleeceSDF,
      { min: [-0.30, 0.76, -0.56], max: [0.30, 1.96, 0.50] },
      275,
      [0.046, 0.076],
      woolMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const s = clamp(0.84 + ny * 0.13 + (rnd - 0.5) * 0.10, 0.72, 1.02);
        const p = llamaPatchMask(x, y, z);
        const rC = lerp(0.95, 0.58, p) * s;
        const gC = lerp(0.905, 0.32, p) * s;
        const bC = lerp(0.825, 0.175, p) * s;
        col.setRGB(clamp(rC, 0, 1), clamp(gC, 0, 1), clamp(bC, 0, 1)).convertSRGBToLinear();
      },
      (x, y, z) => y > 0.79 && z < 0.465 && !(y > 1.88 && z > 0.415),
      841
    );
    if (woolInst) root.add(woolInst);

    // Modest soft wool crest tuft strictly at back nape (keeps sleek llama face dignified & visible)
    const woolGeo = getWoolLockGeo();
    const lRng = mulberry32(853);
    const creamWoolMat = new THREE.MeshPhysicalMaterial({ color: 0xf1e7d5, roughness: 0.90, sheen: 0.76, sheenColor: 0xfff7e8 });
    const cinnWoolMat = new THREE.MeshPhysicalMaterial({ color: 0x8f4d28, roughness: 0.90, sheen: 0.72, sheenColor: 0xe3b896 });
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const m = new THREE.Mesh(woolGeo, creamWoolMat);
      m.position.set((lRng() - 0.5) * 0.06, 2.045 - t * 0.09, 0.395 - t * 0.045);
      const sc = 0.030 + lRng() * 0.016;
      m.scale.set(sc, sc * 0.88, sc);
      m.rotation.set(lRng() * 6, lRng() * 6, lRng() * 6);
      root.add(m);
    }

    // Iconic arched fluffy curving camelid plume tail (rises briefly out from rump then arcs gracefully down)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 1.196, -0.570);
    const tailArchPts = [
      [0, 0.01, 0.02],
      [0, 0.065, -0.075],
      [0, 0.025, -0.155],
      [0, -0.105, -0.195],
      [0, -0.255, -0.175]
    ];
    tailPivot.add(new THREE.Mesh(createTaperedLimb(tailArchPts, 0.034, 0.016, 14, 10), cinnWoolMat));
    const tailCurve = new THREE.CatmullRomCurve3(tailArchPts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const pt = tailCurve.getPointAt(t);
      const m = new THREE.Mesh(woolGeo, t < 0.62 ? cinnWoolMat : creamWoolMat);
      m.position.set(pt.x + (lRng() - 0.5) * 0.042, pt.y + (lRng() - 0.5) * 0.028, pt.z - 0.012);
      const sc = 0.038 + Math.sin(t * Math.PI) * 0.024;
      m.scale.set(sc * 0.95, sc * 0.95, sc * 1.12);
      m.rotation.set(lRng() * 6, lRng() * 6, lRng() * 6);
      tailPivot.add(m);
    }
    root.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 1.55, amp: 0.14, phase: 0.6 });

    // Soulful dark expressive eyes with long curved lashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x26160b, { lidColor: 0x45352c, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.02, s * 0.98, 0);
      root.add(eye);
    }

    // Iconic tall inward-curving BANANA-SHAPED llama ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x8a4b28, roughness: 0.84 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xe6d6c0, roughness: 0.86 });
    const earLen = 0.258;
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: earLen, width: 0.082, depth: 0.038, thickness: 0.013,
        pointiness: 0.72, curlBack: -0.10, segU: 16, segV: 26,
        outerMat: earOuter, innerMat: earInner, tufts: 4, tuftMat: creamWoolMat
      });
      // Gracefully curve pinna shells, helix rim & tufts inward toward midline like twin bananas
      ear.traverse((child) => {
        if (!child.isMesh || !child.geometry) return;
        const p = child.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const py = p.getY(i);
          const v = clamp(py / earLen, 0, 1);
          const outwardBelly = s * Math.sin(v * Math.PI) * 0.018;
          const inwardHook = -s * Math.pow(v, 1.82) * 0.082;
          p.setX(i, p.getX(i) + outwardBelly + inwardHook);
          p.setZ(i, p.getZ(i) + Math.pow(v, 2.0) * 0.022);
        }
        p.needsUpdate = true;
        child.geometry.computeVertexNormals();
      });
      ear.position.set(s * 0.062, 2.078, 0.422);
      ear.rotation.set(0.10, s * 0.22, -s * 0.14);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "x", base: ear.rotation.x, freq: 1.75 + s * 0.2, amp: 0.085, phase: s > 0 ? 0.3 : 1.6 });
    }

    // Authentic dual-toed padded camelid feet with curved dark keratin toenails seated flush on GROUND_Y
    const padMat = new THREE.MeshStandardMaterial({ color: 0x5c4d41, roughness: 0.86 });
    const nailMat = makeHornMat(0x251f1c, 0.36);
    const toeGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.021, 16, 12));
    const nailGeo = createHorn([[0, 0.024, 0.016], [0, 0.016, 0.039], [0, 0.005, 0.052]], 0.010, 0.003, nailMat, { tubularSegs: 10, radialSegs: 10 }).geometry;
    [
      [0.122,  0.264 + fShiftR], [-0.122,  0.264 + fShiftL],
      [0.124, -0.376 + hShiftR], [-0.124, -0.376 + hShiftL]
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Group();
      foot.position.set(fx, GROUND_Y, fz);
      for (const s of [-1, 1]) {
        const pad = new THREE.Mesh(toeGeo, padMat);
        pad.scale.set(0.84, 0.72, 1.54);
        pad.position.set(s * 0.0155, 0.0152, 0.012);
        foot.add(pad);
        const nail = new THREE.Mesh(nailGeo, nailMat);
        nail.position.set(s * 0.0155, 0.001, 0.006);
        foot.add(nail);
      }
      root.add(foot);
    });

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 6. LAMB (Ovis aries) — Long Knobby Baby Legs + Plush Curly Wool + Clear Ears
  // =========================================================================
  function buildLamb() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.028, fShiftL = -0.024;
    const hShiftR = -0.024, hShiftL = 0.028;
    const hoofH = 0.042;
    const footY = GROUND_Y + 0.038; // pastern radius 0.018 -> stays well inside tiny black hoof

    const eyeX = 0.066, eyeY = 0.778, eyeZ = 0.456, eyeR = 0.022;

    // Dedicated puffy lamb fleece core stopping cleanly behind temples/ears so ears protrude boldly
    function lambFleeceSDF(px, py, pz) {
      let d = sdEllipsoid(px, py, pz, 0, 0.605, -0.02, 0.184, 0.168, 0.285);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.618, 0.155, 0.164, 0.155, 0.165), 0.088);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.615, -0.195, 0.172, 0.156, 0.165), 0.088);
      // Cozy plush short upright neck wool collar stopping behind ear line (z ~ 0.31)
      const neck = sdRoundCone(px, py, pz, 0, 0.665, 0.185, 0, 0.768, 0.312, 0.134, 0.098);
      d = smin(d, neck, 0.072);
      const curl = ridged3(px * 9.5 + 0.8, py * 9.5, pz * 9.5, 2);
      d -= (curl - 0.42) * 0.026;
      return d;
    }

    function lambSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      let d = lambFleeceSDF(px, py, pz);

      // Sweet sleek velvety lamb head thrust cleanly clear of fleece collar
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.785, 0.418, 0.084, 0.086, 0.098, 0.24);
      head = smin(head, sdSphere(px, py, pz, 0, 0.836, 0.402, 0.068), 0.036);
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 0.758, 0.456, 0, 0.712, 0.568, 0.060, 0.039, 0.90), 0.030);
      // Soft velvety rounded baby muzzle & chin
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.706, 0.578, 0.044, 0.035, 0.034, 0.22), 0.020);
      head = smin(head, sdSphere(px, py, pz, 0, 0.680, 0.558, 0.028), 0.016);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.005, eyeY, eyeZ + 0.005, eyeR * 1.12), 0.013);
      // Delicate ovine Y-philtrum cleft & slit nostrils
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.019, 0.718, 0.602, 0.0085, 0.0065, 0.015), 0.0045);
      head = smax(head, -sdCapsule(px, py, pz, 0, 0.688, 0.608, 0, 0.712, 0.608, 0.005), 0.004);
      head = smax(head, -sdCapsule(ax, py, pz, 0.0, 0.688, 0.604, 0.026, 0.696, 0.586, 0.0045), 0.004);
      d = smin(d, head, 0.038);

      // Disproportionately long sturdy baby front legs with endearing knobby knees & fetlocks
      const fl = sdChain(ax, py, pz, [
        [0.098, 0.495, 0.168 + fz * 0.25, 0.042],
        [0.096, 0.365, 0.162 + fz * 0.58, 0.026],
        [0.094, 0.258, 0.165 + fz * 0.88, 0.020],
        [0.094, footY, 0.178 + fz, 0.018]
      ], 0.015, 0.94);
      d = smin(d, fl, 0.036);
      // Soft knobby baby knee & fetlock bulbs
      d = smin(d, sdSphere(ax, py, pz, 0.096, 0.358, 0.166 + fz * 0.60, 0.034), 0.014);
      d = smin(d, sdSphere(ax, py, pz, 0.094, 0.242, 0.164 + fz * 0.94, 0.025), 0.012);

      // Long sturdy baby hind legs with knobby hocks
      const hl = sdChain(ax, py, pz, [
        [0.102, 0.502, -0.195 + hz * 0.25, 0.048],
        [0.098, 0.378, -0.242 + hz * 0.58, 0.028],
        [0.096, 0.260, -0.222 + hz * 0.88, 0.021],
        [0.096, footY, -0.205 + hz, 0.018]
      ], 0.016, 0.92);
      d = smin(d, hl, 0.038);
      d = smin(d, sdSphere(ax, py, pz, 0.098, 0.382, -0.252 + hz * 0.58, 0.033), 0.014);
      d = smin(d, sdSphere(ax, py, pz, 0.096, 0.244, -0.222 + hz * 0.94, 0.025), 0.012);

      return d;
    }

    const woolBright = hexToRgb01(0xf9f5eb);
    const woolWarm   = hexToRgb01(0xe7decb);
    const faceCream  = hexToRgb01(0xd9c7ad); // soft dark-cream velvety lamb face
    const faceOat    = hexToRgb01(0xae967a); // warm toasted-oatmeal muzzle shading
    const noseRosy   = hexToRgb01(0xba8d84);
    const kneeShade  = hexToRgb01(0xbfa98e);

    const bounds = { min: [-0.24, footY - 0.024, -0.36], max: [0.24, 0.93, 0.63] };
    const bodyGeo = HP.buildSDFMesh(lambSDF, bounds, {
      resolution: 116,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 11, y * 11, z * 11, 2);
        const topknot = smoothstep(clamp((y - 0.835 + (n - 0.5) * 0.02) * 32, 0, 1)) * smoothstep(clamp((0.44 - z) * 20, 0, 1));
        const isFace = smoothstep(clamp((z - 0.345 + (n - 0.5) * 0.03) * 24, 0, 1)) * (1 - topknot);
        const isLeg = smoothstep(clamp((0.478 - y + (n - 0.5) * 0.035) * 22, 0, 1));
        const skinT = clamp(isFace + isLeg, 0, 1);

        const lVal = smoothstep(clamp(ny * 0.48 + 0.55 + (n - 0.5) * 0.20, 0, 1));
        const wCol = [lerp(woolWarm[0], woolBright[0], lVal), lerp(woolWarm[1], woolBright[1], lVal), lerp(woolWarm[2], woolBright[2], lVal)];
        const fCol = [lerp(faceOat[0], faceCream[0], clamp(ny * 0.45 + 0.62, 0, 1)), lerp(faceOat[1], faceCream[1], clamp(ny * 0.45 + 0.62, 0, 1)), lerp(faceOat[2], faceCream[2], clamp(ny * 0.45 + 0.62, 0, 1))];
        mixRGB(out, wCol, fCol, skinT);

        // Soft toasted muzzle & faint rosy nose tip
        mixRGB(out, out, faceOat, smoothstep(clamp((z - 0.525) * 26, 0, 1)) * 0.58);
        const noseTipD = Math.hypot(ax / 0.032, (y - 0.714) / 0.024, (z - 0.602) / 0.026);
        mixRGB(out, out, noseRosy, smoothstep(clamp(1.0 - noseTipD, 0, 1)) * 0.58);
        // Subtle darker velvet tint over knobby baby knees
        const kneeD = Math.abs(y - 0.36);
        mixRGB(out, out, kneeShade, smoothstep(clamp((0.048 - kneeD) * 24, 0, 1)) * isLeg * 0.42);
      }
    });

    const baseMat = makeSculptCoatMat("wool", {
      repX: 9, repY: 9, normalScale: 0.54, sheen: 0.76, sheenColor: 0xfffaf0
    });
    root.add(new THREE.Mesh(bodyGeo, baseMat));

    // Ultra-plush fluffy curly creamy-white wool rosettes (strict ear & face clearance!)
    const woolMat = makeSculptCoatMat("wool", {
      color: 0xffffff, vertexColors: false, repX: 4, repY: 4, normalScale: 0.50,
      sheen: 0.84, sheenRoughness: 0.90, sheenColor: 0xfffbf2
    });
    const woolInst = scatterWoolOnSDF(
      lambFleeceSDF,
      { min: [-0.24, 0.43, -0.36], max: [0.24, 0.86, 0.37] },
      268,
      [0.038, 0.062],
      woolMat,
      (x, y, z, nx, ny, nz, rnd, col) => {
        const shade = clamp(0.87 + ny * 0.12 + (rnd - 0.5) * 0.08, 0.76, 1.01);
        col.setRGB(clamp(shade * 0.975, 0, 1), clamp(shade * 0.955, 0, 1), clamp(shade * 0.905, 0, 1)).convertSRGBToLinear();
      },
      (x, y, z) => {
        if (y <= 0.455 || z >= 0.335) return false;
        const earClear = Math.hypot(Math.abs(x) - 0.078, y - 0.798, z - 0.398);
        return earClear > 0.115;
      },
      641
    );
    if (woolInst) root.add(woolInst);

    // Tiny adorable fluffy curly crown tuft centered strictly between the protruding ears
    const woolGeo = getWoolLockGeo();
    const sRng = mulberry32(653);
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xf7f2e6, roughness: 0.92, sheen: 0.80, sheenColor: 0xfffcf4 });
    for (let i = 0; i < 13; i++) {
      const a = sRng() * Math.PI * 2;
      const rr = Math.sqrt(sRng()) * 0.052;
      const m = new THREE.Mesh(woolGeo, capMat);
      m.position.set(Math.cos(a) * rr, 0.868 + (1 - rr / 0.055) * 0.026, 0.395 + Math.sin(a) * rr * 0.95);
      const sc = 0.025 + sRng() * 0.015;
      m.scale.set(sc * 1.1, sc * 0.84, sc * 1.1);
      m.rotation.set(sRng() * 6, sRng() * 6, sRng() * 6);
      root.add(m);
    }

    // Cute thick woolly wagging lamb tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.648, -0.344);
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const m = new THREE.Mesh(woolGeo, capMat);
      m.position.set((sRng() - 0.5) * 0.036, -t * 0.215, -0.025 - Math.sin(t * Math.PI * 0.85) * 0.048 - t * 0.022);
      const sc = 0.036 + Math.sin(t * Math.PI) * 0.014 - t * 0.008;
      m.scale.set(sc, sc * 0.95, sc);
      m.rotation.set(sRng() * 6, sRng() * 6, sRng() * 6);
      tailPivot.add(m);
    }
    root.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 3.05, amp: 0.22, phase: 0.4 });

    // Big bright warm hazel-amber glossy baby eyes with horizontal pupils
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x8f662f, { lidColor: 0x6b5644, pupilType: "horizontal", lashes: true, scleraColor: 0xf4ede0 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.02, s * 0.98, 0);
      root.add(eye);
    }

    // Drooping flared dark-cream velvety ears (attached cleanly ahead of fleece so they clearly protrude!)
    const earOuter = new THREE.MeshStandardMaterial({ color: 0xcab69c, roughness: 0.80 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xe6bfb2, roughness: 0.74 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.162, width: 0.086, depth: 0.032, thickness: 0.010,
        pointiness: 0.54, curlBack: 0.04, segU: 16, segV: 20,
        outerMat: earOuter, innerMat: earInner
      });
      ear.position.set(s * 0.078, 0.798, 0.398);
      ear.rotation.set(0.48, s * 0.14, -s * 1.54);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 2.25 + s * 0.18, amp: 0.095, phase: s > 0 ? 0.2 : 1.8 });
    }

    // Tiny glossy black cloven hooves
    const hoofMat = makeHornMat(0x161414, 0.24);
    const dewMat = makeHornMat(0x231f1f, 0.32);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x9b866f, roughness: 0.84 });
    addClovenHoof(root,  0.094,  0.178 + fShiftR, 0.025, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.094,  0.178 + fShiftL, 0.025, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root,  0.096, -0.205 + hShiftR, 0.025, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.096, -0.205 + hShiftL, 0.025, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 7. CALF (Bos taurus) — Oversized Blocky Head + Knobby Legs + Holstein Coat
  // =========================================================================
  function buildCalf() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.036, fShiftL = -0.032;
    const hShiftR = -0.032, hShiftL = 0.036;
    const hoofH = 0.056;
    const footY = GROUND_Y + 0.050; // pastern radius 0.026 -> stays cleanly above GROUND_Y

    const eyeX = 0.098, eyeY = 0.946, eyeZ = 0.692, eyeR = 0.0285;

    function calfSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // High delicate slender young dairy torso (tucked abdomen, no deep adult rumen)
      let d = sdEllipsoid(px, py, pz, 0, 0.728, -0.02, 0.198, 0.186, 0.415);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.698, 0.255, 0.168, 0.172, 0.185), 0.095);
      // High delicate withers crest & slender roofline rising gently to playful baby rump
      d = smin(d, sdCapsule(px, py, pz, 0, 0.908, 0.245, 0, 0.876, -0.04, 0.078), 0.105);
      d = smin(d, sdCapsule(px, py, pz, 0, 0.876, -0.04, 0, 0.902, -0.35, 0.078), 0.105);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.768, -0.32, 0.186, 0.166, 0.205), 0.095);
      // Slight angular juvenile shoulders & thighs
      d = smin(d, sdRoundCone(ax, py, pz, 0.118, 0.865, 0.215, 0.136, 0.658, 0.295 + fz * 0.25, 0.074, 0.088), 0.08);
      d = smin(d, sdRoundCone(ax, py, pz, 0.122, 0.805, -0.305, 0.132, 0.595, -0.295 + hz * 0.28, 0.092, 0.078), 0.08);

      // Curious slender upright-angled juvenile neck with tiny soft baby dewlap
      const neck = sdChain(px, py, pz, [
        [0, 0.798, 0.305, 0.132],
        [0, 0.868, 0.435, 0.112],
        [0, 0.928, 0.558, 0.102]
      ], 0.068, 0.80);
      d = smin(d, neck, 0.088);
      d = smin(d, sdTaperedLimbSeg(px, py, pz, 0, 0.625, 0.325, 0, 0.818, 0.545, 0.048, 0.028, 0.38), 0.052);

      // Adorable oversized blocky domed Holstein calf head
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.938, 0.642, 0.122, 0.122, 0.134, 0.32);
      // Prominent broad round domed baby forehead & poll
      head = smin(head, sdEllipsoid(px, py, pz, 0, 1.032, 0.606, 0.104, 0.064, 0.082), 0.048);
      // Soft blocky cheeks
      head = smin(head, sdEllipsoid(ax, py, pz, 0.084, 0.866, 0.635, 0.056, 0.068, 0.082), 0.048);
      // Shorter blocky baby nasal bridge
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.908, 0.692, 0, 0.816, 0.842, 0.092, 0.072), 0.044);
      // Wide soft pillowy pink-grey calf muzzle pad
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.805, 0.868, 0.090, 0.065, 0.060, 0.26), 0.036);
      // Cute tucked lower jaw & chin lip
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.752, 0.826, 0.064, 0.036, 0.072, 0.20), 0.028);
      // Gentle expressive brow cushions & eye sockets
      head = smin(head, sdCapsule(ax, py, pz, 0.058, 0.985, 0.652, 0.106, 0.974, 0.706, 0.024), 0.024);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.008, eyeY, eyeZ + 0.007, eyeR * 1.15), 0.017);
      // Wide soft damp nostrils & sweet calf mouth
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.048, 0.822, 0.916, 0.020, 0.015, 0.024), 0.009);
      head = smax(head, -sdCapsule(px, py, pz, -0.058, 0.772, 0.904, 0.058, 0.772, 0.904, 0.0078), 0.0065);
      d = smin(d, head, 0.052);

      // Slender long knobby juvenile front legs
      const fl = sdChain(ax, py, pz, [
        [0.126, 0.658, 0.285 + fz * 0.25, 0.062],
        [0.122, 0.515, 0.268 + fz * 0.55, 0.041],
        [0.118, 0.398, 0.282 + fz * 0.85, 0.032], // knee region
        [0.116, 0.268, 0.278 + fz, 0.025],        // slim cannon
        [0.116, footY, 0.298 + fz, 0.025]         // pastern
      ], 0.020, 0.92);
      d = smin(d, fl, 0.042);
      // Endearing knobby calf knees & fetlocks
      d = smin(d, sdSphere(ax, py, pz, 0.118, 0.402, 0.288 + fz * 0.85, 0.042), 0.016);
      d = smin(d, sdSphere(ax, py, pz, 0.116, 0.258, 0.276 + fz, 0.034), 0.014);

      // Slender long knobby hind legs with crisp angled hocks
      const hl = sdChain(ax, py, pz, [
        [0.128, 0.618, -0.295 + hz * 0.28, 0.068],
        [0.124, 0.502, -0.348 + hz * 0.55, 0.044],
        [0.122, 0.415, -0.406 + hz * 0.85, 0.034], // hock
        [0.120, 0.272, -0.382 + hz, 0.026],        // hind cannon
        [0.120, footY, -0.360 + hz, 0.025]         // pastern
      ], 0.022, 0.90);
      d = smin(d, hl, 0.045);
      d = smin(d, sdSphere(ax, py, pz, 0.122, 0.424, -0.422 + hz * 0.85, 0.038), 0.016);
      d = smin(d, sdSphere(ax, py, pz, 0.120, 0.260, -0.386 + hz, 0.034), 0.014);

      d += (fbm3(px * 12, py * 12, pz * 12, 2) - 0.5) * 0.0028;
      return d;
    }

    const colWhite    = hexToRgb01(0xf5f1e8);
    const colCream    = hexToRgb01(0xe6dfd0);
    const colBlack    = hexToRgb01(0x1b1d22);
    const colSlate    = hexToRgb01(0x2f333c);
    const colMuzPink  = hexToRgb01(0xd9a7a8);
    const colMuzGrey  = hexToRgb01(0xb39196);
    const colNostril  = hexToRgb01(0x63464b);

    const bounds = { min: [-0.24, footY - 0.03, -0.55], max: [0.24, 1.13, 0.95] };
    const bodyGeo = HP.buildSDFMesh(calfSDF, bounds, {
      resolution: 132,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const wx = x + (fbm3(x * 3.0 + 1.8, y * 3.0, z * 3.0, 3) - 0.5) * 0.22;
        const wy = y + (fbm3(x * 3.0, y * 3.0 + 5.2, z * 3.0, 3) - 0.5) * 0.20;
        const wz = z + (fbm3(x * 3.0, y * 3.0, z * 3.0 + 9.4, 3) - 0.5) * 0.22;
        const nP = fbm3(wx * 2.1 + 0.6, wy * 2.2 - 0.8, wz * 1.9 + 1.5, 3);

        // Crisp high-contrast black-and-white Holstein calf blotches
        const rightBlot = Math.exp(-(((z + 0.02) / 0.18) ** 2 + ((y - 0.74) / 0.16) ** 2)) * smoothstep(clamp((x + 0.06) * 5.5, 0, 1));
        const leftBlotA = Math.exp(-(((z - 0.14) / 0.15) ** 2 + ((y - 0.75) / 0.15) ** 2)) * smoothstep(clamp((-x + 0.08) * 5.5, 0, 1));
        const leftBlotB = Math.exp(-(((z + 0.22) / 0.14) ** 2 + ((y - 0.77) / 0.14) ** 2)) * smoothstep(clamp((-x + 0.08) * 5.5, 0, 1));
        const rumpCap   = Math.exp(-Math.pow((z + 0.40) / 0.13, 2)) * smoothstep(clamp((y - 0.65) * 5.0, 0, 1));
        const neckPatch = Math.exp(-(((z - 0.34) / 0.13) ** 2 + ((y - 0.82) / 0.14) ** 2)) * 0.78;
        const headSides = smoothstep(clamp((z - 0.52) * 7.5, 0, 1)) * 0.92;

        let isBlack = clamp((nP - 0.48) * 1.15 + rightBlot * 0.96 + leftBlotA * 0.92 + leftBlotB * 0.86 + rumpCap * 0.82 + neckPatch + headSides, 0, 1);
        isBlack = smoothstep(clamp((isBlack - 0.48) * 18, 0, 1));

        // Charming wide white Holstein diamond blaze down forehead to muzzle
        const blazeW = 0.044 * (1.0 - clamp((0.92 - y) * 2.2, -0.32, 0.45));
        const blaze = smoothstep(clamp((blazeW - ax) * 58, 0, 1))
          * smoothstep(clamp((z - 0.66) * 14, 0, 1))
          * smoothstep(clamp((1.055 - y) * 18, 0, 1));
        isBlack *= (1.0 - blaze);

        // Tall clean milk-white juvenile stockings
        const sock = smoothstep(clamp((0.52 - y + (nP - 0.5) * 0.08) * 18, 0, 1));
        isBlack *= (1.0 - sock);

        const fv = (noise3(x * 30, y * 30, z * 30) - 0.5) * 0.036;
        const wCol = [lerp(colCream[0], colWhite[0], clamp(ny * 0.45 + 0.62, 0, 1)) + fv, lerp(colCream[1], colWhite[1], clamp(ny * 0.45 + 0.62, 0, 1)) + fv, lerp(colCream[2], colWhite[2], clamp(ny * 0.45 + 0.62, 0, 1)) + fv];
        const bCol = [lerp(colBlack[0], colSlate[0], clamp(ny * 0.5 + 0.5, 0, 1)) + fv * 0.35, lerp(colBlack[1], colSlate[1], clamp(ny * 0.5 + 0.5, 0, 1)) + fv * 0.35, lerp(colBlack[2], colSlate[2], clamp(ny * 0.5 + 0.5, 0, 1)) + fv * 0.35];
        mixRGB(out, wCol, bCol, isBlack);

        // Wide soft damp pink-grey muzzle pad
        const muzT = smoothstep(clamp((z - 0.812 + (ny - 0.18) * 0.022) * 32, 0, 1));
        const greyTop = smoothstep(clamp((ny - 0.10) * 3.0, 0, 1)) * 0.58;
        const mCol = [lerp(colMuzPink[0], colMuzGrey[0], greyTop), lerp(colMuzPink[1], colMuzGrey[1], greyTop), lerp(colMuzPink[2], colMuzGrey[2], greyTop)];
        const nosD = Math.hypot(ax - 0.048, y - 0.822, z - 0.914);
        mixRGB(mCol, mCol, colNostril, smoothstep(clamp((0.028 - nosD) * 58, 0, 1)));
        mixRGB(out, out, mCol, muzT);

        out[0] = clamp(out[0], 0, 1);
        out[1] = clamp(out[1], 0, 1);
        out[2] = clamp(out[2], 0, 1);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 8, repY: 8, normalScale: 0.32, roughness: 0.86,
      sheen: 0.48, sheenRoughness: 0.66, sheenColor: 0xf8f4ec
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Big glossy soulful brown eyes with long delicate eyelashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x3a2112, { lidColor: 0x1d1a1c, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(-0.06, s * 1.02, 0);
      root.add(eye);
    }

    // Large outstretched velvety Holstein calf ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x1e2025, roughness: 0.78 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xe4aaa5, roughness: 0.72 });
    const fluffMat = new THREE.MeshStandardMaterial({ color: 0xf4efe5, roughness: 0.88 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.218, width: 0.120, depth: 0.044, thickness: 0.012,
        pointiness: 0.58, curlBack: 0.08, segU: 18, segV: 22,
        outerMat: earOuter, innerMat: earInner, tufts: 5, tuftMat: fluffMat
      });
      ear.position.set(s * 0.106, 0.985, 0.602);
      ear.rotation.set(0.42, s * 0.20, -s * 1.28);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 1.78 + s * 0.2, amp: 0.085, phase: s > 0 ? 0.1 : 1.6 });
    }

    // Stubby dark forehead horn-bud bumps
    const budMat = makeHornMat(0x2f2926, 0.44);
    for (const s of [-1, 1]) {
      root.add(createHorn([
        [s * 0.072, 1.032, 0.602],
        [s * 0.092, 1.058, 0.608],
        [s * 0.104, 1.076, 0.618]
      ], 0.020, 0.0085, budMat, { ridgeAmp: 0.03, ridgeFreq: 8, tubularSegs: 12, radialSegs: 12 }));
    }

    // Fluffy curly white-cream poll tuft crowning the domed forehead
    const cRng = mulberry32(271);
    for (let i = 0; i < 16; i++) {
      const ox = (cRng() - 0.5) * 0.095;
      const oz = (cRng() - 0.5) * 0.048;
      root.add(createHairLock([
        [ox, 1.062, 0.612 + oz],
        [ox * 1.18, 1.096 + cRng() * 0.022, 0.638 + oz],
        [ox * 1.32, 1.064, 0.678 + oz]
      ], 0.0125, 0.0020, fluffMat, { tubularSegs: 9, radialSegs: 6 }));
    }

    // Wispy swishing tufted baby tail
    const dockMat = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.84 });
    const tailPivot = addMultiStrandTail(
      root,
      [0, 0.868, -0.495],
      [[0, -0.32, -0.068], [0, -0.39, -0.076], [0, -0.47, -0.070]],
      15, 0.0125, 0.0020, fluffMat,
      {
        spread: 0.024, switchTail: true, dockLen: 0.34, dockR0: 0.020, dockR1: 0.009, dockMat,
        dockPts: [[0, 0.01, 0.02], [0, -0.07, -0.040], [0, -0.20, -0.062], [0, -0.34, -0.068]],
        tubularSegs: 12, radialSegs: 7, seed: 283
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.15, amp: 0.17, phase: 0.5 });

    // Small crisp black cloven hooves
    const hoofMat = makeHornMat(0x1f1c1c, 0.34);
    const dewMat = makeHornMat(0x2f2a29, 0.42);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe5ddd0, roughness: 0.84 });
    addClovenHoof(root,  0.116,  0.298 + fShiftR, 0.035, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.116,  0.298 + fShiftL, 0.035, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root,  0.120, -0.360 + hShiftR, 0.035, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.120, -0.360 + hShiftL, 0.035, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 8. GOAT KID (Capra aegagrus hircus) — Tri-Color Silky Coat (Zero Quills)
  // =========================================================================
  function buildGoatKid() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.040, fShiftL = -0.034;
    const hShiftR = -0.032, hShiftL = 0.038;
    const hoofH = 0.040;
    const footY = GROUND_Y + 0.036; // pastern radius 0.017 -> stays cleanly above GROUND_Y

    const eyeX = 0.056, eyeY = 0.788, eyeZ = 0.422, eyeR = 0.0205;

    function goatKidSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Playful compact sleek juvenile dairy-goat torso
      let d = sdEllipsoid(px, py, pz, 0, 0.542, -0.015, 0.128, 0.126, 0.272);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.535, 0.165, 0.108, 0.118, 0.128), 0.068);
      // Slight energetic high withers & nimble sloping rump
      d = smin(d, sdCapsule(px, py, pz, 0, 0.662, 0.162, 0, 0.642, -0.205, 0.056), 0.072);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.562, -0.205, 0.122, 0.116, 0.142), 0.068);
      d = smin(d, sdRoundCone(ax, py, pz, 0.074, 0.625, 0.145, 0.088, 0.488, 0.192 + fz * 0.26, 0.050, 0.056), 0.052);
      d = smin(d, sdRoundCone(ax, py, pz, 0.082, 0.582, -0.195, 0.088, 0.448, -0.198 + hz * 0.28, 0.064, 0.050), 0.054);

      // Lively slender upright neck
      const neck = sdChain(px, py, pz, [
        [0, 0.602, 0.202, 0.082],
        [0, 0.692, 0.278, 0.066],
        [0, 0.772, 0.348, 0.058]
      ], 0.048, 0.78);
      d = smin(d, neck, 0.062);

      // Curious dainty slightly dished baby caprine head
      let head = sdEllipsoidRotX(px, py, pz, 0, 0.788, 0.392, 0.068, 0.072, 0.086, 0.28);
      head = smin(head, sdSphere(px, py, pz, 0, 0.838, 0.376, 0.055), 0.030);
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 0.766, 0.428, 0, 0.718, 0.556, 0.050, 0.029, 0.84), 0.025);
      // Faint cute dished forehead stop
      head = smax(head, -sdEllipsoid(px, py, pz, 0, 0.805, 0.502, 0.044, 0.018, 0.032), 0.020);
      // Delicate soft muzzle & sleek chin (no shaggy adult beard)
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 0.714, 0.568, 0.034, 0.028, 0.030, 0.22), 0.016);
      head = smin(head, sdRoundCone(px, py, pz, 0, 0.728, 0.418, 0, 0.692, 0.548, 0.036, 0.020), 0.018);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.004, eyeY, eyeZ + 0.005, eyeR * 1.12), 0.011);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.015, 0.725, 0.588, 0.007, 0.0055, 0.013), 0.004);
      head = smax(head, -sdCapsule(ax, py, pz, 0.0, 0.698, 0.588, 0.024, 0.708, 0.560, 0.004), 0.0038);
      d = smin(d, head, 0.034);

      // Slender agile front baby legs
      const fl = sdChain(ax, py, pz, [
        [0.080, 0.488, 0.188 + fz * 0.26, 0.038],
        [0.078, 0.372, 0.180 + fz * 0.56, 0.024],
        [0.076, 0.326, 0.186 + fz * 0.84, 0.022], // trim knee
        [0.074, 0.232, 0.184 + fz, 0.017],        // nimble cannon
        [0.074, footY, 0.198 + fz, 0.0165]        // dainty pastern
      ], 0.013, 0.92);
      d = smin(d, fl, 0.028);

      // Slender agile hind legs built for leaping
      const hl = sdChain(ax, py, pz, [
        [0.084, 0.468, -0.205 + hz * 0.28, 0.044],
        [0.082, 0.365, -0.258 + hz * 0.56, 0.026],
        [0.080, 0.322, -0.282 + hz * 0.84, 0.023], // hock
        [0.078, 0.236, -0.258 + hz, 0.018],        // cannon
        [0.078, footY, -0.242 + hz, 0.0165]        // dainty pastern
      ], 0.014, 0.90);
      d = smin(d, hl, 0.030);
      d = smin(d, sdSphere(ax, py, pz, 0.080, 0.328, -0.292 + hz * 0.84, 0.018), 0.010);

      // Subtle tangent-combed silky horizontal coat flow relief (zero spiky protrusions!)
      d += (fbm3(px * 22, py * 19, pz * 6.5, 2) - 0.5) * 0.0020;
      return d;
    }

    const colWhite   = hexToRgb01(0xf7f2e8);
    const colCream   = hexToRgb01(0xecdec7);
    const colCaramel = hexToRgb01(0xcd8242);
    const colCarDeep = hexToRgb01(0xa45e27);
    const colChoc    = hexToRgb01(0x36241a);
    const colNose    = hexToRgb01(0x2f2521);

    const bounds = { min: [-0.18, footY - 0.022, -0.37], max: [0.18, 0.92, 0.61] };
    const bodyGeo = HP.buildSDFMesh(goatKidSDF, bounds, {
      resolution: 132,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const w = (fbm3(x * 4.4 + 2.3, y * 4.4, z * 4.4 + 6.7, 3) - 0.5) * 0.14;
        const silk = (noise3(x * 40, y * 34, z * 11) - 0.5) * 0.030; // sleek lengthwise combed shimmer
        const lVal = smoothstep(clamp(ny * 0.45 + 0.56, 0, 1));

        // Base warm golden caramel coat
        mixRGB(out, colCarDeep, colCaramel, lVal);

        // Bright creamy-white wide playful belly belt, flank splash & lower stockings
        const belt = Math.exp(-Math.pow((z + 0.01 + w * 0.7) / 0.14, 2)) * smoothstep(clamp((0.635 - y + x * 0.18 + w * 0.5) * 10, 0, 1));
        const bellyW = smoothstep(clamp((0.49 - y + w * 0.35) * 14, 0, 1));
        const chestBib = Math.exp(-(((z - 0.25) / 0.10) ** 2 + ((y - 0.54) / 0.11) ** 2)) * smoothstep(clamp((0.08 - ax) * 18, 0, 1));
        const whiteMask = smoothstep(clamp((clamp(belt * 0.95 + bellyW * 0.85 + chestBib * 0.82, 0, 1) - 0.46) * 14, 0, 1));
        const wCol = [lerp(colCream[0], colWhite[0], lVal), lerp(colCream[1], colWhite[1], lVal), lerp(colCream[2], colWhite[2], lVal)];
        mixRGB(out, out, wCol, whiteMask);

        // Crisp deep chocolate-espresso tri-color markings: shoulder/rump accent patch, dorsal ribbon, knees
        const dorsal = smoothstep(clamp((0.024 - ax) * 85, 0, 1)) * smoothstep(clamp((ny - 0.50) * 4, 0, 1)) * smoothstep(clamp((0.36 - z) * 10, 0, 1));
        const rumpAccent = Math.exp(-(((z + 0.24 + w * 0.4) / 0.11) ** 2 + ((y - 0.59) / 0.10) ** 2)) * 0.88;
        const neckCollar = Math.exp(-(((z - 0.19 + w * 0.3) / 0.09) ** 2 + ((y - 0.63) / 0.09) ** 2)) * smoothstep(clamp((x + 0.04) * 8, 0, 1)) * 0.80;
        const chocMask = smoothstep(clamp((clamp(dorsal + rumpAccent + neckCollar, 0, 1) - 0.50) * 14, 0, 1));
        mixRGB(out, out, colChoc, chocMask * 0.90);

        // Clean creamy-white charming alpine facial badger stripes flanking dark nose bridge
        const onFace = smoothstep(clamp((z - 0.41) * 18, 0, 1)) * smoothstep(clamp((y - 0.70) * 16, 0, 1));
        const faceStripe = Math.exp(-Math.pow((ax - 0.028) / 0.012, 2)) * smoothstep(clamp((ny + 0.1) * 3, 0, 1)) * onFace;
        const bridgeDark = smoothstep(clamp((0.017 - ax) * 95, 0, 1)) * smoothstep(clamp((ny - 0.15) * 4, 0, 1)) * onFace;
        mixRGB(out, out, colWhite, faceStripe * 0.92);
        mixRGB(out, out, colChoc, bridgeDark * 0.86);
        mixRGB(out, out, colNose, smoothstep(clamp((z - 0.558) * 36, 0, 1)) * 0.88);

        // Soft caramel-chocolate knee accent patches over white baby stockings
        const kneeMark = Math.exp(-Math.pow((y - 0.335) / 0.042, 2)) * smoothstep(clamp((nz + 0.1) * 3, 0, 1));
        mixRGB(out, out, colCarDeep, kneeMark * 0.65);

        out[0] = clamp(out[0] + silk, 0, 1);
        out[1] = clamp(out[1] + silk * 0.92, 0, 1);
        out[2] = clamp(out[2] + silk * 0.86, 0, 1);
      }
    });

    // Sleek velvet-sheen coat (zero spiky body quills!)
    const coatMat = makeSculptCoatMat("fur", {
      repX: 10, repY: 10, normalScale: 0.28, roughness: 0.80,
      sheen: 0.58, sheenRoughness: 0.58, sheenColor: 0xfff4e4
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Bright pale amber-gold glossy eyes with horizontal goat bar pupils
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0xdfb13b, { lidColor: 0x2a2019, pupilType: "horizontal", lashes: true, scleraColor: 0xf4ece0 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.05, s * 1.00, 0);
      root.add(eye);
    }

    // Perky angled expressive concave ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0xa45f2a, roughness: 0.78 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xf1d8c4, roughness: 0.74 });
    const creamTuft = new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.82 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.146, width: 0.068, depth: 0.028, thickness: 0.009,
        pointiness: 0.80, curlBack: 0.03, segU: 16, segV: 22,
        outerMat: earOuter, innerMat: earInner, tufts: 3, tuftMat: creamTuft
      });
      ear.position.set(s * 0.058, 0.834, 0.368);
      ear.rotation.set(0.38, s * 0.22, -s * 0.76);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "z", base: ear.rotation.z, freq: 2.5 + s * 0.24, amp: 0.11, phase: s > 0 ? 0.1 : 1.7 });
    }

    // Tiny conical dark horn buds
    const budMat = makeHornMat(0x28211e, 0.36);
    for (const s of [-1, 1]) {
      root.add(createHorn([
        [s * 0.031, 0.864, 0.378],
        [s * 0.041, 0.892, 0.366],
        [s * 0.048, 0.916, 0.352]
      ], 0.0135, 0.0032, budMat, { ridgeAmp: 0.04, ridgeFreq: 10, tubularSegs: 14, radialSegs: 12 }));
    }

    // Small silky combed flat poll tuft nestled gently between horn buds
    const chocHairMat = new THREE.MeshStandardMaterial({ color: 0x35241a, roughness: 0.82 });
    for (let i = 0; i < 6; i++) {
      const ox = (i - 2.5) * 0.009;
      root.add(createHairLock([
        [ox, 0.876, 0.382],
        [ox * 1.1, 0.888, 0.408],
        [ox * 1.15, 0.870, 0.432]
      ], 0.0078, 0.0016, i % 2 === 0 ? creamTuft : chocHairMat, { tubularSegs: 7, radialSegs: 5 }));
    }

    // Pert upright stub tail fanned cheerfully skyward
    const tailPivot = addMultiStrandTail(
      root,
      [0, 0.625, -0.326],
      [[0, 0.018, -0.014], [0, 0.078, -0.048], [0, 0.132, -0.030]],
      12, 0.0115, 0.0022, chocHairMat,
      {
        altMat: creamTuft, altChance: 0.45, spread: 0.018,
        dockLen: 0.075, dockR0: 0.016, dockR1: 0.0075, dockMat: creamTuft,
        dockPts: [[0, 0.0, 0.012], [0, 0.042, -0.026], [0, 0.082, -0.036]],
        tubularSegs: 10, radialSegs: 6, seed: 761
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 3.4, amp: 0.22, phase: 0.3 });

    // Dainty cloven caprine hooves
    const hoofMat = makeHornMat(0x211d1b, 0.34);
    const dewMat = makeHornMat(0x322c28, 0.42);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xebe2d3, roughness: 0.82 });
    addClovenHoof(root,  0.074,  0.198 + fShiftR, 0.022, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.074,  0.198 + fShiftL, 0.022, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root,  0.078, -0.242 + hShiftR, 0.022, hoofH, hoofMat, dewMat, bandMat);
    addClovenHoof(root, -0.078, -0.242 + hShiftL, 0.022, hoofH, hoofMat, dewMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 9. FOAL (Equus caballus) — Extra-Long Delicate Legs + Dished Blaze Head
  // =========================================================================
  function buildFoal() {
    const group = new THREE.Group();
    const root = new THREE.Group();
    group.add(root);
    const idleParts = [];

    const fShiftR = 0.052, fShiftL = -0.040;
    const hShiftR = -0.040, hShiftL = 0.050;
    const hoofH = 0.058;
    const footY = GROUND_Y + 0.048; // fine pastern radius 0.022 -> cleanly inside small equine hoof

    const eyeX = 0.074, eyeY = 1.334, eyeZ = 0.635, eyeR = 0.0255;

    function foalSDF(px, py, pz) {
      const ax = Math.abs(px);
      const fz = px >= 0 ? fShiftR : fShiftL;
      const hz = px >= 0 ? hShiftR : hShiftL;

      // Compact slender barrel torso sitting high atop extra-long colt legs
      let d = sdEllipsoid(px, py, pz, 0, 0.912, -0.01, 0.178, 0.168, 0.378);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.888, 0.258, 0.148, 0.148, 0.162), 0.095);
      // Authentic growing-foal silhouette: delicate withers with a slightly higher rounded youthful croup
      d = smin(d, sdCapsule(px, py, pz, 0, 1.078, 0.248, 0, 1.045, -0.04, 0.072), 0.095);
      d = smin(d, sdCapsule(px, py, pz, 0, 1.045, -0.04, 0, 1.096, -0.305, 0.078), 0.095);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.968, -0.302, 0.172, 0.156, 0.192), 0.095);
      // Graceful slim sloping shoulders & youthful thighs
      d = smin(d, sdRoundCone(ax, py, pz, 0.098, 1.042, 0.215, 0.118, 0.848, 0.285 + fz * 0.25, 0.068, 0.082), 0.075);
      d = smin(d, sdRoundCone(ax, py, pz, 0.106, 0.975, -0.285, 0.114, 0.768, -0.278 + hz * 0.28, 0.088, 0.072), 0.075);

      // Shorter arched slender fuzzy juvenile equine neck
      const neck = sdChain(px, py, pz, [
        [0, 0.992, 0.292, 0.122],
        [0, 1.132, 0.388, 0.102],
        [0, 1.262, 0.478, 0.088],
        [0, 1.355, 0.548, 0.078]
      ], 0.062, 0.72);
      d = smin(d, neck, 0.082);

      // Dainty dished baby head: domed intelligent forehead, soft round jowl, subtly concave nasal bridge
      let head = sdEllipsoidRotX(px, py, pz, 0, 1.348, 0.598, 0.086, 0.092, 0.108, 0.46);
      head = smin(head, sdSphere(px, py, pz, 0, 1.422, 0.562, 0.072), 0.036);
      // Rounded baby masseter cheek
      head = smin(head, sdEllipsoid(ax, py, pz, 0.062, 1.282, 0.584, 0.046, 0.062, 0.068), 0.038);
      // Short dainty tapered nasal bridge with subtle Arabian-foal concave dish
      head = smin(head, sdTaperedLimbSeg(px, py, pz, 0, 1.312, 0.642, 0, 1.186, 0.808, 0.072, 0.044, 0.86), 0.034);
      head = smax(head, -sdEllipsoidRotX(px, py, pz, 0, 1.312, 0.758, 0.062, 0.024, 0.046, 0.58), 0.026);
      // Petite soft velvety foal muzzle & delicate chin lip
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.174, 0.828, 0.050, 0.044, 0.044, 0.42), 0.024);
      head = smin(head, sdEllipsoidRotX(px, py, pz, 0, 1.132, 0.796, 0.037, 0.025, 0.044, 0.32), 0.020);
      head = smax(head, -sdSphere(ax, py, pz, eyeX + 0.005, eyeY, eyeZ + 0.006, eyeR * 1.14), 0.014);
      head = smax(head, -sdEllipsoid(ax, py, pz, 0.027, 1.190, 0.858, 0.0115, 0.0095, 0.016), 0.0065);
      head = smax(head, -sdCapsule(px, py, pz, -0.034, 1.148, 0.846, 0.034, 1.148, 0.846, 0.0058), 0.0052);
      d = smin(d, head, 0.042);

      // Signature extra-long delicate spindly front legs with knobby knees & fine angled fetlocks
      const fl = sdChain(ax, py, pz, [
        [0.108, 0.835, 0.282 + fz * 0.24, 0.054],
        [0.104, 0.662, 0.268 + fz * 0.54, 0.034],
        [0.100, 0.508, 0.284 + fz * 0.84, 0.026], // high foal knee
        [0.098, 0.292, 0.278 + fz, 0.020],        // extra-long spindly cannon
        [0.098, 0.245, 0.270 + fz, 0.026],        // fine fetlock
        [0.098, footY, 0.304 + fz, 0.021]         // delicate sloping pastern
      ], 0.016, 0.90);
      d = smin(d, fl, 0.038);
      d = smin(d, sdSphere(ax, py, pz, 0.100, 0.512, 0.288 + fz * 0.84, 0.034), 0.014);

      // Signature extra-long delicate spindly hind legs with crisp high hocks & fine fetlocks
      const hl = sdChain(ax, py, pz, [
        [0.112, 0.785, -0.278 + hz * 0.26, 0.060],
        [0.108, 0.642, -0.336 + hz * 0.54, 0.038],
        [0.104, 0.525, -0.398 + hz * 0.84, 0.029], // crisp high hock
        [0.102, 0.298, -0.365 + hz, 0.021],        // long slim hind cannon
        [0.102, 0.248, -0.372 + hz, 0.027],        // fine fetlock
        [0.102, footY, -0.338 + hz, 0.021]         // sloping pastern
      ], 0.018, 0.88);
      d = smin(d, hl, 0.042);
      d = smin(d, sdSphere(ax, py, pz, 0.104, 0.535, -0.415 + hz * 0.84, 0.029), 0.013);

      d += (fbm3(px * 13, py * 13, pz * 13, 2) - 0.5) * 0.0026;
      return d;
    }

    const colSorrel   = hexToRgb01(0xac6233);
    const colGoldCoat = hexToRgb01(0xc8804a);
    const colChestSh  = hexToRgb01(0x7c4120);
    const colMilkLeg  = hexToRgb01(0xdfc9a8); // authentic downy pale foal lower legs
    const colBlaze    = hexToRgb01(0xf8f4ec);
    const colSnip     = hexToRgb01(0xdca8a3);
    const colMuzzle   = hexToRgb01(0x635046);

    const bounds = { min: [-0.22, footY - 0.028, -0.49], max: [0.22, 1.50, 0.88] };
    const bodyGeo = HP.buildSDFMesh(foalSDF, bounds, {
      resolution: 132,
      pad: 0.025,
      smoothPasses: 2,
      projectSteps: 1,
      uvScale: 3.5,
      ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 5.2 + 2.0, y * 5.2, z * 5.2 + 4.8, 2);
        const grain = (noise3(x * 32, y * 32, z * 32) - 0.5) * 0.036;

        // Warm fuzzy golden-chestnut foal coat
        mixRGB(out, colChestSh, colSorrel, smoothstep(clamp(ny * 0.45 + 0.54, 0, 1)));
        mixRGB(out, out, colGoldCoat, smoothstep(clamp(ny * 0.58 + 0.36 + (n - 0.5) * 0.28, 0, 1)) * 0.56);

        // Soft pale wheat-fawn baby belly & "milk-leg" downy lower legs
        const bellyT = smoothstep(clamp((-ny - 0.2) * 2.5, 0, 1)) * smoothstep(clamp((0.83 - y) * 5.0, 0, 1));
        mixRGB(out, out, colMilkLeg, bellyT * 0.55);
        const legFade = smoothstep(clamp((0.58 - y + (n - 0.5) * 0.07) * 7.8, 0, 1));
        mixRGB(out, out, colMilkLeg, legFade * 0.84);

        // Velvety dark warm taupe muzzle
        const muzT = smoothstep(clamp((z - 0.768 + (ny - 0.15) * 0.028) * 24, 0, 1)) * smoothstep(clamp((1.26 - y) * 16, 0, 1));
        mixRGB(out, out, colMuzzle, muzT * 0.78);

        // Crisp symmetrical white forehead-to-muzzle blaze tapering into tiny rosy snip
        const starBoost = Math.exp(-Math.pow((y - 1.355) / 0.038, 2)) * 0.017;
        const blazeW = 0.019 + starBoost - clamp((1.30 - y) * 0.04, 0, 0.006);
        const onFrontFace = smoothstep(clamp((z - 0.62) * 14, 0, 1)) * smoothstep(clamp((nz + ny * 0.65 - 0.45) * 5.5, 0, 1));
        const blaze = smoothstep(clamp((blazeW - ax) * 90, 0, 1))
          * smoothstep(clamp((1.418 - y) * 28, 0, 1))
          * smoothstep(clamp((y - 1.168) * 32, 0, 1))
          * onFrontFace;
        mixRGB(out, out, colBlaze, blaze * 0.96);
        const snipT = blaze * smoothstep(clamp((1.202 - y) * 42, 0, 1));
        mixRGB(out, out, colSnip, snipT * 0.75);

        out[0] = clamp(out[0] + grain, 0, 1);
        out[1] = clamp(out[1] + grain * 0.90, 0, 1);
        out[2] = clamp(out[2] + grain * 0.84, 0, 1);
      }
    });

    const coatMat = makeSculptCoatMat("fur", {
      repX: 9, repY: 9, normalScale: 0.34, roughness: 0.86,
      sheen: 0.64, sheenRoughness: 0.66, sheenColor: 0xfbe5cf
    });
    root.add(new THREE.Mesh(bodyGeo, coatMat));

    // Soft wide dark soulful foal eyes with feathery eyelashes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x26150b, { lidColor: 0x3b2316, pupilType: "horizontal", lashes: true });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0.06, s * 1.02, 0);
      root.add(eye);
    }

    // Graceful pointed upright tulip-shaped foal ears
    const earOuter = new THREE.MeshStandardMaterial({ color: 0x8e4e26, roughness: 0.82 });
    const earInner = new THREE.MeshStandardMaterial({ color: 0xf1e2ce, roughness: 0.86 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0x6e3a1c, roughness: 0.86 });
    const flaxTipMat = new THREE.MeshStandardMaterial({ color: 0xc29363, roughness: 0.88 });
    for (const s of [-1, 1]) {
      const ear = createSculptedEar({
        len: 0.198, width: 0.084, depth: 0.036, thickness: 0.010,
        pointiness: 0.84, curlBack: -0.02, segU: 16, segV: 22,
        outerMat: earOuter, innerMat: earInner, tufts: 4, tuftMat: earInner
      });
      ear.position.set(s * 0.052, 1.425, 0.556);
      ear.rotation.set(0.16, s * 0.26, -s * 0.24);
      root.add(ear);
      idleParts.push({ mesh: ear, axis: "x", base: ear.rotation.x, freq: 1.95 + s * 0.22, amp: 0.09, phase: s > 0 ? 0.2 : 1.5 });
    }

    // Short soft fuzzy upright crest mane + tousled tiny baby forelock
    const fRng = mulberry32(911);
    for (let i = 0; i < 30; i++) {
      const t = i / 29;
      const y0 = lerp(1.425, 1.078, t);
      const z0 = lerp(0.542, 0.258, t);
      const h = lerp(0.052, 0.088, Math.sin(Math.pow(t, 0.8) * Math.PI)) * (0.82 + fRng() * 0.34);
      const tilt = (fRng() - 0.5) * 0.036;
      const mMat = fRng() < 0.36 ? flaxTipMat : maneMat;
      root.add(createHairLock([
        [(fRng() - 0.5) * 0.010, y0 - 0.018, z0],
        [tilt * 0.6, y0 + h * 0.58, z0 - h * 0.38],
        [tilt, y0 + h, z0 - h * 0.68]
      ], 0.0155, 0.0032, mMat, { tubularSegs: 9, radialSegs: 6, flatX: 0.82 }));
    }
    for (let i = 0; i < 7; i++) {
      const ox = (i - 3) * 0.0095;
      root.add(createHairLock([
        [ox, 1.442, 0.562],
        [ox * 1.15, 1.464 + fRng() * 0.014, 0.606],
        [ox * 1.30, 1.428, 0.642]
      ], 0.0105, 0.0020, i % 3 === 0 ? flaxTipMat : maneMat, { tubularSegs: 8, radialSegs: 5 }));
    }

    // Short fluffy plumed bottlebrush foal tail
    const tailPivot = addMultiStrandTail(
      root,
      [0, 1.018, -0.462],
      [
        [0, 0.01, -0.015],
        [0, -0.06, -0.095],
        [0, -0.185, -0.122],
        [0, -0.325, -0.104]
      ],
      24, 0.0185, 0.0034, maneMat,
      {
        altMat: flaxTipMat, altChance: 0.44, spread: 0.034, switchTail: false,
        dockLen: 0.16, dockR0: 0.022, dockR1: 0.010, dockMat: maneMat,
        dockPts: [[0, 0.01, 0.018], [0, -0.035, -0.065], [0, -0.145, -0.108]],
        tubularSegs: 12, radialSegs: 7, flatX: 0.92, lenJitter: 0.045, seed: 929
      }
    );
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.35, amp: 0.18, phase: 0.6 });

    // Small pale-dark vertically striped juvenile equine hooves
    const stripedHoofMat = makeHornMat(0xffffff, 0.34);
    stripedHoofMat.map = getStripedHoofTexture();
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe3d1b7, roughness: 0.84 });
    addEquineHoof(root,  0.098,  0.304 + fShiftR, 0.033, hoofH, stripedHoofMat, bandMat);
    addEquineHoof(root, -0.098,  0.304 + fShiftL, 0.033, hoofH, stripedHoofMat, bandMat);
    addEquineHoof(root,  0.102, -0.338 + hShiftR, 0.033, hoofH, stripedHoofMat, bandMat);
    addEquineHoof(root, -0.102, -0.338 + hShiftL, 0.033, hoofH, stripedHoofMat, bandMat);

    enableShadows(root);
    groundRootToFloor(root);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // Register all 9 extra farm mammal species on window.ANIMAL_SPECIES
  window.ANIMAL_SPECIES = window.ANIMAL_SPECIES || {};
  Object.assign(window.ANIMAL_SPECIES, {
    pig: {
      name: "Pig",
      latin: "Sus scrofa domesticus",
      color: "#eca8a0",
      sub: "Livestock · Domestic Swine",
      camera: { theta: 0.72, phi: 1.32, radius: 2.58, target: [0.0, 0.53, 0.07] },
      build: buildPig
    },
    piglet: {
      name: "Piglet",
      latin: "Sus scrofa domesticus",
      color: "#f6c4bc",
      sub: "Juvenile Livestock · Young Swine",
      camera: { theta: 0.68, phi: 1.30, radius: 1.58, target: [0.0, 0.37, 0.05] },
      build: buildPiglet
    },
    boar: {
      name: "Boar",
      latin: "Sus scrofa",
      color: "#382c24",
      sub: "Wild Swine · Heavy-Tusked Suidae",
      camera: { theta: 0.74, phi: 1.32, radius: 3.05, target: [0.0, 0.65, 0.10] },
      build: buildBoar
    },
    mule: {
      name: "Mule",
      latin: "Equus asinus × caballus",
      color: "#7c3e20",
      sub: "Equine Hybrid · Sturdy Draft & Pack",
      camera: { theta: 0.74, phi: 1.35, radius: 4.10, target: [0.0, 1.12, 0.12] },
      build: buildMule
    },
    llama: {
      name: "Llama",
      latin: "Lama glama",
      color: "#c99672",
      sub: "Andean Camelid · Patched Fleece",
      camera: { theta: 0.72, phi: 1.34, radius: 4.15, target: [0.0, 1.24, 0.08] },
      build: buildLlama
    },
    lamb: {
      name: "Lamb",
      latin: "Ovis aries",
      color: "#f4eee0",
      sub: "Juvenile Livestock · Spring Fleece",
      camera: { theta: 0.68, phi: 1.32, radius: 1.95, target: [0.0, 0.51, 0.06] },
      build: buildLamb
    },
    calf: {
      name: "Calf",
      latin: "Bos taurus",
      color: "#2a2d34",
      sub: "Juvenile Livestock · Holstein Dairy",
      camera: { theta: 0.70, phi: 1.33, radius: 2.55, target: [0.0, 0.65, 0.08] },
      build: buildCalf
    },
    goat_kid: {
      name: "Goat Kid",
      latin: "Capra aegagrus hircus",
      color: "#c87f41",
      sub: "Juvenile Livestock · Tri-Color Caprine",
      camera: { theta: 0.68, phi: 1.32, radius: 1.90, target: [0.0, 0.50, 0.05] },
      build: buildGoatKid
    },
    foal: {
      name: "Foal",
      latin: "Equus caballus",
      color: "#a96234",
      sub: "Juvenile Equine · Young Colt",
      camera: { theta: 0.72, phi: 1.34, radius: 3.15, target: [0.0, 0.86, 0.10] },
      build: buildFoal
    }
  });
})();

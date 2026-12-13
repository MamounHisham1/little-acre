(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const {
    mulberry32, hexToRgb01, createTaperedLimb: _createTaperedLimbRaw, makeEye, createFeatherBladeGeo,
    createHairLock, makeSculptCoatMat, makeHornMat, makeWetNoseMat, sdChain, GROUND_Y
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

  function makeFeatherMat(hex, opts = {}) {
    const pbr = HP.getMicroPBR("feather", opts.repX ?? 3, opts.repY ?? 4);
    const mat = new THREE.MeshPhysicalMaterial({
      color: hex,
      side: THREE.DoubleSide,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.34, opts.normalScale ?? 0.34),
      roughnessMap: pbr.roughnessMap,
      roughness: opts.roughness ?? 0.88,
      metalness: opts.metalness ?? 0.0,
      sheen: opts.sheen ?? 0.55,
      sheenRoughness: opts.sheenRoughness ?? 0.48,
      sheenColor: new THREE.Color(opts.sheenColor ?? hex),
      iridescence: opts.iridescence ?? 0.0,
      iridescenceIOR: 1.38
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  // Articulated scaled avian foot with 3 forward toes, 1 rear hallux, curved talons & optional rooster/turkey spur
  function addAvianLeg(parent, x, z, topY, legR, legMat, clawMat, opts = {}) {
    const side = x >= 0 ? 1 : -1;
    const grp = new THREE.Group();
    const ankleY = GROUND_Y + 0.011;
    const hockZ = z - (opts.hockBack ?? legR * 2.8);
    const hockY = lerp(ankleY, topY, 0.56);

    const shankGeo = createTaperedLimb([
      new THREE.Vector3(x, topY, z + legR * 0.5),
      new THREE.Vector3(x, hockY, hockZ),
      new THREE.Vector3(x, ankleY + 0.015, z + legR * 0.2),
      new THREE.Vector3(x, ankleY, z + legR * 0.5)
    ], legR * 1.35, legR * 0.92, 22, 16, { ridgeAmp: 0.065, ridgeFreq: 26 });
    grp.add(new THREE.Mesh(shankGeo, legMat));

    const toeLen = opts.toeLen ?? legR * 7.2;
    const toes = [
      { yaw: -0.46 * side, len: toeLen * 0.78 },
      { yaw: 0.0, len: toeLen },
      { yaw: 0.46 * side, len: toeLen * 0.80 },
      { yaw: Math.PI + 0.12 * side, len: toeLen * 0.44, back: true }
    ];
    for (const toe of toes) {
      const dx = Math.sin(toe.yaw), dz = Math.cos(toe.yaw);
      const sx = x, sz = z + legR * 0.45;
      const tGeo = createTaperedLimb([
        new THREE.Vector3(sx, ankleY + (toe.back ? 0.008 : 0.002), sz),
        new THREE.Vector3(sx + dx * toe.len * 0.36, GROUND_Y + 0.009, sz + dz * toe.len * 0.36),
        new THREE.Vector3(sx + dx * toe.len * 0.72, GROUND_Y + 0.007, sz + dz * toe.len * 0.72),
        new THREE.Vector3(sx + dx * toe.len, GROUND_Y + 0.005, sz + dz * toe.len)
      ], legR * 0.56, legR * 0.30, 12, 10, { ridgeAmp: 0.07, ridgeFreq: 14 });
      grp.add(new THREE.Mesh(tGeo, legMat));

      // Sharp tiny curved keratin talon resting at ground
      const cl = toe.len * 0.26;
      const cGeo = createTaperedLimb([
        new THREE.Vector3(sx + dx * toe.len * 0.96, GROUND_Y + 0.006, sz + dz * toe.len * 0.96),
        new THREE.Vector3(sx + dx * (toe.len + cl * 0.6), GROUND_Y + 0.007, sz + dz * (toe.len + cl * 0.6)),
        new THREE.Vector3(sx + dx * (toe.len + cl), GROUND_Y + 0.001, sz + dz * (toe.len + cl))
      ], legR * 0.28, 0.0008, 8, 8);
      grp.add(new THREE.Mesh(cGeo, clawMat));
    }

    if (opts.spur) {
      const sy = lerp(ankleY, hockY, 0.42);
      const sz = lerp(z + legR * 0.2, hockZ, 0.42);
      const spurGeo = createTaperedLimb([
        new THREE.Vector3(x, sy, sz),
        new THREE.Vector3(x - side * legR * 1.4, sy + legR * 0.6, sz - legR * 2.0),
        new THREE.Vector3(x - side * legR * 2.4, sy + legR * 1.8, sz - legR * 3.4)
      ], legR * 0.52, 0.0012, 12, 10);
      grp.add(new THREE.Mesh(spurGeo, clawMat));
    }

    parent.add(grp);
  }

  // Contoured webbed waterfowl leg & scalloped arching swim web
  function addWebbedLeg(parent, x, z, topY, legR, footLen, footMat, clawMat) {
    const grp = new THREE.Group();
    const ankleY = GROUND_Y + 0.009;
    const hockY = lerp(ankleY, topY, 0.55);
    const shankGeo = createTaperedLimb([
      new THREE.Vector3(x, topY, z),
      new THREE.Vector3(x, hockY, z - legR * 1.8),
      new THREE.Vector3(x, ankleY, z + legR * 0.3)
    ], legR * 1.32, legR * 0.94, 18, 14, { ridgeAmp: 0.04, ridgeFreq: 20 });
    grp.add(new THREE.Mesh(shankGeo, footMat));

    const yaws = [-0.54, 0, 0.54];
    const lens = [footLen * 0.88, footLen, footLen * 0.88];
    const sz = z + legR * 0.3;
    for (let i = 0; i < 3; i++) {
      const dx = Math.sin(yaws[i]), dz = Math.cos(yaws[i]);
      const tGeo = createTaperedLimb([
        new THREE.Vector3(x, ankleY, sz),
        new THREE.Vector3(x + dx * lens[i] * 0.52, GROUND_Y + 0.007, sz + dz * lens[i] * 0.52),
        new THREE.Vector3(x + dx * lens[i], GROUND_Y + 0.004, sz + dz * lens[i])
      ], legR * 0.56, legR * 0.28, 12, 10);
      grp.add(new THREE.Mesh(tGeo, footMat));
      const cGeo = createTaperedLimb([
        new THREE.Vector3(x + dx * lens[i] * 0.96, GROUND_Y + 0.005, sz + dz * lens[i] * 0.96),
        new THREE.Vector3(x + dx * (lens[i] + 0.012), GROUND_Y + 0.001, sz + dz * (lens[i] + 0.012))
      ], legR * 0.24, 0.001, 6, 8);
      grp.add(new THREE.Mesh(cGeo, clawMat));
    }

    // Thick sculpted scalloped interdigital webbing mesh
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    const p0x = Math.sin(yaws[0]) * lens[0], p0y = Math.cos(yaws[0]) * lens[0];
    const p1x = Math.sin(yaws[1]) * lens[1], p1y = Math.cos(yaws[1]) * lens[1];
    const p2x = Math.sin(yaws[2]) * lens[2], p2y = Math.cos(yaws[2]) * lens[2];
    shape.lineTo(p0x, p0y);
    shape.quadraticCurveTo((p0x + p1x) * 0.5, (p0y + p1y) * 0.45, p1x, p1y);
    shape.quadraticCurveTo((p1x + p2x) * 0.5, (p1y + p2y) * 0.45, p2x, p2y);
    shape.lineTo(0, 0);
    const webGeo = HP.raw(() => new HP.Orig.ExtrudeGeometry(shape, {
      depth: 0.0045, bevelEnabled: true, bevelThickness: 0.0018, bevelSize: 0.0018, bevelSegments: 2, curveSegments: 14
    }));
    webGeo.rotateX(Math.PI * 0.5);
    const web = new THREE.Mesh(webGeo, footMat);
    web.position.set(x, GROUND_Y + 0.0068, sz);
    grp.add(web);

    parent.add(grp);
  }

  // Dual-mandible curved sculpted pointed beak
  function addPointedBeak(parent, x, y, z, len, w, h, mat, droop = 0.012) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const upper = createTaperedLimb([
      new THREE.Vector3(0, h * 0.16, -0.004),
      new THREE.Vector3(0, h * 0.10, len * 0.48),
      new THREE.Vector3(0, -droop, len)
    ], h * 0.48, 0.0014, 16, 14, { flatX: w / Math.max(1e-4, h) });
    grp.add(new THREE.Mesh(upper, mat));
    const lower = createTaperedLimb([
      new THREE.Vector3(0, -h * 0.16, -0.003),
      new THREE.Vector3(0, -h * 0.16, len * 0.44),
      new THREE.Vector3(0, -h * 0.10 - droop * 0.45, len * 0.84)
    ], h * 0.34, 0.0014, 14, 12, { flatX: (w * 0.86) / Math.max(1e-4, h) });
    grp.add(new THREE.Mesh(lower, mat));
    parent.add(grp);
  }

  // Layered folded wing made of tiered overlapping rachis-shafted 3D feather blades
  function addLayeredWing(parent, side, origin, scale, mats, opts = {}) {
    const grp = new THREE.Group();
    grp.position.set(side * origin[0], origin[1], origin[2]);
    const droop = opts.droop ?? 0;

    // 3 overlapping tiers: primaries (longest, rearward), secondaries, shoulder coverts (shortest, plump)
    const tiers = [
      { count: 9,  len: 0.215 * scale, wid: 0.044 * scale, yOff: -0.025 * scale, zOff: -0.048 * scale, xOff: 0.012 * scale, mat: mats[2] || mats[0], pitch: -1.48 - droop, spread: 0.56 },
      { count: 9,  len: 0.162 * scale, wid: 0.046 * scale, yOff:  0.004 * scale, zOff: -0.018 * scale, xOff: 0.024 * scale, mat: mats[1] || mats[0], pitch: -1.36 - droop * 0.8, spread: 0.48 },
      { count: 10, len: 0.108 * scale, wid: 0.042 * scale, yOff:  0.028 * scale, zOff:  0.016 * scale, xOff: 0.032 * scale, mat: mats[0], pitch: -1.24 - droop * 0.5, spread: 0.42 }
    ];
    for (const tier of tiers) {
      const geo = createFeatherBladeGeo(tier.len, tier.wid, tier.wid * 0.34, opts.pointy ? 0.82 : 0.46, tier.len * 0.18, 12, 8);
      for (let i = 0; i < tier.count; i++) {
        const t = i / Math.max(1, tier.count - 1);
        const m = new THREE.Mesh(geo, tier.mat);
        m.position.set(
          side * (tier.xOff + Math.sin(t * Math.PI) * 0.012 * scale - t * 0.008 * scale),
          tier.yOff + (0.5 - t) * 0.056 * scale,
          tier.zOff - t * 0.042 * scale
        );
        // Orient blade +Y sweeping snugly rearward (-Z) & slightly downward with convex +Z facing outward (side, 0.18, 0.1)
        const dirY = -0.14 - droop * 0.72 + (0.45 - t) * 0.44;
        const dirX = -side * (0.10 + t * 0.14);
        const dirZ = -0.96 + droop * 0.22;
        orientFeather(
          m,
          m.position.clone(),
          new THREE.Vector3(dirX, dirY, dirZ),
          new THREE.Vector3(side * 0.96, 0.22 + (0.5 - t) * 0.25, 0.08)
        );
        grp.add(m);
      }
    }
    parent.add(grp);
    return grp;
  }

  // Helper to orient a feather blade (+Y length, +Z convex outer face) from base pos along dir vector with normal hint
  const _up = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  function orientFeather(mesh, pos, dir, outHint) {
    mesh.position.copy(pos);
    _dir.copy(dir).normalize();
    _right.crossVectors(_dir, outHint).normalize();
    if (_right.lengthSq() < 1e-4) _right.set(1, 0, 0);
    _fwd.crossVectors(_right, _dir).normalize();
    _mat4.makeBasis(_right, _dir, _fwd);
    mesh.quaternion.setFromRotationMatrix(_mat4);
  }

  // =========================================================================
  // 8. RHODE ISLAND RED CHICKEN / HEN (Gallus gallus domesticus)
  // =========================================================================
  function buildChicken() {
    const group = new THREE.Group();
    const idleParts = [];

    const eyeX = 0.036, eyeY = 0.506, eyeZ = 0.168, eyeR = 0.0095;

    function henSDF(px, py, pz) {
      const ax = Math.abs(px);
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.312, 0.00, 0.114, 0.108, 0.162, 0.22);
      // Plump rounded hen breast
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.305, 0.095, 0.102, 0.098, 0.105), 0.06);
      // Upturned wedge tail cushion
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.335, -0.09, 0, 0.402, -0.175, 0.088, 0.044), 0.055);
      // Smooth curved neck into domed head
      const neck = sdChain(px, py, pz, [
        [0, 0.355, 0.105, 0.072],
        [0, 0.432, 0.135, 0.052],
        [0, 0.502, 0.148, 0.045]
      ], 0.035, 0.96);
      d = smin(d, neck, 0.048);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.508, 0.156, 0.042, 0.044, 0.050), 0.025);
      // Fluffy feathered drumsticks
      d = smin(d, sdRoundCone(ax, py, pz, 0.054, 0.255, -0.008, 0.054, 0.198, -0.012, 0.046, 0.020), 0.028);
      // Soft eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.003, eyeY, eyeZ + 0.002, eyeR * 1.15), 0.007);
      // Delicate scalloped plumage wave texture
      const plum = Math.sin(py * 98 + Math.sin(pz * 72) * 1.4) * 0.0018 * smoothstep(clamp((0.46 - py) * 12, 0, 1));
      d += plum + (fbm3(px * 22, py * 22, pz * 22, 2) - 0.5) * 0.002;
      return d;
    }

    const colRusset = hexToRgb01(0xbd5d2d);
    const colGold   = hexToRgb01(0xd98042);
    const colChest  = hexToRgb01(0x8e3b1b);
    const colDark   = hexToRgb01(0x4c2112);

    const bodyGeo = HP.buildSDFMesh(henSDF, { min: [-0.15, 0.18, -0.24], max: [0.15, 0.58, 0.23] }, {
      resolution: 128, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const n = fbm3(x * 16, y * 16, z * 16, 2);
        const scallop = 0.5 + 0.5 * Math.sin(y * 105 + Math.cos(z * 80) * 1.8);
        mixRGB(out, colChest, colRusset, smoothstep(clamp(ny * 0.55 + 0.52, 0, 1)));
        // Warm golden-copper neck cape
        const cape = smoothstep(clamp((y - 0.365) * 11, 0, 1)) * smoothstep(clamp((0.50 - y) * 14, 0, 1));
        mixRGB(out, out, colGold, cape * 0.72 + scallop * 0.14 + (n - 0.5) * 0.14);
        mixRGB(out, out, colDark, smoothstep(clamp((-z - 0.12) * 14, 0, 1)) * 0.72);
        // Subtle reddish cheek patch
        const cheek = smoothstep(clamp((0.032 - Math.hypot(Math.abs(x) - 0.035, y - 0.498, z - 0.168)) * 50, 0, 1));
        mixRGB(out, out, [0.76, 0.22, 0.18], cheek * 0.55);
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("feather", { repX: 8, repY: 8, normalScale: 0.38, sheen: 0.58, sheenColor: 0xe8995a })));

    const fMatLight = makeFeatherMat(0xc86834, { sheenColor: 0xf2ab68 });
    const fMatMid   = makeFeatherMat(0x9a411e, { sheenColor: 0xd97a42 });
    const fMatTail  = makeFeatherMat(0x2c1b16, { iridescence: 0.35, sheenColor: 0x526b5c });

    // Layered overlapping 3D folded wings
    for (const s of [-1, 1]) {
      const w = addLayeredWing(group, s, [0.095, 0.328, 0.025], 0.92, [fMatLight, fMatMid, fMatTail]);
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.8, amp: 0.04, phase: s > 0 ? 0 : 0.4 });
    }

    // Ring of overlapping 3D neck hackle collar feathers
    const hackleGeo = createFeatherBladeGeo(0.072, 0.024, 0.007, 0.62, 0.014, 10, 6);
    for (let ring = 0; ring < 2; ring++) {
      const cnt = 14;
      const ry = 0.435 - ring * 0.038;
      const rad = 0.046 + ring * 0.018;
      const cz = 0.132 - ring * 0.014;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + ring * 0.22;
        const m = new THREE.Mesh(hackleGeo, ring === 0 ? fMatLight : fMatMid);
        orientFeather(
          m,
          new THREE.Vector3(Math.sin(a) * rad, ry, cz + Math.cos(a) * rad),
          new THREE.Vector3(Math.sin(a) * 0.46, -0.82, Math.cos(a) * 0.38),
          new THREE.Vector3(Math.sin(a), 0.35, Math.cos(a))
        );
        group.add(m);
      }
    }

    // Upright fanned hen tail (2 overlapping tiers of curved broad feathers)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.375, -0.145);
    const tGeoA = createFeatherBladeGeo(0.145, 0.042, 0.010, 0.44, 0.024, 12, 8);
    const tGeoB = createFeatherBladeGeo(0.115, 0.038, 0.009, 0.48, 0.018, 10, 6);
    for (let row = 0; row < 2; row++) {
      const n = row === 0 ? 11 : 9;
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * 2;
        const m = new THREE.Mesh(row === 0 ? tGeoA : tGeoB, row === 0 ? fMatTail : fMatMid);
        orientFeather(
          m,
          new THREE.Vector3(u * 0.032, row * -0.014, -row * 0.014),
          new THREE.Vector3(u * 0.46, 0.82 - Math.abs(u) * 0.24 - row * 0.12, -0.66 - row * 0.08),
          new THREE.Vector3(u * 0.65, 0.32, 0.65)
        );
        tailPivot.add(m);
      }
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 1.9, amp: 0.055, phase: 0.5 });

    // Pebbled glossy crimson serrated comb & twin rounded wattles
    const combMat = makeWetNoseMat(0xc4201c);
    combMat.roughness = 0.40;
    const combPts = [
      [0.548, 0.184, 0.011, 0.022],
      [0.556, 0.169, 0.012, 0.029],
      [0.558, 0.153, 0.012, 0.031],
      [0.553, 0.137, 0.011, 0.027],
      [0.543, 0.122, 0.010, 0.021]
    ];
    for (const [cy, cz, r, h] of combPts) {
      const lobe = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(r, 16, 14)), combMat);
      lobe.scale.set(0.56, h / r, 1.05);
      lobe.position.set(0, cy, cz);
      group.add(lobe);
    }
    for (const s of [-1, 1]) {
      const wat = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.011, 14, 12)), combMat);
      wat.scale.set(0.55, 1.48, 0.92);
      wat.position.set(s * 0.014, 0.462, 0.194);
      group.add(wat);
      const eye = makeEye(eyeR, 0xd87a1c, { lidColor: 0xb63529 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.18, 0);
      group.add(eye);
    }

    const beakMat = makeHornMat(0xdca234, 0.34);
    const clawMat = makeHornMat(0x5c4732, 0.42);
    const legMat = makeHornMat(0xd99b2e, 0.56);
    addPointedBeak(group, 0, 0.494, 0.200, 0.048, 0.024, 0.026, beakMat, 0.009);
    addAvianLeg(group,  0.052, -0.008, 0.215, 0.0092, legMat, clawMat, { toeLen: 0.068 });
    addAvianLeg(group, -0.052, -0.008, 0.215, 0.0092, legMat, clawMat, { toeLen: 0.068 });

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 9. PROUD ROOSTER (Gallus gallus domesticus) — Golden Hackles & Sickle Plumes
  // =========================================================================
  function buildRooster() {
    const group = new THREE.Group();
    const idleParts = [];
    const eyeX = 0.036, eyeY = 0.618, eyeZ = 0.168, eyeR = 0.010;

    function roosterSDF(px, py, pz) {
      const ax = Math.abs(px);
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.378, 0.00, 0.114, 0.116, 0.165, 0.46);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.395, 0.095, 0.106, 0.108, 0.102), 0.06);
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.395, -0.095, 0, 0.465, -0.175, 0.082, 0.045), 0.055);
      // Tall proudly arched upright chanticleer neck
      const neck = sdChain(px, py, pz, [
        [0, 0.435, 0.108, 0.078],
        [0, 0.525, 0.132, 0.058],
        [0, 0.608, 0.148, 0.046]
      ], 0.038, 0.94);
      d = smin(d, neck, 0.05);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.618, 0.156, 0.042, 0.046, 0.052), 0.024);
      d = smin(d, sdRoundCone(ax, py, pz, 0.056, 0.305, -0.008, 0.056, 0.228, -0.012, 0.048, 0.020), 0.03);
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.003, eyeY, eyeZ + 0.002, eyeR * 1.15), 0.007);
      d += (fbm3(px * 22, py * 22, pz * 22, 2) - 0.5) * 0.002;
      return d;
    }

    const colGold    = hexToRgb01(0xe5962c);
    const colCrimson = hexToRgb01(0x9a2618);
    const colEmerald = hexToRgb01(0x162d2a);

    const bodyGeo = HP.buildSDFMesh(roosterSDF, { min: [-0.15, 0.21, -0.24], max: [0.15, 0.68, 0.23] }, {
      resolution: 126, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const breast = smoothstep(clamp((0.405 - y) * 14, 0, 1));
        const neck = smoothstep(clamp((y - 0.455) * 12, 0, 1));
        mixRGB(out, colCrimson, colGold, neck * 0.88);
        mixRGB(out, out, colEmerald, breast * 0.90);
        const cheek = smoothstep(clamp((0.032 - Math.hypot(Math.abs(x) - 0.035, y - 0.608, z - 0.168)) * 48, 0, 1));
        mixRGB(out, out, [0.80, 0.18, 0.16], cheek * 0.72);
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("feather", { repX: 8, repY: 8, normalScale: 0.40, sheen: 0.68, sheenColor: 0xf0b254 })));

    const fGold    = makeFeatherMat(0xe89b2d, { sheenColor: 0xffd272, iridescence: 0.18 });
    const fCopper  = makeFeatherMat(0xb63a19, { sheenColor: 0xf08542, iridescence: 0.22 });
    const fEmerald = makeFeatherMat(0x133c36, { sheenColor: 0x3ad1a8, iridescence: 0.85, roughness: 0.54, metalness: 0.18 });
    const fTeal    = makeFeatherMat(0x164a4c, { sheenColor: 0x4ae0d4, iridescence: 0.92, roughness: 0.48, metalness: 0.22 });

    // Iridescent layered wings
    for (const s of [-1, 1]) {
      const w = addLayeredWing(group, s, [0.098, 0.392, 0.025], 0.98, [fCopper, fEmerald, fTeal], { pointy: true });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.7, amp: 0.04, phase: s > 0 ? 0 : 0.4 });
    }

    // Flaming cascading pointed golden neck hackle shawl (3 dense rings)
    const hackleGeo = createFeatherBladeGeo(0.098, 0.027, 0.006, 0.85, 0.014, 12, 6);
    for (let ring = 0; ring < 3; ring++) {
      const cnt = 16;
      const ry = 0.565 - ring * 0.042;
      const rad = 0.044 + ring * 0.019;
      const cz = 0.136 - ring * 0.015;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + ring * 0.2;
        const m = new THREE.Mesh(hackleGeo, ring < 2 ? fGold : fCopper);
        orientFeather(
          m,
          new THREE.Vector3(Math.sin(a) * rad, ry, cz + Math.cos(a) * rad),
          new THREE.Vector3(Math.sin(a) * 0.30, -0.90, Math.cos(a) * 0.24),
          new THREE.Vector3(Math.sin(a), 0.35, Math.cos(a))
        );
        group.add(m);
      }
    }

    // Draped golden-copper saddle lance feathers flanking the tail base
    const saddleGeo = createFeatherBladeGeo(0.145, 0.022, 0.006, 1.12, 0.046, 12, 6);
    for (let i = 0; i < 16; i++) {
      const s = i % 2 === 0 ? 1 : -1;
      const t = Math.floor(i / 2) / 7;
      const m = new THREE.Mesh(saddleGeo, t < 0.5 ? fGold : fCopper);
      orientFeather(
        m,
        new THREE.Vector3(s * (0.042 + t * 0.025), 0.445 - t * 0.018, -0.075 - t * 0.075),
        new THREE.Vector3(s * 0.56, -0.68, -0.58 - t * 0.18),
        new THREE.Vector3(s, 0.38, -0.2)
      );
      group.add(m);
    }

    // Fountain of sweeping dramatic iridescent emerald-teal sickle tail plumes
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.448, -0.145);
    const plumeRng = mulberry32(909);
    for (let i = 0; i < 19; i++) {
      const u = (i / 18 - 0.5) * 2;
      const isSickle = i % 2 === 0;
      const reach = (isSickle ? 0.36 : 0.25) * (1 - Math.abs(u) * 0.20) + plumeRng() * 0.025;
      const height = (isSickle ? 0.31 : 0.21) * (1 - Math.abs(u) * 0.18);
      const droop = isSickle ? -0.14 - plumeRng() * 0.07 : 0.04;
      const sx = u * 0.022;
      const ox = u * (isSickle ? 0.11 : 0.085);
      const curvePts = [
        [sx, 0.0, 0.0],
        [ox * 0.38, height * 0.72, -reach * 0.28],
        [ox * 0.76, height, -reach * 0.68],
        [ox * 0.96, height * 0.58 + droop * 0.4, -reach * 1.02],
        [ox * 1.06, droop, -reach * 1.08]
      ];
      const m = createHairLock(curvePts, isSickle ? 0.028 : 0.031, 0.0032, i % 3 === 0 ? fTeal : fEmerald, {
        tubularSegs: 28, radialSegs: 12, flatX: 0.28, flatZ: 2.35, fluteCount: 3, fluteAmp: 0.10, twist: 0.18 * u
      });
      tailPivot.add(m);
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 1.55, amp: 0.075, phase: 0.2 });

    // Tall proud 6-point glossy scarlet comb & long teardrop wattles
    const combMat = makeWetNoseMat(0xd11b18);
    combMat.roughness = 0.36;
    [
      [0.662, 0.192, 0.013, 0.032],
      [0.675, 0.175, 0.015, 0.046],
      [0.680, 0.156, 0.016, 0.052],
      [0.676, 0.136, 0.015, 0.048],
      [0.665, 0.118, 0.014, 0.040],
      [0.650, 0.102, 0.012, 0.030]
    ].forEach(([cy, cz, r, h]) => {
      const lobe = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(r, 16, 14)), combMat);
      lobe.scale.set(0.50, h / r, 1.04);
      lobe.position.set(0, cy, cz);
      group.add(lobe);
    });
    for (const s of [-1, 1]) {
      const wat = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.015, 16, 14)), combMat);
      wat.scale.set(0.48, 1.72, 0.92);
      wat.position.set(s * 0.015, 0.562, 0.198);
      group.add(wat);
      idleParts.push({ mesh: wat, axis: "z", base: 0, freq: 2.8, amp: 0.08, phase: s * 0.5 });
      const earLobe = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.011, 12, 10)), new THREE.MeshStandardMaterial({ color: 0xf1e8de, roughness: 0.58 }));
      earLobe.scale.set(0.5, 1.15, 0.9);
      earLobe.position.set(s * 0.039, 0.598, 0.150);
      group.add(earLobe);
      const eye = makeEye(eyeR, 0xe88618, { lidColor: 0xc2281e });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.16, 0);
      group.add(eye);
    }

    const beakMat = makeHornMat(0xdfa332, 0.32);
    const clawMat = makeHornMat(0x52402d, 0.38);
    const legMat = makeHornMat(0xdca030, 0.52);
    addPointedBeak(group, 0, 0.604, 0.200, 0.054, 0.025, 0.028, beakMat, 0.011);
    addAvianLeg(group,  0.056, -0.008, 0.248, 0.0098, legMat, clawMat, { toeLen: 0.074, spur: true });
    addAvianLeg(group, -0.056, -0.008, 0.248, 0.0098, legMat, clawMat, { toeLen: 0.074, spur: true });

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 10. MALLARD DRAKE DUCK (Anas platyrhynchos) — Emerald Head & Spatulate Bill
  // =========================================================================
  function buildDuck() {
    const group = new THREE.Group();
    const idleParts = [];
    const eyeX = 0.038, eyeY = 0.458, eyeZ = 0.198, eyeR = 0.0095;

    function duckSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Sleek horizontal boat-shaped waterfowl body
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.285, -0.01, 0.112, 0.088, 0.198, 0.14);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.292, 0.115, 0.098, 0.085, 0.105), 0.06);
      // Tapered pointed tail wedge
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.298, -0.14, 0, 0.326, -0.268, 0.072, 0.020), 0.05);
      // Supple compact curved duck neck & smooth oval drake head
      const neck = sdChain(px, py, pz, [
        [0, 0.335, 0.138, 0.064],
        [0, 0.398, 0.165, 0.044],
        [0, 0.452, 0.184, 0.042]
      ], 0.032, 0.96);
      d = smin(d, neck, 0.042);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.460, 0.192, 0.045, 0.045, 0.062), 0.024);
      d = smin(d, sdRoundCone(ax, py, pz, 0.052, 0.235, -0.02, 0.052, 0.195, -0.025, 0.036, 0.017), 0.022);
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.003, eyeY, eyeZ + 0.002, eyeR * 1.15), 0.007);
      d += (fbm3(px * 24, py * 24, pz * 24, 2) - 0.5) * 0.0014;
      return d;
    }

    const colEmerald = hexToRgb01(0x145a3d);
    const colWhite   = hexToRgb01(0xf4f1ea);
    const colChest   = hexToRgb01(0x6e2f20);
    const colGrey    = hexToRgb01(0xc4bfb6);
    const colBack    = hexToRgb01(0x594d42);
    const colRump    = hexToRgb01(0x1f2428);

    const bodyGeo = HP.buildSDFMesh(duckSDF, { min: [-0.14, 0.18, -0.30], max: [0.14, 0.53, 0.27] }, {
      resolution: 148, pad: 0.02, smoothPasses: 2, projectSteps: 1, uvScale: 4.5, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const vermic = Math.sin(z * 190 + noise3(x * 40, y * 40, z * 40) * 3) * 0.05;
        // Pale vermiculated flanks & earthy brown dorsal mantle
        mixRGB(out, colGrey, colBack, smoothstep(clamp((ny - 0.34) * 4.5, 0, 1)));
        out[0] += vermic; out[1] += vermic; out[2] += vermic;
        // Deep mahogany chestnut chest
        const chest = smoothstep(clamp((z - 0.055) * 20, 0, 1)) * smoothstep(clamp((0.376 - y) * 32, 0, 1));
        mixRGB(out, out, colChest, chest);
        // Glossy velvety iridescent emerald head & upper neck
        const head = smoothstep(clamp((y - 0.388) * 36, 0, 1));
        mixRGB(out, out, colEmerald, head);
        // Crisp iconic mallard bright white neck collar ring
        const collar = smoothstep(clamp((0.011 - Math.abs(y - 0.382)) * 140, 0, 1)) * smoothstep(clamp((z - 0.115) * 28, 0, 1));
        mixRGB(out, out, colWhite, collar);
        // Black velvet rear rump feathers
        const rump = smoothstep(clamp((-z - 0.17) * 22, 0, 1));
        mixRGB(out, out, colRump, rump);
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("feather", {
      repX: 9, repY: 9, normalScale: 0.30, sheen: 0.65, sheenColor: 0x62b896, clearcoat: 0.14, clearcoatRoughness: 0.42
    })));

    // Layered folded wings featuring iconic vivid cobalt-blue speculum band edged in white
    const fTaupe = makeFeatherMat(0x7d7267);
    const fSpec  = makeFeatherMat(0x1c4da8, { iridescence: 0.90, sheenColor: 0x5c9eff, metalness: 0.22, roughness: 0.42 });
    const fTip   = makeFeatherMat(0xf0ece3);
    for (const s of [-1, 1]) {
      const w = addLayeredWing(group, s, [0.088, 0.304, 0.032], 0.76, [fTaupe, fSpec, fTip], { droop: -0.20, pointy: true });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.9, amp: 0.032, phase: s > 0 ? 0 : 0.6 });
    }

    // Crisp tapered horizontal white tail feathers + signature twin curled black drake sex-feathers
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.312, -0.235);
    const tGeo = createFeatherBladeGeo(0.088, 0.028, 0.006, 0.72, 0.010, 10, 6);
    for (let i = 0; i < 7; i++) {
      const u = (i / 6 - 0.5) * 2;
      const m = new THREE.Mesh(tGeo, fTip);
      orientFeather(m, new THREE.Vector3(u * 0.018, 0, 0), new THREE.Vector3(u * 0.28, 0.28, -0.94), new THREE.Vector3(0, 1, 0.2));
      tailPivot.add(m);
    }
    const curlMat = makeFeatherMat(0x161d22, { iridescence: 0.8, sheenColor: 0x36b58d });
    for (const s of [-1, 1]) {
      tailPivot.add(createHairLock([
        [s * 0.012, 0.012, -0.005],
        [s * 0.018, 0.032, -0.048],
        [s * 0.016, 0.068, -0.042],
        [s * 0.014, 0.066, -0.012]
      ], 0.009, 0.003, curlMat, { tubularSegs: 16, radialSegs: 8, flatX: 0.55 }));
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.9, amp: 0.12, phase: 0.2 });

    // Sculpted broad flat spatulate golden-yellow mallard bill with dark nail tip & nostrils
    const billMat = makeWetNoseMat(0xeab526);
    billMat.roughness = 0.30;
    const upperBill = createTaperedLimb([
      new THREE.Vector3(0, 0.450, 0.236),
      new THREE.Vector3(0, 0.440, 0.272),
      new THREE.Vector3(0, 0.435, 0.306),
      new THREE.Vector3(0, 0.434, 0.322)
    ], 0.020, 0.015, 18, 18, { flatX: 1.48, flatZ: 0.52 });
    const upperMesh = new THREE.Mesh(upperBill, billMat);
    upperMesh.scale.set(1.0, 0.62, 1.0);
    upperMesh.position.y = 0.442 * (1 - 0.62);
    group.add(upperMesh);
    const lowerBill = new THREE.Mesh(createTaperedLimb([
      new THREE.Vector3(0, 0.434, 0.236),
      new THREE.Vector3(0, 0.428, 0.285),
      new THREE.Vector3(0, 0.430, 0.312)
    ], 0.015, 0.011, 14, 14, { flatX: 1.25 }), makeHornMat(0xc7891c, 0.38));
    lowerBill.scale.set(1.0, 0.48, 1.0);
    lowerBill.position.y = 0.431 * (1 - 0.48);
    group.add(lowerBill);
    const nail = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.0085, 12, 10)), makeHornMat(0x28231e, 0.28));
    nail.scale.set(1.15, 0.55, 0.95);
    nail.position.set(0, 0.436, 0.320);
    group.add(nail);

    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x24170f, { lidColor: 0x0f442e });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.18, 0);
      group.add(eye);
      // Recessed dark bill nares
      const nare = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.0032, 10, 8)), makeHornMat(0x523b0d, 0.6));
      nare.scale.set(0.7, 0.5, 1.5);
      nare.position.set(s * 0.0095, 0.448, 0.264);
      group.add(nare);
    }

    const footMat = makeHornMat(0xe36a1b, 0.48);
    const clawMat = makeHornMat(0x4a311e, 0.42);
    addWebbedLeg(group,  0.052, -0.018, 0.215, 0.0095, 0.078, footMat, clawMat);
    addWebbedLeg(group, -0.052, -0.018, 0.215, 0.0095, 0.078, footMat, clawMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 11. PORCELAIN WHITE FARM GOOSE (Anser anser domesticus) — S-Curve Neck
  // =========================================================================
  function buildGoose() {
    const group = new THREE.Group();
    const idleParts = [];
    const eyeX = 0.042, eyeY = 0.858, eyeZ = 0.236, eyeR = 0.011;

    function gooseSDF(px, py, pz) {
      const ax = Math.abs(px);
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.405, -0.01, 0.145, 0.125, 0.245, 0.22);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.415, 0.145, 0.126, 0.118, 0.128), 0.075);
      // Soft hanging lower keel belly cushion
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.318, -0.05, 0.128, 0.072, 0.155), 0.06);
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.425, -0.18, 0, 0.478, -0.335, 0.092, 0.025), 0.06);
      // Tall graceful sweeping S-curved swan-like goose neck
      const neck = sdChain(px, py, pz, [
        [0, 0.465, 0.172, 0.086],
        [0, 0.568, 0.215, 0.056],
        [0, 0.685, 0.206, 0.046],
        [0, 0.785, 0.194, 0.044],
        [0, 0.852, 0.218, 0.046]
      ], 0.044, 0.94);
      d = smin(d, neck, 0.058);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.862, 0.230, 0.049, 0.048, 0.068), 0.028);
      d = smin(d, sdRoundCone(ax, py, pz, 0.068, 0.325, -0.018, 0.068, 0.258, -0.022, 0.048, 0.022), 0.032);
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.003, eyeY, eyeZ + 0.002, eyeR * 1.15), 0.008);
      d += (fbm3(px * 18, py * 18, pz * 18, 2) - 0.5) * 0.0018;
      return d;
    }

    const colPure  = hexToRgb01(0xf8f6f1);
    const colIvory = hexToRgb01(0xe7e1d6);
    const bodyGeo = HP.buildSDFMesh(gooseSDF, { min: [-0.18, 0.24, -0.37], max: [0.18, 0.94, 0.32] }, {
      resolution: 142, pad: 0.024, smoothPasses: 2, projectSteps: 1, uvScale: 3.4, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const n = fbm3(x * 11, y * 11, z * 11, 2);
        mixRGB(out, colIvory, colPure, smoothstep(clamp(ny * 0.55 + 0.58 + (n - 0.5) * 0.18, 0, 1)));
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("feather", { repX: 9, repY: 9, normalScale: 0.28, sheen: 0.65, sheenColor: 0xffffff })));

    const fWhite = makeFeatherMat(0xf7f5ef, { sheenColor: 0xffffff });
    const fCream = makeFeatherMat(0xe9e3d8, { sheenColor: 0xfffcf6 });
    const fSilver = makeFeatherMat(0xdbd5c9, { sheenColor: 0xf7f4ee });
    for (const s of [-1, 1]) {
      const w = addLayeredWing(group, s, [0.118, 0.428, 0.038], 1.04, [fWhite, fCream, fSilver], { droop: -0.18 });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.5, amp: 0.036, phase: s > 0 ? 0 : 0.5 });
    }

    // Crisp upright ivory fan tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.462, -0.305);
    const tGeo = createFeatherBladeGeo(0.115, 0.038, 0.008, 0.60, 0.014, 10, 6);
    for (let i = 0; i < 9; i++) {
      const u = (i / 8 - 0.5) * 2;
      const m = new THREE.Mesh(tGeo, i % 2 === 0 ? fWhite : fCream);
      orientFeather(m, new THREE.Vector3(u * 0.022, 0, 0), new THREE.Vector3(u * 0.34, 0.42, -0.88), new THREE.Vector3(0, 1, 0.3));
      tailPivot.add(m);
    }
    group.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 2.1, amp: 0.10, phase: 0.3 });

    // Heavy stout conical bright coral-orange goose bill with smooth basal knob & pale nail
    const billMat = makeWetNoseMat(0xe86e1c);
    billMat.roughness = 0.32;
    addPointedBeak(group, 0, 0.848, 0.282, 0.095, 0.044, 0.046, billMat, 0.006);
    const knob = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.021, 18, 14)), billMat);
    knob.scale.set(0.92, 0.85, 0.88);
    knob.position.set(0, 0.874, 0.292);
    group.add(knob);
    const nail = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.0085, 12, 10)), makeHornMat(0xf2e4cf, 0.28));
    nail.position.set(0, 0.842, 0.376);
    group.add(nail);

    // Bright sky-blue glossy goose eyes ringed with delicate orange eyelids
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x3b8ed6, { lidColor: 0xe27b2d });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.15, 0);
      group.add(eye);
    }

    const clawMat = makeHornMat(0xdfcdb5, 0.40);
    addWebbedLeg(group,  0.068, -0.018, 0.280, 0.012, 0.106, billMat, clawMat);
    addWebbedLeg(group, -0.068, -0.018, 0.280, 0.012, 0.106, billMat, clawMat);

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 12. STRUTTING BRONZE TURKEY (Meleagris gallopavo) — 3-Tier Grand Tail Fan
  // =========================================================================
  function buildTurkey() {
    const group = new THREE.Group();
    const idleParts = [];
    const eyeX = 0.036, eyeY = 0.678, eyeZ = 0.206, eyeR = 0.010;

    function turkeySDF(px, py, pz) {
      const ax = Math.abs(px);
      // Grand puffed spherical strutting tom chest & body
      let d = sdEllipsoid(px, py, pz, 0, 0.455, 0.02, 0.188, 0.178, 0.205);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.485, 0.135, 0.172, 0.165, 0.145), 0.085);
      // Tucked S-curved strutting bare neck & compact skull
      const neck = sdChain(px, py, pz, [
        [0, 0.545, 0.165, 0.072],
        [0, 0.605, 0.145, 0.044],
        [0, 0.668, 0.184, 0.040]
      ], 0.036, 0.94);
      d = smin(d, neck, 0.048);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.680, 0.194, 0.041, 0.042, 0.049), 0.024);
      // Heavy drumsticks
      d = smin(d, sdRoundCone(ax, py, pz, 0.078, 0.345, -0.005, 0.078, 0.268, -0.008, 0.056, 0.024), 0.032);
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.003, eyeY, eyeZ + 0.002, eyeR * 1.15), 0.007);
      // Subtle puffed scalloped plumage bump ridges
      const sc = Math.sin(py * 88 + Math.cos(px * 74) * 2.0) * 0.0026 * smoothstep(clamp((0.56 - py) * 14, 0, 1));
      d += sc;
      return d;
    }

    const colBronze = hexToRgb01(0x5c361f);
    const colCopper = hexToRgb01(0x9d5c28);
    const colDark   = hexToRgb01(0x1f1815);
    const colBlue   = hexToRgb01(0x4b87c4);
    const colRed    = hexToRgb01(0xc82624);

    const bodyGeo = HP.buildSDFMesh(turkeySDF, { min: [-0.22, 0.25, -0.22], max: [0.22, 0.74, 0.27] }, {
      resolution: 112, pad: 0.024, smoothPasses: 2, projectSteps: 2, uvScale: 3.8, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const scaleBand = 0.5 + 0.5 * Math.sin(y * 92 + Math.cos(x * 78) * 1.8);
        mixRGB(out, colBronze, colCopper, smoothstep(clamp((scaleBand - 0.35) * 2.2, 0, 1)) * 0.72);
        // Dark velvet iridescent fringe tips on chest feathers
        const rim = smoothstep(clamp((scaleBand - 0.80) * 6, 0, 1));
        mixRGB(out, out, colDark, rim * 0.85);
        // Bare crimson throat/neck grading to vivid sky-blue scalp
        const neckT = smoothstep(clamp((y - 0.558) * 24, 0, 1));
        const blueT = smoothstep(clamp((y - 0.635 + (z - 0.19) * 0.25) * 16, 0, 1));
        const headCol = [lerp(colRed[0], colBlue[0], blueT), lerp(colRed[1], colBlue[1], blueT), lerp(colRed[2], colBlue[2], blueT)];
        mixRGB(out, out, headCol, neckT);
      }
    });
    group.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("feather", {
      repX: 8, repY: 8, normalScale: 0.42, sheen: 0.68, sheenColor: 0xd98c45, iridescence: 0.45
    })));

    // Glossy bulbous caruncle nodules, pleated dewlap & drooping fleshy red snood
    const redSkin = makeWetNoseMat(0xcc2422);
    redSkin.roughness = 0.34;
    const blueSkin = makeWetNoseMat(0x528cc7);
    blueSkin.roughness = 0.38;
    const cRng = mulberry32(1201);
    const carGeo = HP.raw(() => new HP.Orig.SphereGeometry(1, 10, 8));
    for (let i = 0; i < 38; i++) {
      const a = (cRng() - 0.5) * Math.PI * 1.7;
      const y = 0.562 + cRng() * 0.115;
      const rNeck = lerp(0.050, 0.036, (y - 0.56) / 0.12);
      const cz = lerp(0.158, 0.184, (y - 0.56) / 0.12);
      const m = new THREE.Mesh(carGeo, y > 0.648 && cRng() > 0.45 ? blueSkin : redSkin);
      const s = 0.0065 + cRng() * 0.0075;
      m.scale.set(s, s * 1.12, s);
      m.position.set(Math.sin(a) * rNeck, y, cz + Math.cos(a) * rNeck);
      group.add(m);
    }
    // Pleated throat wattle dewlap
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const m = new THREE.Mesh(carGeo, redSkin);
      m.scale.set(0.012, 0.022, 0.022 + (1 - t) * 0.008);
      m.position.set(0, 0.642 - t * 0.016, 0.212 + Math.sin(t * Math.PI) * 0.012);
      group.add(m);
    }
    // Iconic hanging fleshy snood draping gracefully beside the beak
    const snood = new THREE.Mesh(createTaperedLimb([
      new THREE.Vector3(0, 0.684, 0.236),
      new THREE.Vector3(0.012, 0.662, 0.258),
      new THREE.Vector3(0.016, 0.625, 0.255),
      new THREE.Vector3(0.011, 0.596, 0.246)
    ], 0.011, 0.0055, 16, 12, { ridgeAmp: 0.16, ridgeFreq: 18 }), redSkin);
    group.add(snood);
    idleParts.push({ mesh: snood, axis: "z", base: 0, freq: 2.3, amp: 0.09, phase: 0.3 });

    // Bristly dark hair-like horsehair tom beard sprouting from center chest
    const beardMat = new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.72 });
    for (let i = 0; i < 11; i++) {
      const ox = (i / 10 - 0.5) * 0.022;
      group.add(createHairLock([
        [ox, 0.485, 0.270],
        [ox * 1.1, 0.435, 0.296],
        [ox * 1.2, 0.372, 0.290]
      ], 0.005, 0.0012, beardMat, { tubularSegs: 10, radialSegs: 6 }));
    }

    // Drooping barred strutting wings dragging dramatically low beside body
    const fBronze = makeFeatherMat(0x6c3e20, { sheenColor: 0xe69c4c, iridescence: 0.58 });
    const fCopper = makeFeatherMat(0xa8642a, { sheenColor: 0xf7be6d, iridescence: 0.45 });
    const fDark   = makeFeatherMat(0x281e1a, { sheenColor: 0x7a6558 });
    const fCreamTip = makeFeatherMat(0xeadac0, { sheenColor: 0xfff8eb });
    for (const s of [-1, 1]) {
      const w = addLayeredWing(group, s, [0.165, 0.452, 0.015], 1.22, [fBronze, fDark, fCopper], { droop: 0.48 });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.4, amp: 0.04, phase: s > 0 ? 0 : 0.7 });
    }

    // Grand iconic 3-tiered semicircular radiating bronze turkey tail fan (~53 arched 3D blades + pale buff border tips!)
    const fanPivot = new THREE.Group();
    fanPivot.position.set(0, 0.455, -0.142);
    const fanTiers = [
      { count: 21, len: 0.445, wid: 0.068, zOff: -0.024, tilt: -0.18, mat: fCreamTip },
      { count: 21, len: 0.405, wid: 0.066, zOff: -0.015, tilt: -0.16, mat: fDark },
      { count: 21, len: 0.345, wid: 0.064, zOff: -0.006, tilt: -0.14, mat: fBronze },
      { count: 15, len: 0.228, wid: 0.058, zOff:  0.010, tilt: -0.10, mat: fCopper }
    ];
    for (const tier of fanTiers) {
      const geo = createFeatherBladeGeo(tier.len, tier.wid, tier.wid * 0.22, 0.28, tier.len * 0.09, 12, 8);
      for (let i = 0; i < tier.count; i++) {
        const u = (i / (tier.count - 1) - 0.5) * 2; // -1..1
        const ang = u * Math.PI * 0.56;
        const m = new THREE.Mesh(geo, tier.mat);
        orientFeather(
          m,
          new THREE.Vector3(Math.sin(ang) * 0.036, Math.cos(ang) * 0.028, tier.zOff + (i % 2) * 0.0025),
          new THREE.Vector3(Math.sin(ang), Math.cos(ang), tier.tilt),
          new THREE.Vector3(0, 0.15, 1)
        );
        fanPivot.add(m);
      }
    }
    group.add(fanPivot);
    idleParts.push({ mesh: fanPivot, axis: "z", base: 0, freq: 1.05, amp: 0.04, phase: 0.4 });

    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x2e1b10, { lidColor: 0x4b80ba });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.15, 0);
      group.add(eye);
    }

    const beakMat = makeHornMat(0xd4b06a, 0.36);
    const legMat = makeHornMat(0xb65258, 0.54);
    const clawMat = makeHornMat(0x4a382c, 0.42);
    addPointedBeak(group, 0, 0.668, 0.236, 0.056, 0.026, 0.028, beakMat, 0.012);
    addAvianLeg(group,  0.076, -0.006, 0.292, 0.0125, legMat, clawMat, { toeLen: 0.092, spur: true });
    addAvianLeg(group, -0.076, -0.006, 0.292, 0.0125, legMat, clawMat, { toeLen: 0.092, spur: true });

    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  window.ANIMAL_SPECIES = window.ANIMAL_SPECIES || {};
  Object.assign(window.ANIMAL_SPECIES, {
    chicken: {
      name: "Chicken / Hen",
      latin: "Gallus gallus domesticus",
      color: "#b85d2e",
      camera: { theta: 0.72, phi: 1.31, radius: 1.24, target: [0.04, 0.38, 0.0] },
      build: buildChicken
    },
    rooster: {
      name: "Rooster",
      latin: "Gallus gallus domesticus",
      color: "#9e2a1c",
      camera: { theta: 0.75, phi: 1.30, radius: 1.44, target: [0.04, 0.45, -0.02] },
      build: buildRooster
    },
    duck: {
      name: "Duck",
      latin: "Anas platyrhynchos domesticus",
      color: "#2c6e49",
      camera: { theta: 0.72, phi: 1.32, radius: 1.22, target: [0.04, 0.34, 0.0] },
      build: buildDuck
    },
    goose: {
      name: "Goose",
      latin: "Anser anser domesticus",
      color: "#f2efe9",
      camera: { theta: 0.74, phi: 1.31, radius: 1.72, target: [0.05, 0.53, 0.02] },
      build: buildGoose
    },
    turkey: {
      name: "Turkey",
      latin: "Meleagris gallopavo",
      color: "#5e3824",
      camera: { theta: 0.78, phi: 1.30, radius: 1.82, target: [0.04, 0.54, -0.02] },
      build: buildTurkey
    }
  });
})();
